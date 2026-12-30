import type { IDataObject } from 'n8n-workflow';
import { count, isObject } from '../utils';
import { nonEmpty } from './discovery';
import { zoneName } from './bookingChanges';

export function feedUrl(value: unknown): value is string {
	if (!nonEmpty(value) || !/^(https?|webcal):\/\/[^/]/i.test(value) || /[\s\\#]/.test(value))
		return false;
	try {
		const url = new URL(value.replace(/^webcal:/i, 'https:'));
		return Boolean(url.hostname) && !url.username && !url.password;
	} catch {
		return false;
	}
}

export function calendarChanges(changes: unknown, ical: boolean): IDataObject | undefined {
	if (!isObject(changes)) return;
	const patch: IDataObject = {};
	for (const [k, v] of Object.entries(changes)) {
		if (k === 'showQr' || k === 'showLogo') {
			if (typeof v !== 'boolean') return;
			patch[k === 'showQr' ? 'show_booking_qr' : 'show_company_logo'] = v;
		} else if (k === 'name' && nonEmpty(v)) {
			patch[ical ? 'name' : 'override_name'] = v.trim();
		} else if (!ical) {
			if (k !== 'useProviderName' || v !== true || 'name' in changes) return;
			patch.override_name = null;
		} else if (k === 'feedUrl' && feedUrl(v)) patch.ics_url = v;
		else if (k === 'capacity' && count(v)) patch.capacity = v;
		else if (k === 'clearCapacity' && v === true && !('capacity' in changes)) patch.capacity = null;
		else if (k === 'timeZone' && zoneName(v)) patch.timezone = v.trim();
		else if (k === 'useInstallationZone' && v === true && !('timeZone' in changes))
			patch.timezone = null;
		else return;
	}
	return Object.keys(patch).length ? patch : undefined;
}

export function matchesCalendarChanges(data: IDataObject, patch: IDataObject) {
	return Object.entries(patch).every(([key, v]) => {
		// TRMNL returns effective values for names and time zones.
		if (key === 'override_name') return v === null || data.name === v;
		if (key === 'timezone' && v === null) return true;
		return data[key] === v;
	});
}
