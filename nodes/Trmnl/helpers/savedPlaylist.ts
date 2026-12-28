import type { IDataObject } from 'n8n-workflow';

import { isObject } from '../utils';
import { isCalendarDate, isTimestamp } from './diagnostics';
import { isTime, isWeek } from './playlist';

function isId(value: unknown): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export function accepted(value: unknown): value is IDataObject {
	return (
		isObject(value) &&
		value.error == null &&
		(value.success === undefined || value.success === true)
	);
}

export function sameName(a: string, b: string): boolean {
	return a.trim().normalize('NFKC').toLowerCase() === b.trim().normalize('NFKC').toLowerCase();
}

export function savedCopy(value: unknown) {
	if (!accepted(value)) return;
	const { id, name, item_count, created_at, updated_at } = value;
	if (
		!isId(id) ||
		typeof name !== 'string' ||
		!name.trim() ||
		typeof item_count !== 'number' ||
		!Number.isSafeInteger(item_count) ||
		item_count < 0 ||
		!isTimestamp(created_at) ||
		!isTimestamp(updated_at)
	)
		return;
	return { id, name, item_count, created_at, updated_at };
}

export function playlistSwitch(value: unknown, deviceId: number): IDataObject | undefined {
	if (!accepted(value)) return;
	const {
		id,
		saved_playlist_id,
		saved_playlist_name,
		week_days,
		at_time,
		yearly_date,
		yearly_until_date,
		last_switched_at,
		next_switch_at,
	} = value;
	if (
		!isId(id) ||
		!isId(saved_playlist_id) ||
		typeof saved_playlist_name !== 'string' ||
		!saved_playlist_name.trim() ||
		!isTime(at_time) ||
		(value.device_id !== undefined && value.device_id !== deviceId) ||
		(last_switched_at != null && !isTimestamp(last_switched_at)) ||
		(next_switch_at != null && !isTimestamp(next_switch_at))
	)
		return;
	if (yearly_date == null) {
		if (!isWeek(week_days) || yearly_until_date != null) return;
	} else if (
		!isCalendarDate(yearly_date) ||
		!Array.isArray(week_days) ||
		week_days.length ||
		(yearly_until_date != null && !isCalendarDate(yearly_until_date))
	)
		return;
	const result: IDataObject = {
		id,
		device_id: deviceId,
		saved_playlist_id,
		saved_playlist_name,
		week_days,
		at_time,
	};
	for (const key of ['yearly_date', 'yearly_until_date', 'last_switched_at', 'next_switch_at']) {
		if (value[key] !== undefined) result[key] = value[key];
	}
	return result;
}

export function matchesSwitch(result: IDataObject, request: IDataObject): boolean {
	if (result.saved_playlist_id !== request.saved_playlist_id || result.at_time !== request.at_time)
		return false;
	const days = request.week_days;
	if (isWeek(days)) {
		const actual = result.week_days;
		return (
			isWeek(actual) && actual.length === days.length && days.every((day) => actual.includes(day))
		);
	}
	// The API repeats the month and day and can normalize the year.
	return ['yearly_date', 'yearly_until_date'].every((key) => {
		const date = result[key];
		const sent = request[key];
		return typeof date === 'string' && typeof sent === 'string' && date.slice(5) === sent.slice(5);
	});
}

export function uniqueRows<T extends IDataObject>(
	value: unknown,
	parse: (entry: unknown) => T | undefined,
): T[] | undefined {
	if (!Array.isArray(value)) return;
	const seen = new Set<number>();
	const result: T[] = [];
	for (const row of value) {
		const item = parse(row);
		if (!item || !isId(item.id) || seen.has(item.id)) return;
		seen.add(item.id);
		result.push(item);
	}
	return result;
}
