import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { mashupDetails } from '../helpers/mashup';
import { createdLayout, mashupDefinition, supportsLayout } from '../helpers/mashupCreate';
import { isDevicePlaylist, playlistTarget, verifiesInsertion } from '../helpers/playlist';
import { buildTrmnlApiError, requestAccountData, resolveAccountCredential } from '../transport';
import { accepted, count, nodeForError, requireNumericId } from '../utils';

export async function createMashup(
	ctx: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const node = ctx.getNode();
	const fail = (message: string) =>
		new NodeOperationError(nodeForError(node), message, { itemIndex });
	if (node.retryOnFail) throw fail('Turn off Retry On Fail before adding a mashup.');
	if (node.parameters.confirmMashupCreate !== true)
		throw fail('Confirm the addition to the device playlist.');
	let rawDevice: unknown;
	let rawLayout: unknown;
	try {
		rawDevice = ctx.getNodeParameter('deviceId', itemIndex, '');
		rawLayout = ctx.getNodeParameter('mashupLayout', itemIndex, '');
	} catch {
		throw fail('Could not evaluate mashup parameters for this item.');
	}
	const deviceId = requireNumericId(ctx, itemIndex, 'Device ID', rawDevice);
	const definition = mashupDefinition(rawLayout);
	if (!definition)
		throw fail(
			'Check Mashup Layout and the plugin setting IDs. Use grid_config only for 3x3. For 1x1 use only position a and omit text_scales.',
		);
	const url = '/api/devices/' + deviceId;
	const credential = await resolveAccountCredential(ctx, itemIndex);
	const context = { resource: 'mashup', operation: 'create', itemIndex, target: 'device playlist' };
	const layouts = await requestAccountData(
		ctx,
		{ method: 'GET', url, ignoreHttpStatusErrors: true },
		{ ...context, operationLabel: 'checking device layouts', mashupPhase: 'before' },
		(status, data, body) =>
			status === 200 &&
			accepted(body) &&
			accepted(data) &&
			data.id === deviceId &&
			accepted(data.mashup_layouts)
				? data.mashup_layouts
				: undefined,
		credential,
	);
	if (!supportsLayout(layouts, definition))
		throw fail('Check the layout and positions in Device Get. No mashup was sent.');
	const playlist = (phase: 'before' | 'after') =>
		requestAccountData(
			ctx,
			{ method: 'GET', url: url + '/playlist_items', ignoreHttpStatusErrors: true },
			{ ...context, operationLabel: 'checking the device playlist', mashupPhase: phase },
			(status, rows, body) =>
				status === 200 && accepted(body) && isDevicePlaylist(rows, deviceId) && rows.every(accepted)
					? rows
					: undefined,
			credential,
		);
	const before = await playlist('before');
	const single = definition.layout === '1x1';
	const { id, target } = await requestAccountData(
		ctx,
		{ method: 'POST', url: url + '/mashups', body: definition.body, ignoreHttpStatusErrors: true },
		{ ...context, operationLabel: 'adding a playlist item', write: true, mashupPhase: 'write' },
		(status, row, body) => {
			if (
				status !== 200 ||
				!accepted(body) ||
				!accepted(row) ||
				row.device_id !== deviceId ||
				!count(row.id) ||
				!row.id ||
				before.some((r) => r.id === row.id)
			)
				return;
			const target = playlistTarget(row);
			if (!target) return;
			if (single) {
				if (target.key !== 'plugin_setting_id' || target.id !== definition.contents.a) return;
			} else if (target.key !== 'mashup_id' || before.some((r) => r.mashup_id === target.id))
				return;
			return { id: row.id, target };
		},
		credential,
	);
	const mismatch = () =>
		buildTrmnlApiError(
			ctx,
			itemIndex,
			'Could not verify the new item. Check Playlist Item List by Device before sending another request.',
			{ ...context, operationLabel: 'verifying the new item' },
		);
	const after = await playlist('after');
	const row = after.find((r) => r.id === id);
	if (
		!row ||
		typeof row.visible !== 'boolean' ||
		!verifiesInsertion(before, after, id, ['mashup_id', 'visible', 'duration']) ||
		playlistTarget(row)?.key !== target.key ||
		row[target.key] !== target.id
	)
		throw mismatch();
	const result = {
		operation: 'create',
		success: true,
		deviceId,
		playlistItemId: id,
		visible: row.visible,
	};
	if (single) return { ...result, pluginSettingId: target.id };
	const saved = await requestAccountData(
		ctx,
		{ method: 'GET', url: '/api/mashups/' + target.id, ignoreHttpStatusErrors: true },
		{ ...context, operationLabel: 'verifying the new mashup', mashupPhase: 'after' },
		(status, data, body) =>
			status === 200 && accepted(body) && accepted(data)
				? mashupDetails(data, target.id)
				: undefined,
		credential,
	);
	if (!createdLayout(saved, definition, layouts)) throw mismatch();
	return { ...result, mashupId: target.id, version: saved.version };
}
