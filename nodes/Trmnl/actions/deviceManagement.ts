import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import {
	type DeviceOperation,
	deviceInteger,
	matchesSettings,
	notificationSettings,
	supportsDeviceRequest,
	expectedDeviceSettings,
} from '../helpers/deviceManagement';
import { buildTrmnlApiError, requestAccountData, resolveAccountCredential } from '../transport';
import { accepted, requireNumericId } from '../utils';

function readRequest(ctx: IExecuteFunctions, itemIndex: number, operation: DeviceOperation) {
	const node = ctx.getNode();
	const fail = (message: string) => new NodeOperationError(node, message, { itemIndex });
	if (node.retryOnFail) throw fail('Turn off Retry On Fail before managing a device.');
	const param = (key: string): unknown => {
		try {
			return ctx.getNodeParameter(key, itemIndex, '');
		} catch {
			throw fail('Could not evaluate the ' + key + ' parameter for this item.');
		}
	};
	const deviceId = requireNumericId(ctx, itemIndex, 'Device ID', param('deviceId'));
	function settings(): IDataObject | undefined {
		switch (operation) {
			case 'setFirmwareUpdates': {
				const enabled = node.parameters.firmwareUpdatesEnabled;
				if (typeof enabled !== 'boolean' || node.parameters.confirmFirmwareUpdates !== true)
					throw fail('Choose a fixed firmware update setting and confirm the change.');
				return { ota_enabled: enabled };
			}
			case 'setAutoAdvance':
			case 'setSleepScreen': {
				const advance = operation === 'setAutoAdvance';
				const value = param(advance ? 'autoAdvance' : 'sleepScreenEnabled');
				if (typeof value !== 'boolean')
					throw fail('Use a boolean for the selected screen setting.');
				return advance ? { auto_advance: value } : { sleep_screen_enabled: value };
			}
			case 'setRefreshInterval': {
				const interval = deviceInteger(param('refreshInterval'));
				if (interval === undefined || interval < 300 || interval > 86400)
					throw fail('Set Refresh Interval to a whole number of seconds from 300 to 86400.');
				return { refresh_interval: interval };
			}
			case 'updateNotifications': {
				const selected = notificationSettings(param('notifications'));
				if (!selected)
					throw fail('Select at least one notification and use a boolean for each selection.');
				return selected;
			}
			case 'rename': {
				const name = param('deviceName');
				if (typeof name !== 'string' || !name.trim()) throw fail('Supply a nonempty Device Name.');
				return { name: name.trim() };
			}
			case 'setOrientation': {
				const orientation = deviceInteger(param('orientation'));
				if (orientation !== 0 && orientation !== 1) throw fail('Select orientation 0 or 1.');
				return { orientation };
			}
			case 'identify':
				if (node.parameters.confirmIdentify !== true)
					throw fail('Enable Confirm Identification to show the friendly ID on the device.');
				return;
		}
	}
	return { deviceId, patch: settings(), fail };
}

export async function manageDevice(
	this: IExecuteFunctions,
	itemIndex: number,
	operation: DeviceOperation,
): Promise<IDataObject> {
	const { deviceId, patch, fail } = readRequest(this, itemIndex, operation);
	const url = '/api/devices/' + deviceId;
	const credential = await resolveAccountCredential(this, itemIndex);
	const context = { resource: 'device', operation, target: 'device', itemIndex };
	const read = async (devicePhase: 'before' | 'after') =>
		requestAccountData(
			this,
			{ method: 'GET', url, ignoreHttpStatusErrors: true },
			{
				...context,
				devicePhase,
				operationLabel:
					devicePhase === 'before' ? 'checking device capabilities' : 'verifying device settings',
			},
			(status, data, body) =>
				status === 200 && accepted(body) && accepted(data) && data.id === deviceId
					? data
					: undefined,
			credential,
		);
	const before = await read('before');
	const supported = supportsDeviceRequest(before.management, patch);
	if (supported === undefined)
		throw buildTrmnlApiError(
			this,
			itemIndex,
			'TRMNL returned an invalid response while checking device capabilities. No device write was sent for this item.',
			{ ...context, operationLabel: 'checking device capabilities' },
		);
	if (!supported)
		throw fail(
			patch
				? 'This device does not advertise the selected settings or values. Check management in Device Get. No write was sent.'
				: 'This device does not advertise Identify. Check Device Get. No request was sent to identify it.',
		);
	const write = { ...context, write: true, devicePhase: 'write' as const };
	if (!patch) {
		await requestAccountData(
			this,
			{ method: 'POST', url: url + '/identification', ignoreHttpStatusErrors: true },
			{ ...write, operationLabel: 'requesting device identification' },
			(status, data, body) =>
				status === 202 && accepted(body) && accepted(data) && data.success === true
					? true
					: undefined,
			credential,
		);
		return { deviceId, operation, queued: true };
	}
	const verification = expectedDeviceSettings(operation, before, patch);
	if ('message' in verification)
		throw buildTrmnlApiError(
			this,
			itemIndex,
			verification.message + ' No device write was sent for this item.',
			{ ...context, operationLabel: verification.operationLabel },
		);
	await requestAccountData(
		this,
		{ method: 'PATCH', url, body: patch, ignoreHttpStatusErrors: true },
		{ ...write, operationLabel: 'updating device settings' },
		(status, data, body) =>
			status === 200 &&
			accepted(body) &&
			accepted(data) &&
			data.id === deviceId &&
			matchesSettings(data, patch)
				? true
				: undefined,
		credential,
	);
	const after = await read('after');
	if (!matchesSettings(after, verification.settings))
		throw buildTrmnlApiError(
			this,
			itemIndex,
			'Device Get did not confirm the requested settings. Check the device before another write. Leave Retry On Fail off.',
			{ ...context, operationLabel: 'verifying device settings' },
		);
	return { success: true, operation, deviceId, settings: patch };
}
