import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, reloadNode } from './helpers/execute-node.mjs';

const { NodeApiError, NodeHelpers, NodeOperationError } = createRequire(import.meta.url)(
	'n8n-workflow',
);
const id = 'bb000000-1100-4000-8000-000000000001';
const summary = {
	id,
	name: 'Booking',
	timezone: null,
	configured: false,
	calendar_count: 0,
	collection_count: 0,
	sync_error_count: 0,
	device_ids: [],
	connected_accounts: {
		google_user: 0,
		google_workspace: 0,
		microsoft_user: 0,
		microsoft_workspace: 0,
	},
	billing: { locked: false, subscription_required: false, subscription_status: null },
};
const billing = {
	locked: false,
	subscription_required: false,
	billable_resource_count: 0,
	amount_in_dollars: { month: 8, year: 80 },
	trial_days: 14,
	grace_until: null,
	subscription: null,
};
const settings = {
	timezone: null,
	time_format: null,
	walk_up_booking_window_days: 1,
	public_bookings: false,
	dark_mode: false,
	show_company_logo: true,
	show_next_meeting: false,
	daily_public_booking_url_rotation: true,
	walk_up_calendar: false,
	company_logo_attached: false,
	color_company_logo_attached: false,
};
const reads = [
	['getSummary', summary, ''],
	['getBilling', billing, '/billing'],
	['getSettings', settings, '/settings'],
];
const params = (operation) => ({ resource: 'roomBooking', operation, appInstallationId: id });
const ok = (data) => ({ statusCode: 200, body: { data } });
function setup(operation, httpResponse, options = {}) {
	const { context, requests } = createExecuteContext({
		parameters: params(operation),
		typeVersion: 1.3,
		httpResponse,
		...options,
	});
	return { context, requests, run: async () => (await new Trmnl().execute.call(context))[0] };
}

describe('Room Booking', () => {
	it('exposes account-only detail reads and retains only active parameters', () => {
		const description = new Trmnl().description;
		assert.match(description.subtitle, /roomBooking: "Room Booking"/);
		for (const typeVersion of [1, 1.1, 1.2, 1.3])
			for (const [op] of reads) {
				const n = reloadNode({
					typeVersion,
					parameters: { ...params(op), confirmUninstallApp: true, fleetDeviceId: '123' },
				});
				assert.deepEqual(n.parameters, params(op));
				assert.deepEqual(
					description.credentials
						.filter((c) => NodeHelpers.displayParameter(n.parameters, c, n, description))
						.map((c) => c.name),
					['trmnlAccountApi'],
				);
			}
	});
	it('reads fixed authenticated URLs and accepts an empty installation', async () => {
		for (const [op, data, path] of reads) {
			const t = setup(op, ok(data));
			assert.deepEqual(await t.run(), [{ json: data, pairedItem: { item: 0 } }]);
			assert.equal(t.requests.length, 1);
			const [{ authentication, options }] = t.requests;
			assert.equal(authentication, 'trmnlAccountApi');
			assert.equal(options.url, 'https://trmnl.com/api/apps/room_booking/' + id + path);
			assert.equal(options.method, 'GET');
			assert.equal(options.disableFollowRedirect, true);
			assert.equal(options.ignoreHttpStatusErrors, true);
		}
	});
	it('never sends malformed installation IDs or follows integration links', async () => {
		for (const [op] of reads)
			for (const value of [null, [id], 1, '../id', id + '?query', 'room_booking']) {
				const t = setup(op, ok({}), { parameters: { ...params(op), appInstallationId: value } });
				await assert.rejects(t.run, NodeOperationError);
				assert.deepEqual(t.requests, []);
			}
	});
	it('keeps prices and subscription details without payment links, identifiers or extras', async () => {
		const subscription = { interval: 'month', status: 'active', billed_quantity: 2 };
		const populated = {
			...billing,
			subscription,
			billable_resource_count: 2,
			grace_until: '2026-03-01T04:30:00Z',
		};
		const t = setup(
			'getBilling',
			ok({
				...populated,
				amount_in_dollars: { ...billing.amount_in_dollars, extra: 'private' },
				checkout_url: 'private',
				portal_url: 'private',
				subscription: { ...subscription, id: 'private' },
			}),
		);
		const [row] = await t.run();
		assert.deepEqual(row.json, populated);
		assert.equal(t.requests.length, 1);
		const configured = {
			...summary,
			configured: true,
			calendar_count: 2,
			device_ids: [1, 2],
			timezone: 'Europe/Warsaw',
		};
		const [s] = await setup(
			'getSummary',
			ok({
				...configured,
				billing: { ...summary.billing, billing_url: 'private' },
				connected_accounts: { ...summary.connected_accounts, extra: 'private' },
			}),
		).run();
		assert.deepEqual(s.json, configured);
		for (const time_format of ['24_hour', '12_hour'])
			for (const walk_up_booking_window_days of [1, 2, 7, 30]) {
				const value = { ...settings, time_format, walk_up_booking_window_days };
				const [r] = await setup('getSettings', ok({ ...value, extra: 'private' })).run();
				assert.deepEqual(r.json, value);
			}
	});
	it('rejects mismatches, bad counts, malformed dates and invalid flags', async () => {
		for (const [op, data, patches] of [
			[
				'getSummary',
				summary,
				[
					{ id: 'xx' },
					{ configured: 1 },
					{ device_ids: [0] },
					{ device_ids: [1, 'bad'] },
					{ connected_accounts: null },
					{ billing: { ...summary.billing, error: 'private' } },
					{ calendar_count: -1 },
					{ timezone: '' },
				],
			],
			[
				'getBilling',
				billing,
				[
					{ amount_in_dollars: { month: 1, year: -1 } },
					{ subscription: [] },
					{ subscription: { interval: 'day', status: 'active', billed_quantity: 1 } },
					{ trial_days: 1.1 },
					{ grace_until: '2026-02-29T00:00:00Z' },
					{ locked: 1 },
				],
			],
			[
				'getSettings',
				settings,
				[
					{ time_format: 'no' },
					{ timezone: 0 },
					{ walk_up_booking_window_days: 3 },
					{ walk_up_calendar: 'false' },
					{ public_bookings: undefined },
				],
			],
		]) {
			for (const patch of [...patches, { success: false }])
				await assert.rejects(setup(op, ok({ ...data, ...patch })).run, NodeApiError);
			await assert.rejects(
				setup(op, { statusCode: 200, body: { data, error: 'private' } }).run,
				NodeApiError,
			);
		}
	});
	it('pairs each item with the correct credential and keeps upstream error details private', async () => {
		for (const [op, data] of reads) {
			const t = setup(op, undefined, {
				inputItems: [{ json: {} }, { json: {} }],
				continueOnFail: true,
				credentialsByItem: ['first', 'second'].map((apiKey) => ({ trmnlAccountApi: { apiKey } })),
			});
			const keys = [];
			t.context.helpers.httpRequestWithAuthentication = async (_auth, _opts, extra) => {
				keys.push(extra.credentialsDecrypted.data.apiKey);
				return keys.length === 1
					? { statusCode: 429, headers: { 'retry-after': '9' }, body: { error: 'private' } }
					: ok(data);
			};
			const rows = await t.run();
			assert.deepEqual(keys, ['first', 'second']);
			assert.deepEqual(
				rows.map((r) => r.pairedItem.item),
				[0, 1],
			);
			assert.equal(rows[0].json.retryAfter, '9');
			assert.equal(rows[0].json.resource, 'roomBooking');
			assert.deepEqual(rows[1].json, data);
			assert.equal(JSON.stringify(rows).includes('private'), false);
		}
	});
});

