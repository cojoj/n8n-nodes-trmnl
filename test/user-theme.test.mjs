import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createRequire } from 'node:module';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, reloadNode } from './helpers/execute-node.mjs';

const { NodeApiError, NodeOperationError } = createRequire(import.meta.url)('n8n-workflow');
const resource = 'userTheme';
const get = { resource, operation: 'get', themeId: '17', includeThemeScss: false };
const create = {
	resource,
	operation: 'create',
	themeName: 'Cloud',
	themeSettings: '{"chip":"outlined"}',
};
const update = {
	resource,
	operation: 'update',
	themeId: '17',
	themeName: 'Cloud',
	replaceThemeSettings: false,
};
const replace = { ...update, themeName: '', replaceThemeSettings: true, themeSettings: '{}' };
const del = { resource, operation: 'delete', themeId: '17', confirmDeleteTheme: true };
const token = 'v1.sample_123-test';
const copy = {
	resource,
	operation: 'import',
	themeShare: 'https://trmnl.com/t/' + token,
	themeName: 'Cloud',
};
const base = 'https://trmnl.com/api/user_themes';
const theme = { id: 17, name: 'Cloud', theme_ref: 'u17', settings: { chip: 'outlined' } };
const original = { ...theme, name: 'Fog' };
const ok = (data) => ({ statusCode: 200, body: { data } });
const ack = ok(theme);
const removed = { statusCode: 204, body: '' };

function setup(parameters, responses = [], options = {}) {
	const { context } = createExecuteContext({
		parameters,
		continueOnFail: true,
		typeVersion: 1.3,
		...options,
	});
	const calls = [];
	context.helpers.httpRequestWithAuthentication = async (auth, request, opts) => {
		assert.equal(auth, 'trmnlAccountApi');
		calls.push({ ...request, key: opts.credentialsDecrypted.data.apiKey });
		const result = responses[calls.length - 1];
		if (result instanceof Error) throw result;
		return result;
	};
	const run = async () => (await new Trmnl().execute.call(context))[0];
	return { context, calls, run };
}

