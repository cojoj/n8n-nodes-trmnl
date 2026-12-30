import type { IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { calendarId } from '../helpers/bookingLists';
import { nodeForError, requireNumericId } from '../utils';
import { appTarget } from './app';

export function bookingTarget(
	ctx: IExecuteFunctions,
	itemIndex: number,
	target: 'calendar' | 'collection',
) {
	const installation = appTarget(ctx, itemIndex, 'appInstallationId');
	const fail = (message: string) =>
		new NodeOperationError(nodeForError(ctx.getNode()), message, { itemIndex });
	const calendar = target === 'calendar';
	let raw: unknown;
	try {
		raw = ctx.getNodeParameter(
			calendar ? 'bookingCalendarId' : 'bookingCollectionId',
			itemIndex,
			'',
		);
	} catch {
		throw fail('Could not evaluate the calendar or collection ID.');
	}
	const listUrl =
		'/api/apps/room_booking/' + installation + (calendar ? '/calendars' : '/collections');
	if (calendar) {
		if (!calendarId(raw)) throw fail('Use a Calendar ID from List Calendars, for example ical:12.');
		return { id: raw, listUrl, url: listUrl + '/' + raw };
	}
	const id = String(requireNumericId(ctx, itemIndex, 'Collection ID', raw));
	return { id, listUrl, url: listUrl + '/' + id };
}
