import type { IDataObject, IExecuteFunctions, IHttpRequestOptions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import {
	type Appearance,
	hasAppearanceState,
	matchesAppearance,
	parseAppearance,
	verifiesAppearance,
} from '../helpers/appearance';
import { bulkIds, isDevicePlaylist, playlistTarget, verifiesInsertion } from '../helpers/playlist';
import { buildTrmnlApiError, requestAccountData, resolveAccountCredential } from '../transport';
import { accepted, nodeForError, requireNumericId, unwrapValidationResult } from '../utils';
import { checkAppearance } from './displayCatalog';

type Edit =
	| {
			operation: 'setAppearance' | 'resetAppearance';
			playlistItemId: number;
			appearance: Appearance;
	  }
	| { operation: 'move'; playlistItemId: number; position: number }
	| { operation: 'setDuration'; playlistItemId: number; duration: number | null }
	| { operation: 'addToDevice'; pluginSettingId: number }
	| { operation: 'duplicate'; playlistItemId: number }
	| { operation: 'removeFromDevice'; playlistItemId: number }
	| { operation: 'reorder'; playlistItemIds: number[] };

function readEdit(ctx: IExecuteFunctions, itemIndex: number, operation: Edit['operation']) {
	const node = ctx.getNode();
	const fail = (message: string) =>
		new NodeOperationError(nodeForError(node), message, { itemIndex });
	if (node.retryOnFail) throw fail('Turn off Retry On Fail before editing the playlist.');
	if (operation === 'duplicate' && node.parameters.confirmDuplicateItem !== true)
		throw fail(
			'Enable Confirm Duplication after checking the device. A copy can be visible even when the source is hidden.',
		);
	if (operation === 'removeFromDevice' && node.parameters.confirmRemoveItem !== true)
		throw fail('Enable Confirm Removal before removing a playlist item.');
	const param = (key: string, fallback = ''): unknown => {
		try {
			return ctx.getNodeParameter(key, itemIndex, fallback);
		} catch {
			throw fail('Could not evaluate the ' + key + ' parameter for this item.');
		}
	};
	const id = (key: string, label: string) => requireNumericId(ctx, itemIndex, label, param(key));
	const deviceId = id('deviceId', 'Device ID');
	function edit(): Edit {
		if (operation === 'addToDevice')
			return { operation, pluginSettingId: id('pluginSettingId', 'Plugin Setting ID') };
		if (operation === 'reorder') {
			const playlistItemIds = unwrapValidationResult(
				bulkIds(param('playlistItemIds')),
				ctx,
				itemIndex,
			);
			return { operation, playlistItemIds };
		}
		const playlistItemId = id('playlistItemId', 'Playlist Item ID');
		if (operation === 'setAppearance' || operation === 'resetAppearance') {
			const reset = operation === 'resetAppearance';
			const appearance = unwrapValidationResult(
				parseAppearance(param(reset ? 'resetFields' : 'appearance'), reset),
				ctx,
				itemIndex,
			);
			return { operation, playlistItemId, appearance };
		}
		if (operation === 'move') {
			const raw = param('position');
			const position = typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? Number(raw) : raw;
			if (typeof position !== 'number' || !Number.isSafeInteger(position) || position < 0)
				throw fail('Use a whole number for Position. The first position is 0.');
			return { operation, playlistItemId, position };
		}
		if (operation === 'setDuration') {
			const mode = param('durationMode', 'seconds');
			if (mode !== 'seconds' && mode !== 'device') throw fail('Select a valid Duration Mode.');
			const duration = mode === 'device' ? null : id('durationSeconds', 'Duration in seconds');
			return { operation, playlistItemId, duration };
		}
		return { operation, playlistItemId };
	}
	return { deviceId, edit: edit(), fail };
}

function editRequest(edit: Edit, listUrl: string): IHttpRequestOptions {
	if (edit.operation === 'reorder')
		return {
			method: 'PUT',
			url: listUrl + '/order',
			body: { playlist_item_ids: edit.playlistItemIds },
		};
	if (edit.operation === 'addToDevice')
		return { method: 'POST', url: listUrl, body: { plugin_setting_id: edit.pluginSettingId } };
	const url = '/api/playlists/items/' + edit.playlistItemId;
	if (edit.operation === 'duplicate') return { method: 'POST', url: url + '/duplicates' };
	if (edit.operation === 'removeFromDevice') return { method: 'DELETE', url };
	if ('appearance' in edit) return { method: 'PATCH', url, body: edit.appearance };
	const body =
		edit.operation === 'move' ? { position: edit.position } : { duration: edit.duration };
	return { method: 'PATCH', url, body };
}

export async function editPlaylist(
	this: IExecuteFunctions,
	itemIndex: number,
	operation: Edit['operation'],
): Promise<IDataObject> {
	const { deviceId, edit, fail } = readEdit(this, itemIndex, operation);
	const url = '/api/devices/' + deviceId + '/playlist_items';
	const credential = await resolveAccountCredential(this, itemIndex);
	const context = {
		itemIndex,
		resource: 'playlistItem',
		operation,
		target: 'device or playlist item',
		operationLabel: 'editing the device playlist',
		write: true,
	};
	const read = async (phase: 'before' | 'after') =>
		requestAccountData(
			this,
			{ method: 'GET', url, ignoreHttpStatusErrors: true },
			{
				...context,
				operationLabel: 'checking the device playlist ' + phase + ' the edit',
				playlistCheck: phase,
				write: false,
			},
			(status, rows, body) =>
				status === 200 && accepted(body) && isDevicePlaylist(rows, deviceId) && rows.every(accepted)
					? rows
					: undefined,
			credential,
		);
	if ('appearance' in edit)
		await checkAppearance(this, context, credential, deviceId, edit.appearance);
	const before = await read('before');
	const ids = before.map((row) => row.id);
	if ('playlistItemId' in edit && !ids.includes(edit.playlistItemId))
		throw fail('The item is absent from this device. Check List by Device and your device access.');
	const source =
		edit.operation === 'duplicate'
			? playlistTarget(before[ids.indexOf(edit.playlistItemId)])
			: undefined;
	if (edit.operation === 'duplicate' && !source)
		throw fail('Select a playlist item with one plugin setting or mashup.');
	if ('appearance' in edit && !hasAppearanceState(before[ids.indexOf(edit.playlistItemId)]))
		throw buildTrmnlApiError(
			this,
			itemIndex,
			'TRMNL returned missing or invalid appearance, visibility or duration data. No edit was sent for this item.',
			context,
		);
	if (edit.operation === 'move' && edit.position >= ids.length)
		throw fail('Position is outside this playlist. Use 0 for the first item.');
	if (edit.operation === 'reorder') {
		const supplied = new Set(edit.playlistItemIds);
		if (ids.length !== supplied.size || !ids.every((id) => supplied.has(id)))
			throw fail('Include every current playlist item ID for this device exactly once.');
	}

	const result = await requestAccountData(
		this,
		{ ...editRequest(edit, url), ignoreHttpStatusErrors: true },
		context,
		(status, value, body) => {
			if (status !== 200 || !accepted(body) || !accepted(value)) return;
			if (edit.operation === 'removeFromDevice' || edit.operation === 'reorder')
				return value.success === true ? { success: true } : undefined;
			if (value.device_id !== deviceId) return;
			const id = value.id;
			if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) return;
			if (edit.operation === 'duplicate') {
				const copy = playlistTarget(value);
				if (
					!source ||
					!copy ||
					source.key !== copy.key ||
					ids.includes(id) ||
					before.some((row) => row[copy.key] === copy.id)
				)
					return;
				return { id, copy };
			}
			if (edit.operation === 'addToDevice')
				return value.plugin_setting_id === edit.pluginSettingId && !ids.includes(id)
					? { id }
					: undefined;
			if (id !== edit.playlistItemId) return;
			if ('appearance' in edit && !matchesAppearance(value, edit.appearance)) return;
			if (edit.operation === 'setDuration' && value.duration !== edit.duration) return;
			return { id };
		},
		credential,
	);
	// row_order is an internal sort key. The array index is the public position.
	const after = await read('after');
	const mismatch = () =>
		buildTrmnlApiError(
			this,
			itemIndex,
			'The device playlist does not confirm the change. Check List by Device before sending another request.',
			context,
		);
	if (edit.operation === 'duplicate') {
		const { id, copy } = result;
		const added = after.find((row) => row.id === id);
		if (
			!added ||
			!copy ||
			typeof id !== 'number' ||
			typeof added.visible !== 'boolean' ||
			!verifiesInsertion(before, after, id, ['mashup_id', 'visible']) ||
			playlistTarget(added)?.key !== copy.key ||
			added[copy.key] !== copy.id
		)
			throw mismatch();
		return {
			success: true,
			operation,
			deviceId,
			sourcePlaylistItemId: edit.playlistItemId,
			playlistItemId: id,
			visible: added.visible,
			...(copy.key === 'mashup_id' ? { mashupId: copy.id } : { pluginSettingId: copy.id }),
		};
	}
	const matchesOrder = (expected: number[]) =>
		after.length === expected.length && after.every((row, i) => row.id === expected[i]);
	const confirmed = () => {
		switch (edit.operation) {
			case 'move':
				ids.splice(ids.indexOf(edit.playlistItemId), 1);
				ids.splice(edit.position, 0, edit.playlistItemId);
				return matchesOrder(ids);
			case 'setAppearance':
			case 'resetAppearance': {
				const index = ids.indexOf(edit.playlistItemId);
				return (
					matchesOrder(ids) && verifiesAppearance(before[index], after[index], edit.appearance)
				);
			}
			case 'setDuration':
				return (
					matchesOrder(ids) && after[ids.indexOf(edit.playlistItemId)].duration === edit.duration
				);
			case 'reorder':
				return matchesOrder(edit.playlistItemIds);
			case 'addToDevice':
				return (
					typeof result.id === 'number' &&
					after.some(
						(row) => row.id === result.id && row.plugin_setting_id === edit.pluginSettingId,
					) &&
					verifiesInsertion(before, after, result.id)
				);
			case 'removeFromDevice':
				return matchesOrder(ids.filter((id) => id !== edit.playlistItemId));
		}
	};
	if (!confirmed()) throw mismatch();
	return {
		success: true,
		deviceId,
		...edit,
		...(edit.operation === 'addToDevice' ? { playlistItemId: result.id } : {}),
	};
}
