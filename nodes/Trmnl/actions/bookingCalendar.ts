import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { bookingCalendar } from '../helpers/bookingLists';
import { feedUrl, calendarChanges, matchesCalendarChanges } from '../helpers/calendarChanges';
import { nonEmpty } from '../helpers/discovery';
import { requestAccountData } from '../transport';
import { accepted, nodeForError } from '../utils';
import { appTarget } from './app';
import { bookingTarget } from './bookingTarget';

const actions = {
	updateCalendar: { confirm: 'confirmUpdateCalendar', label: 'updating a room calendar' },
	createCalendar: { confirm: 'confirmCreateCalendar', label: 'adding an iCal calendar' },
	deleteCalendar: { confirm: 'confirmDeleteCalendar', label: 'removing an iCal calendar' },
	refetchCalendar: { confirm: 'confirmRefetchCalendar', label: 'refreshing a room calendar' },
};

export async function changeBookingCalendar(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: keyof typeof actions,
): Promise<IDataObject> {
	const node = ctx.getNode();
	const fail = (message: string) =>
		new NodeOperationError(nodeForError(node), message, { itemIndex });
	const { confirm, label } = actions[operation];
	if (node.retryOnFail) throw fail('Turn off Retry On Fail before changing a room calendar.');
	if (node.parameters[confirm] !== true)
		throw fail('Confirm the selected calendar operation first.');
	const remove = operation === 'deleteCalendar';
	let url: string, id: string | undefined, body: IDataObject | undefined;
	if (operation === 'createCalendar') {
		url = '/api/apps/room_booking/' + appTarget(ctx, itemIndex, 'appInstallationId') + '/calendars';
		let name: unknown, feed: unknown;
		try {
			name = ctx.getNodeParameter('bookingCalendarName', itemIndex, '');
			feed = ctx.getNodeParameter('bookingFeedUrl', itemIndex, '');
		} catch {
			throw fail('Could not evaluate the calendar name or feed URL.');
		}
		if (!nonEmpty(name) || !feedUrl(feed))
			throw fail(
				'Supply a calendar name and an HTTP, HTTPS or webcal feed URL without embedded credentials or fragments.',
			);
		body = { name: name.trim(), ics_url: feed };
	} else {
		const target = bookingTarget(ctx, itemIndex, 'calendar');
		id = target.id;
		if (remove && !id.startsWith('ical:'))
			throw fail(
				'Only iCal calendars can be deleted here. Manage Google and Microsoft calendars in TRMNL.',
			);
		url = target.url + (operation === 'refetchCalendar' ? '/refetches' : '');
		if (operation === 'updateCalendar') {
			let changes: unknown;
			try {
				changes = ctx.getNodeParameter('bookingCalendarChanges', itemIndex, {});
			} catch {
				throw fail('Could not evaluate the selected calendar changes.');
			}
			body = calendarChanges(changes, id.startsWith('ical:'));
			if (!body)
				throw fail(
					'Choose valid changes for this calendar type. Do not set and clear the same value.',
				);
		}
	}
	return requestAccountData<IDataObject>(
		ctx,
		{
			method: remove ? 'DELETE' : operation === 'updateCalendar' ? 'PATCH' : 'POST',
			url,
			...(body ? { body } : {}),
			ignoreHttpStatusErrors: true,
		},
		{
			itemIndex,
			operation,
			resource: 'roomBooking',
			target: 'room calendar',
			write: true,
			operationLabel: label,
		},
		(status, data, envelope) => {
			if (remove)
				return status === 204 && (envelope == null || envelope === '')
					? { success: true, operation, id }
					: undefined;
			if (status !== 200 || !accepted(envelope) || !accepted(data)) return;
			const row = bookingCalendar(data);
			if (!row) return;
			if (operation === 'updateCalendar')
				return row.id === id && body && matchesCalendarChanges(data, body) ? row : undefined;
			if (body)
				return row.kind === 'ical' && row.feed_backed && row.name === body.name ? row : undefined;
			return row.id === id ? row : undefined;
		},
	);
}
