import type { IDataObject } from 'n8n-workflow';

import { accepted } from '../utils';
import { isTimestamp } from './diagnostics';
import { nonEmpty } from './discovery';

function count(n: unknown): n is number {
	return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
}

function member(row: unknown) {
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
		const value = member(item);
		if (!value || ids.has(value.device_id) || (value.role === 'master' && rows.length > 0)) return;
		ids.add(value.device_id);
		rows.push(value);
	}
	return rows;
}

export function fleet(data: unknown, id: string, includeEmail: boolean): IDataObject | undefined {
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
	const master = data.master === null ? null : member(data.master);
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
		!Array.isArray(inherited_settings) ||
		!inherited_settings.every(
			(v) =>
				typeof v === 'string' &&
				['refresh_interval', 'orientation', 'sleep', 'palette'].includes(v),
		) ||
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
