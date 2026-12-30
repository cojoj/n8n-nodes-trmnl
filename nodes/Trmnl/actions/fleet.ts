import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';

import { NodeOperationError } from 'n8n-workflow';

import {
	alertChanges,
	fleet,
	fleetDevices,
	inheritedSettings,
	matchesFleetChange,
} from '../helpers/fleet';
import { requestAccountData } from '../transport';
import { accepted, nodeForError } from '../utils';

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

export async function updateFleet(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: 'updateFleetSettings' | 'updateFleetAlerts',
): Promise<IDataObject> {
	const node = ctx.getNode();
	const fail = (message: string) =>
		new NodeOperationError(nodeForError(node), message, { itemIndex });
	if (node.retryOnFail) throw fail('Turn off Retry On Fail before changing a fleet.');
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