const screen = {
	name: 'Boardroom',
	bound_device_ids: [4],
	show_booking_qr: true,
	show_company_logo: false,
};
const calendar = {
	...screen,
	id: 'ical:3',
	kind: 'ical',
	timezone: 'Europe/Warsaw',
	feed_backed: true,
	capacity: null,
	booking_mode: null,
	resource_kind: null,
	last_synced_at: null,
	last_sync_error: null,
};
const collection = {
	...screen,
	id: 4,
	collection_type: 'rooms',
	display_layout: 'list',
	resource_ids: ['ical:3', 'microsoft:2'],
};
const integration = {
	id: 1,
	provider: 'google',
	integration_type: 'google_user',
	workspace: false,
	calendar_count: 2,
	selected_calendar_count: 1,
	last_synced_at: null,
	last_attempted_at: '2026-03-10T09:30:00Z',
};
const lists = [
	['listCalendars', calendar, 'calendars'],
	['listCollections', collection, 'collections'],
	['listIntegrations', integration, 'integrations'],
];
const { last_sync_error: _error, ...safeCalendar } = calendar;

describe('Room Booking lists', () => {
	it('exposes authenticated lists and accepts empty installations', async () => {
		for (const [op, , path] of lists) {
			const n = reloadNode({
				typeVersion: 1.3,
				parameters: { ...params(op), confirmUninstallApp: true },
			});
			assert.deepEqual(n.parameters, params(op));
			const t = setup(op, ok([]));
			assert.deepEqual(await t.run(), []);
			assert.equal(t.requests.length, 1);
			const [{ authentication, options }] = t.requests;
			assert.equal(authentication, 'trmnlAccountApi');
			assert.equal(options.url, 'https://trmnl.com/api/apps/room_booking/' + id + '/' + path);
			assert.equal(options.method, 'GET');
			assert.equal(options.disableFollowRedirect, true);
			assert.equal(options.ignoreHttpStatusErrors, true);
		}
	});
	it('keeps only safe fields and reports sync failures without echoing raw messages', async () => {
		const privateFields = Object.fromEntries(
			[
				'label',
				'admin_email',
				'booking_organizer_email',
				'parking_resource_group_id',
				'ics_url',
				'public_booking_token',
				'public_booking_url',
				'url_display_url',
				'extra',
			].map((k) => [k, 'private']),
		);
		for (const [op, row] of lists) {
			const [result] = await setup(
				op,
				ok([{ ...row, ...privateFields, last_sync_error: 'private' }]),
			).run();
			assert.deepEqual(result, {
				json: row === calendar ? { ...safeCalendar, has_sync_error: true } : row,
				pairedItem: { item: 0 },
			});
		}
	});
	it('keeps typed integration IDs distinct and preserves provider order', async () => {
		const rows = ['google', 'microsoft'].flatMap((provider) =>
			[false, true].map((workspace) => ({
				...integration,
				provider,
				workspace,
				integration_type: provider + (workspace ? '_workspace' : '_user'),
			})),
		);
		assert.deepEqual(
			(await setup('listIntegrations', ok(rows)).run()).map((r) => r.json),
			rows,
		);
	});
	it('retains calendar order and pairs every output after a failed input', async () => {
		const t = setup('listCalendars', undefined, {
			inputItems: [{ json: {} }, { json: {} }],
			continueOnFail: true,
		});
		const second = {
			...calendar,
			id: 'google:3',
			kind: 'google',
			booking_mode: 'on_demand',
			feed_backed: false,
			capacity: 4,
			resource_kind: 'room',
		};
		let calls = 0;
		t.context.helpers.httpRequestWithAuthentication = async () =>
			++calls === 1
				? { statusCode: 429, headers: { 'retry-after': '7' }, body: { error: 'private' } }
				: ok([calendar, second]);
		const rows = await t.run();
		assert.equal(rows[0].json.retryAfter, '7');
		assert.deepEqual(
			rows.map((r) => r.pairedItem.item),
			[0, 1, 1],
		);
		assert.deepEqual(rows[1].json, { ...safeCalendar, has_sync_error: false });
		assert.equal(rows[2].json.id, 'google:3');
		assert.equal(JSON.stringify(rows).includes('private'), false);
	});
	it('rejects invalid rows, wrong identifiers and duplicates without partial data', async () => {
		for (const [op, row, patches] of [
			[
				'listCalendars',
				calendar,
				[
					{ kind: 'google' },
					{ id: 'ical:0' },
					{ timezone: 0 },
					{ feed_backed: 1 },
					{ resource_kind: 1 },
					{ capacity: -1 },
					{ last_sync_error: {} },
					{ booking_mode: 'invalid' },
					{ last_synced_at: 'bad' },
					{ bound_device_ids: [-1] },
				],
			],
			[
				'listCollections',
				collection,
				[
					{ resource_ids: ['ical:3', '../'] },
					{ collection_type: 'invalid' },
					{ display_layout: 'bad' },
					{ name: '' },
					{ show_booking_qr: 0 },
					{ show_company_logo: 1 },
				],
			],
			[
				'listIntegrations',
				integration,
				[
					{ provider: 'microsoft' },
					{ integration_type: 'bad' },
					{ workspace: 0 },
					{ calendar_count: -1 },
					{ selected_calendar_count: '1' },
					{ last_attempted_at: 'bad' },
					{ last_synced_at: 'bad' },
				],
			],
		]) {
			for (const patch of [...patches, { id: 0 }, { success: false }, { error: 'private' }])
				await assert.rejects(setup(op, ok([{ ...row, ...patch }])).run, NodeApiError);
			for (const data of [null, {}, [row, row], [row, null], [row, { error: 'private' }]])
				await assert.rejects(setup(op, ok(data)).run, NodeApiError);
		}
	});
});

