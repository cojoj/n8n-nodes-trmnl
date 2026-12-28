import type { IDataObject } from 'n8n-workflow';

import { isObject } from '../utils';

function isObjectArray(value: unknown): value is IDataObject[] {
	return Array.isArray(value) && value.every(isObject);
}

export function isCalendarDate(value: unknown): value is string {
	if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) {
		return false;
	}
	// Round-trip in UTC so 30 February cannot roll over to March or depend on the n8n time zone.
	const date = new Date(value + 'T00:00:00Z');
	return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// Timeline and forecast timestamps include a zone. Log cursors can also use
// TRMNL's space-separated timestamp. Never reserialize the fractional seconds.
const ISO_TIMESTAMP =
	/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;
const CURSOR_TIMESTAMP = /^\d{4}-\d{2}-\d{2} (?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?$/;
const EVENT_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function isTimestamp(value: unknown): value is string {
	return (
		typeof value === 'string' && ISO_TIMESTAMP.test(value) && isCalendarDate(value.slice(0, 10))
	);
}

export function isLogCursor(ts: unknown, eventId: unknown): boolean {
	return (
		typeof eventId === 'string' &&
		EVENT_ID.test(eventId) &&
		(isTimestamp(ts) ||
			(typeof ts === 'string' && CURSOR_TIMESTAMP.test(ts) && isCalendarDate(ts.slice(0, 10))))
	);
}

function isInterval(value: unknown): boolean {
	return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isStep(step: IDataObject): boolean {
	return (
		isTimestamp(step.at) &&
		isInterval(step.refresh_seconds) &&
		(step.refresh_rate_seconds === undefined || isInterval(step.refresh_rate_seconds)) &&
		(step.render_at == null || isTimestamp(step.render_at))
	);
}

function isDeviceCheckIn(value: unknown): boolean {
	return (
		isObject(value) &&
		typeof value.state === 'string' &&
		['never_seen', 'overdue', 'asleep', 'on_time'].includes(value.state) &&
		(value.expected_at == null || isTimestamp(value.expected_at))
	);
}

export function isTimeline(data: IDataObject, device: boolean): boolean {
	return (
		isCalendarDate(data.date) &&
		isCalendarDate(data.today) &&
		typeof data.zone === 'string' &&
		data.zone.trim().length > 0 &&
		typeof data.available === 'boolean' &&
		typeof data.query_failed === 'boolean' &&
		typeof data.truncated === 'boolean' &&
		(device ? isDeviceCheckIn(data.check_in) : data.check_in === null) &&
		isObjectArray(data.recorded) &&
		(data.recorded.length === 0 || (data.available && !data.query_failed)) &&
		data.recorded.every((entry) => isTimestamp(entry.at)) &&
		isObjectArray(data.expected) &&
		data.expected.every(isStep) &&
		isObjectArray(data.strip) &&
		data.strip.every(isStep) &&
		(device || data.strip.length === 0) &&
		(data.date === data.today || (data.expected.length === 0 && data.strip.length === 0))
	);
}

export function isDeviceLogPage(data: IDataObject): boolean {
	const cursor = data.oldest_cursor;
	return (
		isObjectArray(data.logs) &&
		typeof data.more === 'boolean' &&
		(!data.more || data.logs.length > 0) &&
		((cursor === null && !data.more) ||
			(isObject(cursor) && isLogCursor(cursor.ts, cursor.event_id)))
	);
}

export function isForecast(data: IDataObject): boolean {
	return isObjectArray(data.steps) && data.steps.every(isStep);
}

function isWindows(value: unknown): value is number[][] {
	return (
		Array.isArray(value) &&
		value.every(
			(window) =>
				Array.isArray(window) &&
				window.length === 2 &&
				window.every(Number.isInteger) &&
				window[0] >= 0 &&
				window[0] <= window[1] &&
				window[1] <= 1439,
		)
	);
}

export function isPlaylistCoverage(data: IDataObject): boolean {
	if (!isObjectArray(data.gaps)) return false;

	// Each group describes the same uncovered windows on every listed day.
	let periods = 0;
	for (const gap of data.gaps) {
		if (
			!Array.isArray(gap.week_days) ||
			gap.week_days.length === 0 ||
			!gap.week_days.every((day) => Number.isInteger(day) && day >= 0 && day <= 6) ||
			!isWindows(gap.covered) ||
			!isWindows(gap.uncovered)
		) {
			return false;
		}
		periods += gap.week_days.length * gap.uncovered.length;
	}
	return data.period_count === periods;
}
