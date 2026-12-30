import type { IDataObject } from 'n8n-workflow';
import { isObject } from '../utils';
import { calendarId, collectionTypes } from './bookingLists';
import { nonEmpty } from './discovery';

function members(value: unknown) {
	const ids = typeof value === 'string' ? value.split(',').map((s) => s.trim()) : value;
	if (
		!Array.isArray(ids) ||
		!ids.length ||
		!ids.every(calendarId) ||
		new Set(ids).size !== ids.length
	)
		return;
	return ids;
}

export function collectionChanges(fields: unknown, create: boolean): IDataObject | undefined {
	if (!isObject(fields)) return;
	const body: IDataObject = {};
	for (const [key, value] of Object.entries(fields)) {
		if (key === 'name' && nonEmpty(value)) body.name = value.trim();
		else if (key === 'calendarIds') {
			const ids = members(value);
			if (!ids) return;
			body.resource_ids = ids;
		} else if (key === 'collectionType' && nonEmpty(value) && collectionTypes.includes(value))
			body.collection_type = value;
		else if (key === 'layout' && (value === 'grid' || value === 'list'))
			body.display_layout = value;
		else if (key === 'showLogo' && typeof value === 'boolean') body.show_company_logo = value;
		else if (key === 'showQr' && typeof value === 'boolean') body.show_booking_qr = value;
		else return;
	}
	if (create && (!body.name || !body.resource_ids)) return;
	return Object.keys(body).length ? body : undefined;
}

export function matchesCollection(row: IDataObject, body: IDataObject) {
	return Object.entries(body).every(([key, v]) => {
		if (key !== 'resource_ids') return row[key] === v;
		if (!Array.isArray(v) || !Array.isArray(row.resource_ids)) return false;
		const ids = new Set(row.resource_ids);
		return row.resource_ids.length === v.length && v.every((id) => ids.has(id));
	});
}
