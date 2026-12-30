import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { bookingCollection } from '../helpers/bookingLists';
import { collectionChanges, matchesCollection } from '../helpers/collectionChanges';
import { requestAccountData } from '../transport';
import { accepted, nodeForError } from '../utils';
import { appTarget } from './app';
import { bookingTarget } from './bookingTarget';

const actions = {
	createCollection: {
		confirm: 'confirmCreateCollection',
		label: 'creating a room calendar collection',
		method: 'POST',
	},
	deleteCollection: {
		confirm: 'confirmDeleteCollection',
		label: 'deleting a room calendar collection',
		method: 'DELETE',
	},
	updateCollection: {
		confirm: 'confirmUpdateCollection',
		label: 'updating a room calendar collection',
		method: 'PATCH',
	},
} as const;

export async function changeBookingCollection(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: keyof typeof actions,
): Promise<IDataObject> {
	const node = ctx.getNode();
	const fail = (message: string) =>
		new NodeOperationError(nodeForError(node), message, { itemIndex });
	const { confirm, label, method } = actions[operation];
	if (node.retryOnFail)
		throw fail('Turn off Retry On Fail before changing a room calendar collection.');
	if (node.parameters[confirm] !== true)
		throw fail('Confirm the selected collection operation first.');
	const target =
		method === 'POST'
			? {
					url:
						'/api/apps/room_booking/' +
						appTarget(ctx, itemIndex, 'appInstallationId') +
						'/collections',
					id: undefined,
				}
			: bookingTarget(ctx, itemIndex, 'collection');
	let body: IDataObject | undefined;
	if (method !== 'DELETE') {
		let fields: unknown;
		try {
			fields = ctx.getNodeParameter('bookingCollectionFields', itemIndex, {});
		} catch {
			throw fail('Could not evaluate the selected collection fields.');
		}
		body = collectionChanges(fields, method === 'POST');
		if (!body)
			throw fail(
				'Choose valid fields. A new collection needs a name and at least one full calendar ID. Do not repeat IDs.',
			);
	}
	return requestAccountData<IDataObject>(
		ctx,
		{ method, url: target.url, ...(body ? { body } : {}), ignoreHttpStatusErrors: true },
		{
			itemIndex,
			operation,
			resource: 'roomBooking',
			target: 'calendar collection',
			write: true,
			operationLabel: label,
		},
		(status, data, envelope) => {
			if (method === 'DELETE')
				return status === 204 && (envelope == null || envelope === '')
					? { success: true, operation, id: Number(target.id) }
					: undefined;
			if (status !== 200 || !accepted(envelope) || !accepted(data)) return;
			const row = bookingCollection(data);
			if (!row || (target.id !== undefined && String(row.id) !== target.id)) return;
			return body && matchesCollection(row, body) ? row : undefined;
		},
	);
}
