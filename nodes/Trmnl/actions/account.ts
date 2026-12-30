import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { nonEmpty } from '../helpers/discovery';
import { buildTrmnlApiError, requestAccountData, resolveAccountCredential } from '../transport';
import { accepted, isObject, nodeForError, requireNumericId } from '../utils';

// /api/me can echo the bearer key. Build a new record from validated scalar fields.
function profile(
	data: unknown,
	includeDetails: boolean,
	key: unknown,
	pending?: IDataObject,
): IDataObject | undefined {
	if (!accepted(data)) return;
	const { id, locale, time_zone, time_zone_iana, utc_offset, title_bar_enabled } = data;
	if (
		typeof id !== 'number' ||
		!Number.isSafeInteger(id) ||
		id < 1 ||
		!nonEmpty(locale) ||
		!nonEmpty(time_zone) ||
		!nonEmpty(time_zone_iana) ||
		typeof utc_offset !== 'number' ||
		!Number.isSafeInteger(utc_offset) ||
		typeof title_bar_enabled !== 'boolean'
	)
		return;
	const result: IDataObject = {
		id,
		locale,
		time_zone,
		time_zone_iana,
		utc_offset,
		title_bar_enabled,
	};
	if (includeDetails) {
		for (const field of [
			'name',
			'email',
			'first_name',
			'last_name',
			'account_name',
			'low_battery_notification_email',
		]) {
			const value = data[field];
			const nullable = field === 'account_name' || field === 'low_battery_notification_email';
			if (typeof value !== 'string' && !(nullable && value === null)) return;
			result[field] = value;
		}
	}
	for (const secret of [key, data.api_key]) {
		if (
			nonEmpty(secret) &&
			[...Object.values(result), ...Object.values(pending ?? {})].some(
				(v) => typeof v === 'string' && v.includes(secret.trim()),
			)
		)
			return;
	}
	return result;
}

export async function getProfile(ctx: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const credential = await resolveAccountCredential(ctx, itemIndex);
	const include = ctx.getNode().parameters.includeProfileDetails === true;
	return requestAccountData(
		ctx,
		{ method: 'GET', url: '/api/me', ignoreHttpStatusErrors: true },
		{
			resource: 'account',
			operation: 'getProfile',
			itemIndex,
			target: 'account',
			operationLabel: 'reading the account profile',
		},
		(status, data, body) =>
			status === 200 && accepted(body)
				? profile(data, include, credential.data?.apiKey)
				: undefined,
		credential,
	);
}

const fields = [
	'account_name',
	'first_name',
	'last_name',
	'locale',
	'low_battery_notification_email',
	'time_zone',
	'title_bar_enabled',
] as const;

function profileChanges(value: unknown, saved: unknown): IDataObject | undefined {
	if (!isObject(value) || !Object.keys(value).length) return;
	const out: IDataObject = {};
	for (const [name, input] of Object.entries(value)) {
		if (name === 'title_bar_enabled') {
			if (typeof input !== 'boolean') return;
			out.title_bar_enabled = input;
		} else if (name === 'clearAccountName' || name === 'clearNotificationEmail') {
			const key = name === 'clearAccountName' ? 'account_name' : 'low_battery_notification_email';
			if (
				input !== true ||
				!isObject(saved) ||
				saved[name] !== true ||
				Object.prototype.hasOwnProperty.call(value, key)
			)
				return;
			out[key] = null;
		} else {
			if (!fields.some((k) => k === name) || !nonEmpty(input) || /[\r\n]/.test(input)) return;
			const text = input.trim();
			if (name === 'low_battery_notification_email' && !/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(text))
				return;
			out[name] = text;
		}
	}
	return out;
}

function matchesProfile(saved: IDataObject, original: IDataObject, changes: IDataObject) {
	if (saved.id !== original.id || saved.email !== original.email) return false;
	if (changes.time_zone === undefined && saved.time_zone_iana !== original.time_zone_iana)
		return false;
	return fields.every((key) => {
		if (key === 'time_zone' && changes.time_zone !== undefined)
			return saved.time_zone === changes.time_zone || saved.time_zone_iana === changes.time_zone;
		return (
			saved[key] ===
			(Object.prototype.hasOwnProperty.call(changes, key) ? changes[key] : original[key])
		);
	});
}

export async function updateProfile(
	ctx: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const node = ctx.getNode();
	const fail = (message: string) =>
		new NodeOperationError(nodeForError(node), message, { itemIndex });
	if (node.retryOnFail) throw fail('Turn off Retry On Fail before updating the profile.');
	if (node.parameters.confirmProfileUpdate !== true)
		throw fail('Enable Confirm Profile Update after you check the account and selected fields.');
	let raw: unknown;
	let changes: IDataObject | undefined;
	try {
		raw = ctx.getNodeParameter('expectedAccountId', itemIndex, '');
		changes = profileChanges(
			ctx.getNodeParameter('profileChanges', itemIndex, {}),
			node.parameters.profileChanges,
		);
	} catch {
		throw fail('Could not evaluate the account ID or profile fields for this item.');
	}
	const id = requireNumericId(ctx, itemIndex, 'Expected Account ID', raw);
	if (!changes)
		throw fail('Select one or more valid profile fields. Do not set and clear the same field.');
	const credential = await resolveAccountCredential(ctx, itemIndex);
	const url = '/api/me';
	const context = {
		itemIndex,
		operation: 'updateProfile',
		resource: 'account',
		target: 'account profile',
	};
	const request = (phase: 'before' | 'write' | 'after') =>
		requestAccountData(
			ctx,
			{
				method: phase === 'write' ? 'PATCH' : 'GET',
				...(phase === 'write' ? { body: changes } : {}),
				url,
				ignoreHttpStatusErrors: true,
			},
			{
				...context,
				write: phase === 'write',
				profilePhase: phase,
				operationLabel:
					phase === 'before'
						? 'checking the account'
						: phase === 'write'
							? 'updating the account profile'
							: 'verifying the account profile',
			},
			(status, data, body) =>
				status === 200 && accepted(body)
					? profile(data, true, credential.data?.apiKey, phase === 'before' ? changes : undefined)
					: undefined,
			credential,
		);
	const original = await request('before');
	if (original.id !== id)
		throw fail('Expected Account ID does not match Get Profile for this credential.');
	const mismatch = () =>
		buildTrmnlApiError(
			ctx,
			itemIndex,
			'Could not verify the profile update. Check Get Profile before repeating it.',
			{ ...context, operationLabel: 'verifying the account profile' },
		);
	const ack = await request('write');
	if (!matchesProfile(ack, original, changes)) throw mismatch();
	const saved = await request('after');
	if (
		!matchesProfile(saved, original, changes) ||
		saved.time_zone_iana !== ack.time_zone_iana ||
		saved.time_zone !== ack.time_zone
	)
		throw mismatch();
	return { operation: context.operation, success: true, id, fields: Object.keys(changes) };
}
