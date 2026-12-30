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

const patch = {
	contents: { b: 43 },
	text_scales: { a: null, b: 'small' },
	health_notification_enabled: false,
};
const updated = {
	...details,
	version: 'v3',
	contents: { a: 42, b: 43 },
	text_scales: { b: 'small' },
	health_notification_enabled: false,
};
const update = {
	...get,
	operation: 'update',
	confirmMashupUpdate: true,
	mashupVersion: 'v2',
	mashupChanges: JSON.stringify(patch),
};
const reset = { ...get, operation: 'resetHealth', confirmMashupReset: true };
const receipt = ok({ success: true });
describe('Mashup changes', () => {
	it('preserves unrelated settings when changing just a notification flag', async () => {
		const change = { stopped_notification_enabled: true };
		const saved = ok({ ...details, ...change, version: 'v3' });
		const { run, calls } = setup({ ...update, mashupChanges: change }, [ok(details), saved, saved]);
		assert.ok((await run())[0].json.success);
		assert.deepEqual(calls[1].req.body, { ...change, version: 'v2' });
	});
	it('keeps failed edit expressions out of execution errors', async () => {
		const { run, calls, context } = setup(update);
		const read = context.getNodeParameter;
		context.getNodeParameter = (name, ...args) => {
			if (name === 'mashupChanges') throw new Error(secret);
			return read(name, ...args);
		};
		const [item] = await run();
		assert.match(item.json.error, /evaluate/);
		assert.equal(JSON.stringify(item).includes(secret), false);
		assert.equal(calls.length, 0);
	});
	it('keeps confirmations fixed and separate on reload', () => {
		const { properties } = new Trmnl().description;
		for (const flag of ['confirmMashupReset', 'confirmMashupUpdate']) {
			const field = properties.find((p) => p.name === flag);
			assert.equal(field.noDataExpression, true);
			assert.equal(field.default, false);
		}
		for (const typeVersion of [1, 1.1, 1.2, 1.3]) {
			for (const params of [update, reset, get]) {
				assert.deepEqual(
					reloadNode({ typeVersion, parameters: { ...reset, ...update, ...params } }).parameters,
					params,
				);
			}
		}
	});
	it('sends one partial update with exact version, verifies other positions and returns a receipt', async () => {
		for (const mashupChanges of [patch, JSON.stringify(patch)]) {
			const { run, calls } = setup(
				{ ...update, mashupChanges },
				[ok(details), ok(updated), ok({ ...updated, error_message: secret })],
				{ continueOnFail: false },
			);
			assert.deepEqual(await run(), [
				{
					json: { id: 13, operation: 'update', version: 'v3', success: true },
					pairedItem: { item: 0 },
				},
			]);
			assert.deepEqual(
				calls.map((c) => c.req.method),
				['GET', 'PATCH', 'GET'],
			);
			assert.deepEqual(calls[1].req.body, { ...patch, version: 'v2' });
			for (const { auth, req, key } of calls) {
				assert.equal(auth, 'trmnlAccountApi');
				assert.equal(key, 'user_test');
				assert.equal(req.url, 'https://trmnl.com/api/mashups/13');
				assert.ok(req.disableFollowRedirect && req.ignoreHttpStatusErrors);
			}
		}
	});
	it('resets health once, ignores hidden edits and checks counters', async () => {
		const { run, calls } = setup({ ...update, ...reset, mashupChanges: secret }, [
			ok({ ...details, state: 'erroring', error_retry_count: 7 }),
			receipt,
			ok(details),
		]);
		assert.deepEqual((await run())[0].json, {
			id: 13,
			operation: 'resetHealth',
			version: 'v2',
			success: true,
		});
		assert.deepEqual(
			calls.map((c) => c.req.method),
			['GET', 'POST', 'GET'],
		);
		assert.equal(calls[1].req.url, 'https://trmnl.com/api/mashups/13/health_resets');
		assert.equal(calls[1].req.body, undefined);
	});
	it('rejects expression confirmations, invalid changes and retry settings before HTTP', async () => {
		for (const parameters of [
			{ ...reset, confirmMashupReset: '={{ true }}' },
			{ ...update, confirmMashupUpdate: false },
			{ ...update, mashupVersion: ' ' },
			{ ...update, mashupId: '13/other' },
			...[
				null,
				{},
				[],
				{ version: 'v1' },
				{ contents: {} },
				{ contents: { x: 1 } },
				{ contents: { a: '1' } },
				{ contents: { a: 0 } },
				{ contents: { a: Number.MAX_SAFE_INTEGER + 1 } },
				{ text_scales: [] },
				{ text_scales: { a: 'xl' } },
				{ health_notification_enabled: 1 },
				{ stopped_notification_enabled: null },
				'{"contents":{"a":1,"a":2}}',
				'{"contents":{"a":1.0000000000000001}}',
				'{"contents":{"a":1e1}}',
				'{"__proto__":{}}',
			].map((mashupChanges) => ({ ...update, mashupChanges })),
		]) {
			const { run, calls } = setup(parameters);
			assert.ok((await run())[0].json.error);
			assert.equal(calls.length, 0);
		}
		for (const params of [update, reset]) {
			const { run, calls, context } = setup(params);
			context.getNode().retryOnFail = true;
			assert.match((await run())[0].json.error, /Retry On Fail/);
			assert.equal(calls.length, 0);
		}
	});
	it('stops stale versions and unavailable positions before writing', async () => {
		for (const params of [
			{ ...update, mashupVersion: 'v1' },
			...['contents', 'text_scales'].map((key) => ({
				...update,
				mashupChanges: { [key]: { c: key === 'contents' ? 3 : null } },
			})),
		]) {
			const { run, calls } = setup(params, [ok(details)]);
			assert.match((await run())[0].json.error, /stale|positions/);
			assert.equal(calls.length, 1);
		}
	});
	it('checks both the acknowledgement and readback, including untouched fields', async () => {
		for (const fields of [
			{ contents: { b: 43 } },
			{ text_scales: { a: 'small', b: 'small' } },
			{ stopped_notification_enabled: true },
			{ health_notification_enabled: true },
			{ positions: ['b', 'a'] },
			{ layout: '1Tx1B' },
			{ id: 23 },
		]) {
			const other = ok({ ...updated, ...fields });
			for (const replies of [
				[ok(details), other],
				[ok(details), ok(updated), other],
			]) {
				const { run, calls } = setup(update, replies);
				assert.match((await run())[0].json.error, /Mashup Get/);
				assert.equal(calls.length, replies.length);
			}
		}
		assert.ok(
			(await setup(update, [ok(details), ok(updated), ok({ ...updated, version: 'v4' })]).run())[0]
				.json.error,
		);
		for (const replies of [
			[ok({ success: false })],
			[ok({})],
			[receipt, ok({ ...details, state: 'degraded' })],
			[receipt, ok({ ...details, error_retry_count: 1 })],
			[receipt, ok({ ...details, contents: {} })],
		]) {
			assert.match(
				(await setup(reset, [ok(details), ...replies]).run())[0].json.error,
				/Mashup Get/,
			);
		}
	});
	it('distinguishes rejection, ambiguous writes and failed verification without replay or private details', async () => {
		const failed = (statusCode) => ({
			statusCode,
			headers: { 'retry-after': '9' },
			body: { error: secret },
		});
		for (const [params, replies, message] of [
			[reset, [failed(403)], /No mashup change/],
			[update, [ok(details), failed(409)], /Version conflict/],
			[reset, [ok(details), failed(429)], /Check the mashup after 9/],
			[reset, [ok(details), failed(422)], /mashup settings/],
			[reset, [ok(details), failed(503)], /may have been applied/],
			[update, [ok(details), new Error(secret)], /Mashup Get/],
			[reset, [ok(details), receipt, failed(403)], /may have been applied/],
		]) {
			const { run, calls } = setup(params, replies);
			const [item] = await run();
			assert.match(item.json.error, message);
			assert.equal(JSON.stringify(item).includes(secret), false);
			assert.equal(calls.length, replies.length);
		}
	});
	it('pairs failed and successful items with their own account credentials', async () => {
		const { run, calls } = setup(update, [ok(details), ok(details), ok(updated), ok(updated)], {
			parametersByItem: [{ ...update, mashupVersion: 'v1' }, update],
			inputItems: [{ json: {} }, { json: {} }],
			credentialsByItem: ['first', 'second'].map((apiKey) => ({ trmnlAccountApi: { apiKey } })),
		});
		const [one, two] = await run();
		assert.deepEqual([one.pairedItem.item, two.pairedItem.item], [0, 1]);
		assert.ok(one.json.error && two.json.success);
		assert.deepEqual(
			calls.map((c) => c.key),
			['first', 'second', 'second', 'second'],
		);
	});
});

