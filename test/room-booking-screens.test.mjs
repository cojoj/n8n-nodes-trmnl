import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, reloadNode } from './helpers/execute-node.mjs';
const { NodeApiError, NodeOperationError } = createRequire(import.meta.url)('n8n-workflow');
const installation = 'bb000000-1100-4000-8000-000000000001';
const actions = [
	['listCalendarScreens', 'bookingCalendarId', 'ical:3', 'calendars/ical:3'],
	['listCollectionScreens', 'bookingCollectionId', '4', 'collections/4'],
];
const screen = {
	filename: 'room-screen',
	playlist_item_id: 12,
	plugin_setting_id: 14,
	mashup_id: null,
	rendered_at: '2026-03-05T04:03:02Z',
};
const image_url = 'https://example.test/temporary?key=private';
const row = { device_id: 3, device_name: 'Boardroom', screen };
const waiting = { device_id: 4, device_name: 'Lobby', screen: null };
const params = ([operation, field, value]) => ({
	resource: 'roomBooking',
	operation,
	appInstallationId: installation,
	[field]: value,
});
const ok = (data) => ({ statusCode: 200, body: { data } });
function setup(action, httpResponse, options = {}) {
	const { context, requests } = createExecuteContext({
		typeVersion: 1.3,
		parameters: params(action),
		httpResponse,
		...options,
	});
	return { context, requests, run: async () => (await new Trmnl().execute.call(context))[0] };
}
describe('Room Booking screens', () => {
	it('exposes only the selected ID and keeps image links private on reload', async () => {
		for (const a of actions) {
			const { parameters } = reloadNode({
				typeVersion: 1.3,
				parameters: {
					...params(actions[0]),
					...params(actions[1]),
					...params(a),
					includeBookingTitles: true,
				},
			});
			assert.deepEqual(parameters, { ...params(a), includeBookingScreenUrl: false });
			const t = setup(a, ok([]));
			assert.deepEqual(await t.run(), []);
			assert.equal(t.requests.length, 1);
			const [{ options, authentication }] = t.requests;
			assert.equal(
				options.url,
				'https://trmnl.com/api/apps/room_booking/' + installation + '/' + a[3] + '/screens',
			);
			assert.equal(options.method, 'GET');
			assert.equal(authentication, 'trmnlAccountApi');
			assert.equal(options.disableFollowRedirect, true);
			assert.equal(options.ignoreHttpStatusErrors, true);
		}
	});
	it('keeps waiting devices in order and includes only explicitly requested URLs', async () => {
		for (const a of actions)
			for (const value of [false, true, '={{ true }}']) {
				const data = [
					{ ...row, extra: 'private', screen: { ...screen, image_url, extra: 'private' } },
					waiting,
				];
				const rows = await setup(a, ok(data), {
					parameters: { ...params(a), includeBookingScreenUrl: value },
				}).run();
				assert.deepEqual(
					rows.map((r) => r.json),
					[value === true ? { ...row, screen: { ...screen, image_url } } : row, waiting],
				);
			}
	});
	it('rejects invalid IDs without making requests', async () => {
		for (const a of actions) {
			for (const value of [
				0,
				null,
				['4'],
				'../',
				'4?query',
				'ical:0',
				a[1] === 'bookingCalendarId' ? '1' : 'ical:3',
			]) {
				const t = setup(a, ok([]), { parameters: { ...params(a), [a[1]]: value } });
				await assert.rejects(t.run, NodeOperationError);
				assert.equal(t.requests.length, 0);
			}
			const t = setup(a, ok([]));
			const get = t.context.getNodeParameter;
			t.context.getNodeParameter = (k, ...args) => {
				if (k === a[1]) throw new Error('private');
				return get(k, ...args);
			};
			await assert.rejects(
				t.run,
				(e) => e instanceof NodeOperationError && !JSON.stringify(e).includes('private'),
			);
			assert.equal(t.requests.length, 0);
		}
	});
	it('validates complete rows and signed links without following them', async () => {
		const a = actions[0];
		for (const data of [
			{},
			[row, row],
			[row, null],
			[{ ...row, device_id: 0 }],
			[{ ...row, device_name: '' }],
			[{ ...row, screen: undefined }],
			...[
				{ filename: '' },
				{ rendered_at: 'bad' },
				{ playlist_item_id: 0 },
				{ plugin_setting_id: 0 },
				{ mashup_id: -1 },
				{ success: false },
			].map((change) => [{ ...row, screen: { ...screen, ...change } }]),
		]) {
			await assert.rejects(setup(a, ok(data)).run, NodeApiError);
		}
		for (const url of [
			undefined,
			'http://example.test',
			'https://user@example.test',
			'https://[',
			'https://exa mple.test',
		]) {
			const t = setup(a, ok([{ ...row, screen: { ...screen, image_url: url } }]), {
				parameters: { ...params(a), includeBookingScreenUrl: true },
			});
			await assert.rejects(t.run, NodeApiError);
			assert.equal(t.requests.length, 1);
		}
	});
	it('pairs multiple screens after a failed request and keeps errors private', async () => {
		const t = setup(actions[1], undefined, {
			inputItems: [{ json: {} }, { json: {} }],
			continueOnFail: true,
		});
		let calls = 0;
		t.context.helpers.httpRequestWithAuthentication = async () =>
			++calls === 1
				? { statusCode: 429, headers: { 'retry-after': '9' }, body: { error: image_url } }
				: ok([row, waiting]);
		const rows = await t.run();
		assert.deepEqual(
			rows.map((x) => x.pairedItem.item),
			[0, 1, 1],
		);
		assert.equal(rows[0].json.retryAfter, '9');
		assert.equal(JSON.stringify(rows).includes('private'), false);
	});
});
