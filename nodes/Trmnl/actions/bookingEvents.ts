import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { bookings, bookingWindow, calendarDetails } from '../helpers/bookingEvents';
import { calendarId } from '../helpers/bookingLists';
import { requestAccountData } from '../transport';
import { accepted, nodeForError } from '../utils';
import { appTarget } from './app';

export async function readBookingEvents(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: 'getCalendar' | 'listBookings',
): Promise<IDataObject[]> {
	const node = ctx.getNode();
	const fail = (message: string) =>
		new NodeOperationError(nodeForError(node), message, { itemIndex });
	const installation = appTarget(ctx, itemIndex, 'appInstallationId');
	const list = operation === 'listBookings';
	const include = node.parameters.includeBookingTitles === true;
	let id: unknown, qs: IDataObject | undefined;
	try {
		id = ctx.getNodeParameter('bookingCalendarId', itemIndex, '');
		if (list) qs = bookingWindow(ctx.getNodeParameter('bookingWindow', itemIndex, {}));
	} catch {
		throw fail('Could not evaluate the calendar or booking window.');
	}
	if (!calendarId(id)) throw fail('Use a Calendar ID from List Calendars, for example ical:12.');
	if (list && !qs)
		throw fail(
			'Select a booking status and use ISO timestamps with a time zone. The end must be after the start.',
		);
	return requestAccountData(
		ctx,
		{
			method: 'GET',
			url:
				'/api/apps/room_booking/' + installation + '/calendars/' + id + (list ? '/bookings' : ''),
			...(qs ? { qs } : {}),
			ignoreHttpStatusErrors: true,
		},
		{
			itemIndex,
			operation,
			resource: 'roomBooking',
			target: 'calendar',
			operationLabel: list ? 'listing room bookings' : 'reading a room calendar',
		},
		(status, data, body) => {
			if (status !== 200 || !accepted(body)) return;
			return list ? bookings(data, include, qs?.status) : calendarDetails(data, id, include);
		},
	);
}
