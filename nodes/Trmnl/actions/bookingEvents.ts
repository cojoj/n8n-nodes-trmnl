import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { bookings, bookingWindow, calendarDetails } from '../helpers/bookingEvents';
import { requestAccountData } from '../transport';
import { accepted, nodeForError } from '../utils';
import { bookingTarget } from './bookingTarget';

export async function readBookingEvents(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: 'getCalendar' | 'listBookings',
): Promise<IDataObject[]> {
	const node = ctx.getNode();
	const fail = (message: string) =>
		new NodeOperationError(nodeForError(node), message, { itemIndex });
	const { id, url } = bookingTarget(ctx, itemIndex, 'calendar');
	const list = operation === 'listBookings';
	const include = node.parameters.includeBookingTitles === true;
	let qs: IDataObject | undefined;
	try {
		if (list) qs = bookingWindow(ctx.getNodeParameter('bookingWindow', itemIndex, {}));
	} catch {
		throw fail('Could not evaluate the booking window.');
	}
	if (list && !qs)
		throw fail(
			'Select a booking status and use ISO timestamps with a time zone. The end must be after the start.',
		);
	return requestAccountData(
		ctx,
		{
			method: 'GET',
			url: url + (list ? '/bookings' : ''),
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
