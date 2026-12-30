import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, reloadNode } from './helpers/execute-node.mjs';

const device = { resource: 'playlistItem', deviceId: '11' };
const item = { ...device, playlistItemId: '22' };
const move = { ...item, operation: 'move', position: 0 };
const duration = { ...item, operation: 'setDuration', durationSeconds: 1800 };
const reset = { ...item, operation: 'setDuration', durationMode: 'device' };
const add = { ...device, operation: 'addToDevice', pluginSettingId: '77' };
const remove = { ...item, operation: 'removeFromDevice', confirmRemoveItem: true };
const reorder = { ...device, operation: 'reorder', playlistItemIds: '[22,21]' };
const url = 'https://trmnl.com/api';
const list = '/devices/11/playlist_items';
const single = '/playlists/items/22';
const secret = 'synthetic-sensitive-value';
const a = { id: 21, device_id: 11, row_order: -2000 };
const b = { id: 22, device_id: 11, row_order: 800, duration: 900, private: secret };
const c = { id: 23, device_id: 11, plugin_setting_id: 77 };
const ok = (data) => ({ statusCode: 200, body: { data } });
const ack = { success: true };
const initial = ok([a, b]);
const scenarios = [
	[move, b, [b, a], { playlistItemId: 22, position: 0 }],
	[
		duration,
		{ ...b, duration: 1800 },
		[a, { ...b, duration: 1800 }],
		{ playlistItemId: 22, duration: 1800 },
	],
	[
		reset,
		{ ...b, duration: null },
		[a, { ...b, duration: null }],
		{ playlistItemId: 22, duration: null },
	],
	[add, c, [a, b, c], { playlistItemId: 23, pluginSettingId: 77 }],
	[reorder, ack, [b, a], { playlistItemIds: [22, 21] }],
	[remove, ack, [a], { playlistItemId: 22 }],
];

function setup(parameters, responses = [], options = {}) {
	const { context } = createExecuteContext({ parameters, continueOnFail: true, ...options });
	const calls = [];
	context.helpers.httpRequestWithAuthentication = async (auth, request, opts) => {
		calls.push({ auth, request, key: opts.credentialsDecrypted.data.apiKey });
		const response = responses[calls.length - 1];
		if (response instanceof Error) throw response;
		return response;
	};
	return { context, calls, run: async () => (await new Trmnl().execute.call(context))[0] };
}

