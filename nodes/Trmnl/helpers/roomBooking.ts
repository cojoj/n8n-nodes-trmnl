import { accepted, count } from '../utils';
import { isTimestamp } from './diagnostics';
import { nonEmpty } from './discovery';

export function bookingSummary(data: unknown, id: string) {
	if (!accepted(data) || !accepted(data.connected_accounts) || !accepted(data.billing)) return;
	const {
		name,
		timezone,
		configured,
		calendar_count,
		collection_count,
		sync_error_count,
		device_ids,
	} = data;
	const { google_user, google_workspace, microsoft_user, microsoft_workspace } =
		data.connected_accounts;
	const { locked, subscription_required, subscription_status } = data.billing;
	if (
		typeof data.id !== 'string' ||
		data.id.toLowerCase() !== id ||
		!nonEmpty(name) ||
		(timezone !== null && !nonEmpty(timezone)) ||
		typeof configured !== 'boolean' ||
		!count(calendar_count) ||
		!count(collection_count) ||
		!count(sync_error_count) ||
		!count(google_user) ||
		!count(google_workspace) ||
		!count(microsoft_user) ||
		!count(microsoft_workspace) ||
		!Array.isArray(device_ids) ||
		!device_ids.every((v) => count(v) && v > 0) ||
		typeof locked !== 'boolean' ||
		typeof subscription_required !== 'boolean' ||
		(subscription_status !== null && !nonEmpty(subscription_status))
	)
		return;
	return {
		id,
		name,
		timezone,
		configured,
		calendar_count,
		collection_count,
		sync_error_count,
		device_ids,
		connected_accounts: { google_user, google_workspace, microsoft_user, microsoft_workspace },
		billing: { locked, subscription_required, subscription_status },
	};
}

export function bookingBilling(data: unknown) {
	if (!accepted(data) || !accepted(data.amount_in_dollars)) return;
	const {
		locked,
		subscription_required,
		billable_resource_count,
		trial_days,
		grace_until,
		subscription,
	} = data;
	const { month, year } = data.amount_in_dollars;
	if (
		typeof locked !== 'boolean' ||
		typeof subscription_required !== 'boolean' ||
		!count(billable_resource_count) ||
		!count(trial_days) ||
		!count(month) ||
		!count(year) ||
		(grace_until !== null && !isTimestamp(grace_until))
	)
		return;
	const result = {
		locked,
		subscription_required,
		billable_resource_count,
		trial_days,
		grace_until,
		amount_in_dollars: { month, year },
	};
	if (subscription === null) return { ...result, subscription: null };
	if (!accepted(subscription)) return;
	const { interval, status, billed_quantity } = subscription;
	if ((interval !== 'month' && interval !== 'year') || !nonEmpty(status) || !count(billed_quantity))
		return;
	return { ...result, subscription: { interval, status, billed_quantity } };
}

export function bookingSettings(data: unknown) {
	if (!accepted(data)) return;
	const { timezone, time_format, walk_up_booking_window_days: days } = data;
	if (
		(timezone !== null && !nonEmpty(timezone)) ||
		(time_format !== null && time_format !== '24_hour' && time_format !== '12_hour') ||
		typeof days !== 'number' ||
		![1, 2, 7, 30].includes(days)
	)
		return;
	const flags: Record<string, boolean> = {};
	for (const key of [
		'public_bookings',
		'dark_mode',
		'show_company_logo',
		'show_next_meeting',
		'daily_public_booking_url_rotation',
		'walk_up_calendar',
		'company_logo_attached',
		'color_company_logo_attached',
	]) {
		const value = data[key];
		if (typeof value !== 'boolean') return;
		flags[key] = value;
	}
	return { timezone, time_format, walk_up_booking_window_days: days, ...flags };
}

// These URLs describe a browser form. Do not follow either link or submit the form.
export function bookingConnection(data: unknown, id: string, type: string) {
	if (!accepted(data) || data.method !== 'POST') return;
	const { url, method, integrations_url } = data;
	if (
		url !== 'https://trmnl.com/auth/' + type + '?installation_id=' + id ||
		integrations_url !== 'https://trmnl.com/apps/room-booking/' + id + '/integrations'
	)
		return;
	return { url, method, integrations_url };
}
