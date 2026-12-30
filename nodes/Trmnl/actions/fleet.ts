import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';

import { NodeOperationError } from 'n8n-workflow';

import {
	alertChanges,
	fleet,
	fleetDevices,
	fleetMember,
	inheritedSettings,
	matchesFleetChange,
} from '../helpers/fleet';
import { requestAccountData } from '../transport';
import { accepted, nodeForError, requireNumericId } from '../utils';

import { appTarget } from './app';

const base = '/api/apps/fleet/';

export async function readFleet(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: 'getFleet' | 'listFleetDevices',
): Promise<IDataObject[]> {
	const id = appTarget(ctx, itemIndex, 'appInstallationId');
	const devices = operation === 'listFleetDevices';
	const include = ctx.getNode().parameters.includeFleetEmail === true;
	return requestAccountData(
		ctx,
		{
			method: 'GET',
			url: base + id + (devices ? '/devices' : ''),
			ignoreHttpStatusErrors: true,
		},
		{
			resource: 'app',
			operation,
			itemIndex,
			target: 'fleet installation',
			operationLabel: devices ? 'listing fleet devices' : 'reading a fleet',
		},
		(status, data, body) => {
			if (status !== 200 || !accepted(body)) return;
			if (devices) return fleetDevices(data);
			const value = fleet(data, id, include);
			return value ? [value] : undefined;
		},
	);
}

function fleetWrite(ctx: IExecuteFunctions, itemIndex: number) {
	const node = ctx.getNode();
	const fail = (message: string) =>
		new NodeOperationError(nodeForError(node), message, { itemIndex });
	if (node.retryOnFail) throw fail('Turn off Retry On Fail before changing a fleet.');
	return { node, fail };
}

function fleetDeviceId(ctx: IExecuteFunctions, itemIndex: number) {
	let value: unknown;
	try {
		value = ctx.getNodeParameter('fleetDeviceId', itemIndex, '');
	} catch {
		throw new NodeOperationError(
			nodeForError(ctx.getNode()),
			'Could not evaluate the fleet Device ID.',
			{ itemIndex },
		);
	}
	return requireNumericId(ctx, itemIndex, 'Device ID', value);
}

export async function updateFleet(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: 'updateFleetSettings' | 'updateFleetAlerts',
): Promise<IDataObject> {
	const { node, fail } = fleetWrite(ctx, itemIndex);
	const id = appTarget(ctx, itemIndex, 'appInstallationId');
	const settings = operation === 'updateFleetSettings';
	const read = (name: string, fallback: IDataObject | string) => {
		try {
			return ctx.getNodeParameter(name, itemIndex, fallback);
		} catch {
			throw fail('Could not evaluate the selected fleet settings.');
		}
	};
	let patch: IDataObject | undefined;
	if (settings) {
		const playlistOnly = node.parameters.fleetPlaylistOnly;
		if (playlistOnly === true) patch = { inherited_settings: [] };
		else if (playlistOnly === false || playlistOnly === undefined)
			patch = inheritedSettings(read('fleetInheritedSettings', ''));
		if (!patch) throw fail('Select inherited settings or enable Playlist Only.');
	} else {
		const { fleetAlertRecipient: recipient = 'keep' } = node.parameters;
		patch = alertChanges(
			read('fleetAlertChanges', {}),
			recipient,
			recipient === 'custom' ? read('fleetAlertEmail', '') : undefined,
		);
		if (!patch) throw fail('Select valid alert changes or a recipient.');
	}
	return requestAccountData(
		ctx,
		{
			method: 'PATCH',
			url: base + id + (settings ? '/settings' : '/alerts'),
			body: patch,
			ignoreHttpStatusErrors: true,
		},
		{
			resource: 'app',
			operation,
			target: 'fleet installation',
			itemIndex,
			write: true,
			operationLabel: settings ? 'updating fleet settings' : 'updating fleet alerts',
		},
		(status, data, body) =>
			status === 200 && accepted(body) && matchesFleetChange(data, id, patch)
				? { success: true, operation, id }
				: undefined,
	);
}

export async function changeFleetMembership(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: 'addFleetDevice' | 'removeFleetDevice',
): Promise<IDataObject> {
	const { node, fail } = fleetWrite(ctx, itemIndex);
	const add = operation === 'addFleetDevice';
	if (!add && node.parameters.confirmFleetRemoval !== true)
		throw fail('Enable Confirm Removal before removing a device from a fleet.');
	const id = appTarget(ctx, itemIndex, 'appInstallationId');
	const deviceId = fleetDeviceId(ctx, itemIndex);
	const url = base + id + '/devices';
	const context = { resource: 'app', operation, itemIndex, target: 'fleet device', write: true };
	if (add)
		return requestAccountData(
			ctx,
			{ method: 'POST', url, body: { device_id: deviceId }, ignoreHttpStatusErrors: true },
			{ ...context, operationLabel: 'adding a device to a fleet' },
			(status, data, body) => {
				if (status !== 200 || !accepted(body)) return;
				const result = fleetMember(data);
				return result?.device_id === deviceId && result.role === 'mirror' ? result : undefined;
			},
		);
	return requestAccountData(
		ctx,
		{ method: 'DELETE', url: url + '/' + deviceId, ignoreHttpStatusErrors: true },
		{ ...context, operationLabel: 'removing a device from a fleet' },
		(status, _data, body) =>
			status === 204 && (body == null || body === '')
				? { success: true, operation, id, device_id: deviceId }
				: undefined,
	);
}

export async function changeFleetMaster(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: 'setFleetMaster' | 'removeFleetMaster',
): Promise<IDataObject> {
	const { node, fail } = fleetWrite(ctx, itemIndex);
	const set = operation === 'setFleetMaster';
	if (set && node.parameters.confirmSetFleetMaster !== true)
		throw fail('Enable Confirm Master Change before selecting a fleet master.');
	if (!set && node.parameters.confirmRemoveFleetMaster !== true)
		throw fail('Enable Confirm Master Removal before removing the current master.');
	const id = appTarget(ctx, itemIndex, 'appInstallationId');
	const url = base + id + '/master';
	const context = { resource: 'app', operation, itemIndex, target: 'fleet master', write: true };
	if (!set)
		return requestAccountData(
			ctx,
			{ method: 'DELETE', url, ignoreHttpStatusErrors: true },
			{ ...context, operationLabel: 'removing the fleet master' },
			(status, _data, body) =>
				status === 204 && (body == null || body === '')
					? { success: true, operation, id }
					: undefined,
		);
	const deviceId = fleetDeviceId(ctx, itemIndex);
	return requestAccountData(
		ctx,
		{ method: 'PUT', url, body: { device_id: deviceId }, ignoreHttpStatusErrors: true },
		{ ...context, operationLabel: 'setting the fleet master' },
		(status, data, body) => {
			if (status !== 200 || !accepted(body)) return;
			const result = fleet(data, id, false);
			return result?.master?.device_id === deviceId ? result : undefined;
		},
	);
}