describe('Playlist editing', () => {
	it('preserves active parameters and removes hidden fields on reload', () => {
		const load = (parameters) => reloadNode({ parameters, typeVersion: 1.3 }).parameters;
		assert.equal(load(move).position, 0);
		assert.equal(load(duration).durationMode, 'seconds');
		assert.equal(load({ ...reset, durationSeconds: 120 }).durationSeconds, undefined);
		assert.equal(
			load({ ...add, pluginSettingId: '={{ $json.id }}' }).pluginSettingId,
			'={{ $json.id }}',
		);
		assert.equal(
			load({ ...reorder, playlistItemIds: '={{ $json.ids }}' }).playlistItemIds,
			'={{ $json.ids }}',
		);
		assert.equal(load({ ...item, operation: 'removeFromDevice' }).confirmRemoveItem, false);
		assert.equal(load(remove).confirmRemoveItem, true);
		assert.equal(load({ ...move, confirmRemoveItem: true }).confirmRemoveItem, undefined);
	});
	it('applies the editor defaults on reload when position or duration is omitted', async () => {
		const original = { ...b, duration: null };
		for (const [operation, field, body, write, after] of [
			['move', 'position', { position: 0 }, original, [original, a]],
			['setDuration', 'durationSeconds', { duration: 900 }, b, [a, b]],
		]) {
			const parameters = reloadNode({
				parameters: { ...item, operation },
				typeVersion: 1.3,
			}).parameters;
			assert.equal(parameters[field], Object.values(body)[0]);
			const { calls, run } = setup(parameters, [ok([a, original]), ok(write), ok(after)]);
			assert.equal((await run())[0].json.success, true);
			assert.deepEqual(calls[1].request.body, body);
		}
	});
	it('rejects undefined expression results instead of applying editor defaults', async () => {
		for (const [p, field] of [
			[move, 'position'],
			[duration, 'durationSeconds'],
		]) {
			const { context, run, calls } = setup({ ...p, [field]: '={{ $json.missing }}' });
			const get = context.getNodeParameter;
			context.getNodeParameter = (key, ...args) => (key === field ? undefined : get(key, ...args));
			assert.ok((await run())[0].json.error);
			assert.equal(calls.length, 0);
		}
	});
	it('sends one scoped write between two device reads without redirects or HTTP retries', async () => {
		for (const [parameters, method, path, body] of [
			[move, 'PATCH', single, { position: 0 }],
			[duration, 'PATCH', single, { duration: 1800 }],
			[reset, 'PATCH', single, { duration: null }],
			[add, 'POST', list, { plugin_setting_id: 77 }],
			[reorder, 'PUT', list + '/order', { playlist_item_ids: [22, 21] }],
			[remove, 'DELETE', single, undefined],
		]) {
			const [, write, after] = scenarios.find(([p]) => p === parameters);
			const { calls, run } = setup(parameters, [initial, ok(write), ok(after)]);
			await run();
			const base = {
				disableFollowRedirect: true,
				ignoreHttpStatusErrors: true,
				returnFullResponse: true,
				json: true,
			};
			const read = { ...base, method: 'GET', url: url + list };
			assert.deepEqual(
				calls.map((x) => x.request),
				[read, { ...base, method, url: url + path, ...(body ? { body } : {}) }, read],
			);
			assert.ok(calls.every((x) => x.auth === 'trmnlAccountApi'));
		}
	});
	it('returns only the verified identifiers and settings for each operation', async () => {
		for (const [p, write, after, fields] of scenarios) {
			const { run } = setup(p, [initial, ok(write), ok(after)], { continueOnFail: false });
			assert.deepEqual(await run(), [
				{
					json: { operation: p.operation, success: true, deviceId: 11, ...fields },
					pairedItem: { item: 0 },
				},
			]);
		}
	});
	it('rejects invalid IDs, positions, durations and arrays before HTTP', async () => {
		for (const p of [
			{ ...add, pluginSettingId: 'abc' },
			{ ...move, deviceId: [11] },
			{ ...remove, playlistItemId: 0 },
			...[-1, 0.5, '1e2', {}, false, null, Number.MAX_SAFE_INTEGER + 1].map((position) => ({
				...move,
				position,
			})),
			...[0, -1, '', false, 1.3, '2.1'].map((durationSeconds) => ({
				...duration,
				durationSeconds,
			})),
			{ ...duration, durationMode: 'bad' },
			...[[], [22, 22], [22, , 21], '[22,21.0]', '{}'].map((playlistItemIds) => ({
				...reorder,
				playlistItemIds,
			})),
		]) {
			const { calls, run } = setup(p);
			assert.ok((await run())[0].json.error);
			assert.equal(calls.length, 0);
		}
	});
	it('requires literal removal confirmation and blocks Retry On Fail for all edits', async () => {
		for (const confirmRemoveItem of [undefined, false, 1, 'true', '={{ true }}']) {
			const { calls, run } = setup({ ...remove, confirmRemoveItem });
			assert.match((await run())[0].json.error, /Confirm Removal/);
			assert.equal(calls.length, 0);
		}
		for (const [p] of scenarios) {
			const { calls, context, run } = setup(p);
			context.getNode().retryOnFail = true;
			assert.match((await run())[0].json.error, /Retry On Fail/);
			assert.equal(calls.length, 0);
		}
	});
	it('rejects stale targets, incomplete orders, out-of-range moves and ambiguous device lists', async () => {
		for (const [p, rows] of [
			[move, []],
			[remove, [a]],
			[duration, [a]],
			[move, [a, a, b]],
			[add, [{ ...a, device_id: 12 }]],
			[{ ...move, position: 2 }, [a, b]],
			[reorder, [b]],
			[reorder, [a, c]],
			[reorder, [a, b, c]],
		]) {
			const { calls, run } = setup(p, [ok(rows)]);
			assert.ok((await run())[0].json.error);
			assert.deepEqual(
				calls.map((x) => x.request.method),
				['GET'],
			);
		}
	});
	it('rejects incorrect acknowledgements without a second write', async () => {
		for (const [p, response] of [
			[remove, ok({})],
			[reorder, ok({ success: false })],
			[add, ok({ ...c, id: 21 })],
			[add, ok({ ...c, plugin_setting_id: 99 })],
			[move, ok(a)],
			[move, ok({ ...b, device_id: 99 })],
			[duration, ok(b)],
			[reset, ok({ id: 22, device_id: 11 })],
			[move, { statusCode: 200, body: { error: secret, data: b } }],
			[remove, { statusCode: 204 }],
		]) {
			const { run, calls } = setup(p, [initial, response]);
			const [result] = await run();
			assert.match(result.json.error, /invalid response.*List by Device/);
			assert.ok(!JSON.stringify(result).includes(secret));
			assert.equal(calls.length, 2);
		}
	});
	it('does not trust an acknowledgement when the device still shows the old state', async () => {
		for (const [p, write] of scenarios) {
			const { run, calls } = setup(p, [initial, ok(write), initial]);
			assert.match((await run())[0].json.error, /does not confirm.*List by Device/);
			assert.equal(calls.length, 3);
		}
	});
	it('rejects missing, extra, replaced or reordered items after an otherwise successful edit', async () => {
		const extra = { ...c, id: 24 };
		const updated = { ...b, duration: 1800 };
		const cleared = { ...b, duration: null };
		for (const [p, before, write, after] of [
			[add, [a, b], c, [c]],
			[add, [a, b], c, [a, b, c, extra]],
			[add, [a, b], c, [b, c, a]],
			[add, [a, b], c, [a, extra, c]],
			[duration, [a, b], updated, [updated]],
			[duration, [a, b], updated, [updated, a]],
			[reset, [a, b], cleared, [a, cleared, extra]],
			[reset, [a, b], cleared, [extra, cleared]],
			[remove, [a, b, c], ack, [c, a]],
			[remove, [a, b, c], ack, [a, extra]],
		]) {
			const { run, calls } = setup(p, [ok(before), ok(write), ok(after)]);
			const [out] = await run();
			assert.match(out.json.error, /does not confirm.*List by Device/);
			assert.equal(calls.length, 3);
			assert.equal(calls[2].request.method, 'GET');
		}
	});
	it('accepts a new item anywhere when the original IDs stay in order', async () => {
		for (const rows of [
			[c, a, b],
			[a, c, b],
			[a, b, c],
		]) {
			const { run } = setup(add, [initial, ok(c), ok(rows)]);
			assert.equal((await run())[0].json.playlistItemId, c.id);
		}
	});
	it('gives phase-specific recovery steps for failed playlist reads', async () => {
		for (const [failure, pattern] of [
			[{ statusCode: 401 }, /Account API credential/],
			[{ statusCode: 403 }, /read access/],
			[{ statusCode: 404 }, /device ID/],
			[{ statusCode: 307 }, /HTTP 307/],
			[{ statusCode: 429 }, /rate limit.*[Ww]ait/],
			[{ statusCode: 429, headers: { 'Retry-After': '32' } }, /rate limit.*32 seconds/],
			[{ statusCode: 503 }, /service.*later/],
			[new Error(secret), /connectivity/],
			[ok(null), /invalid response/],
		]) {
			for (const sent of [false, true]) {
				const responses = sent ? [initial, ok(ack), failure] : [failure];
				const { run, calls } = setup(remove, responses);
				const [out] = await run();
				assert.match(out.json.error, pattern);
				assert.match(
					out.json.error,
					sent ? /may have been applied.*List by Device/ : /No edit was sent/,
				);
				assert.match(out.json.error, /Leave Retry On Fail off/);
				if (failure.statusCode !== 403) assert.doesNotMatch(out.json.error, /read access/);
				assert.ok(!JSON.stringify(out).includes(secret));
				assert.deepEqual(
					calls.map((x) => x.request.method),
					sent ? ['GET', 'DELETE', 'GET'] : ['GET'],
				);
			}
		}
	});
	it('distinguishes a failed read before a write from a failed verification', async () => {
		const denied = { statusCode: 403, body: { error: secret } };
		const rate = { statusCode: 429, headers: { 'retry-after': '32' } };
		for (const [responses, pattern] of [
			[[denied], /No edit was sent.*read access/],
			[[initial, denied], /delete access/],
			[[initial, rate], /Leave Retry On Fail off.*List by Device/],
			[[initial, ok(ack), rate], /may have been applied.*Check the playlist after 32/],
			[[initial, ok(ack), ok(null)], /invalid response.*may have been applied/],
			[[initial, new Error(secret)], /List by Device/],
		]) {
			const { run, calls } = setup(remove, responses);
			const [out] = await run();
			assert.match(out.json.error, pattern);
			assert.equal(out.json.operation, 'removeFromDevice');
			assert.ok(!JSON.stringify(out).includes(secret));
			assert.equal(calls.length, responses.length);
		}
	});
	it('can add to an empty playlist and remove its final item', async () => {
		const added = setup(add, [ok([]), ok(c), ok([c])]);
		assert.equal((await added.run())[0].json.playlistItemId, c.id);
		const removed = setup(remove, [ok([b]), ok(ack), ok([])]);
		assert.equal((await removed.run())[0].json.success, true);
	});
	it('sanitizes expression failures and ignores a hidden duration when resetting', async () => {
		for (const p of [reset, duration]) {
			const cleared = { ...b, duration: null };
			const { context, run, calls } = setup(p, [initial, ok(cleared), ok([a, cleared])]);
			const get = context.getNodeParameter;
			context.getNodeParameter = (key, ...rest) => {
				if (key === 'durationSeconds') throw new Error(secret);
				return get(key, ...rest);
			};
			const [item] = await run();
			if (p === reset) assert.equal(item.json.duration, null);
			else {
				assert.match(item.json.error, /Could not evaluate/);
				assert.ok(!JSON.stringify(item).includes(secret));
				assert.equal(calls.length, 0);
			}
		}
	});
	it('keeps confirmations private and sends no repeat request after a failed write', async () => {
		for (const [parameters, statusCode, pattern] of [
			[add, 401, /authentication/],
			[reorder, 422, /all current playlist item IDs/],
			[duration, 307, /List by Device/],
			[move, 503, /List by Device/],
			[remove, 404, /could not find/],
		]) {
			const { run, calls } = setup(parameters, [
				initial,
				{ statusCode, body: { error: secret }, headers: { location: secret } },
			]);
			const [out] = await run();
			assert.match(out.json.error, pattern);
			assert.equal(out.json.statusCode, statusCode);
			assert.ok(!JSON.stringify(out).includes(secret));
			assert.equal(calls.length, 2);
		}
	});
	it('uses one credential per input for all three requests and keeps pairing after errors', async () => {
		const { run, calls, context } = setup(
			move,
			[initial, ok(b), initial, initial, ok(b), ok([b, a])],
			{ inputItems: [{ json: {} }, { json: {} }] },
		);
		let n = 0;
		context.getCredentials = async (_, i) => ({ apiKey: i + '-' + ++n });
		const [first, second] = await run();
		assert.ok(first.json.error);
		assert.equal(second.json.success, true);
		assert.deepEqual([first.pairedItem, second.pairedItem], [{ item: 0 }, { item: 1 }]);
		assert.deepEqual(
			calls.map((x) => x.key),
			['0-1', '0-1', '0-1', '1-2', '1-2', '1-2'],
		);
	});
});