const layout = { layout: '1Lx1R', contents: { a: 42 }, text_scales: { a: 'regular' } };
const grid = [
	{ pos: 'a', col: 1, row: 1, cs: 1, rs: 3 },
	{ pos: 'b', col: 2, row: 1, cs: 2, rs: 3 },
];
const create = {
	resource: 'mashup',
	operation: 'create',
	deviceId: '9',
	mashupLayout: JSON.stringify(layout),
	confirmMashupCreate: true,
};
const device = ok({ id: 9, mashup_layouts: { '1Lx1R': ['a', 'b'], '1x1': ['a'], '3x3': [] } });
const old = { device_id: 9, id: 5, plugin_setting_id: 31, visible: false, duration: 20 };
const added = { device_id: 9, id: 7, mashup_id: 13, visible: true };
const before = ok([old]);
const after = ok([added, old]);
const created = {
	operation: 'create',
	success: true,
	deviceId: 9,
	playlistItemId: 7,
	visible: true,
};
describe('Mashup creation', () => {
	it('keeps playlist and mashup verification failures distinct from rejected edits', async () => {
		const invalid = ok([{ ...old, error: secret }]);
		const edit = {
			resource: 'playlistItem',
			operation: 'addToDevice',
			deviceId: '9',
			pluginSettingId: '42',
		};
		const row = { ...old, id: 7, plugin_setting_id: 42 };
		for (const [parameters, replies, guidance] of [
			[edit, [invalid], /No edit was sent/],
			[edit, [before, ok(row), invalid], /edit may have been applied/],
			[create, [device, invalid], /No mashup change was sent/],
			[create, [device, before, ok(added), invalid], /new item may already be visible/],
			[
				create,
				[device, before, ok(added), after, ok({ ...details, error: secret })],
				/verifying the new mashup.*List by Device/,
			],
		]) {
			const { run, calls } = setup(parameters, replies);
			const [item] = await run();
			assert.match(item.json.error, guidance);
			assert.equal(JSON.stringify(item).includes(secret), false);
			assert.equal(calls.length, replies.length);
		}
	});
	it('reloads only active parameters and keeps confirmation fixed', () => {
		for (const typeVersion of [1, 1.1, 1.2, 1.3]) {
			const { parameters } = reloadNode({
				typeVersion,
				parameters: { ...update, ...reset, ...create },
			});
			assert.deepEqual(parameters, create);
		}
		const field = new Trmnl().description.properties.find((p) => p.name === 'confirmMashupCreate');
		assert.equal(field.default, false);
		assert.equal(field.noDataExpression, true);
	});
	it('checks supported positions, verifies insertion and reads back the new mashup', async () => {
		const { run, calls } = setup(
			create,
			[device, before, ok(added), after, ok({ ...details, error_message: secret })],
			{ continueOnFail: false },
		);
		assert.deepEqual(await run(), [
			{ json: { ...created, mashupId: 13, version: 'v2' }, pairedItem: { item: 0 } },
		]);
		assert.deepEqual(
			calls.map(({ req }) => [req.method, req.url]),
			[
				['GET', 'https://trmnl.com/api/devices/9'],
				['GET', 'https://trmnl.com/api/devices/9/playlist_items'],
				['POST', 'https://trmnl.com/api/devices/9/mashups'],
				['GET', 'https://trmnl.com/api/devices/9/playlist_items'],
				['GET', 'https://trmnl.com/api/mashups/13'],
			],
		);
		assert.deepEqual(calls[2].req.body, layout);
		assert.ok(
			calls.every(
				({ auth, req, key }) =>
					auth === 'trmnlAccountApi' &&
					key === 'user_test' &&
					req.disableFollowRedirect &&
					req.ignoreHttpStatusErrors,
			),
		);
	});
	it('allows a plain item for 1x1 and requires the selected setting', async () => {
		const plain = { ...create, mashupLayout: { layout: '1x1', contents: { a: 42 } } };
		const row = { ...old, id: 7, visible: true, plugin_setting_id: 42 };
		const { run, calls } = setup(plain, [device, ok([]), ok(row), ok([row])]);
		assert.deepEqual((await run())[0].json, { ...created, pluginSettingId: 42 });
		assert.equal(calls.length, 4);
		for (const wrong of [added, { ...row, plugin_setting_id: 3 }, { ...row, mashup_id: 1 }]) {
			assert.ok((await setup(plain, [device, before, ok(wrong)]).run())[0].json.error);
		}
	});
	it('matches 3x3 spans by position regardless of cell order', async () => {
		const custom = { ...create, mashupLayout: { ...layout, layout: '3x3', grid_config: grid } };
		for (const cells of [
			[grid[1], grid[0]],
			[
				{ ...grid[0], cs: 2 },
				{ ...grid[1], col: 3, cs: 1 },
			],
		]) {
			const { run, calls } = setup(custom, [
				device,
				before,
				ok(added),
				after,
				ok({ ...details, layout: '3x3', grid_config: cells }),
			]);
			const [result] = await run();
			assert.deepEqual(calls[2].req.body, custom.mashupLayout);
			if (cells[0].pos === 'b') assert.equal(result.json.success, true);
			else assert.match(result.json.error, /List by Device/);
		}
	});
	it('prevents malformed grids, unsupported 1x1 scales and ambiguous requests before HTTP', async () => {
		for (const params of [
			{ ...create, confirmMashupCreate: '={{true}}' },
			{ ...create, deviceId: '9/other' },
			...[
				null,
				{},
				{ ...layout, layout: 'other' },
				{ ...layout, contents: {} },
				{ ...layout, other: secret },
				{ ...layout, layout: '1x1' },
				{ layout: '1x1', contents: { b: 42 } },
				{ ...layout, grid_config: grid },
				{ ...layout, text_scales: { a: null } },
				'{"layout":"1x1","contents":{"a":1,"a":2}}',
				'{"layout":"1x1","contents":{"a":1.000000000000001}}',
				...[
					undefined,
					[],
					[grid[1]],
					[grid[0], grid[0]],
					[{ ...grid[0], extra: 1 }],
					[{ ...grid[0], row: 0 }],
					[grid[0], { ...grid[1], col: 1 }],
				].map((grid_config) => ({ ...layout, layout: '3x3', grid_config })),
			].map((mashupLayout) => ({ ...create, mashupLayout })),
		]) {
			const { run, calls } = setup(params);
			assert.ok((await run())[0].json.error);
			assert.equal(calls.length, 0);
		}
		const { run, context, calls } = setup(create);
		context.getNode().retryOnFail = true;
		assert.match((await run())[0].json.error, /Retry On Fail/);
		assert.equal(calls.length, 0);
	});
	it('rejects unsupported layouts, missing positions, wrong devices and invalid snapshots before POST', async () => {
		for (const replies of [
			[ok({ id: 8, mashup_layouts: {} })],
			[ok({ id: 9 })],
			...[
				{},
				...[['a', 'a'], ['b', 'a'], ['a'], null, ['a', 'b', 'c']].map((v) => ({ '1Lx1R': v })),
			].map((mashup_layouts) => [ok({ id: 9, mashup_layouts })]),
			[device, ok([old, old])],
			[device, ok([{ ...old, device_id: 1 }])],
		]) {
			const { run, calls } = setup(create, replies);
			assert.ok((await run())[0].json.error);
			assert.equal(calls.length, replies.length);
		}
	});
	it('does not report success for mismatched identities or concurrent edits', async () => {
		for (const replies of [
			...[
				old,
				{ ...added, id: 5 },
				{ ...added, device_id: 8 },
				{ ...added, plugin_setting_id: 42 },
				{ ...added, mashup_id: 0 },
			].map((row) => [device, before, ok(row)]),
			[device, ok([{ ...old, plugin_setting_id: null, mashup_id: 13 }]), ok(added)],
			...[
				[added],
				[old],
				[{ ...old, visible: true }, added],
				[old, { ...added, mashup_id: 12 }],
				[old, added, { ...old, id: 2 }],
			].map((rows) => [device, before, ok(added), ok(rows)]),
			...[
				{ contents: { a: 1 } },
				{ text_scales: {} },
				{ positions: ['a'] },
				{ layout: '1Tx1B' },
				{ id: 1 },
			].map((fields) => [device, before, ok(added), after, ok({ ...details, ...fields })]),
		]) {
			const { run, calls } = setup(create, replies);
			assert.match((await run())[0].json.error, /List by Device/);
			assert.equal(calls.length, replies.length);
			assert.equal(calls.filter((c) => c.req.method === 'POST').length, 1);
		}
	});
	it('pairs items and warns about uncertain writes without leaking request data', async () => {
		const failed = (statusCode) => ({ statusCode, body: { error: secret } });
		for (const [replies, msg] of [
			[[failed(403)], /No mashup change/],
			[[device, before, failed(422)], /rejected/],
			[[device, before, new Error(secret)], /already be visible/],
			[[device, before, ok(added), failed(403)], /already be visible/],
			[[device, before, ok(added), after, failed(429)], /already be visible/],
		]) {
			const { run, calls } = setup(
				create,
				[...replies, device, before, ok(added), after, ok(details)],
				{
					inputItems: [{ json: {} }, { json: {} }],
					credentialsByItem: ['first', 'second'].map((apiKey) => ({ trmnlAccountApi: { apiKey } })),
				},
			);
			const [one, two] = await run();
			assert.match(one.json.error, msg);
			assert.equal(JSON.stringify(one).includes(secret), false);
			assert.deepEqual([one.pairedItem.item, two.pairedItem.item], [0, 1]);
			assert.ok(two.json.success);
			assert.deepEqual(
				calls.map((c) => c.key),
				[...replies.map(() => 'first'), ...Array(5).fill('second')],
			);
		}
	});
});
