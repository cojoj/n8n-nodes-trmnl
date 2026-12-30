import type { IDataObject } from 'n8n-workflow';

import { isObject } from '../utils';
import { isCalendarDate } from './diagnostics';
import { parseUniqueJsonObject } from './payload';

// Array.every skips holes. Array.includes visits them as undefined, before JSON turns them into null.
function isDefinedArray(value: unknown): value is unknown[] {
	return Array.isArray(value) && !value.includes(undefined);
}

export function isDevicePlaylist(
	rows: unknown,
	deviceId: number,
): rows is Array<IDataObject & { id: number; device_id: number }> {
	if (!Array.isArray(rows)) return false;
	const ids = new Set<number>();
	for (const row of rows) {
		if (
			!isObject(row) ||
			row.device_id !== deviceId ||
			typeof row.id !== 'number' ||
			!Number.isSafeInteger(row.id) ||
			row.id <= 0 ||
			ids.has(row.id)
		)
			return false;
		ids.add(row.id);
	}
	return true;
}

// The source and its copy must each point to exactly one installation or mashup.
export function playlistTarget(row: IDataObject) {
	const setting = row.plugin_setting_id;
	const mashup = row.mashup_id;
	if (
		row.plugin_setting != null &&
		(!isObject(row.plugin_setting) ||
			(row.plugin_setting.id !== undefined && row.plugin_setting.id !== setting))
	)
		return;
	if (typeof setting === 'number' && Number.isSafeInteger(setting) && setting > 0 && mashup == null)
		return { key: 'plugin_setting_id', id: setting } as const;
	if (typeof mashup === 'number' && Number.isSafeInteger(mashup) && mashup > 0 && setting == null)
		return { key: 'mashup_id', id: mashup } as const;
	return;
}

// TRMNL chooses the insertion point. Check the original rows in display order.
export function verifiesInsertion(
	before: IDataObject[],
	after: IDataObject[],
	addedId: number,
	additionalFields: string[] = [],
) {
	if (after.length !== before.length + 1) return false;
	const remaining = after.filter((row) => row.id !== addedId);
	return (
		remaining.length === before.length &&
		before.every(
			(row, i) =>
				row.id === remaining[i].id &&
				row.plugin_setting_id === remaining[i].plugin_setting_id &&
				additionalFields.every((field) => row[field] === remaining[i][field]),
		)
	);
}

