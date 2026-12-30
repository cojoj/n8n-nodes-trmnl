import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, reloadNode } from './helpers/execute-node.mjs';

const common = { resource: 'pluginSetting', pluginSettingId: '12' };
const generate = {
	...common,
	operation: 'generateFeaturedImage',
	confirmGenerateFeaturedImage: true,
};
const remove = { ...common, operation: 'removeFeaturedImage', confirmRemoveFeaturedImage: true };
const started = { statusCode: 202, body: { data: { status: 'generating' } } };
const removed = { statusCode: 204, body: '' };
const secret = 'synthetic-render-data';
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
describe('Plugin featured images', () => {
	it('isolates the saved confirmation for each action across node versions', () => {
		for (const typeVersion of [1, 1.1, 1.2, 1.3]) {
			for (const params of [generate, remove]) {
				const node = reloadNode({
					typeVersion,
					parameters: { ...generate, ...remove, confirmPluginDeletion: true, ...params },
				});
				const { featuredImageNotice, ...saved } = node.parameters;
				assert.equal(featuredImageNotice, '');
				assert.deepEqual(saved, params);
			}
		}
		for (const name of ['confirmGenerateFeaturedImage', 'confirmRemoveFeaturedImage']) {
			const prop = new Trmnl().description.properties.find((p) => p.name === name);
			assert.equal(prop.noDataExpression, true);
			assert.equal(prop.default, false);
		}
	});
	it('blocks automatic retries, stale switches, expressions and invalid IDs before HTTP', async () => {
		for (const [parameters, key] of [
			[generate, 'confirmGenerateFeaturedImage'],
			[remove, 'confirmRemoveFeaturedImage'],
		]) {
			for (const overrides of [
				...[1, 'true', '={{true}}', false, undefined].map((value) => ({ [key]: value })),
				...[false, 0, 1.2, {}, '12?x', '12/other', null].map((pluginSettingId) => ({
					pluginSettingId,
				})),
			]) {
				const { run, calls } = setup({ ...generate, ...remove, ...parameters, ...overrides });
				assert.ok((await run())[0].json.error);
				assert.equal(calls.length, 0);
			}
			const retry = setup(parameters);
			retry.context.getNode().retryOnFail = true;
			assert.match((await retry.run())[0].json.error, /Retry On Fail/);
			assert.equal(retry.calls.length, 0);
		}
	});
	it('keeps stale source and expression errors out of failed items', async () => {
		const { context, run, calls } = setup({ ...generate, pluginSettingMarkup: secret }, [], {
			continueOnFail: false,
		});
		const read = context.getNodeParameter;
		context.getNodeParameter = (name, ...args) => {
			if (name === 'pluginSettingId') throw new Error(secret);
			return read(name, ...args);
		};
		await assert.rejects(run, (e) => {
			assert.match(e.message, /Plugin Setting ID/);
			assert.equal(JSON.stringify({ ...e }).includes(secret), false);
			return true;
		});
		assert.equal(calls.length, 0);
	});
	it('uses a single authenticated request with no body and projects only the acknowledged status', async () => {
		for (const [parameters, reply, method, extra] of [
			[
				generate,
				{ ...started, body: { data: { status: 'generating', url: secret } } },
				'PUT',
				{ status: 'generating' },
			],
			[remove, removed, 'DELETE', {}],
		]) {
			const { run, calls } = setup(parameters, [reply], { continueOnFail: false });
			assert.deepEqual(await run(), [
				{
					json: { operation: parameters.operation, id: 12, success: true, ...extra },
					pairedItem: { item: 0 },
				},
			]);
			assert.equal(calls.length, 1);
			const [{ auth, req, key }] = calls;
			assert.equal(auth, 'trmnlAccountApi');
			assert.equal(key, 'user_test');
			assert.equal(req.method, method);
			assert.equal(req.url, 'https://trmnl.com/api/plugin_settings/12/featured_image');
			assert.equal(req.body, undefined);
			assert.ok(req.ignoreHttpStatusErrors && req.disableFollowRedirect && req.returnFullResponse);
		}
	});
	it('rejects wrong statuses, contradictory envelopes and partial responses without replay', async () => {
		for (const [parameters, replies] of [
			[
				generate,
				[
					removed,
					{ ...started, statusCode: 200 },
					{ ...started, body: { success: false, ...started.body } },
					{ ...started, body: { data: { status: 'generating', error: secret } } },
					{ ...started, body: { data: { status: 'complete' } } },
				],
			],
			[remove, [started, { ...removed, body: secret }, { ...removed, statusCode: 200 }]],
		])
			for (const r of [...replies, new Error(secret), { statusCode: 503, body: secret }]) {
				const { run, calls } = setup(parameters, [r]);
				const [result] = await run();
				assert.match(result.json.error, /featured image/);
				assert.equal(JSON.stringify(result).includes(secret), false);
				assert.equal(calls.length, 1);
			}
	});
	it('reports absent images, pairs credentials and leaves retries off for rate limits', async () => {
		const { calls, run } = setup(
			remove,
			[
				{ statusCode: 422, body: { error: secret } },
				{ statusCode: 429, headers: { 'retry-after': '8' } },
				removed,
			],
			{
				inputItems: [{ json: {} }, { json: {} }, { json: {} }],
				credentialsByItem: ['first', 'second', 'third'].map((apiKey) => ({
					trmnlAccountApi: { apiKey },
				})),
			},
		);
		const rows = await run();
		assert.deepEqual(
			rows.map((r) => r.pairedItem.item),
			[0, 1, 2],
		);
		assert.match(rows[0].json.error, /no featured image/);
		assert.equal(rows[1].json.retryAfter, '8');
		assert.match(rows[1].json.error, /Leave Retry On Fail off/);
		assert.ok(rows[2].json.success);
		assert.equal(JSON.stringify(rows).includes(secret), false);
		assert.deepEqual(
			calls.map((c) => c.key),
			['first', 'second', 'third'],
		);
	});
});
