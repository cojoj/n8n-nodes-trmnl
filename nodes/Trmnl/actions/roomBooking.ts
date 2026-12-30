import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { bookingChanges, matchesBookingChanges } from '../helpers/bookingChanges';
import {
	bookingBilling,
	bookingSettings,
	bookingSummary,
	bookingConnection,
} from '../helpers/roomBooking';
import { bookingCalendars, bookingCollections, bookingIntegrations } from '../helpers/bookingLists';
import { requestAccountData } from '../transport';
import { accepted, nodeForError } from '../utils';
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

export async function updateBookingSettings(
	ctx: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const node = ctx.getNode();
	const fail = (message: string) =>
		new NodeOperationError(nodeForError(node), message, { itemIndex });
	if (node.retryOnFail) throw fail('Turn off Retry On Fail before updating Room Booking settings.');
	if (node.parameters.confirmBookingSettings !== true)
		throw fail('Review public access and enable Confirm Settings Change.');
	const id = appTarget(ctx, itemIndex, 'appInstallationId');
	const { bookingZone: zone = 'keep' } = node.parameters;
	let changes: unknown, name: unknown;
	try {
		changes = ctx.getNodeParameter('bookingChanges', itemIndex, {});
		if (zone === 'custom') name = ctx.getNodeParameter('bookingZoneName', itemIndex, '');
	} catch {
		throw fail('Could not evaluate Room Booking settings.');
	}
	const body = bookingChanges(changes, zone, name);
	if (!body)
		throw fail('Select valid changes or a time zone. Use an IANA name for a custom time zone.');
	const operation = 'updateSettings';
	return requestAccountData(
		ctx,
		{
			method: 'PATCH',
			url: '/api/apps/room_booking/' + id + '/settings',
			body,
			ignoreHttpStatusErrors: true,
		},
		{
			resource: 'roomBooking',
			operation,
			itemIndex,
			operationLabel: 'updating room booking settings',
			target: 'room booking installation',
			write: true,
		},
		(status, data, envelope) =>
			status === 200 && accepted(envelope) && matchesBookingChanges(data, body)
				? { id, operation, success: true }
				: undefined,
	);
}

export async function getBookingConnectUrl(
	ctx: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const id = appTarget(ctx, itemIndex, 'appInstallationId');
	let type: unknown;
	try {
		type = ctx.getNodeParameter('bookingIntegrationType', itemIndex, '');
	} catch {
		throw new NodeOperationError(
			nodeForError(ctx.getNode()),
			'Could not evaluate Integration Type.',
			{ itemIndex },
		);
	}
	if (
		type !== 'google_user' &&
		type !== 'google_workspace' &&
		type !== 'microsoft_user' &&
		type !== 'microsoft_workspace'
	)
		throw new NodeOperationError(
			nodeForError(ctx.getNode()),
			'Select a Google or Microsoft integration type.',
			{ itemIndex },
		);
	return requestAccountData(
		ctx,
		{
			method: 'GET',
			url: '/api/apps/room_booking/' + id + '/integrations/' + type + '/connect_url',
			ignoreHttpStatusErrors: true,
		},
		{
			itemIndex,
			operation: 'getConnectUrl',
			resource: 'roomBooking',
			operationLabel: 'reading the integration connection URL',
			target: 'room booking installation',
		},
		(status, data, body) =>
			status === 200 && accepted(body) ? bookingConnection(data, id, type) : undefined,
	);
}