describe('User Theme', () => {
	it('keeps List as default and reloads only relevant controls', () => {
		for (const typeVersion of [1, 1.1, 1.2, 1.3]) {
			assert.deepEqual(reloadNode({ parameters: { resource }, typeVersion }).parameters, {
				resource,
				operation: 'list',
			});
			for (const parameters of [get, create, update, replace, copy, del]) {
				assert.deepEqual(
					reloadNode({ parameters: { deviceId: '9', ...parameters }, typeVersion }).parameters,
					parameters,
				);
			}
		}
		const props = new Trmnl().description.properties;
		for (const key of ['confirmDeleteTheme', 'replaceThemeSettings']) {
			const p = props.find((p) => p.name === key);
			assert.equal(p.default, false);
			assert.equal(p.noDataExpression, true);
		}
		assert.equal(props.find((p) => p.name === 'themeShare').typeOptions.password, true);
	});
	it('returns settings and timestamps, with stylesheet only on request', async () => {
		for (const includeThemeScss of [true, false]) {
			const created_at = '2026-01-02T03:04:05Z';
			const { run, calls } = setup({ ...get, includeThemeScss }, [
				ok({ ...theme, created_at, scss: '$x: black;', private: token }),
			]);
			assert.deepEqual(await run(), [
				{
					json: { ...theme, created_at, ...(includeThemeScss ? { scss: '$x: black;' } : {}) },
					pairedItem: { item: 0 },
				},
			]);
			assert.equal(calls[0].url, base + '/17');
		}
	});
	it('sends one write and verifies the returned theme without exposing share data', async () => {
		for (const [params, body, path, method] of [
			[create, { name: 'Cloud', settings: theme.settings }, '', 'POST'],
			[copy, { name: 'Cloud', token }, '/imports', 'POST'],
			[{ ...copy, themeShare: token }, { name: 'Cloud', token }, '/imports', 'POST'],
			[{ ...update, themeSettings: '{}' }, { name: 'Cloud' }, '/17', 'PATCH'],
		]) {
			const { run, calls } = setup(params, [
				...(method === 'PATCH' ? [ok(original)] : []),
				ok({ ...theme, token }),
				ok({ ...theme, scss: token }),
			]);
			assert.deepEqual(await run(), [
				{ json: { ...theme, operation: params.operation, success: true }, pairedItem: { item: 0 } },
			]);
			assert.deepEqual(
				calls.map((c) => c.method),
				method === 'PATCH' ? ['GET', 'PATCH', 'GET'] : ['POST', 'GET'],
			);
			const write = calls.find((c) => c.method === method);
			assert.equal(write.url, base + path);
			assert.deepEqual(write.body, body);
			assert.equal(calls.at(-1).url, base + '/17');
			for (const c of calls) {
				assert.equal(c.disableFollowRedirect, true);
				assert.equal(c.ignoreHttpStatusErrors, true);
				assert.equal(c.returnFullResponse, true);
			}
		}
	});
	it('requires explicit replacement, including an explicit empty object to clear settings', async () => {
		for (const [settings, expected] of [
			[{}, {}],
			[{ font: null, layout: { corners: 'round' } }, { layout: { corners: 'round' } }],
			[
				{ font: 'bitter', screen_scale: 'none', advanced: { slots: [true, 1, null] } },
				{ advanced: { slots: [true, 1, null] }, screen_scale: 'none', font: 'bitter' },
			],
		]) {
			const changed = ok({ ...theme, settings: expected });
			const { run, calls } = setup({ ...replace, themeSettings: settings }, [
				ack,
				changed,
				changed,
			]);
			assert.deepEqual((await run())[0].json.settings, expected);
			assert.deepEqual(calls[1].body, { settings });
		}
	});
	it('confirms deletion only after an empty 204 and a fresh list without the ID', async () => {
		const { run, calls } = setup(del, [removed, ok([])]);
		assert.deepEqual((await run())[0].json, { id: 17, success: true, operation: 'delete' });
		assert.deepEqual(
			calls.map((c) => [c.method, c.url]),
			[
				['DELETE', base + '/17'],
				['GET', base],
			],
		);
		for (const replies of [
			[ack],
			[{ ...removed, body: { error: token } }],
			[removed, ok([theme])],
			[removed, ok(null)],
		]) {
			const check = setup(del, replies);
			assert.match((await check.run())[0].json.error, /check user theme/i);
			assert.equal(check.calls.filter((c) => c.method === 'DELETE').length, 1);
		}
	});
	it('rejects invalid IDs, settings, links and expression-based confirmations without requests', async () => {
		for (const params of [
			...[0, -1, '1e2', {}, [17], Number.MAX_SAFE_INTEGER + 1].map((themeId) => ({
				...del,
				themeId,
			})),
			...[false, undefined, 'true', '={{true}}'].map((confirmDeleteTheme) => ({
				...del,
				confirmDeleteTheme,
			})),
			{ ...update, replaceThemeSettings: '={{true}}' },
			{ ...update, themeName: ' ' },
			{ ...create, themeName: ' ' },
			...[
				undefined,
				'',
				'{',
				'[]',
				'null',
				new Date(),
				{ chip: 'invalid' },
				{ layout: [] },
				{ font: 5 },
				{ screen_scale: 2 },
				{ advanced: 2 },
				{ bogus: {} },
				{ advanced: { x: undefined } },
				'{"layout":{"__proto__":{}}}',
			].map((themeSettings) => ({ ...replace, themeSettings })),
			...[
				42,
				'',
				'..',
				'http://trmnl.com/t/sample',
				'https://trmnl.com.evil/t/sample',
				'https://evil@trmnl.com/t/sample',
				copy.themeShare + '?x=1',
				copy.themeShare + '/more',
				copy.themeShare + '#test',
			].map((themeShare) => ({ ...copy, themeShare })),
		]) {
			const { run, calls } = setup(params, [], { continueOnFail: false });
			await assert.rejects(run, NodeOperationError);
			assert.equal(calls.length, 0);
		}
	});
	it('blocks automatic retries on all mutations and sanitizes expression failures', async () => {
		for (const op of [create, copy, update, del]) {
			const { context, run, calls } = setup(op);
			context.getNode().retryOnFail = true;
			assert.match((await run())[0].json.error, /Retry On Fail/);
			assert.equal(calls.length, 0);
		}
		const { context, run, calls } = setup(copy);
		const read = context.getNodeParameter;
		context.getNodeParameter = (name, ...args) => {
			if (name === 'themeShare') throw Error(token);
			return read(name, ...args);
		};
		assert.deepEqual((await run())[0].json, {
			error: 'Could not evaluate the themeShare parameter for this item.',
		});
		assert.equal(calls.length, 0);
	});
	it('checks IDs, names, references and settings before reporting success', async () => {
		for (const [op, replies] of [
			[get, [ok({ ...theme, id: 18 })]],
			[{ ...get, includeThemeScss: true }, [ack]],
			[get, [ok({ ...theme, settings: [] })]],
			[get, [ok({ ...theme, success: false })]],
			[update, [ok({ ...original, id: 19 })]],
			[update, [ok(original), ok({ ...theme, theme_ref: 'other' })]],
			[update, [ok(original), ok({ ...theme, settings: {} })]],
			[replace, [ack, ack]],
			[create, [ok(original)]],
			[create, [ack, ok({ ...theme, settings: {} })]],
			[copy, [ack, ok({ ...theme, theme_ref: 'other' })]],
			[copy, [ack, ok(original)]],
		]) {
			const { run, calls } = setup(op, replies, { continueOnFail: false });
			await assert.rejects(run, NodeApiError);
			assert.equal(calls.length, replies.length);
		}
	});
	it('does not recommend replaying Update if the initial read fails', async () => {
		for (const reply of [
			{ statusCode: 429, headers: { 'retry-after': '18' } },
			ok(null),
			new Error(token),
		]) {
			const { run, calls } = setup(update, [reply]);
			const [out] = await run();
			assert.match(out.json.error, /No theme write was sent.*Leave Retry On Fail off/);
			assert.equal(JSON.stringify(out).includes(token), false);
			assert.deepEqual(
				calls.map((c) => c.method),
				['GET'],
			);
		}
	});
	it('distinguishes rejection, uncertain write and failed verification without replay or leaks', async () => {
		const denied = { statusCode: 403, body: { error: token } };
		for (const [responses, message] of [
			[[denied], /rejected/],
			[[{ ...denied, statusCode: 422 }], /share token/],
			[[{ ...denied, statusCode: 404 }], /theme ID/],
			[[{ ...denied, statusCode: 307 }], /may have been applied/],
			[[new Error(token)], /may have been applied/],
			[[ack, denied], /may have been applied/],
			[
				[ack, { statusCode: 429, headers: { 'retry-after': '18' }, body: { error: token } }],
				/after 18 seconds/,
			],
		]) {
			const { run, calls } = setup(copy, responses);
			const out = await run();
			assert.match(out[0].json.error, message);
			assert.equal(JSON.stringify(out).includes(token), false);
			assert.equal(calls.filter((c) => c.method === 'POST').length, 1);
		}
	});
	it('pairs each item and resolves its account for both the write and verification', async () => {
		const { run, calls } = setup(create, [{ statusCode: 401 }, ack, ack], {
			inputItems: [{ json: {} }, { json: {} }],
			credentialsByItem: ['first', 'second'].map((apiKey) => ({ trmnlAccountApi: { apiKey } })),
		});
		const out = await run();
		assert.deepEqual(
			out.map((r) => r.pairedItem.item),
			[0, 1],
		);
		assert.equal(out[0].json.statusCode, 401);
		assert.equal(out[1].json.success, true);
		assert.deepEqual(
			calls.map((c) => c.key),
			['first', 'second', 'second'],
		);
	});
	it('removes literal shares from saved n8n error nodes without modifying the workflow', async () => {
		for (const [parameters, replies, options, kind] of [
			[copy, [{ statusCode: 422, body: { error: token } }], {}, NodeApiError],
			[copy, [ack, ok({ ...theme, name: 'different' })], {}, NodeApiError],
			[copy, [], { credentials: { trmnlAccountApi: {} } }, NodeOperationError],
			[{ ...copy, themeShare: copy.themeShare + '?invalid' }, [], {}, NodeOperationError],
			[{ ...copy, themeName: '' }, [], {}, NodeOperationError],
		]) {
			const originalShare = parameters.themeShare;
			const { context, run } = setup(parameters, replies, { ...options, continueOnFail: false });
			await assert.rejects(run, (error) => {
				assert.ok(error instanceof kind);
				// n8n persists error.node even when Error.toJSON omits it.
				assert.equal('themeShare' in error.node.parameters, false);
				assert.equal(error.node.parameters.operation, 'import');
				assert.equal(error.context.itemIndex, 0);
				assert.equal(JSON.stringify({ ...error }).includes(token), false);
				return true;
			});
			assert.equal(context.getNode().parameters.themeShare, originalShare);
		}
	});
	it('rejects duplicate JSON keys at each depth before sending a request', async () => {
		for (const op of [create, replace]) {
			for (const themeSettings of [
				'{"layout":{"corners":"round"},"layout":{"whitespace":"compact"}}',
				'{"layout":{"corners":"round","corners":"sharp"}}',
				'{"chip":"filled","ch\\u0069p":"outlined"}',
				'{"advanced":{"slots":[{"x":1,"x":2}]}}',
			]) {
				const { run, calls } = setup({ ...op, themeSettings });
				assert.match((await run())[0].json.error, /duplicate field names/);
				assert.equal(calls.length, 0);
			}
		}
		const settings = { advanced: { slots: [{ x: 0.25 }, { x: '"x": { }' }] } };
		const stored = ok({ ...theme, settings });
		const { run } = setup({ ...create, themeSettings: JSON.stringify(settings) }, [stored, stored]);
		assert.deepEqual((await run())[0].json.settings, settings);
	});
	it('rejects advanced YAML and compares the requested mapping with the write and read', async () => {
		const settings = { advanced: { channels: { canvas: 'black' } } };
		const stored = ok({ ...theme, settings });
		const wrong = ok({ ...theme, settings: { advanced: { channels: { canvas: 'white' } } } });
		for (const op of [create, replace]) {
			const invalid = setup({ ...op, themeSettings: { advanced: 'channels:\n  canvas: black' } });
			assert.match((await invalid.run())[0].json.error, /JSON object.*YAML/);
			assert.equal(invalid.calls.length, 0);
			const before = op === replace ? [ack] : [];
			for (const responses of [[wrong], [stored, wrong]]) {
				const check = setup({ ...op, themeSettings: settings }, [...before, ...responses]);
				assert.match((await check.run())[0].json.error, /check user theme/i);
				assert.equal(check.calls.length, before.length + responses.length);
			}
			const good = setup({ ...op, themeSettings: settings }, [...before, stored, stored]);
			assert.deepEqual((await good.run())[0].json.settings, settings);
		}
	});
	it('rejects malformed TRMNL settings on reads, import acknowledgments and verification', async () => {
		for (const settings of [
			{ chip: 42 },
			{ chip: 'unknown' },
			{ font: 5 },
			{ screen_scale: [] },
			{ layout: { corners: 1 } },
			{ advanced: 'text' },
			{ spacing: { item_padding: true } },
			{ item: { ink: 0 } },
			{ surfaces: { text: null } },
			{ remap: { colors: { red: 1 } } },
			{ remap: { grays: false } },
			{ typography: { weight: [] } },
			{ title_bar: { ink: 42 } },
		]) {
			const malformed = ok({ ...theme, settings });
			for (const [params, replies] of [
				[get, [malformed]],
				[copy, [malformed]],
				[copy, [ack, malformed]],
				[update, [malformed]],
			]) {
				const { run, calls } = setup(params, replies, { continueOnFail: false });
				await assert.rejects(run, NodeApiError);
				assert.equal(calls.length, replies.length);
			}
		}
		const settings = {
			font: null,
			remap: { grays: 'keep', colors: { red: 'black' } },
			layout: { corners: 'round' },
			spacing: { item_padding: 'none' },
			item: { ink: 'auto' },
			future: { feature: true },
		};
		const { run } = setup(get, [ok({ ...theme, settings })]);
		assert.deepEqual((await run())[0].json.settings, settings);
	});
	it('requires a boolean Include SCSS result and defaults to off when omitted', async () => {
		for (const includeThemeScss of ['true', 'false', 1, 0, null, {}, []]) {
			const { run, calls } = setup({ ...get, includeThemeScss });
			assert.match((await run())[0].json.error, /Include SCSS must be a boolean/);
			assert.equal(calls.length, 0);
		}
		const { run } = setup({ resource, operation: 'get', themeId: 17 }, [
			ok({ ...theme, scss: token }),
		]);
		assert.deepEqual((await run())[0].json, theme);
	});
});
