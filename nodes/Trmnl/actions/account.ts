import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';

import { nonEmpty } from '../helpers/discovery';
import { requestAccountData, resolveAccountCredential } from '../transport';
import { accepted } from '../utils';

// /api/me can echo the bearer key. Build a new record from validated scalar fields.
function profile(data: unknown, includeDetails: boolean, key: unknown): IDataObject | undefined {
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
			Object.values(result).some((v) => typeof v === 'string' && v.includes(secret.trim()))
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
