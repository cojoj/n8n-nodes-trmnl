import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { bookingScreens } from '../helpers/bookingScreens';
import { screenAssigned } from '../helpers/bookingLists';
import { requestAccountData, resolveAccountCredential } from '../transport';
import { accepted, nodeForError, requireNumericId } from '../utils';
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

export async function removeBookingScreen(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: 'removeCalendarScreen' | 'removeCollectionScreen',
): Promise<IDataObject> {
	const node = ctx.getNode();
	const fail = (message: string) =>
		new NodeOperationError(nodeForError(node), message, { itemIndex });
	const calendar = operation === 'removeCalendarScreen';
	const target = calendar ? 'calendar' : 'collection';
	const confirm = calendar ? 'confirmRemoveCalendarScreen' : 'confirmRemoveCollectionScreen';
	if (node.retryOnFail) throw fail('Turn off Retry On Fail before removing a screen.');
	if (node.parameters[confirm] !== true) throw fail('Confirm the selected screen removal first.');
	const mode = node.parameters.bookingScreenTarget;
	if (mode !== 'device' && mode !== 'url') throw fail('Choose a device or a browser display.');
	let device: number | 'url' = 'url';
	if (mode === 'device') {
		let raw: unknown;
		try {
			raw = ctx.getNodeParameter('bookingDeviceId', itemIndex, '');
		} catch {
			throw fail('Could not evaluate Device ID for this item.');
		}
		device = requireNumericId(ctx, itemIndex, 'Device ID', raw);
	}
	const { id, listUrl, url } = bookingTarget(ctx, itemIndex, target);
	const credential = await resolveAccountCredential(ctx, itemIndex);
	const context = { resource: 'roomBooking', operation, target, itemIndex };
	const assigned = (phase: 'before' | 'after') =>
		requestAccountData(
			ctx,
			{ method: 'GET', url: listUrl, ignoreHttpStatusErrors: true },
			{
				...context,
				screenPhase: phase,
				operationLabel:
					phase === 'before' ? 'checking the screen assignment' : 'verifying screen removal',
			},
			(status, data, body) => {
				if (status !== 200 || !accepted(body)) return;
				const present = screenAssigned(data, target, id, device);
				if (phase === 'after' && present) return;
				return present;
			},
			credential,
		);
	const wasAssigned = await assigned('before');
	await requestAccountData(
		ctx,
		{ method: 'DELETE', url: url + '/devices/' + device, ignoreHttpStatusErrors: true },
		{
			...context,
			write: true,
			screenPhase: 'write',
			operationLabel: 'removing the ' + target + ' screen',
		},
		(status, _data, body) => (status === 204 && (body == null || body === '') ? true : undefined),
		credential,
	);
	await assigned('after');
	return {
		success: true,
		operation,
		id: calendar ? id : Number(id),
		device_id: device,
		was_assigned: wasAssigned,
	};
}
