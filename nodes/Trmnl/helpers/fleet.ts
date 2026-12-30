import type { IDataObject } from 'n8n-workflow';

import { accepted, isObject } from '../utils';
import { isTimestamp } from './diagnostics';
import { nonEmpty } from './discovery';

function count(n: unknown): n is number {
	return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
}

export function fleetMember(row: unknown) {
	if (!accepted(row)) return;
	const { device_id, name, role, check_in_state, expected_check_in_at, last_pushed_at, in_sync } =
		row;
	if (
		!count(device_id) ||
		device_id === 0 ||
		(name !== null && typeof name !== 'string') ||
		(role !== 'master' && role !== 'mirror') ||
		(check_in_state !== null &&
			(typeof check_in_state !== 'string' ||
				!['overdue', 'on_time', 'asleep', 'never_seen'].includes(check_in_state))) ||
		(expected_check_in_at !== null && !isTimestamp(expected_check_in_at)) ||
		(last_pushed_at !== null && !isTimestamp(last_pushed_at)) ||
		typeof in_sync !== 'boolean'
	)
		return;
	return { device_id, name, role, check_in_state, expected_check_in_at, last_pushed_at, in_sync };
}

export function fleetDevices(data: unknown): IDataObject[] | undefined {
	if (!Array.isArray(data)) return;
	const rows: IDataObject[] = [];
	const ids = new Set<number>();
	for (const item of data) {
		const value = fleetMember(item);
		if (!value || ids.has(value.device_id) || (value.role === 'master' && rows.length > 0)) return;
		ids.add(value.device_id);
		rows.push(value);
	}
	return rows;
}

function settingsList(value: unknown): value is string[] {
	return (
		Array.isArray(value) &&
		value.every(
			(v) =>
				typeof v === 'string' &&
				['refresh_interval', 'orientation', 'sleep', 'palette'].includes(v),
		) &&
		new Set(value).size === value.length
	);
}

export function fleet(data: unknown, id: string, includeEmail: boolean) {
	if (!accepted(data) || !accepted(data.alerts)) return;
	const {
		name,
		mirror_count,
		needs_push_count,
		overdue_count,
		last_pushed_at,
		inherited_settings,
	} = data;
	const { enabled, threshold_minutes, email } = data.alerts;
	const master = data.master === null ? null : fleetMember(data.master);
	if (
		typeof data.id !== 'string' ||
		data.id.toLowerCase() !== id ||
		!nonEmpty(name) ||
		master === undefined ||
		(master !== null && master.role !== 'master') ||
		!count(mirror_count) ||
		!count(needs_push_count) ||
		needs_push_count > mirror_count ||
		!count(overdue_count) ||
		(last_pushed_at !== null && !isTimestamp(last_pushed_at)) ||
		!settingsList(inherited_settings) ||
		typeof enabled !== 'boolean' ||
		!count(threshold_minutes) ||
		(email !== null && typeof email !== 'string')
	)
		return;
	return {
		id,
		name,
		master,
		mirror_count,
		needs_push_count,
		overdue_count,
		last_pushed_at,
		inherited_settings,
		alerts: { enabled, threshold_minutes, ...(includeEmail ? { email } : {}) },
	};
}

export function inheritedSettings(value: unknown) {
	return settingsList(value) && value.length ? { inherited_settings: value } : undefined;
}

export function alertChanges(value: unknown, recipient: unknown, email: unknown) {
	if (!isObject(value)) return;
	const patch: IDataObject = {};
	for (const [field, v] of Object.entries(value)) {
		if (field === 'enabled' && typeof v === 'boolean') patch.overdue_alert_enabled = v;
		else if (field === 'threshold' && (v === 30 || v === 60 || v === 240))
			patch.overdue_alert_threshold_minutes = v;
		else return;
	}
	if (recipient === 'owner') patch.overdue_alert_email = null;
	else if (recipient === 'custom') {
		if (
			typeof email !== 'string' ||
			email.length > 254 ||
			!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email.trim())
		)
			return;
		patch.overdue_alert_email = email.trim();
	} else if (recipient !== 'keep') return;
	return Object.keys(patch).length ? patch : undefined;
}

export function matchesFleetChange(data: unknown, id: string, patch: IDataObject) {
	const current = fleet(data, id, true);
	if (!current) return false;
	const settings = patch.inherited_settings;
	if (Array.isArray(settings))
		return (
			settings.length === current.inherited_settings.length &&
			settings.every((field) => current.inherited_settings.includes(field))
		);
	const { alerts } = current;
	return (
		(!('overdue_alert_enabled' in patch) || patch.overdue_alert_enabled === alerts.enabled) &&
		(!('overdue_alert_threshold_minutes' in patch) ||
			patch.overdue_alert_threshold_minutes === alerts.threshold_minutes) &&
		(!('overdue_alert_email' in patch) || patch.overdue_alert_email === alerts.email)
	);
}
