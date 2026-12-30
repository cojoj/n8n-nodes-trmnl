import type { IDataObject } from 'n8n-workflow';
import { accepted, count } from '../utils';
import { screenUrl } from './bookingScreens';
import { isTimestamp } from './diagnostics';
import { nonEmpty } from './discovery';

function list(data: unknown, parse: (row: IDataObject) => IDataObject | undefined) {
	if (!Array.isArray(data)) return;
	const rows: IDataObject[] = [];
	const keys = new Set<string>();
	for (const item of data) {
		if (!accepted(item)) return;
		const row = parse(item);
		if (!row) return;
		// Integration IDs are scoped to their integration type.
		const key = String(row.integration_type ?? '') + ':' + String(row.id);
		if (keys.has(key)) return;
		keys.add(key);
		rows.push(row);
	}
	return rows;
}

export function bookingIntegrations(data: unknown) {
	return list(
		data,
		({
			id,
			provider,
			integration_type,
			workspace,
			calendar_count,
			selected_calendar_count,
			last_synced_at,
			last_attempted_at,
		}) => {
			if (
				!count(id) ||
				!id ||
				(provider !== 'google' && provider !== 'microsoft') ||
				(integration_type !== provider + '_user' && integration_type !== provider + '_workspace') ||
				typeof workspace !== 'boolean' ||
				!count(calendar_count) ||
				!count(selected_calendar_count) ||
				(last_synced_at !== null && !isTimestamp(last_synced_at)) ||
				(last_attempted_at !== null && !isTimestamp(last_attempted_at))
			)
				return;
			return {
				id,
				provider,
				integration_type,
				workspace,
				calendar_count,
				selected_calendar_count,
				last_synced_at,
				last_attempted_at,
			};
		},
	);
}

function display({ name, show_booking_qr, show_company_logo, bound_device_ids }: IDataObject) {
	if (
		!nonEmpty(name) ||
		typeof show_booking_qr !== 'boolean' ||
		typeof show_company_logo !== 'boolean' ||
		!Array.isArray(bound_device_ids) ||
		!bound_device_ids.every((v) => count(v) && v > 0)
	)
		return;
	return { name, show_booking_qr, show_company_logo, bound_device_ids };
}

export function calendarId(value: unknown): value is string {
	return typeof value === 'string' && /^(ical|google|microsoft):[1-9]\d*$/.test(value);
}

export function bookingCalendar(row: IDataObject) {
	const fields = display(row);
	const {
		id,
		kind,
		timezone,
		capacity,
		feed_backed,
		resource_kind,
		booking_mode,
		last_synced_at,
		last_sync_error,
	} = row;
	if (
		!fields ||
		!calendarId(id) ||
		kind !== id.split(':')[0] ||
		!nonEmpty(timezone) ||
		(capacity !== null && !count(capacity)) ||
		typeof feed_backed !== 'boolean' ||
		(resource_kind !== null && !nonEmpty(resource_kind)) ||
		(booking_mode !== null &&
			booking_mode !== 'reservable' &&
			booking_mode !== 'on_demand' &&
			booking_mode !== 'unavailable') ||
		(last_synced_at !== null && !isTimestamp(last_synced_at)) ||
		(last_sync_error !== null && typeof last_sync_error !== 'string')
	)
		return;
	return {
		...fields,
		id,
		kind,
		timezone,
		capacity,
		feed_backed,
		resource_kind,
		booking_mode,
		last_synced_at,
		has_sync_error: nonEmpty(last_sync_error),
	};
}

export function bookingCalendars(data: unknown) {
	return list(data, bookingCalendar);
}

export const collectionTypes = [
	'any',
	'rooms',
	'spaces',
	'desks',
	'desk_pools',
	'parking_spaces',
	'vehicles',
	'equipment',
	'people',
	'other',
];

export function bookingCollections(data: unknown) {
	return list(data, bookingCollection);
}

// Keep browser display URLs out of both the operation result and normal list output.
export function screenAssigned(
	data: unknown,
	target: 'calendar' | 'collection',
	id: string,
	device: number | 'url',
) {
	const assignments = list(data, (row) => {
		if (target === 'calendar' ? !calendarId(row.id) : !count(row.id) || !row.id) return;
		const ids: unknown = row.bound_device_ids;
		if (
			!Array.isArray(ids) ||
			!ids.every((v) => count(v) && v > 0) ||
			new Set(ids).size !== ids.length
		)
			return;
		const url = row.url_display_url;
		if (device === 'url' && url !== null && !screenUrl(url)) return;
		return { id: row.id, assigned: device === 'url' ? url !== null : ids.includes(device) };
	});
	const match = assignments?.find((row) => String(row.id) === id);
	return typeof match?.assigned === 'boolean' ? match.assigned : undefined;
}

export function bookingCollection(row: IDataObject) {
	const fields = display(row);
	const { id, collection_type, display_layout, resource_ids } = row;
	if (
		!fields ||
		!count(id) ||
		!id ||
		!nonEmpty(collection_type) ||
		!collectionTypes.includes(collection_type) ||
		(display_layout !== 'list' && display_layout !== 'grid') ||
		!Array.isArray(resource_ids) ||
		!resource_ids.every(calendarId)
	)
		return;
	return { ...fields, id, collection_type, display_layout, resource_ids };
}
