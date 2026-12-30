import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { nonEmpty } from '../helpers/discovery';
import { mashupDetails, mashupChanges, verifiesMashup } from '../helpers/mashup';
import { buildTrmnlApiError, requestAccountData, resolveAccountCredential } from '../transport';
import { accepted, nodeForError, requireNumericId } from '../utils';

type Operation = 'update' | 'resetHealth';

export async function changeMashup(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: Operation,
): Promise<IDataObject> {
	const node = ctx.getNode();
	const fail = (message: string) =>
		new NodeOperationError(nodeForError(node), message, { itemIndex });
	if (node.retryOnFail) throw fail('Turn off Retry On Fail before changing a mashup.');
	const reset = operation === 'resetHealth';
	if (node.parameters[reset ? 'confirmMashupReset' : 'confirmMashupUpdate'] !== true)
		throw fail('Confirm the selected mashup change first.');
	const param = (name: string): unknown => {
		try {
			return ctx.getNodeParameter(name, itemIndex, '');
		} catch {
			throw fail('Could not evaluate the ' + name + ' parameter for this item.');
		}
	};
	const id = requireNumericId(ctx, itemIndex, 'Mashup ID', param('mashupId'));
	const version = reset ? undefined : param('mashupVersion');
	const changes: IDataObject | undefined = reset ? {} : mashupChanges(param('mashupChanges'));
	if (!reset && !nonEmpty(version)) throw fail('Supply the version from Mashup Get.');
	if (!changes)
		throw fail(
			'Supply one or more valid mashup changes. Use unique position keys, positive integer plugin setting IDs and supported text scales.',
		);
	const url = '/api/mashups/' + id;
	const credential = await resolveAccountCredential(ctx, itemIndex);
	const context = { resource: 'mashup', operation, itemIndex, target: 'Mashup' };
	const read = (phase: 'before' | 'after') =>
		requestAccountData(
			ctx,
			{ method: 'GET', url, ignoreHttpStatusErrors: true },
			{
				...context,
				operationLabel: phase === 'before' ? 'checking the mashup' : 'verifying the mashup change',
				mashupPhase: phase,
			},
			(status, data, body) =>
				status === 200 && accepted(body) && accepted(data) ? mashupDetails(data, id) : undefined,
			credential,
		);
	const before = await read('before');
	if (!reset && version !== before.version)
		throw fail(
			'This version is stale. Read Mashup Get and review the current positions before updating.',
		);
	for (const group of ['contents', 'text_scales']) {
		if (Object.keys(changes[group] ?? {}).some((p) => !before.positions.includes(p)))
			throw fail('Use positions from Mashup Get. No update was sent.');
	}
	const mismatch = () =>
		buildTrmnlApiError(
			ctx,
			itemIndex,
			'Could not verify the mashup change. Check Mashup Get before repeating it.',
			{ ...context, operationLabel: 'verifying the mashup change' },
		);
	const ack = await requestAccountData<IDataObject>(
		ctx,
		{
			...(reset
				? { method: 'POST' as const, url: url + '/health_resets' }
				: { method: 'PATCH' as const, url, body: { ...changes, version: before.version } }),
			ignoreHttpStatusErrors: true,
		},
		{
			...context,
			operationLabel: reset ? 'resetting mashup health' : 'updating the mashup',
			write: true,
			mashupPhase: 'write',
		},
		(status, data, body) => {
			if (status !== 200 || !accepted(body) || !accepted(data)) return;
			if (reset) return data.success === true ? { success: true } : undefined;
			return mashupDetails(data, id);
		},
		credential,
	);
	if (!reset && !verifiesMashup(before, changes, ack)) throw mismatch();
	const saved = await read('after');
	if (
		!verifiesMashup(before, changes, saved) ||
		(reset
			? saved.state !== 'healthy' || saved.error_retry_count !== 0
			: saved.version !== ack.version)
	)
		throw mismatch();
	return { operation, success: true, id, version: saved.version };
}
