import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { bookingBilling, bookingSettings, bookingSummary } from '../helpers/roomBooking';
import { bookingCalendars, bookingCollections, bookingIntegrations } from '../helpers/bookingLists';
import { requestAccountData } from '../transport';
import { accepted } from '../utils';
import { appTarget } from './app';

const reads = {
	listCalendars: {
		path: '/calendars',
		label: 'listing room booking calendars',
		parse: bookingCalendars,
	},
	listCollections: {
		path: '/collections',
		label: 'listing room booking collections',
		parse: bookingCollections,
	},
	listIntegrations: {
		path: '/integrations',
		label: 'listing room booking integrations',
		parse: bookingIntegrations,
	},
	getSummary: { path: '', label: 'reading a room booking summary', parse: bookingSummary },
	getBilling: { path: '/billing', label: 'reading room booking billing', parse: bookingBilling },
	getSettings: {
		path: '/settings',
		label: 'reading room booking settings',
		parse: bookingSettings,
	},
};

export async function readRoomBooking(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: keyof typeof reads,
): Promise<IDataObject[]> {
	const id = appTarget(ctx, itemIndex, 'appInstallationId');
	const { path, label, parse } = reads[operation];
	return requestAccountData(
		ctx,
		{ method: 'GET', url: '/api/apps/room_booking/' + id + path, ignoreHttpStatusErrors: true },
		{
			itemIndex,
			operation,
			operationLabel: label,
			resource: 'roomBooking',
			target: 'room booking installation',
		},
		(status, data, body) => {
			if (status !== 200 || !accepted(body)) return;
			const result = parse(data, id);
			if (result) return Array.isArray(result) ? result : [result];
			return;
		},
	);
}
