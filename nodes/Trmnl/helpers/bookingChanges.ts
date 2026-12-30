import type { IDataObject } from 'n8n-workflow';
import { isObject } from '../utils';
import { bookingSettings } from './roomBooking';

const flags = new Map([
	['dailyRotation', 'daily_public_booking_url_rotation'],
	['darkMode', 'dark_mode'],
	['publicBookings', 'public_bookings'],
	['showLogo', 'show_company_logo'],
	['showNext', 'show_next_meeting'],
	['walkUp', 'walk_up_calendar'],
]);

export function zoneName(name: unknown): name is string {
	if (typeof name !== 'string' || !/^[A-Za-z][A-Za-z0-9_+/-]*$/.test(name.trim())) return false;
	try {
		new Intl.DateTimeFormat('en', { timeZone: name.trim() });
	} catch {
		return false;
	}
	return true;
}

export function bookingChanges(
	changes: unknown,
	zone: unknown,
	name: unknown,
): IDataObject | undefined {
	if (!isObject(changes)) return;
	const patch: IDataObject = {};
	for (const [key, value] of Object.entries(changes)) {
		if (key === 'timeFormat') {
			if (value !== 'auto' && value !== '24_hour' && value !== '12_hour') return;
			patch.time_format = value === 'auto' ? null : value;
		} else if (key === 'windowDays') {
			if (typeof value !== 'number' || ![1, 2, 7, 30].includes(value)) return;
			patch.walk_up_booking_window_days = value;
		} else {
			const field = flags.get(key);
			if (!field || typeof value !== 'boolean') return;
			patch[field] = value;
		}
	}
	if (zone === 'owner') patch.timezone = null;
	else if (zone === 'custom') {
		if (!zoneName(name)) return;
		patch.timezone = name.trim();
	} else if (zone !== 'keep') return;
	return Object.keys(patch).length ? patch : undefined;
}

export function matchesBookingChanges(data: unknown, patch: IDataObject) {
	const settings: IDataObject | undefined = bookingSettings(data);
	return settings !== undefined && Object.entries(patch).every(([key, v]) => settings[key] === v);
}
