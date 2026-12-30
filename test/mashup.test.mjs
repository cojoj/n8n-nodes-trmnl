import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, reloadNode } from './helpers/execute-node.mjs';

const get = { resource: 'mashup', operation: 'get', mashupId: '13' };
const timeline = { ...get, operation: 'getTimeline' };
const stamp = '2025-01-03T02:00:00.034Z';
const details = {
	id: 13,
	layout: '1Lx1R',
	grid_config: null,
	positions: ['a', 'b'],
	version: 'v2',
	contents: { a: 42 },
	text_scales: { a: 'regular' },
	state: 'healthy',
	health_notification_enabled: true,
	stopped_notification_enabled: false,
	error_retry_count: 0,
	created_at: stamp,
	updated_at: stamp,
};
const day = {
	date: '2025-01-03',
	today: '2025-01-03',
	zone: 'Europe/Warsaw',
	available: true,
	query_failed: false,
	truncated: false,
	check_in: null,
	recorded: [{ at: stamp }],
	expected: [{ at: stamp, refresh_seconds: 120 }],
	strip: [],
};
const secret = 'synthetic-detail-text';
const ok = (data) => ({ statusCode: 200, body: { data } });
function setup(parameters, replies = [], options = {}) {
	const { context } = createExecuteContext({
		parameters,
		continueOnFail: true,
		typeVersion: 1.3,
		...options,
	});
	const calls = [];
	context.helpers.httpRequestWithAuthentication = async (auth, req, opts) => {
		calls.push({ auth, req, key: opts.credentialsDecrypted.data.apiKey });
		const reply = replies[calls.length - 1];
		if (reply instanceof Error) throw reply;
		return reply;
	};
	return { calls, context, run: async () => (await new Trmnl().execute.call(context))[0] };
}
describe('Mashup reads', () => {
	it('exposes the resource and keeps only active settings on reload', () => {
		const { description } = new Trmnl();
		assert.match(description.subtitle, /mashup: "Mashup"/);
		for (const typeVersion of [1, 1.1, 1.2, 1.3]) {
			for (const params of [get, { ...timeline, timelineDate: '2024-02-29' }]) {
				const { timelineNotice, ...saved } = reloadNode({
					typeVersion,
					parameters: {
						timelineDate: 'invalid',
						timelineSource: secret,
						deviceId: '9',
						timelineHours: 3,
						...params,
					},
				}).parameters;
				assert.deepEqual(saved, params);
			}
		}
	});
	it('reads fixed authenticated routes and omits error messages and unknown fields', async () => {
		const past = { ...day, date: '2024-02-29', expected: [] };
		for (const [parameters, reply, result, path, qs] of [
			[get, ok({ ...details, error_message: secret, api_key: secret }), details, '', undefined],
			[timeline, ok({ ...day, api_key: secret }), { data: day }, '/timeline', undefined],
			[
				{ ...timeline, timelineDate: past.date },
				ok(past),
				{ data: past },
				'/timeline',
				{ date: past.date },
			],
		]) {
			const { run, calls } = setup(parameters, [reply], { continueOnFail: false });
			assert.deepEqual(await run(), [{ json: result, pairedItem: { item: 0 } }]);
			const [{ auth, req, key }] = calls;
			assert.equal(calls.length, 1);
			assert.equal(auth, 'trmnlAccountApi');
			assert.equal(key, 'user_test');
			assert.equal(req.method, 'GET');
			assert.equal(req.url, 'https://trmnl.com/api/mashups/13' + path);
			assert.deepEqual(req.qs, qs);
			assert.ok(req.ignoreHttpStatusErrors && req.disableFollowRedirect && req.returnFullResponse);
		}
	});
	it('checks one-based grid positions, spans and overlap without exposing private cell fields', async () => {
		const a = { pos: 'a', row: 1, col: 1, rs: 3, cs: 1 };
		const b = { pos: 'b', row: 1, col: 2, rs: 3, cs: 2 };
		const grid = { ...details, layout: '3x3', grid_config: [a, b] };
		const [result] = await setup(get, [
			ok({ ...grid, grid_config: [a, { ...b, raw: secret }] }),
		]).run();
		assert.deepEqual(result.json, grid);
		for (const grid_config of [
			null,
			[],
			[a],
			[a, null],
			[a, a],
			[a, { ...b, pos: 'c' }],
			[a, { ...b, col: 1 }],
			[a, { ...b, col: 3 }],
			[a, { ...b, row: 0 }],
			[a, { ...b, rs: 0 }],
			[a, { ...b, cs: 1.5 }],
		]) {
			const [failed] = await setup(get, [ok({ ...grid, grid_config })]).run();
			assert.ok(failed.json.error);
		}
	});
	it('rejects invalid IDs, dates and failed expressions before HTTP', async () => {
		for (const params of [
			...[0, 1.2, false, 'abc', '13/other', {}, [13]].map((mashupId) => ({ ...get, mashupId })),
			...['2025-02-29', '2024-01-01T00:00:00Z', 1, null].map((timelineDate) => ({
				...timeline,
				timelineDate,
			})),
		]) {
			const { run, calls } = setup(params);
			assert.ok((await run())[0].json.error);
			assert.equal(calls.length, 0);
		}
		const { context, run, calls } = setup(get);
		const read = context.getNodeParameter;
		context.getNodeParameter = (name, ...args) => {
			if (name === 'mashupId') throw new Error(secret);
			return read(name, ...args);
		};
		const [failed] = await run();
		assert.ok(failed.json.error);
		assert.equal(JSON.stringify(failed).includes(secret), false);
		assert.equal(calls.length, 0);
	});
	it('rejects unverified identities, assignments, versions and health fields', async () => {
		for (const fields of [
			{ id: 15 },
			{ version: '' },
			{ positions: ['a', 'a'] },
			{ positions: ['a', 'b', 'z'] },
			{ contents: { c: 2 } },
			{ contents: { a: '42' } },
			{ contents: { a: 0 } },
			{ layout: 'x' },
			{ text_scales: { b: 'bad' } },
			{ grid_config: [] },
			{ state: 'unknown' },
			{ error_retry_count: -1 },
			{ created_at: 'yesterday' },
			{ health_notification_enabled: 1 },
		]) {
			const [failed] = await setup(get, [
				ok({ ...details, ...fields, error_message: secret }),
			]).run();
			assert.ok(failed.json.error);
			assert.equal(JSON.stringify(failed).includes(secret), false);
		}
	});
	it('rejects shifted dates, device-only data and malformed timeline responses', async () => {
		for (const value of [
			{ ...day, date: '2025-01-02', expected: [] },
			{ ...day, check_in: {} },
			{ ...day, strip: day.expected },
			{ ...day, recorded: [{ at: 'invalid' }] },
			{ ...day, query_failed: true },
		]) {
			assert.ok((await setup(timeline, [ok(value)]).run())[0].json.error);
		}
	});
	it('pairs mixed results without leaking response text or credentials', async () => {
		const { calls, run } = setup(
			get,
			[{ statusCode: 429, headers: { 'retry-after': '9' }, body: { error: secret } }, ok(details)],
			{
				inputItems: [{ json: {} }, { json: {} }],
				credentialsByItem: ['first', 'second'].map((apiKey) => ({ trmnlAccountApi: { apiKey } })),
			},
		);
		const [first, second] = await run();
		assert.equal(first.pairedItem.item, 0);
		assert.equal(first.json.retryAfter, '9');
		assert.equal(JSON.stringify(first).includes(secret), false);
		assert.equal(second.pairedItem.item, 1);
		assert.deepEqual(second.json, details);
		assert.deepEqual(
			calls.map((c) => c.key),
			['first', 'second'],
		);
	});
});