const write = {
	...params('updateSettings'),
	confirmBookingSettings: true,
	bookingZone: 'keep',
	bookingChanges: { darkMode: false },
};
function update(changes = {}, response = ok(settings), options = {}) {
	return setup('updateSettings', response, { parameters: { ...write, ...changes }, ...options });
}

describe('Room Booking settings updates', () => {
	it('preserves selected false values and drops stale inputs on workflow reload', async () => {
		for (const typeVersion of [1, 1.1, 1.2, 1.3]) {
			const { parameters } = reloadNode({
				typeVersion,
				parameters: { ...write, bookingZoneName: 'stale' },
			});
			assert.deepEqual(parameters, write);
			const t = update(parameters, ok(settings), { typeVersion });
			const [result] = await t.run();
			assert.deepEqual(result.json, { success: true, operation: 'updateSettings', id });
			assert.equal(t.requests.length, 1);
			const [{ options, authentication }] = t.requests;
			assert.equal(options.method, 'PATCH');
			assert.equal(options.url, 'https://trmnl.com/api/apps/room_booking/' + id + '/settings');
			assert.equal(authentication, 'trmnlAccountApi');
			assert.equal(options.ignoreHttpStatusErrors, true);
			assert.equal(options.disableFollowRedirect, true);
			assert.deepEqual(options.body, { dark_mode: false });
		}
	});
	it('maps every setting and keeps unselected values out of the request', async () => {
		const patch = {
			timezone: 'Europe/Warsaw',
			time_format: '24_hour',
			public_bookings: true,
			walk_up_booking_window_days: 7,
			walk_up_calendar: true,
			show_next_meeting: true,
			daily_public_booking_url_rotation: false,
			show_company_logo: false,
			dark_mode: true,
		};
		const changes = {
			bookingZone: 'custom',
			bookingZoneName: ' Europe/Warsaw ',
			bookingChanges: {
				windowDays: 7,
				publicBookings: true,
				timeFormat: '24_hour',
				walkUp: true,
				showNext: true,
				dailyRotation: false,
				showLogo: false,
				darkMode: true,
			},
		};
		const t = update(changes, ok({ ...settings, ...patch }));
		await t.run();
		assert.deepEqual(t.requests[0].options.body, patch);
		const reset = update({
			bookingChanges: { timeFormat: 'auto' },
			bookingZone: 'owner',
			bookingZoneName: 'stale',
		});
		await reset.run();
		assert.deepEqual(reset.requests[0].options.body, { time_format: null, timezone: null });
	});
	it('blocks invalid targets, changes, confirmations and automatic retries before HTTP', async () => {
		for (const changes of [
			{ confirmBookingSettings: false },
			{ confirmBookingSettings: '={{ true }}' },
			{ appInstallationId: '../' },
			{ bookingZone: 'custom', bookingZoneName: 'nope' },
			{ bookingZone: 'custom', bookingZoneName: '' },
			{ bookingZone: 'custom', bookingZoneName: 3 },
			{ bookingZone: '={{ "owner" }}' },
			...[
				{},
				null,
				[],
				{ unknown: true },
				{ publicBookings: 1 },
				{ darkMode: 'false' },
				{ timeFormat: null },
				{ windowDays: 3 },
				{ windowDays: '7' },
				{ showLogo: undefined },
			].map((bookingChanges) => ({ bookingChanges })),
		]) {
			const t = update(changes);
			await assert.rejects(t.run, NodeOperationError);
			assert.equal(t.requests.length, 0);
		}
		const retry = update();
		retry.context.getNode().retryOnFail = true;
		await assert.rejects(retry.run, /Retry On Fail/);
		assert.equal(retry.requests.length, 0);
		const expression = update();
		const get = expression.context.getNodeParameter;
		expression.context.getNodeParameter = (k, ...args) => {
			if (k === 'bookingChanges') throw new Error('private');
			return get(k, ...args);
		};
		await assert.rejects(
			expression.run,
			(e) => e instanceof NodeOperationError && !JSON.stringify(e).includes('private'),
		);
		assert.equal(expression.requests.length, 0);
	});
	it('requires an exact acknowledgment and gives operation-specific errors', async () => {
		for (const [response, pattern] of [
			[ok({ ...settings, dark_mode: true }), /Get Settings/],
			[ok({ ...settings, walk_up_calendar: null }), /Get Settings/],
			[{ statusCode: 204 }, /Get Settings/],
			[{ statusCode: 402 }, /Get Billing/],
			[{ statusCode: 403 }, /apps/],
			[{ statusCode: 422 }, /IANA/],
			[{ statusCode: 429 }, /Get Settings/],
			[{ statusCode: 503 }, /Get Settings/],
		]) {
			const t = update({}, response);
			await assert.rejects(t.run, (e) => e instanceof NodeApiError && pattern.test(e.message));
			assert.equal(t.requests.length, 1);
		}
	});
	it('pairs failures and independently evaluated changes without replaying writes', async () => {
		const t = update({}, ok(settings), {
			continueOnFail: true,
			inputItems: [{ json: {} }, { json: {} }],
			parametersByItem: [
				{ ...write, bookingChanges: { windowDays: 3 } },
				{ ...write, bookingChanges: { showLogo: true } },
			],
		});
		const [bad, good] = await t.run();
		assert.ok(bad.json.error);
		assert.equal(bad.pairedItem.item, 0);
		assert.equal(good.pairedItem.item, 1);
		assert.equal(good.json.success, true);
		assert.equal(t.requests.length, 1);
		assert.deepEqual(t.requests[0].options.body, { show_company_logo: true });
	});
});