describe('Playlist duplication', () => {
	const duplicate = { ...item, operation: 'duplicate', confirmDuplicateItem: true };
	const original = { ...b, plugin_setting_id: 45, mashup_id: null, visible: false };
	const copy = { ...c, visible: true, plugin_setting: { name: secret } };
	const before = ok([a, original]);
	const after = ok([a, copy, original]);
	it('keeps confirmations independent on reload and ignores stale fields', () => {
		for (const typeVersion of [1, 1.1, 1.2, 1.3]) {
			const { duplicateItemNotice, ...saved } = reloadNode({
				typeVersion,
				parameters: { ...remove, ...add, ...duplicate },
			}).parameters;
			assert.deepEqual(saved, duplicate);
			assert.equal(duplicateItemNotice, '');
		}
		const control = new Trmnl().description.properties.find(
			(p) => p.name === 'confirmDuplicateItem',
		);
		assert.equal(control.default, false);
		assert.equal(control.noDataExpression, true);
	});
	it('requires a fixed confirmation, valid IDs and no automatic retries', async () => {
		for (const patch of [
			...[undefined, 1, 'true', '={{true}}', false].map((confirmDuplicateItem) => ({
				confirmDuplicateItem,
			})),
			{ deviceId: 0 },
			{ playlistItemId: '22/more' },
		]) {
			const { run, calls } = setup({ ...duplicate, confirmRemoveItem: true, ...patch });
			assert.ok((await run())[0].json.error);
			assert.equal(calls.length, 0);
		}
		const retry = setup(duplicate);
		retry.context.getNode().retryOnFail = true;
		assert.match((await retry.run())[0].json.error, /Retry On Fail/);
		assert.equal(retry.calls.length, 0);
	});
	it('returns the copy visibility from the device and never forwards nested plugin data', async () => {
		const { run, calls } = setup(duplicate, [before, ok({ ...copy, visible: false }), after], {
			continueOnFail: false,
		});
		assert.deepEqual(await run(), [
			{
				json: {
					operation: 'duplicate',
					success: true,
					deviceId: 11,
					playlistItemId: 23,
					sourcePlaylistItemId: 22,
					pluginSettingId: 77,
					visible: true,
				},
				pairedItem: { item: 0 },
			},
		]);
		assert.deepEqual(
			calls.map(({ request: r }) => [r.method, r.url, r.body]),
			[
				['GET', url + list, undefined],
				['POST', url + single + '/duplicates', undefined],
				['GET', url + list, undefined],
			],
		);
		for (const { auth, request: r } of calls) {
			assert.equal(auth, 'trmnlAccountApi');
			assert.ok(r.disableFollowRedirect && r.returnFullResponse && r.ignoreHttpStatusErrors);
		}
	});
	it('keeps mashup IDs separate from plugin setting IDs', async () => {
		const src = { ...b, mashup_id: 77, visible: true };
		const dst = { id: 24, device_id: 11, mashup_id: 45, visible: false };
		const { run } = setup(duplicate, [ok([src]), ok(dst), ok([dst, src])]);
		const [result] = await run();
		assert.deepEqual(result.json, {
			operation: 'duplicate',
			deviceId: 11,
			success: true,
			sourcePlaylistItemId: 22,
			playlistItemId: 24,
			mashupId: 45,
			visible: false,
		});
	});
	it('stops before the write on missing or ambiguous source data', async () => {
		for (const rows of [
			[a],
			[b],
			[{ ...original, device_id: 9 }],
			[{ ...original, mashup_id: 7 }],
			[{ ...original, plugin_setting_id: 0 }],
			[original, original],
		]) {
			const { run, calls } = setup(duplicate, [ok(rows)]);
			assert.ok((await run())[0].json.error);
			assert.deepEqual(
				calls.map((c) => c.request.method),
				['GET'],
			);
		}
	});
	it('rejects reused targets, wrong IDs, wrong types and changes to other rows without replay', async () => {
		const other = { ...a, mashup_id: 95 };
		for (const replies of [
			...[
				{ id: 22 },
				{ device_id: 3 },
				{ plugin_setting_id: 45 },
				{ plugin_setting_id: null, mashup_id: 99 },
				{ plugin_setting: { id: 45 } },
				{ mashup_id: 2 },
			].map((overrides) => [before, ok({ ...copy, ...overrides })]),
			[before, new Error(secret)],
			[before, { statusCode: 503, body: secret }],
			[ok([other, original]), ok(copy), after],
			[ok([{ ...a, plugin_setting_id: 77 }, original]), ok(copy)],
			...[
				[original, a, copy],
				[a, copy],
				[a, original],
				[a, original, { ...copy, visible: 1 }],
				[a, { ...original, visible: true }, copy],
				[a, original, { ...copy, plugin_setting: { id: 45 } }],
				[a, original, { ...copy, plugin_setting_id: 4 }],
				[a, original, { ...copy, mashup_id: 5 }],
				[a, original, copy, { ...copy, id: 29 }],
			].map((rows) => [before, ok(copy), ok(rows)]),
		]) {
			const { run, calls } = setup(duplicate, replies);
			const [failed] = await run();
			assert.ok(failed.json.error);
			assert.equal(JSON.stringify(failed).includes(secret), false);
			assert.equal(calls.length, replies.length);
			assert.equal(calls.filter((c) => c.request.method === 'POST').length, 1);
		}
	});
	it('isolates rate limits and uses the same credential for all calls per input', async () => {
		const { run, calls } = setup(
			duplicate,
			[before, { statusCode: 429, headers: { 'retry-after': '6' } }, before, ok(copy), after],
			{
				inputItems: [{ json: {} }, { json: {} }],
				credentialsByItem: ['first', 'second'].map((apiKey) => ({ trmnlAccountApi: { apiKey } })),
			},
		);
		const [first, second] = await run();
		assert.equal(first.pairedItem.item, 0);
		assert.equal(first.json.retryAfter, '6');
		assert.match(first.json.error, /Leave Retry On Fail off/);
		assert.equal(second.pairedItem.item, 1);
		assert.equal(second.json.playlistItemId, 23);
		assert.deepEqual(
			calls.map((c) => c.key),
			['first', 'first', 'second', 'second', 'second'],
		);
	});
});
