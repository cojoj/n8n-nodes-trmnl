import type { IDataObject } from 'n8n-workflow';

import { accepted, isObject } from '../utils';

const operations = [
	'identify',
	'rename',
	'setAutoAdvance',
	'setFirmwareUpdates',
	'setOrientation',
	'setRefreshInterval',
	'setSleepScreen',
	'updateNotifications',
] as const;
export type DeviceOperation = (typeof operations)[number];

export function isManagedDeviceOperation(operation: string): operation is DeviceOperation {
	return operations.some((value) => value === operation);
}

export function notificationSettings(value: unknown): IDataObject | undefined {
	if (!isObject(value) || !Object.keys(value).length) return;
	const settings: IDataObject = {};
	for (const [key, enabled] of Object.entries(value)) {
		if (typeof enabled !== 'boolean') return;
		if (key === 'lowBattery') settings.low_battery_notification_enabled = enabled;
		else if (key === 'offline') settings.offline_notification_enabled = enabled;
		else return;
	}
	return settings;
}

export function deviceInteger(raw: unknown) {
	const number = typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? Number(raw) : raw;
	return integer(number) ? number : undefined;
}

function integer(value: unknown): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value);
}

function validSleepSchedule(device: IDataObject) {
	const minute = (value: unknown) => integer(value) && value >= 0 && value < 1440;
	return (
		typeof device.sleep_mode_enabled === 'boolean' &&
		minute(device.sleep_start_time) &&
		minute(device.sleep_end_time)
	);
}

// A valid capability can rule out a request (false). Missing or malformed
// metadata (undefined) is a bad API response, not a device restriction.
export function supportsDeviceRequest(
	management: unknown,
	settings?: IDataObject,
): boolean | undefined {
	if (!accepted(management)) return;
	if (!settings) {
		const actions = management.actions;
		if (!accepted(actions) || typeof actions.identify !== 'boolean') return;
		return actions.identify;
	}
	const fields: unknown = management.writable_fields;
	if (!Array.isArray(fields) || !fields.every((key) => typeof key === 'string' && key.trim()))
		return;
	// Fixed devices can return null orientations without listing orientation as writable.
	if (!Object.keys(settings).every((key) => fields.includes(key))) return false;
	const { refresh_interval: interval, orientation } = settings;
	if (integer(interval)) {
		const limits = management.refresh_interval;
		if (
			!accepted(limits) ||
			!integer(limits.minimum) ||
			!integer(limits.maximum) ||
			limits.minimum < 1 ||
			limits.minimum > limits.maximum
		)
			return;
		return interval >= limits.minimum && interval <= limits.maximum;
	}
	if (integer(orientation)) {
		const options: unknown = management.orientations;
		if (!Array.isArray(options) || !options.every(integer)) return;
		return options.includes(orientation);
	}
	return true;
}

export function matchesSettings(device: IDataObject, settings: IDataObject) {
	return Object.entries(settings).every(([key, value]) => device[key] === value);
}

// Verification also checks related fields that must remain unchanged.
// Keep these fields out of both the PATCH request and the operation result.
export function expectedDeviceSettings(
	operation: DeviceOperation,
	before: IDataObject,
	patch: IDataObject,
): { settings: IDataObject } | { message: string; operationLabel: string } {
	const settings = { ...patch };
	if (operation === 'setFirmwareUpdates') {
		const { ota_enabled, firmware_channel, pinned_firmware_version } = before;
		if (
			typeof ota_enabled !== 'boolean' ||
			typeof firmware_channel !== 'string' ||
			!firmware_channel.trim() ||
			(pinned_firmware_version !== null && typeof pinned_firmware_version !== 'string')
		)
			return {
				message: 'TRMNL returned incomplete firmware settings.',
				operationLabel: 'checking the firmware settings',
			};
		Object.assign(settings, { firmware_channel, pinned_firmware_version });
	}
	if (operation === 'setAutoAdvance' || operation === 'setSleepScreen') {
		const advance = operation === 'setAutoAdvance';
		const key = advance ? 'auto_advance' : 'sleep_screen_enabled';
		if (typeof before[key] !== 'boolean' || (!advance && !validSleepSchedule(before)))
			return {
				message: 'TRMNL returned incomplete screen settings.',
				operationLabel: 'checking device screen settings',
			};
		if (!advance) {
			const { sleep_mode_enabled, sleep_start_time, sleep_end_time } = before;
			Object.assign(settings, { sleep_mode_enabled, sleep_start_time, sleep_end_time });
		}
	}
	if (operation === 'updateNotifications') {
		for (const key of ['offline_notification_enabled', 'low_battery_notification_enabled']) {
			if (key in patch) continue;
			if (typeof before[key] !== 'boolean')
				return {
					message: 'TRMNL did not return the other notification setting.',
					operationLabel: 'checking device notifications',
				};
			settings[key] = before[key];
		}
	}
	return { settings };
}
