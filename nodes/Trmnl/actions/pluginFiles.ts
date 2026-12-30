import type { IExecuteFunctions, IHttpRequestOptions, INodeExecutionData } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { fileLimit, importFiles, pluginFiles, verifiedFiles } from '../helpers/pluginFiles';
import { buildTrmnlApiError, requestAccountData, resolveAccountCredential } from '../transport';
import { accepted, isObject, nodeForError, requireNumericId } from '../utils';

type Operation = 'getFiles' | 'importFiles';

export async function transferPluginFiles(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: Operation,
): Promise<INodeExecutionData> {
	const node = ctx.getNode();
	const fail = (message: string) =>
		new NodeOperationError(nodeForError(node), message, { itemIndex });
	const param = (name: string): unknown => {
		try {
			return ctx.getNodeParameter(name, itemIndex, '');
		} catch {
			throw fail('Could not evaluate the ' + name + ' parameter for this item.');
		}
	};
	const write = operation === 'importFiles';
	if (write && node.retryOnFail)
		throw fail('Turn off Retry On Fail before importing plugin files.');
	if (write && node.parameters.confirmPluginImport !== true)
		throw fail('Enable Confirm Import to overwrite plugin settings and markup.');
	if (!write && node.parameters.confirmPluginExport !== true)
		throw fail('Enable Confirm Export to include potentially sensitive plugin files.');
	const id = requireNumericId(ctx, itemIndex, 'Plugin Setting ID', param('pluginSettingId'));
	const base = '/api/plugin_settings/' + id;
	const context = { itemIndex, operation, resource: 'pluginSetting', target: 'Plugin Setting' };
	const credential = await resolveAccountCredential(ctx, itemIndex);
	const call = <T>(
		options: IHttpRequestOptions,
		filePhase: 'export' | 'before' | 'write' | 'after',
		operationLabel: string,
		parse: (data: unknown) => T | undefined,
	) =>
		requestAccountData(
			ctx,
			{ ...options, ignoreHttpStatusErrors: true },
			{ ...context, filePhase, operationLabel, write: filePhase === 'write' },
			(status, data, body) => (status === 200 && accepted(body) ? parse(data) : undefined),
			credential,
		);
	const read = (phase: 'export' | 'before' | 'after') =>
		call(
			{ method: 'GET', url: base + '/files', maxResponseBodyBytes: fileLimit * 6 + 4096 },
			phase,
			'reading plugin files',
			(data) => (accepted(data) ? pluginFiles(data.files) : undefined),
		);
	if (operation === 'getFiles') {
		const files = await read('export');
		return { json: { id, files } };
	}
	const input = importFiles(param('pluginFiles'));
	if (!input)
		throw fail(
			'Supply a file map with settings.yml and supported Liquid files as UTF-8 strings. The total limit is 10 MiB.',
		);
	// Published recipes can be readable even when the caller does not own them.
	const writable = await call(
		{ method: 'GET', url: '/api/plugin_settings' },
		'before',
		'checking plugin ownership',
		(data) => {
			if (!Array.isArray(data) || !data.every(accepted)) return;
			const matches = data.filter((row) => row.id === id);
			const target = matches[0];
			return (
				matches.length === 1 &&
				target['read_only?'] === false &&
				isObject(target.sync) &&
				target.sync.upload_allowed === true
			);
		},
	);
	if (!writable) throw fail('Use a Plugin Setting ID from this account that permits uploads.');
	const before = await read('before');
	const expected = { ...before, ...input };
	if (
		Object.values(expected).reduce((total, text) => total + Buffer.byteLength(text), 0) > fileLimit
	)
		throw fail('The import and retained files together exceed 10 MiB.');
	const settings = await call(
		{ method: 'PUT', url: base + '/files', body: { files: input } },
		'write',
		'importing plugin files',
		(data) =>
			accepted(data) && typeof data.settings_yaml === 'string' && data.settings_yaml.trim()
				? data.settings_yaml
				: undefined,
	);
	const saved = await read('after');
	if (!verifiedFiles(expected, settings, saved))
		throw buildTrmnlApiError(
			ctx,
			itemIndex,
			'Could not verify the imported files. Use Get Files before repeating the import.',
			{ ...context, operationLabel: 'verifying plugin files' },
		);
	return { json: { id, operation, success: true, fileNames: Object.keys(input) } };
}
