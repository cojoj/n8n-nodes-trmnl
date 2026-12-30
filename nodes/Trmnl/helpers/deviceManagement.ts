import type { IDataObject } from 'n8n-workflow';

import { accepted, isObject } from '../utils';

export type DeviceOperation =
	| 'setRefreshInterval'
	| 'updateNotifications'
	| 'rename'
	| 'setOrientation'
	| 'identify'
	| 'setAutoAdvance'
	| 'setFirmwareUpdates'
	| 'setSleepScreen';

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

export function validSleepSchedule(device: IDataObject) {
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