export function isTime(value: unknown): value is string {
	return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function isWeek(days: unknown): days is number[] {
	return (
		isDefinedArray(days) &&
		days.length > 0 &&
		days.length <= 7 &&
		days.every((day) => typeof day === 'number' && Number.isInteger(day) && day >= 0 && day <= 6) &&
		new Set(days).size === days.length
	);
}

function isWindow(value: unknown): boolean {
	return (
		isObject(value) && isWeek(value.week_days) && isTime(value.start_time) && isTime(value.end_time)
	);
}

function isDateRange(value: unknown): boolean {
	if (!isObject(value)) return false;
	const { start_on: start, end_on: end, repeats_yearly: yearly } = value;
	if (typeof yearly !== 'boolean') return false;
	if (start !== null && !isCalendarDate(start)) return false;
	if (end !== null && !isCalendarDate(end)) return false;
	if (yearly) return start !== null && end !== null;
	if (start === null || end === null) return start !== end;
	return start <= end;
}

type Schedule = IDataObject & {
	week_schedules: IDataObject[];
	date_range: IDataObject | null;
	important: boolean;
	always_active: boolean;
};

export function isSchedule(data: unknown): data is Schedule {
	if (!isObject(data) || !isDefinedArray(data.week_schedules)) return false;
	const always = data.week_schedules.length === 0 && data.date_range === null;
	return (
		data.week_schedules.every(isWindow) &&
		(data.date_range === null || isDateRange(data.date_range)) &&
		data.always_active === always &&
		typeof data.important === 'boolean' &&
		(!always || !data.important)
	);
}

type Validation<T> = { ok: true; value: T } | { ok: false; error: string };

// Get Schedule can include extra metadata. Only this input mode accepts it.
export function copySchedule(data: unknown): Validation<IDataObject> {
	if (!isSchedule(data))
		return {
			ok: false,
			error: 'Connect Get Schedule and supply a valid schedule in the input data field.',
		};
	if (data.always_active)
		return { ok: false, error: 'Use Clear Schedule to copy an unrestricted schedule.' };
	const range = data.date_range;
	return {
		ok: true,
		value: {
			week_schedules: data.week_schedules.map(({ week_days, start_time, end_time }) => ({
				week_days,
				start_time,
				end_time,
			})),
			date_range: range && {
				start_on: range.start_on,
				end_on: range.end_on,
				repeats_yearly: range.repeats_yearly,
			},
			important: data.important,
		},
	};
}

export function parseScheduleJson(raw: unknown): Validation<IDataObject> {
	return parseUniqueJsonObject(
		raw,
		'Schedule JSON',
		'In Schedule JSON, use plain integers from 0 to 6 for weekdays.',
	);
}

function onlyKeys(value: IDataObject, keys: string[]): boolean {
	return Object.keys(value).every((key) => keys.includes(key));
}

export function replacementSchedule(value: unknown): Validation<IDataObject> {
	if (
		!isObject(value) ||
		!onlyKeys(value, ['week_schedules', 'date_range', 'important', 'always_active']) ||
		!isDefinedArray(value.week_schedules)
	) {
		return {
			ok: false,
			error: 'Supply a schedule with a week_schedules array and only supported fields.',
		};
	}
	// An unresolved expression must not remove a date restriction or silently change priority.
	if (
		Object.values(value).includes(undefined) ||
		(isObject(value.date_range) && Object.values(value.date_range).includes(undefined))
	) {
		return {
			ok: false,
			error: 'A schedule field is undefined. Check the expression or omit the optional field.',
		};
	}
	const { week_schedules: windows, date_range: range = null, important } = value;
	if (
		!windows.every(
			(w) => isObject(w) && onlyKeys(w, ['week_days', 'start_time', 'end_time']) && isWindow(w),
		)
	) {
		return {
			ok: false,
			error:
				'Each weekly window needs unique weekdays from 0 to 6 and start and end times in HH:MM format.',
		};
	}
	if (windows.length === 0 && range === null) {
		return {
			ok: false,
			error: 'Add a weekly window or a date range. Use Clear Schedule to remove all restrictions.',
		};
	}
	if (value.always_active !== undefined && value.always_active !== false) {
		return { ok: false, error: 'Use Clear Schedule to make the item always active.' };
	}
	const body: IDataObject = { week_schedules: windows, date_range: null };
	if (range !== null) {
		if (!isObject(range) || !onlyKeys(range, ['start_on', 'end_on', 'repeats_yearly'])) {
			return { ok: false, error: 'Supply a date_range object with supported date fields.' };
		}
		const { start_on = null, end_on = null, repeats_yearly = false } = range;
		const dates = { start_on, end_on, repeats_yearly };
		if (!isDateRange(dates)) {
			return {
				ok: false,
				error:
					'Use valid YYYY-MM-DD dates in order. A yearly range needs both dates and can cross New Year.',
			};
		}
		body.date_range = dates;
	}
	if (important !== undefined) {
		if (typeof important !== 'boolean') return { ok: false, error: 'Important must be a boolean.' };
		body.important = important;
	}
	return { ok: true, value: body };
}

// TRMNL can group or reorder days that have the same times.
function weeklyTimes(windows: IDataObject[]): string[] {
	return windows
		.flatMap((w) =>
			(w.week_days as number[]).map((day) => [day, w.start_time, w.end_time].join('/')),
		)
		.sort();
}

export function matchesSchedule(data: unknown, body: IDataObject): boolean {
	if (!isSchedule(data)) return false;
	if (body.important !== undefined && body.important !== data.important) return false;
	const range = body.date_range;
	const actual = data.date_range;
	if (isObject(range)) {
		if (
			!isObject(actual) ||
			range.start_on !== actual.start_on ||
			range.end_on !== actual.end_on ||
			range.repeats_yearly !== actual.repeats_yearly
		)
			return false;
	} else if (actual !== null) return false;
	const expected = weeklyTimes(body.week_schedules as IDataObject[]);
	const returned = weeklyTimes(data.week_schedules);
	return expected.length === returned.length && expected.every((t, i) => t === returned[i]);
}

export function bulkIds(raw: unknown): Validation<number[]> {
	const invalid = {
		ok: false as const,
		error: 'Playlist Item IDs must be a nonempty JSON array of unique positive integers.',
	};
	let ids = raw;
	if (typeof ids === 'string') {
		// Fractions can round to safe integers. Accept only plain integer tokens.
		if (/[.eE]/.test(ids)) return invalid;
		try {
			ids = JSON.parse(ids);
		} catch {
			return invalid;
		}
	}
	if (
		!isDefinedArray(ids) ||
		!ids.length ||
		!ids.every(
			(id): id is number => typeof id === 'number' && Number.isSafeInteger(id) && id > 0,
		) ||
		new Set(ids).size !== ids.length
	)
		return invalid;
	return { ok: true, value: ids };
}
