import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, reloadNode } from './helpers/execute-node.mjs';

const { NodeHelpers } = createRequire(import.meta.url)('n8n-workflow');
const models = { resource: 'device', operation: 'listModels' };
const palettes = { resource: 'device', operation: 'listPalettes' };
const themes = { resource: 'userTheme', operation: 'list' };
const item = { resource: 'playlistItem', deviceId: '11', playlistItemId: '22' };
const set = { ...item, operation: 'setAppearance', appearance: { theme: 'dark' } };
const reset = { ...item, operation: 'resetAppearance', resetFields: ['theme'] };
const all = { paletteId: 'gray-4', fontFamily: 'classic', textScale: 'large', theme: 'u77' };
const fields = { palette_id: 'gray-4', font_family: 'classic', text_scale: 'large', theme: 'u77' };
const secret = 'synthetic-private-value';
const model = { name: 'test', palette_ids: ['bw', 'gray-4'] };
const catalog = [
	{ id: 'bw', name: 'Black and White' },
	{ id: 'gray-4', name: 'Gray' },
	{ id: 'color', name: 'Color' },
];
const userTheme = { id: 77, name: 'Test', theme_ref: 'u77' };
const device = { id: 11, model: 'test' };
const row = {
	id: 22,
	device_id: 11,
	palette_id: null,
	font_family: null,
	text_scale: 'regular',
	theme: 'none',
	duration: 900,
	visible: false,
	private: secret,
};
const other = { ...row, id: 23 };
const ok = (data) => ({ statusCode: 200, body: { data } });
const before = ok([row, other]);
const after = (patch) => ok([{ ...row, ...patch }, other]);
const ack = (patch) => ok({ ...row, ...patch });
const host = 'https://trmnl.com/api';

function setup(parameters, responses = [], options = {}) {
	const { context } = createExecuteContext({
		parameters,
		continueOnFail: true,
		typeVersion: 1.3,
		...options,
	});
	const calls = [];
	const reply = (request, auth, key) => {
		calls.push({ request, auth, key });
		const response = responses[calls.length - 1];
		if (response instanceof Error) throw response;
		return response;
	};
	context.helpers.httpRequest = async (req) => reply(req);
	context.helpers.httpRequestWithAuthentication = async (auth, req, opts) =>
		reply(req, auth, opts.credentialsDecrypted.data.apiKey);
	return { context, calls, run: async () => (await new Trmnl().execute.call(context))[0] };
}

