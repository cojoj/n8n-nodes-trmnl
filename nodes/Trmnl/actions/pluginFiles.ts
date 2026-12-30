import type { IExecuteFunctions, IHttpRequestOptions, INodeExecutionData } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { archiveFiles, archiveRequest } from '../helpers/pluginArchive';
import {
	verifiedFiles,
	fileLimit,
	importFiles,
	pluginFiles,
	type PluginFiles,
} from '../helpers/pluginFiles';
import { buildTrmnlApiError, requestAccountData, resolveAccountCredential } from '../transport';
import { accepted, isObject, nodeForError, requireNumericId } from '../utils';

type Operation = 'downloadArchive' | 'getFiles' | 'importFiles' | 'uploadArchive';

export async function transferPluginFiles(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: Operation,
): Promise<INodeExecutionData> {
	const node = ctx.getNode();
	const fail = (message: string) =>
		new NodeOperationError(nodeForError(node), message, { itemIndex });
	const param = (name: string, fallback = ''): unknown => {
		try {
			return ctx.getNodeParameter(name, itemIndex, fallback);
		} catch {
			throw fail('Could not evaluate the ' + name + ' parameter for this item.');
		}
	};
	const write = operation === 'importFiles' || operation === 'uploadArchive';
	if (write && node.retryOnFail)
		throw fail('Turn off Retry On Fail before importing plugin files.');
	if (write && node.parameters.confirmPluginImport !== true)
		throw fail('Enable Confirm Import to overwrite plugin settings and markup.');
	if (!write && node.parameters.confirmPluginExport !== true)
		throw fail('Enable Confirm Export to include potentially sensitive plugin files.');
	const id = requireNumericId(ctx, itemIndex, 'Plugin Setting ID', param('pluginSettingId'));
	const base = '/api/plugin_settings/' + id;
	const context = { itemIndex, operation, resource: 'pluginSetting', target: 'Plugin Setting' };
	const mismatch = (message: string) =>
		buildTrmnlApiError(ctx, itemIndex, message, {
			...context,
			operationLabel: 'verifying plugin files',
		});
	let input: PluginFiles | undefined;
	let upload: IHttpRequestOptions | undefined;
	if (operation === 'importFiles') {
		input = importFiles(param('pluginFiles'));
		if (!input)
			throw fail(
				'Supply a file map with settings.yml and supported Liquid files as UTF-8 strings. The total limit is 10 MiB.',
			);
		upload = { method: 'PUT', url: base + '/files', body: { files: input } };
	}
	if (operation === 'uploadArchive') {
		const property = param('archiveBinaryProperty', 'data');
		if (typeof property !== 'string' || !property.trim())
			throw fail('Supply the input binary field name.');
		let zip: Buffer | undefined;
		try {
			const binary = ctx.helpers.assertBinaryData(itemIndex, property);
			const size = binary.id
				? (binary.bytes ?? (await ctx.helpers.getBinaryMetadata(binary.id)).fileSize)
				: Buffer.byteLength(binary.data, 'base64');
			if (
				Number.isSafeInteger(size) &&
				size > 0 &&
				size <= fileLimit &&
				(binary.bytes === undefined || binary.bytes === size)
			)
				zip = await ctx.helpers.getBinaryDataBuffer(itemIndex, property);
		} catch {
			throw fail('Could not read the ZIP from the input binary field.');
		}
		if (!zip) throw fail('Supply a ZIP with a known size of up to 10 MiB.');
		input = await archiveFiles(zip);
		const multipart = input && archiveRequest(zip);
		if (!multipart)
			throw fail(
				'Supply a supported TRMNL ZIP with settings.yml. The compressed and expanded limits are 10 MiB.',
			);
		upload = { method: 'POST', url: base + '/archive', ...multipart };
	}
	const credential = await resolveAccountCredential(ctx, itemIndex);
	const call = <T>(
		options: IHttpRequestOptions,
		filePhase: 'export' | 'before' | 'write' | 'after',
		operationLabel: string,
		parse: (data: unknown, body: unknown) => T | undefined,
	) =>
		requestAccountData(
			ctx,
			{ ...options, ignoreHttpStatusErrors: true },
			{ ...context, filePhase, operationLabel, write: filePhase === 'write' },
			(status, data, body) =>
				status === 200 && (Buffer.isBuffer(body) || accepted(body)) ? parse(data, body) : undefined,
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
	if (operation === 'downloadArchive') {
		const zip = await call(
			{
				method: 'GET',
				url: base + '/archive',
				encoding: 'arraybuffer',
				json: false,
				headers: { Accept: 'application/zip' },
				maxResponseBodyBytes: fileLimit,
			},
			'export',
			'downloading a plugin archive',
			(_, body) => (Buffer.isBuffer(body) ? body : undefined),
		);
		if (!(await archiveFiles(zip)))
			throw mismatch('TRMNL returned an invalid or unsupported plugin ZIP.');
		try {
			const data = await ctx.helpers.prepareBinaryData(
				zip,
				'trmnl-plugin-' + id + '.zip',
				'application/zip',
			);
			return { json: { id }, binary: { data } };
		} catch {
			throw fail('Could not store the plugin ZIP in n8n.');
		}
	}

	if (!input || !upload) throw fail('Supply the files to import.');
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
	const settings = await call(upload, 'write', 'importing plugin files', (data) =>
		accepted(data) && typeof data.settings_yaml === 'string' && data.settings_yaml.trim()
			? data.settings_yaml
			: undefined,
	);
	const saved = await read('after');
	if (!verifiedFiles(expected, settings, saved))
		throw mismatch(
			'Could not verify the imported files. Use Get Files before repeating the import.',
		);
	return { json: { id, operation, success: true, fileNames: Object.keys(input) } };
}
