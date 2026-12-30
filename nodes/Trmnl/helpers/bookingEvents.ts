import type { IDataObject } from 'n8n-workflow';
import { accepted, count, isObject } from '../utils';
import { isTimestamp } from './diagnostics';
import { bookingCalendar } from './bookingLists';

// Date.parse compares offsets correctly but truncates fractions after milliseconds.
function compareTimes(a: string, b: string) {
	const delta = Date.parse(a) - Date.parse(b);
	if (delta) return delta;
	const fraction = (value: string) => (/\.(\d+)/.exec(value)?.[1] ?? '').replace(/0+$/, '');
	const left = fraction(a),
		right = fraction(b);
	return left === right ? 0 : left < right ? -1 : 1;
}

export function bookingWindow(input: unknown): IDataObject | undefined {
	if (!isObject(input) || Object.keys(input).some((k) => !['from', 'to', 'status'].includes(k)))
		return;
	const { from, to, status = 'confirmed' } = input;
	if (status !== 'confirmed' && status !== 'cancelled') return;
	if (from !== undefined && !isTimestamp(from)) return;
	if (to !== undefined && !isTimestamp(to)) return;
	if (from && to && compareTimes(from, to) >= 0) return;
	return { status, ...(from ? { from } : {}), ...(to ? { to } : {}) };
}

function event(value: unknown, include: boolean) {
	if (!accepted(value)) return;
	const { id, starts_at, ends_at, all_day, source, status, booked_with_trmnl, title } = value;
	if (
		!count(id) ||
		!id ||
		!isTimestamp(starts_at) ||
		!isTimestamp(ends_at) ||
		compareTimes(starts_at, ends_at) > 0 ||
		typeof all_day !== 'boolean' ||
		(source !== 'owner' && source !== 'public_link' && source !== 'external') ||
		(status !== 'confirmed' && status !== 'cancelled') ||
		typeof booked_with_trmnl !== 'boolean' ||
		(include && title !== null && typeof title !== 'string')
	)
		return;
	return {
		id,
		starts_at,
		ends_at,
		all_day,
		source,
		status,
		booked_with_trmnl,
		...(include ? { title } : {}),
	};
}

export function bookings(data: unknown, include: boolean, status: unknown) {
	if (!Array.isArray(data)) return;
	const rows: IDataObject[] = [];
	const ids = new Set<number>();
	for (const item of data) {
		const row = event(item, include);
		if (!row || row.status !== status || ids.has(row.id)) return;
		ids.add(row.id);
		rows.push(row);
	}
	return rows;
}

export function calendarDetails(data: unknown, id: string, include: boolean) {
	if (!accepted(data) || data.id !== id) return;
	const calendar = bookingCalendar(data);
	const current_booking =
		data.current_booking === null ? null : event(data.current_booking, include);
	const upcoming_bookings = bookings(data.upcoming_bookings, include, 'confirmed');
	if (
		!calendar ||
		current_booking === undefined ||
		current_booking?.status === 'cancelled' ||
		!upcoming_bookings
	)
		return;
	return [{ ...calendar, current_booking, upcoming_bookings }];
}
