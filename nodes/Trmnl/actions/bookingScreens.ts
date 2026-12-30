import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { bookingScreens } from '../helpers/bookingScreens';
import { requestAccountData } from '../transport';
import { accepted } from '../utils';
import { bookingTarget } from './bookingTarget';

export async function listBookingScreens(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: 'listCalendarScreens' | 'listCollectionScreens',
): Promise<IDataObject[]> {
	const calendar = operation === 'listCalendarScreens';
	const target = calendar ? 'calendar' : 'collection';
	const { url } = bookingTarget(ctx, itemIndex, target);
	const include = ctx.getNode().parameters.includeBookingScreenUrl === true;
	return requestAccountData(
		ctx,
		{
			method: 'GET',
			url: url + '/screens',
			ignoreHttpStatusErrors: true,
		},
		{
			itemIndex,
			operation,
			resource: 'roomBooking',
			target,
			operationLabel: calendar ? 'listing calendar screens' : 'listing collection screens',
		},
		(status, data, body) =>
			status === 200 && accepted(body) ? bookingScreens(data, include) : undefined,
	);
}
