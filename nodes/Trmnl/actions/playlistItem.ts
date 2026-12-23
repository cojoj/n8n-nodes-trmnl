import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import {
	bulkIds,
	copySchedule,
	isDevicePlaylist,
	isSchedule,
	matchesSchedule,
	parseScheduleJson,
	replacementSchedule,
} from '../helpers/playlist';
import { buildTrmnlApiError, trmnlAccountApiRequest } from '../transport';
import { getNumericId, isObject, normalizeResponse, unwrapValidationResult } from '../utils';

function getPlaylistItemId(executeFunctions: IExecuteFunctions, itemIndex: number): number {
	const value = String(executeFunctions.getNodeParameter('playlistItemId', itemIndex)).trim();
	const numericValue = Number(value);

	if (!/^\d+$/.test(value) || !Number.isSafeInteger(numericValue) || numericValue <= 0) {
		throw new NodeOperationError(
			executeFunctions.getNode(),
			'Playlist Item ID must be a positive integer.',
			{ itemIndex },
		);
	}

	return numericValue;
}

export async function listPlaylistItems(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject[]> {
	const response = await trmnlAccountApiRequest.call(
		this,
		{
			method: 'GET',
			url: '/api/playlists/items',
		},
		{
			itemIndex,
			operation: 'list',
			operationLabel: 'listing Playlist Items',
			resource: 'playlistItem',
			target: 'Playlist Item list',
		},
	);
	const normalizedResponse = normalizeResponse(response);

	if (!Array.isArray(normalizedResponse.data)) {
		return [normalizedResponse];
	}

	return normalizedResponse.data.map((playlistItem) => normalizeResponse(playlistItem));
}

export async function setPlaylistItemVisibility(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const playlistItemId = getPlaylistItemId(this, itemIndex);
	const visible = this.getNodeParameter('visible', itemIndex);

	if (typeof visible !== 'boolean') {
		throw new NodeOperationError(this.getNode(), 'Visible must resolve to a boolean.', {
			itemIndex,
		});
	}

	const response = await trmnlAccountApiRequest.call(
		this,
		{
			method: 'PATCH',
			url: `/api/playlists/items/${playlistItemId}`,
			headers: {
				'Content-Type': 'application/json',
			},
			body: { visible },
		},
		{
			itemIndex,
			operation: 'setVisibility',
			operationLabel: 'setting Playlist Item visibility',
			resource: 'playlistItem',
			target: 'Playlist Item',
			write: true,
		},
	);

	return {
		operation: 'setVisibility',
		success: true,
		playlistItemId,
		visible,
		response: normalizeResponse(response),
	};
}

export async function listPlaylistItemsByDevice(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject[]> {
	const deviceId = getNumericId(this, itemIndex, 'deviceId');
	const response = await trmnlAccountApiRequest.call(
		this,
		{ method: 'GET', url: `/api/devices/${deviceId}/playlist_items` },
		{
			itemIndex,
			operation: 'listByDevice',
			operationLabel: 'listing playlist items by device',
			resource: 'playlistItem',
			target: 'Device',
		},
		(value) => isObject(value) && isDevicePlaylist(value.data, deviceId),
	);
	return (response as { data: IDataObject[] }).data;
}

export async function getPlaylistItemSchedule(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const id = getNumericId(this, itemIndex, 'playlistItemId');
	const response = await trmnlAccountApiRequest.call(
		this,
		{ method: 'GET', url: `/api/playlists/items/${id}/schedule` },
		{
			itemIndex,
			operation: 'getSchedule',
			operationLabel: 'getting the playlist item schedule',
			resource: 'playlistItem',
			target: 'Playlist Item',
		},
		(value) => isObject(value) && isSchedule(value.data),
	);
	return normalizeResponse(response);
}

function readScheduleInput(ctx: IExecuteFunctions, itemIndex: number): IDataObject {
	const mode = ctx.getNodeParameter('scheduleMode', itemIndex, 'fields');
	if (mode === 'copy') {
		return unwrapValidationResult(
			copySchedule(ctx.getInputData()[itemIndex]?.json.data),
			ctx,
			itemIndex,
		);
	}
	if (mode === 'json') {
		return unwrapValidationResult(
			parseScheduleJson(ctx.getNodeParameter('scheduleJson', itemIndex, '')),
			ctx,
			itemIndex,
		);
	}
	if (mode !== 'fields' && mode !== 'datesOnly')
		throw new NodeOperationError(ctx.getNode(), 'Select a supported schedule source.', {
			itemIndex,
		});
	let windows: unknown[] = [];
	if (mode === 'fields') {
		const weekly: unknown = ctx.getNodeParameter('weeklyWindows', itemIndex, {});
		if (
			!isObject(weekly) ||
			Object.keys(weekly).some((key) => key !== 'windows') ||
			!Array.isArray(weekly.windows) ||
			weekly.windows.length === 0
		) {
			throw new NodeOperationError(
				ctx.getNode(),
				'Add a weekly window, select Dates Only, or use JSON for dynamic windows. Use Clear Schedule to remove all restrictions.',
				{ itemIndex },
			);
		}
		windows = weekly.windows;
	}
	const start = ctx.getNodeParameter('startOn', itemIndex, '');
	const end = ctx.getNodeParameter('endOn', itemIndex, '');
	const yearly = ctx.getNodeParameter('repeatsYearly', itemIndex, false);
	const priority = ctx.getNodeParameter('schedulePriority', itemIndex, 'keep');
	if (
		typeof start !== 'string' ||
		typeof end !== 'string' ||
		typeof yearly !== 'boolean' ||
		(priority !== 'keep' && priority !== 'important' && priority !== 'normal')
	) {
		throw new NodeOperationError(ctx.getNode(), 'Check the weekly windows, dates and priority.', {
			itemIndex,
		});
	}
	return {
		week_schedules: windows.map((w) =>
			isObject(w) ? { week_days: w.weekDays, start_time: w.startTime, end_time: w.endTime } : null,
		),
		date_range:
			start || end || yearly
				? { start_on: start || null, end_on: end || null, repeats_yearly: yearly }
				: null,
		...(priority === 'keep' ? {} : { important: priority === 'important' }),
	};
}

export async function writePlaylistItemSchedule(
	this: IExecuteFunctions,
	itemIndex: number,
	operation: 'replaceSchedule' | 'clearSchedule',
): Promise<IDataObject> {
	const playlistItemId = getNumericId(this, itemIndex, 'playlistItemId');
	const clear = operation === 'clearSchedule';
	const body = clear
		? { week_schedules: [], date_range: null, important: false }
		: unwrapValidationResult(
				replacementSchedule(readScheduleInput(this, itemIndex)),
				this,
				itemIndex,
			);
	const response = await trmnlAccountApiRequest.call(
		this,
		{
			method: 'PUT',
			url: `/api/playlists/items/${playlistItemId}/schedule`,
			headers: { 'Content-Type': 'application/json' },
			body,
			disableFollowRedirect: true,
		},
		{
			itemIndex,
			operation,
			operationLabel: clear
				? 'clearing the playlist item schedule'
				: 'replacing the playlist item schedule',
			resource: 'playlistItem',
			target: 'Playlist Item',
			write: true,
		},
		(value) => isObject(value) && matchesSchedule(value.data, body),
	);
	return { operation, success: true, playlistItemId, response: normalizeResponse(response) };
}

export async function setPlaylistVisibilityInBulk(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const deviceId = getNumericId(this, itemIndex, 'deviceId');
	const ids = unwrapValidationResult(
		bulkIds(this.getNodeParameter('playlistItemIds', itemIndex, [])),
		this,
		itemIndex,
	);
	const visible = this.getNodeParameter('visible', itemIndex);
	if (typeof visible !== 'boolean')
		throw new NodeOperationError(this.getNode(), 'Visible must resolve to a boolean.', {
			itemIndex,
		});
	const operation = 'setVisibilityInBulk';
	const context = {
		itemIndex,
		operation,
		operationLabel: 'setting playlist visibility in bulk',
		resource: 'playlistItem',
		target: 'Device',
		write: true,
	};
	const response = await trmnlAccountApiRequest.call(
		this,
		{
			method: 'POST',
			url: `/api/devices/${deviceId}/playlist_items/bulk`,
			headers: { 'Content-Type': 'application/json' },
			disableFollowRedirect: true,
			body: { action_type: visible ? 'show' : 'hide', playlist_item_ids: ids },
		},
		context,
	);
	if (
		!isObject(response) ||
		!Array.isArray(response.data) ||
		response.data.length !== ids.length ||
		!response.data.every(
			(row, i) =>
				isObject(row) && row.id === ids[i] && row.device_id === deviceId && row.visible === visible,
		)
	) {
		throw buildTrmnlApiError(
			this,
			itemIndex,
			'TRMNL did not confirm every visibility change. Check the device playlist before retrying.',
			context,
		);
	}
	return { operation, success: true, deviceId, playlistItemIds: ids, visible, response };
}