describe('Display catalogs', () => {
	it('exposes public reads without credentials and keeps protected operations authenticated', () => {
		const description = new Trmnl().description;
		for (const p of [
			models,
			palettes,
			themes,
			set,
			reset,
			{ resource: 'device', operation: 'list' },
		]) {
			const node = reloadNode({ parameters: p, typeVersion: 1.3 });
			const names = description.credentials
				.filter((c) => NodeHelpers.displayParameter(node.parameters, c, node, description))
				.map((c) => c.name);
			assert.deepEqual(names, p === models || p === palettes ? [] : ['trmnlAccountApi']);
		}
	});
	it('lists public models and palettes and filters by model without resolving credentials', async () => {
		for (const [p, replies, paths, data] of [
			[models, [ok([model])], ['models'], [model]],
			[palettes, [ok(catalog)], ['palettes'], catalog],
			[
				{ ...palettes, modelName: ' test ' },
				[ok([model]), ok(catalog)],
				['models', 'palettes'],
				catalog.slice(0, 2),
			],
		]) {
			const { context, run, calls } = setup(p, replies);
			context.getCredentials = async () => assert.fail();
			const out = await run();
			assert.deepEqual(
				out,
				data.map((json) => ({ json, pairedItem: { item: 0 } })),
			);
			assert.deepEqual(
				calls.map((c) => c.request.url),
				paths.map((path) => host + '/' + path),
			);
			for (const { auth, request } of calls) {
				assert.equal(auth, undefined);
				assert.equal(request.headers, undefined);
				assert.equal(request.method, 'GET');
				assert.equal(request.disableFollowRedirect, true);
			}
		}
	});
	it('keeps the model palette order even when the global catalog has a different default', async () => {
		const reversed = { ...model, palette_ids: ['gray-4', 'bw'], default_palette_id: 'gray-4' };
		const { run } = setup({ ...palettes, modelName: model.name }, [ok([reversed]), ok(catalog)]);
		assert.deepEqual(
			(await run()).map(({ json }) => json.id),
			reversed.palette_ids,
		);
	});
	it('isolates missing and empty palette lists and never infers support from the default', async () => {
		const palette = { ...set, appearance: { paletteId: 'bw' } };
		const patch = { palette_id: 'bw' };
		for (const extra of [{}, { palette_ids: [] }]) {
			const empty = { name: 'empty', default_palette_id: 'bw', ...extra };
			const entries = ok([empty, model]);
			assert.deepEqual(
				(await setup(models, [entries]).run()).map(({ json }) => json),
				[{ ...empty, palette_ids: [] }, model],
			);
			const list = (modelName) => setup({ ...palettes, modelName }, [entries, ok(catalog)]).run();
			assert.deepEqual(await list(empty.name), []);
			assert.deepEqual(
				(await list(model.name)).map(({ json }) => json.id),
				model.palette_ids,
			);
			const blocked = setup(palette, [ok({ ...device, model: empty.name }), entries]);
			assert.match((await blocked.run())[0].json.error, /unavailable/);
			assert.deepEqual(
				blocked.calls.map((c) => c.request.method),
				['GET', 'GET'],
			);
			const allowed = setup(palette, [ok(device), entries, before, ack(patch), after(patch)]);
			assert.equal((await allowed.run())[0].json.success, true);
			assert.deepEqual(allowed.calls[3].request.body, patch);
		}
	});
	it('rejects invalid filters, ambiguous catalogs and redirects without returning private errors', async () => {
		for (const [p, replies] of [
			[{ ...palettes, modelName: [] }, []],
			[{ ...palettes, modelName: 'absent' }, [ok([model])]],
			[{ ...palettes, modelName: 'test' }, [ok([model]), ok([catalog[0]])]],
			[models, [ok([])]],
			[models, [ok([model, model])]],
			[models, [ok([{ ...model, palette_ids: null }])]],
			[models, [ok([{ ...model, palette_ids: 'bw' }])]],
			[models, [ok([{ ...model, palette_ids: [null] }])]],
			[models, [ok([{ ...model, palette_ids: ['bw', 'bw'] }])]],
			[palettes, [ok([catalog[0], catalog[0]])]],
			[palettes, [ok([{}])]],
			[models, [new Error(secret)]],
			[palettes, [{ statusCode: 307, headers: { location: secret } }]],
			[models, [{ statusCode: 401, body: { error: secret } }]],
		]) {
			const { calls, run } = setup(p, replies);
			const [out] = await run();
			assert.ok(out.json.error);
			assert.doesNotMatch(JSON.stringify(out), /synthetic-private-value|markup/i);
			assert.equal(calls.length, replies.length);
		}
	});
	it('protects failed model expressions', async () => {
		const { context, run, calls } = setup(palettes);
		const get = context.getNodeParameter;
		context.getNodeParameter = (name, ...args) => {
			if (name === 'modelName') throw new Error(secret);
			return get(name, ...args);
		};
		assert.match((await run())[0].json.error, /evaluate Model Name/);
		assert.equal(calls.length, 0);
	});
	it('returns only safe theme references, including zero items for an empty account', async () => {
		const { run, calls } = setup(themes, [
			ok([{ ...userTheme, settings: { private: secret }, scss: secret }]),
		]);
		assert.deepEqual(await run(), [{ json: userTheme, pairedItem: { item: 0 } }]);
		assert.equal(calls[0].auth, 'trmnlAccountApi');
		assert.equal(calls[0].request.url, host + '/user_themes');
		assert.deepEqual(await setup(themes, [ok([])]).run(), []);
		for (const data of [
			null,
			[null],
			[{ ...userTheme, id: 0 }],
			[{ ...userTheme, theme_ref: '' }],
			[userTheme, { ...userTheme, id: 99 }],
			[userTheme, { ...userTheme, theme_ref: 'u99' }],
		]) {
			assert.match((await setup(themes, [ok(data)]).run())[0].json.error, /invalid response/);
		}
	});
});

