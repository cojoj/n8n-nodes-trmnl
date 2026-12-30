import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { calendarId } from '../helpers/bookingLists';
import { bookingScreens } from '../helpers/bookingScreens';
import { requestAccountData } from '../transport';
import { accepted, nodeForError, requireNumericId } from '../utils';
import { appTarget } from './app';

export async function listBookingScreens(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: 'listCalendarScreens' | 'listCollectionScreens',
): Promise<IDataObject[]> {
	const node = ctx.getNode();
	const installation = appTarget(ctx, itemIndex, 'appInstallationId');
	const calendar = operation === 'listCalendarScreens';
	const include = node.parameters.includeBookingScreenUrl === true;
	let id: unknown;
	try {
		id = ctx.getNodeParameter(
			calendar ? 'bookingCalendarId' : 'bookingCollectionId',
			itemIndex,
			'',
		);
	} catch {
		throw new NodeOperationError(
			nodeForError(node),
			'Could not evaluate the calendar or collection ID.',
			{ itemIndex },
		);
	}
	let path: string;
	if (calendar) {
		if (!calendarId(id))
			throw new NodeOperationError(
				nodeForError(node),
				'Use a Calendar ID from List Calendars, for example ical:12.',
				{ itemIndex },
			);
		path = 'calendars/' + id;
	} else path = 'collections/' + requireNumericId(ctx, itemIndex, 'Collection ID', id);
	return requestAccountData(
		ctx,
		{
			method: 'GET',
			url: '/api/apps/room_booking/' + installation + '/' + path + '/screens',
			ignoreHttpStatusErrors: true,
		},
		{
			itemIndex,
			operation,
			resource: 'roomBooking',
			target: calendar ? 'calendar' : 'collection',
			operationLabel: calendar ? 'listing calendar screens' : 'listing collection screens',
		},
		(status, data, body) =>
			status === 200 && accepted(body) ? bookingScreens(data, include) : undefined,
	);
}
