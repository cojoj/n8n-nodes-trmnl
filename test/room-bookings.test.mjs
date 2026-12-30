import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, reloadNode } from './helpers/execute-node.mjs';
const { NodeApiError, NodeOperationError } = createRequire(import.meta.url)('n8n-workflow');
const installation = 'bb000000-1100-4000-8000-000000000001';
const calendarId = 'ical:81';
const root = 'https://trmnl.com/api/apps/room_booking/' + installation + '/calendars/' + calendarId;
const event = {
	id: 1,
	source: 'external',
	booked_with_trmnl: false,
	starts_at: '2026-03-04T10:00:00+02:00',
	ends_at: '2026-03-04T11:00:00+02:00',
	status: 'confirmed',
	all_day: false,
};
const title = 'Private appointment';
const calendar = {
	id: calendarId,
	kind: 'ical',
	name: 'Boardroom',
	timezone: 'Europe/Warsaw',
	feed_backed: true,
	capacity: null,
	booking_mode: null,
	resource_kind: null,
	last_synced_at: null,
	last_sync_error: null,
	show_booking_qr: false,
	show_company_logo: true,
	bound_device_ids: [],
	current_booking: { ...event, title },
	upcoming_bookings: [{ ...event, id: 2, title: null }],
	ics_url: 'private',
	public_booking_token: 'private',
};
const params = (operation) => ({
	resource: 'roomBooking',
	operation,
	appInstallationId: installation,
	bookingCalendarId: calendarId,
});
const ok = (data) => ({ statusCode: 200, body: { data } });
function setup(operation, httpResponse, options = {}) {
	const { context, requests } = createExecuteContext({
		typeVersion: 1.3,
		parameters: params(operation),
		httpResponse,
		...options,
	});
	return { context, requests, run: async () => (await new Trmnl().execute.call(context))[0] };
}
describe('Room Booking calendar and booking reads', () => {
	it('validates the target before evaluating a window and keeps expression failures private', async () => {
		for (const id of ['../', calendarId]) {
			const t = setup('listBookings', ok([]), {
				parameters: { ...params('listBookings'), bookingCalendarId: id },
			});
			const get = t.context.getNodeParameter;
			let evaluated = false;
			t.context.getNodeParameter = (key, ...args) => {
				if (key === 'bookingWindow') {
					evaluated = true;
					throw new Error('private');
				}
				return get(key, ...args);
			};
			await assert.rejects(
				t.run,
				(e) => e instanceof NodeOperationError && !JSON.stringify(e).includes('private'),
			);
			assert.equal(evaluated, id === calendarId);
			assert.equal(t.requests.length, 0);
		}
	});
	it('distinguishes sub-millisecond windows across offsets', async () => {
		const from = '2026-03-04T10:00:00.123111+02:00';
		const to = '2026-03-04T08:00:00.123112Z';
		const read = (bookingWindow) =>
			setup('listBookings', ok([]), { parameters: { ...params('listBookings'), bookingWindow } });
		await read({ from, to }).run();
		await assert.rejects(read({ from: to, to: from }).run, NodeOperationError);
		await assert.rejects(
			read({ from, to: '2026-03-04T08:00:00.1231110Z' }).run,
			NodeOperationError,
		);
		await assert.rejects(
			setup('listBookings', ok([{ ...event, starts_at: to, ends_at: from }])).run,
			NodeApiError,
		);
	});
	it('exposes an optional window only on List Bookings and omits titles by default', async () => {
		for (const operation of ['getCalendar', 'listBookings']) {
			const bookingWindow = { status: 'cancelled', from: event.starts_at, to: event.ends_at };
			const n = reloadNode({
				typeVersion: 1.3,
				parameters: { ...params(operation), bookingWindow, confirmBookingSettings: true },
			});
			assert.equal(n.parameters.includeBookingTitles, false);
			assert.equal(n.parameters.confirmBookingSettings, undefined);
			assert.deepEqual(
				n.parameters.bookingWindow,
				operation === 'listBookings' ? bookingWindow : undefined,
			);
			const list = operation === 'listBookings';
			const t = setup(operation, ok(list ? [{ ...event, title }] : calendar));
			const [r] = await t.run();
			assert.equal(JSON.stringify(r).toLowerCase().includes('private'), false);
			if (list) assert.deepEqual(r.json, event);
			else {
				assert.deepEqual(r.json.current_booking, event);
				assert.deepEqual(r.json.upcoming_bookings, [{ ...event, id: 2 }]);
			}
			const [{ options, authentication }] = t.requests;
			assert.equal(options.url, list ? root + '/bookings' : root);
			assert.deepEqual(options.qs, list ? { status: 'confirmed' } : undefined);
			assert.equal(options.method, 'GET');
			assert.equal(authentication, 'trmnlAccountApi');
			assert.equal(options.disableFollowRedirect, true);
			assert.equal(options.ignoreHttpStatusErrors, true);
		}
	});
	it('requires a fixed opt-in for private titles at every level and accepts idle rooms', async () => {
		for (const value of [true, '={{ true }}', 1]) {
			const [r] = await setup('getCalendar', ok(calendar), {
				parameters: { ...params('getCalendar'), includeBookingTitles: value },
			}).run();
			assert.equal(r.json.current_booking.title, value === true ? title : undefined);
			assert.equal(r.json.upcoming_bookings[0].title, value === true ? null : undefined);
			assert.equal(r.json.ics_url, undefined);
		}
		const [idle] = await setup(
			'getCalendar',
			ok({ ...calendar, current_booking: null, upcoming_bookings: [] }),
		).run();
		assert.equal(idle.json.current_booking, null);
		assert.deepEqual(idle.json.upcoming_bookings, []);
		assert.deepEqual(await setup('listBookings', ok([])).run(), []);
	});
	it('sends exact window boundaries and filters without rounding timestamps', async () => {
		const bookingWindow = {
			from: '2026-03-04T09:00:00.123456+02:00',
			to: '2026-03-05T13:00:00Z',
			status: 'cancelled',
		};
		const data = [{ ...event, status: 'cancelled', title }];
		const t = setup('listBookings', ok(data), {
			parameters: { ...params('listBookings'), bookingWindow, includeBookingTitles: true },
		});
		assert.deepEqual(
			(await t.run()).map((r) => r.json),
			data,
		);
		assert.deepEqual(t.requests[0].options.qs, bookingWindow);
	});
	it('rejects invalid IDs, malformed dates and reversed windows before HTTP', async () => {
		for (const patch of [
			...['../', 'ical:01', 'cal:3', 'microsoft:2?query', 1].map((bookingCalendarId) => ({
				bookingCalendarId,
			})),
			...[
				null,
				[],
				{ unknown: true },
				{ from: '2026-02-29T11:11:11Z' },
				{ to: '2026-03-12' },
				{ from: event.starts_at, to: '2026-03-04T07:59:59Z' },
				{ status: 'all' },
			].map((bookingWindow) => ({ bookingWindow })),
		]) {
			const t = setup('listBookings', ok([]), {
				parameters: { ...params('listBookings'), ...patch },
			});
			await assert.rejects(t.run, NodeOperationError);
			assert.equal(t.requests.length, 0);
		}
		const expression = setup('getCalendar', ok(calendar));
		const get = expression.context.getNodeParameter;
		expression.context.getNodeParameter = (k, ...args) => {
			if (k === 'bookingCalendarId') throw new Error('private');
			return get(k, ...args);
		};
		await assert.rejects(
			expression.run,
			(e) => e instanceof NodeOperationError && !JSON.stringify(e).includes('private'),
		);
		assert.equal(expression.requests.length, 0);
	});
	it('rejects incomplete or mismatched results without returning partial records', async () => {
		for (const patch of [
			{ id: 'ical:5' },
			{ kind: 'google' },
			{ current_booking: undefined },
			{ current_booking: { ...event, status: 'cancelled' } },
			{ upcoming_bookings: null },
			{ upcoming_bookings: [event, event] },
			{ success: false },
		]) {
			await assert.rejects(setup('getCalendar', ok({ ...calendar, ...patch })).run, NodeApiError);
		}
		for (const change of [
			{ id: 0 },
			{ all_day: 1 },
			{ source: 'unknown' },
			{ status: 'cancelled' },
			{ booked_with_trmnl: 1 },
			{ ends_at: 'bad' },
			{ starts_at: 'bad' },
			{ starts_at: '2026-04-04T10:00:00Z' },
			{ error: 'private' },
		]) {
			await assert.rejects(
				setup('listBookings', ok([event, { ...event, id: 2, ...change }])).run,
				NodeApiError,
			);
		}
		await assert.rejects(
			setup('listBookings', ok([{ ...event, title: {} }]), {
				parameters: { ...params('listBookings'), includeBookingTitles: true },
			}).run,
			NodeApiError,
		);
		await assert.rejects(setup('listBookings', { statusCode: 422 }).run, /window/);
	});
	it('pairs multiple events with the right input after a failed read', async () => {
		const t = setup('listBookings', undefined, {
			inputItems: [{ json: {} }, { json: {} }],
			continueOnFail: true,
		});
		let calls = 0;
		t.context.helpers.httpRequestWithAuthentication = async () =>
			++calls === 1
				? { statusCode: 429, headers: { 'retry-after': '9' }, body: { error: title } }
				: ok([event, { ...event, id: 2 }]);
		const rows = await t.run();
		assert.deepEqual(
			rows.map((x) => x.pairedItem.item),
			[0, 1, 1],
		);
		assert.equal(rows[0].json.retryAfter, '9');
		assert.equal(JSON.stringify(rows).includes(title), false);
	});
});
