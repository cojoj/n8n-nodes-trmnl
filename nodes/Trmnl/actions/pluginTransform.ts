import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { requestAccountData, resolveAccountCredential } from '../transport';
import { accepted, nodeForError, requireNumericId } from '../utils';

export async function removeTransform(
	ctx: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const node = ctx.getNode();
	const fail = (message: string) =>
		new NodeOperationError(nodeForError(node), message, { itemIndex });
	if (node.retryOnFail) throw fail('Turn off Retry On Fail before removing a transform.');
	if (node.parameters.confirmRemoveTransform !== true)
		throw fail('Enable Confirm Remove Transform after you back up the script.');
	let raw: unknown;
	try {
		raw = ctx.getNodeParameter('pluginSettingId', itemIndex, '');
	} catch {
		throw fail('Could not evaluate Plugin Setting ID for this item.');
	}
	const id = requireNumericId(ctx, itemIndex, 'Plugin Setting ID', raw);
	const credential = await resolveAccountCredential(ctx, itemIndex);
	const url = '/api/plugin_settings/' + id;
	const context = {
		resource: 'pluginSetting',
		operation: 'removeTransform',
		itemIndex,
		target: 'Plugin Setting',
	};
	const attached = (phase: 'before' | 'after') =>
		requestAccountData(
			ctx,
			{ method: 'GET', url: url + '/markup/transform_js', ignoreHttpStatusErrors: true },
			{
				...context,
				pluginPhase: phase,
				operationLabel:
					phase === 'before' ? 'checking the transform' : 'verifying transform removal',
			},
			(status, data, body) => {
				if (status !== 200 || !accepted(body) || !accepted(data) || data.size !== 'transform_js')
					return;
				if (data.markup === null) return false;
				if (phase === 'before' && typeof data.markup === 'string') return true;
				return;
			},
			credential,
		);
	if (!(await attached('before'))) throw fail('This plugin has no JavaScript transform to remove.');
	await requestAccountData(
		ctx,
		{ method: 'DELETE', url: url + '/transform', ignoreHttpStatusErrors: true },
		{ ...context, pluginPhase: 'write', write: true, operationLabel: 'removing the transform' },
		(status, _data, body) => (status === 204 && (body == null || body === '') ? true : undefined),
		credential,
	);
	await attached('after');
	return { operation: context.operation, id, success: true };
}
