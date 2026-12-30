import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { requestAccountData } from '../transport';
import { accepted, getNumericId, nodeForError } from '../utils';

type Operation = 'generateFeaturedImage' | 'removeFeaturedImage';

export async function changeFeaturedImage(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: Operation,
): Promise<IDataObject> {
	const node = ctx.getNode();
	const fail = (message: string) =>
		new NodeOperationError(nodeForError(node), message, { itemIndex });
	if (node.retryOnFail) throw fail('Turn off Retry On Fail before changing a featured image.');
	const remove = operation === 'removeFeaturedImage';
	if (remove && node.parameters.confirmRemoveFeaturedImage !== true)
		throw fail('Enable Confirm Remove Featured Image after you review the recipe listing.');
	if (!remove && node.parameters.confirmGenerateFeaturedImage !== true)
		throw fail(
			'Enable Confirm Generate Featured Image after you check the render for private data.',
		);
	let id: number;
	try {
		id = getNumericId(ctx, itemIndex, 'pluginSettingId');
	} catch {
		throw fail('Supply a positive numeric Plugin Setting ID for this item.');
	}
	const result: IDataObject = { operation, id, success: true };
	return await requestAccountData<IDataObject>(
		ctx,
		{
			method: remove ? 'DELETE' : 'PUT',
			url: '/api/plugin_settings/' + id + '/featured_image',
			ignoreHttpStatusErrors: true,
		},
		{
			resource: 'pluginSetting',
			operation,
			itemIndex,
			target: 'Plugin Setting',
			write: true,
			operationLabel: remove
				? 'removing the featured image'
				: 'requesting featured image generation',
		},
		(status, data, body) => {
			if (remove) return status === 204 && (body == null || body === '') ? result : undefined;
			if (status !== 202 || !accepted(body) || !accepted(data) || data.status !== 'generating')
				return;
			return { ...result, status: 'generating' };
		},
	);
}