describe('Playlist appearance', () => {
	it('keeps only selected fields, expressions and explicit defaults after reload', () => {
		for (const typeVersion of [1, 1.1, 1.2, 1.3]) {
			const appearance = { theme: '={{ $json.theme }}', textScale: 'regular' };
			assert.deepEqual(
				reloadNode({ typeVersion, parameters: { ...set, appearance, resetFields: ['theme'] } })
					.parameters,
				{ ...set, appearance },
			);
			assert.deepEqual(
				reloadNode({ typeVersion, parameters: { ...reset, appearance } }).parameters,
				reset,
			);
		}
	});
	it('checks the actual model and account theme and sends one scoped PATCH', async () => {
		const { context, run, calls } = setup({ ...set, appearance: all }, [
			ok(device),
			ok([model]),
			ok([userTheme]),
			before,
			ack(fields),
			after(fields),
		]);
		let n = 0;
		context.getCredentials = async () => ({ apiKey: 'key' + ++n });
		await run();
		assert.equal(n, 1);
		assert.deepEqual(
			calls.map((c) => [c.request.method, c.request.url.slice(host.length), c.key]),
			[
				['GET', '/devices/11', 'key1'],
				['GET', '/models', undefined],
				['GET', '/user_themes', 'key1'],
				['GET', '/devices/11/playlist_items', 'key1'],
				['PATCH', '/playlists/items/22', 'key1'],
				['GET', '/devices/11/playlist_items', 'key1'],
			],
		);
		assert.deepEqual(calls[4].request.body, fields);
		assert.ok(
			calls.every((c) => c.request.disableFollowRedirect && c.request.ignoreHttpStatusErrors),
		);
	});
	it('returns only confirmed edits and keeps none distinct from a null reset', async () => {
		for (const [p, patch] of [
			[set, { theme: 'dark' }],
			[{ ...set, appearance: { theme: 'none' } }, { theme: 'none' }],
			[reset, { theme: null }],
			[
				{ ...reset, resetFields: Object.keys(all) },
				{ theme: null, font_family: null, text_scale: null, palette_id: null },
			],
			[
				{ ...set, appearance: { fontFamily: ' classic ', textScale: 'xlarge' } },
				{ font_family: 'classic', text_scale: 'xlarge' },
			],
		]) {
			const { run, calls } = setup(p, [before, ack(patch), after(patch)], {
				continueOnFail: false,
			});
			assert.deepEqual(await run(), [
				{
					json: {
						success: true,
						deviceId: 11,
						playlistItemId: 22,
						operation: p.operation,
						appearance: patch,
					},
					pairedItem: { item: 0 },
				},
			]);
			assert.deepEqual(calls[1].request.body, patch);
		}
	});
	it('rejects malformed, empty and unsupported field selections before HTTP', async () => {
		for (const p of [
			...[
				{},
				[],
				null,
				{ visible: 'true' },
				{ constructor: 'dark' },
				{ fontFamily: 42 },
				{ theme: ' ' },
				{ theme: null },
				{ paletteId: undefined },
				{ textScale: 'big' },
			].map((appearance) => ({ ...set, appearance })),
			...[null, [], ['theme', 'theme'], ['invalid'], ['theme', null], ['__proto__']].map(
				(resetFields) => ({ ...reset, resetFields }),
			),
		]) {
			const { run, calls } = setup(p);
			assert.ok((await run())[0].json.error);
			assert.equal(calls.length, 0);
		}
		for (const p of [set, reset]) {
			const { context, run, calls } = setup(p);
			context.getNode().retryOnFail = true;
			assert.match((await run())[0].json.error, /Retry On Fail/);
			assert.equal(calls.length, 0);
		}
	});
	it('blocks incompatible palettes, unknown themes, incomplete items and stale targets', async () => {
		const palette = { ...set, appearance: { paletteId: 'color' } };
		for (const [p, replies, pattern] of [
			[palette, [ok({ ...device, id: 12 })], /No edit was sent/],
			[palette, [ok(device), ok([model])], /unavailable/],
			[
				palette,
				[ok(device), { statusCode: 429, headers: { 'retry-after': '32' } }],
				/No edit was sent.*32 seconds/,
			],
			[{ ...set, appearance: { theme: 'absent' } }, [ok([])], /Unknown theme/],
			[reset, [ok([{ ...row, theme: undefined }])], /No edit was sent/],
			[set, [ok([other])], /absent/],
		]) {
			const { run, calls } = setup(p, replies);
			assert.match((await run())[0].json.error, pattern);
			assert.ok(calls.every((c) => c.request.method === 'GET'));
		}
	});
	it('requires valid visibility and duration before and after each appearance edit', async () => {
		for (const p of [set, reset]) {
			const patch = { theme: p === set ? 'dark' : null };
			for (const [key, values] of [
				['visible', [undefined, null, 'false', 0]],
				['duration', [undefined, '900', false, 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]],
			]) {
				for (const value of values) {
					const invalid = { ...row, [key]: value };
					if (value === undefined) delete invalid[key];
					const changed = { ...invalid, ...patch };
					const pre = setup(p, [ok([invalid, other]), ok(changed), ok([changed, other])]);
					assert.match((await pre.run())[0].json.error, /No edit was sent/);
					assert.deepEqual(
						pre.calls.map((c) => c.request.method),
						['GET'],
					);
					const post = setup(p, [before, ack(patch), ok([changed, other])]);
					assert.match((await post.run())[0].json.error, /does not confirm.*List by Device/);
					assert.deepEqual(
						post.calls.map((c) => c.request.method),
						['GET', 'PATCH', 'GET'],
					);
				}
			}
		}
	});
	it('accepts a visible item that uses the default duration', async () => {
		const state = { visible: true, duration: null };
		for (const p of [set, reset]) {
			const changed = { ...state, theme: p === set ? 'dark' : null };
			const { run } = setup(p, [after(state), ack(changed), after(changed)]);
			assert.equal((await run())[0].json.success, true);
		}
	});
	it('detects changed order, visibility, duration, other overrides and ignored resets', async () => {
		const patch = { theme: null };
		for (const response of [
			before,
			after({ theme: undefined }),
			after({ ...patch, visible: true }),
			after({ ...patch, duration: null }),
			after({ ...patch, text_scale: 'large' }),
			ok([other, { ...row, ...patch }]),
			ok([{ ...row, ...patch }]),
		]) {
			const { run, calls } = setup(reset, [before, ack(patch), response]);
			assert.match((await run())[0].json.error, /does not confirm.*List by Device/);
			assert.deepEqual(
				calls.map((c) => c.request.method),
				['GET', 'PATCH', 'GET'],
			);
		}
	});
	it('reports upstream palette rejection without a fallback write or raw server text', async () => {
		for (const [error, pattern] of [
			['Invalid color palette', /rejected the palette.*422.*List by Device/],
			['Invalid color palette ' + secret, /rejected the appearance/],
		]) {
			const { run, calls } = setup({ ...set, appearance: { paletteId: 'gray-4' } }, [
				ok(device),
				ok([model]),
				before,
				{ statusCode: 422, body: { error } },
			]);
			const [out] = await run();
			assert.match(out.json.error, pattern);
			assert.equal(out.json.statusCode, 422);
			assert.ok(!JSON.stringify(out).includes(secret));
			assert.deepEqual(
				calls.map((c) => c.request.method),
				['GET', 'GET', 'GET', 'PATCH'],
			);
		}
	});
	it('identifies a denied theme check before a write', async () => {
		const { run, calls } = setup({ ...set, appearance: { theme: 'u77' } }, [{ statusCode: 403 }]);
		assert.match((await run())[0].json.error, /No edit was sent.*User Theme List/);
		assert.equal(calls.length, 1);
	});
	it('rejects ambiguous writes and never retries after a failed verification', async () => {
		for (const [responses, pattern] of [
			[[before, ack({ theme: undefined })], /invalid response/],
			[[before, { statusCode: 422 }], /rejected the appearance/],
			[[before, { statusCode: 429 }], /Leave Retry On Fail off/],
			[[before, ack({ theme: null }), new Error(secret)], /may have been applied/],
		]) {
			const { run, calls } = setup(reset, responses);
			const [out] = await run();
			assert.match(out.json.error, pattern);
			assert.ok(!JSON.stringify(out).includes(secret));
			assert.equal(calls.filter((c) => c.request.method === 'PATCH').length, 1);
		}
	});
});
