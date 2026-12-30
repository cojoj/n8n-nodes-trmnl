import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { isCalendarDate, isTimeline } from '../helpers/diagnostics';
import { mashupDetails } from '../helpers/mashup';
import { requestAccountData } from '../transport';
import { accepted, nodeForError, requireNumericId } from '../utils';

export async function readMashup(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: 'get' | 'getTimeline',
): Promise<IDataObject> {
	const timeline = operation === 'getTimeline';
	const fail = (message: string) =>
		new NodeOperationError(nodeForError(ctx.getNode()), message, { itemIndex });
	let raw: unknown;
	let date: unknown = '';
	try {
		raw = ctx.getNodeParameter('mashupId', itemIndex, '');
		if (timeline) date = ctx.getNodeParameter('timelineDate', itemIndex, '');
	} catch {
		throw fail('Could not evaluate mashup parameters for this item.');
	}
	const id = requireNumericId(ctx, itemIndex, 'Mashup ID', raw);
	if (date !== '' && !isCalendarDate(date))
		throw fail('Timeline Date must be a valid date in YYYY-MM-DD format.');
	return requestAccountData<IDataObject>(
		ctx,
		{
			method: 'GET',
			url: '/api/mashups/' + id + (timeline ? '/timeline' : ''),
			ignoreHttpStatusErrors: true,
			...(date ? { qs: { date } } : {}),
		},
		{
			resource: 'mashup',
			operation,
			itemIndex,
			target: 'Mashup',
			operationLabel: timeline ? 'reading the mashup timeline' : 'reading the mashup',
		},
		(status, data, body) => {
			if (status !== 200 || !accepted(body) || !accepted(data)) return;
			if (!timeline) return mashupDetails(data, id);
			if (!isTimeline(data, false) || data.date !== (date || data.today)) return;
			const {
				date: day,
				today,
				zone,
				available,
				query_failed,
				truncated,
				check_in,
				recorded,
				expected,
				strip,
			} = data;
			return {
				data: {
					date: day,
					today,
					zone,
					available,
					query_failed,
					truncated,
					check_in,
					recorded,
					expected,
					strip,
				},
			};
		},
	);
}
