import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';

import { NodeOperationError } from 'n8n-workflow';

import { isTimestamp } from '../helpers/diagnostics';
import { nonEmpty } from '../helpers/discovery';
import {
	alertChanges,
	fleet,
	fleetDevices,
	inheritedSettings,
	matchesFleetChange,
} from '../helpers/fleet';
import { requestAccountData } from '../transport';
import { accepted, nodeForError } from '../utils';

type Operation = 'list' | 'listInstallations';
const installationId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function installation(row: unknown) {
	if (!accepted(row)) return;
	const { id, app_key, name, summary, created_at } = row;
	if (
		!nonEmpty(id) ||
		!installationId.test(id) ||
		!nonEmpty(app_key) ||
		!nonEmpty(name) ||
		!isTimestamp(created_at) ||
		(summary !== null && typeof summary !== 'string')
	)
		return;
	return { id, app_key, name, summary, created_at };
}

function appRows(data: unknown, installations: boolean) {
	if (!Array.isArray(data)) return;
	const items: IDataObject[] = [];
	const seen = new Set<string>();
	for (const row of data) {
		if (installations) {
			const entry = installation(row);
			if (!entry || seen.has(entry.id.toLowerCase())) return;
			seen.add(entry.id.toLowerCase());
			items.push(entry);
		} else {
			if (!accepted(row) || !nonEmpty(row.app_key) || !nonEmpty(row.name)) return;
			const { app_key, name, installed, tagline } = row;
			if (seen.has(app_key) || typeof installed !== 'boolean' || typeof tagline !== 'string')
				return;
			seen.add(app_key);
			items.push({ app_key, name, tagline, installed });
		}
	}
	return items;
}

export async function listApps(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: Operation,
): Promise<IDataObject[]> {
	const installations = operation === 'listInstallations';
	return requestAccountData(
		ctx,
		{
			method: 'GET',
			url: installations ? '/api/apps/installations' : '/api/apps',
			ignoreHttpStatusErrors: true,
		},
		{
			resource: 'app',
			operation,
			itemIndex,
			target: 'app',
			operationLabel: installations ? 'listing app installations' : 'listing available apps',
		},
		(status, data, body) =>
			status === 200 && accepted(body) ? appRows(data, installations) : undefined,
	);
}

function appTarget(
	ctx: IExecuteFunctions,
	itemIndex: number,
	field: 'appKey' | 'appInstallationId',
): string {
	const fail = (message: string) =>
		new NodeOperationError(nodeForError(ctx.getNode()), message, { itemIndex });
	let value: unknown;
	try {
		value = ctx.getNodeParameter(field, itemIndex, '');
	} catch {
		throw fail('Could not evaluate the app parameter for this item.');
	}
	const target = typeof value === 'string' ? value.trim() : '';
	if (field === 'appKey') {
		if (!/^[a-z0-9][a-z0-9_-]*$/.test(target)) throw fail('Supply an App Key from List.');
		return target;
	}
	if (!installationId.test(target))
		throw fail('Supply the installation UUID from List Installations.');
	return target.toLowerCase();
}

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
			url: '/api/apps/fleet/' + id + (devices ? '/devices' : ''),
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

export async function changeAppInstallation(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: 'install' | 'uninstall',
): Promise<IDataObject> {
	const node = ctx.getNode();
	const fail = (message: string) =>
		new NodeOperationError(nodeForError(node), message, { itemIndex });
	if (node.retryOnFail) throw fail('Turn off Retry On Fail before changing app installations.');
	if (operation === 'uninstall' && node.parameters.confirmUninstallApp !== true)
		throw fail('Enable Confirm Uninstall to permanently remove the installation and its data.');

	const target = appTarget(
		ctx,
		itemIndex,
		operation === 'install' ? 'appKey' : 'appInstallationId',
	);
	const context = {
		resource: 'app',
		target: 'app installation',
		operation,
		itemIndex,
		write: true,
	};
	const url = '/api/apps/installations';
	if (operation === 'install') {
		return requestAccountData(
			ctx,
			{ method: 'POST', url, body: { app_key: target }, ignoreHttpStatusErrors: true },
			{ ...context, operationLabel: 'installing an app' },
			(status, data, body) => {
				const entry = installation(data);
				return status === 200 && accepted(body) && entry?.app_key === target ? entry : undefined;
			},
		);
	}
	const id = target;
	return requestAccountData(
		ctx,
		{ method: 'DELETE', url: url + '/' + id, ignoreHttpStatusErrors: true },
		{ ...context, operationLabel: 'uninstalling an app' },
		(status, _data, body) =>
			status === 204 && (body == null || body === '')
				? { success: true, operation, id }
				: undefined,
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
			url: '/api/apps/fleet/' + id + (settings ? '/settings' : '/alerts'),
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
