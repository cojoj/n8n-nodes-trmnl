import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, reloadNode } from './helpers/execute-node.mjs';
const { NodeApiError, NodeOperationError } = createRequire(import.meta.url)('n8n-workflow');
const installation = 'bb000000-1100-4000-8000-000000000001';
const root = 'https://trmnl.com/api/apps/room_booking/' + installation + '/calendars';
const feed = 'https://example.test/team.ics?token=private';
const calendar = {
	id: 'ical:3',
	kind: 'ical',
	name: 'Room',
	timezone: 'Etc/UTC',
	feed_backed: true,
	capacity: null,
	booking_mode: null,
	resource_kind: null,
	last_synced_at: null,
	last_sync_error: null,
	show_booking_qr: false,
	show_company_logo: true,
	bound_device_ids: [],
};
const base = { resource: 'roomBooking', appInstallationId: installation };
const add = {
	...base,
	operation: 'createCalendar',
	confirmCreateCalendar: true,
	bookingCalendarName: 'Room',
	bookingFeedUrl: feed,
};
const remove = {
	...base,
	operation: 'deleteCalendar',
	confirmDeleteCalendar: true,
	bookingCalendarId: calendar.id,
};
const refresh = {
	...base,
	operation: 'refetchCalendar',
	confirmRefetchCalendar: true,
	bookingCalendarId: calendar.id,
};
const actions = [add, remove, refresh];
const ok = (data) => ({ statusCode: 200, body: { data } });
function setup(parameters, httpResponse = ok(calendar), options = {}) {
	const { context, requests } = createExecuteContext({
		parameters,
		typeVersion: 1.3,
		httpResponse,
		...options,
	});
	return { context, requests, run: async () => (await new Trmnl().execute.call(context))[0] };
}
describe('Room Booking calendar changes', () => {
	it('exposes only the selected inputs and requires an independent fixed confirmation', async () => {
		for (const a of actions) {
			const all = { ...add, ...remove, ...refresh, ...a };
			const { parameters } = reloadNode({ typeVersion: 1.3, parameters: all });
			assert.deepEqual(parameters, a);
			const confirm = Object.keys(a).find((k) => k.startsWith('confirm'));
			for (const value of [false, undefined, 'true', '={{ true }}']) {
				const t = setup({ ...all, [confirm]: value });
				await assert.rejects(t.run, NodeOperationError);
				assert.equal(t.requests.length, 0);
			}
			const t = setup(a);
			t.context.getNode().retryOnFail = true;
			await assert.rejects(t.run, /Retry On Fail/);
			assert.equal(t.requests.length, 0);
		}
	});
	it('sends one authenticated request without credentials in results', async () => {
		for (const a of actions) {
			const t = setup(
				a,
				a === remove
					? { statusCode: 204, body: '' }
					: ok({
							...calendar,
							ics_url: feed,
							last_sync_error: feed,
							public_booking_token: 'private',
						}),
			);
			const [r] = await t.run();
			assert.equal(t.requests.length, 1);
			const [{ options, authentication }] = t.requests;
			assert.equal(
				options.url,
				root + (a === add ? '' : '/' + calendar.id) + (a === refresh ? '/refetches' : ''),
			);
			assert.equal(options.method, a === remove ? 'DELETE' : 'POST');
			assert.equal(options.ignoreHttpStatusErrors, true);
			assert.equal(options.disableFollowRedirect, true);
			assert.equal(authentication, 'trmnlAccountApi');
			assert.deepEqual(options.body, a === add ? { name: 'Room', ics_url: feed } : undefined);
			if (a === remove)
				assert.deepEqual(r.json, { success: true, operation: a.operation, id: calendar.id });
			else {
				assert.equal(r.json.has_sync_error, true);
				assert.equal(r.json.id, calendar.id);
			}
			assert.equal(JSON.stringify(r).includes('private'), false);
		}
	});
	it('validates feeds before HTTP and never evaluates stale calendar fields', async () => {
		for (const scheme of ['http', 'https', 'webcal']) {
			const bookingFeedUrl = scheme + '://example.test/a.ics';
			const t = setup({ ...add, bookingFeedUrl });
			await t.run();
			assert.equal(t.requests[0].options.body.ics_url, bookingFeedUrl);
		}
		for (const change of [
			{ bookingCalendarName: ' ' },
			...[
				undefined,
				[],
				'ftp://example.test',
				'https://user@example.test',
				'webcal://[',
				'https:///example.test',
				feed + '#test',
				feed + '\n',
			].map((bookingFeedUrl) => ({ bookingFeedUrl })),
		]) {
			const t = setup({ ...add, ...change });
			await assert.rejects(t.run, NodeOperationError);
			assert.equal(t.requests.length, 0);
		}
		for (const a of actions) {
			const t = setup(a, a === remove ? { statusCode: 204 } : ok(calendar));
			const get = t.context.getNodeParameter;
			t.context.getNodeParameter = (k, ...args) => {
				if (k === 'bookingFeedUrl') throw new Error(feed);
				return get(k, ...args);
			};
			if (a === add)
				await assert.rejects(
					t.run,
					(e) => e instanceof NodeOperationError && !JSON.stringify(e).includes('private'),
				);
			else await t.run();
			assert.equal(t.requests.length, a === add ? 0 : 1);
		}
	});
	it('never deletes provider calendars and verifies the returned target', async () => {
		for (const kind of ['microsoft', 'google']) {
			const bookingCalendarId = kind + ':8';
			const t = setup({ ...remove, bookingCalendarId });
			await assert.rejects(t.run, /Only iCal/);
			assert.equal(t.requests.length, 0);
			const [r] = await setup(
				{ ...refresh, bookingCalendarId },
				ok({ ...calendar, kind, id: bookingCalendarId, feed_backed: false }),
			).run();
			assert.equal(r.json.id, bookingCalendarId);
		}
		for (const [a, response] of [
			[add, ok({ ...calendar, name: 'wrong' })],
			[add, ok({ ...calendar, feed_backed: false })],
			[add, ok({})],
			[refresh, ok({ ...calendar, id: 'ical:2' })],
			[refresh, ok({ ...calendar, error: feed })],
			[remove, { statusCode: 204, body: { error: feed } }],
			[remove, ok(calendar)],
		]) {
			const t = setup(a, response);
			await assert.rejects(
				t.run,
				(e) =>
					e instanceof NodeApiError &&
					/List Calendars/.test(e.message) &&
					!JSON.stringify(e).includes('private'),
			);
			assert.equal(t.requests.length, 1);
		}
	});
	it('guides scope and source errors and never replays requests', async () => {
		for (const a of actions)
			for (const [statusCode, match] of [
				[403, a === remove ? /delete/ : /apps/],
				[422, a === refresh ? /source/ : /iCal/],
				[402, /Get Billing/],
				[429, /List Calendars/],
			]) {
				const t = setup(a, { statusCode, body: { error: feed } });
				await assert.rejects(
					t.run,
					(e) =>
						e instanceof NodeApiError &&
						match.test(e.message) &&
						!JSON.stringify(e).includes('private'),
				);
				assert.equal(t.requests.length, 1);
			}
	});
	it('pairs each item and keeps failed feed expressions private', async () => {
		const t = setup(add, ok(calendar), {
			continueOnFail: true,
			inputItems: [{ json: {} }, { json: {} }],
			parametersByItem: [{ ...add, bookingFeedUrl: 'private' }, add],
		});
		const [bad, good] = await t.run();
		assert.ok(bad.json.error);
		assert.equal(bad.pairedItem.item, 0);
		assert.equal(good.pairedItem.item, 1);
		assert.equal(good.json.id, calendar.id);
		assert.equal(t.requests.length, 1);
	});
});

const edit = {
	...base,
	operation: 'updateCalendar',
	bookingCalendarId: calendar.id,
	confirmUpdateCalendar: true,
	bookingCalendarChanges: { showLogo: false },
};
describe('Room Booking calendar updates', () => {
	it('sends only selected calendar fields, including false and zero', async () => {
		const changes = {
			name: 'Updated',
			capacity: 0,
			feedUrl: feed,
			timeZone: 'Europe/Warsaw',
			showQr: false,
			showLogo: false,
		};
		const patch = {
			name: 'Updated',
			capacity: 0,
			ics_url: feed,
			timezone: 'Europe/Warsaw',
			show_booking_qr: false,
			show_company_logo: false,
		};
		const parameters = { ...edit, bookingCalendarChanges: changes };
		const n = reloadNode({ typeVersion: 1.3, parameters: { ...add, ...parameters } });
		assert.deepEqual(n.parameters, parameters);
		const t = setup(n.parameters, ok({ ...calendar, ...patch }));
		const [r] = await t.run();
		assert.equal(r.json.name, patch.name);
		assert.equal(JSON.stringify(r).includes('private'), false);
		assert.equal(t.requests.length, 1);
		const [{ options }] = t.requests;
		assert.equal(options.url, root + '/' + calendar.id);
		assert.equal(options.method, 'PATCH');
		assert.deepEqual(options.body, patch);
	});
	it('clears only explicit iCal overrides and accepts the effective time zone', async () => {
		const t = setup({
			...edit,
			bookingCalendarChanges: { clearCapacity: true, useInstallationZone: true },
		});
		await t.run();
		assert.deepEqual(t.requests[0].options.body, { capacity: null, timezone: null });
	});
	it('uses provider overrides for Google and Microsoft calendars', async () => {
		for (const kind of ['google', 'microsoft']) {
			const c = { ...calendar, kind, id: kind + ':6', feed_backed: false };
			const update = (bookingCalendarChanges) =>
				setup({ ...edit, bookingCalendarId: c.id, bookingCalendarChanges }, ok(c));
			const rename = update({ name: c.name, showQr: false });
			await rename.run();
			assert.deepEqual(rename.requests[0].options.body, {
				override_name: c.name,
				show_booking_qr: false,
			});
			const reset = update({ useProviderName: true });
			await reset.run();
			assert.deepEqual(reset.requests[0].options.body, { override_name: null });
			for (const change of [
				{ name: c.name, useProviderName: true },
				{ capacity: 2 },
				{ timeZone: 'UTC' },
				{ feedUrl: feed },
			]) {
				const t = update(change);
				await assert.rejects(t.run, NodeOperationError);
				assert.equal(t.requests.length, 0);
			}
		}
	});
	it('rejects invalid changes, missing confirmation, retries and expression failures before HTTP', async () => {
		for (const patch of [
			{ confirmUpdateCalendar: '={{ true }}' },
			{ confirmUpdateCalendar: false, confirmCreateCalendar: true },
			...[
				null,
				[],
				{},
				{ name: ' ' },
				{ feedUrl: 'bad' },
				{ capacity: 2.5 },
				{ clearCapacity: true, capacity: 3 },
				{ showLogo: 1 },
				{ showQr: 'false' },
				{ useProviderName: true },
				{ timeZone: 'bad' },
				{ timeZone: 'Europe/Warsaw', useInstallationZone: true },
				{ unknown: true },
			].map((bookingCalendarChanges) => ({ bookingCalendarChanges })),
		]) {
			const t = setup({ ...edit, ...patch });
			await assert.rejects(t.run, NodeOperationError);
			assert.equal(t.requests.length, 0);
		}
		const retry = setup(edit);
		retry.context.getNode().retryOnFail = true;
		await assert.rejects(retry.run, /Retry On Fail/);
		assert.equal(retry.requests.length, 0);
		const expression = setup(edit);
		const get = expression.context.getNodeParameter;
		expression.context.getNodeParameter = (k, ...args) => {
			if (k === 'bookingCalendarChanges') throw new Error(feed);
			return get(k, ...args);
		};
		await assert.rejects(
			expression.run,
			(e) => e instanceof NodeOperationError && !JSON.stringify(e).includes('private'),
		);
		assert.equal(expression.requests.length, 0);
	});
	it('requires a matching ID and returned fields and keeps feed addresses out of errors', async () => {
		for (const [changes, response] of [
			[{ capacity: 2 }, ok(calendar)],
			[{ showLogo: false }, ok({ ...calendar, id: 'ical:7' })],
			[{ feedUrl: feed }, ok({ ...calendar, ics_url: 'https://example.test/other' })],
			[{ feedUrl: feed }, { statusCode: 422, body: { error: feed } }],
			[{ name: 'New' }, { statusCode: 502, body: { error: 'private' } }],
		]) {
			const t = setup({ ...edit, bookingCalendarChanges: changes }, response);
			await assert.rejects(
				t.run,
				(e) => e instanceof NodeApiError && !JSON.stringify(e).includes('private'),
			);
			assert.equal(t.requests.length, 1);
		}
	});
});
