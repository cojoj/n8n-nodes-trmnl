import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, reloadNode } from './helpers/execute-node.mjs';

const { NodeHelpers, NodeApiError, NodeOperationError } = createRequire(import.meta.url)(
	'n8n-workflow',
);
const list = { resource: 'app', operation: 'list' };
const installed = { resource: 'app', operation: 'listInstallations' };
const app = { app_key: 'demo', name: 'Demo', tagline: 'Example', installed: false };
const active = {
	app_key: 'demo',
	name: 'Demo',
	id: 'aa000000-1100-4000-8000-000000000001',
	summary: null,
	created_at: '2026-02-01T10:00:00Z',
};
const ok = (data) => ({ statusCode: 200, body: { data } });
function setup(parameters, responses = [], options = {}) {
	const { context } = createExecuteContext({ parameters, typeVersion: 1.3, ...options });
	const calls = [];
	context.helpers.httpRequestWithAuthentication = async (auth, req, opts) => {
		calls.push({ auth, req, key: opts.credentialsDecrypted.data.apiKey });
		return responses[calls.length - 1];
	};
	return { calls, run: async () => (await new Trmnl().execute.call(context))[0] };
}
describe('App', () => {
	it('requires the account key and clears stale controls when reloaded', () => {
		const description = new Trmnl().description;
		for (const typeVersion of [1, 1.1, 1.2, 1.3])
			for (const p of [list, installed]) {
				const node = reloadNode({
					parameters: { deviceId: '88', pluginSettingId: '71', ...p },
					typeVersion,
				});
				assert.deepEqual(node.parameters, p);
				assert.deepEqual(
					description.credentials
						.filter((c) => NodeHelpers.displayParameter(node.parameters, c, node, description))
						.map((c) => c.name),
					['trmnlAccountApi'],
				);
			}
	});
	it('reads fixed authenticated paths without redirects or fallback requests', async () => {
		for (const [p, path] of [
			[list, ''],
			[installed, '/installations'],
		]) {
			const t = setup(p, [ok([])]);
			await t.run();
			assert.equal(t.calls.length, 1);
			const [{ auth, req }] = t.calls;
			assert.equal(auth, 'trmnlAccountApi');
			assert.equal(req.method, 'GET');
			assert.equal(req.url, 'https://trmnl.com/api/apps' + path);
			assert.equal(req.disableFollowRedirect, true);
			assert.equal(req.ignoreHttpStatusErrors, true);
		}
		const t = setup({ ...list, operation: 'install' });
		await assert.rejects(t.run, NodeOperationError);
		assert.equal(t.calls.length, 0);
	});
	it('returns only documented fields, including nullable summaries, and permits empty lists', async () => {
		for (const [p, row] of [
			[list, app],
			[list, { ...app, installed: true }],
			[installed, active],
			[installed, { ...active, summary: 'One device' }],
		]) {
			assert.deepEqual(await setup(p, [ok([{ ...row, raw: 'ignored' }])]).run(), [
				{ json: row, pairedItem: { item: 0 } },
			]);
			assert.deepEqual(await setup(p, [ok([])]).run(), []);
		}
	});
	it('rejects invalid IDs, dates, duplicates, mixed responses and error envelopes', async () => {
		for (const [p, data] of [
			[list, null],
			[list, {}],
			[list, [app, null]],
			[list, [app, app]],
			[list, [active]],
			[list, [{ ...app, installed: 0 }]],
			[list, [{ ...app, app_key: ' ' }]],
			[installed, [app]],
			[installed, [active, { ...active, id: active.id.toUpperCase() }]],
			[installed, [{ ...active, created_at: '2026-02-30T00:00:00Z' }]],
			[installed, [{ ...active, id: '../item' }]],
			[installed, [{ ...active, summary: 42 }]],
		]) {
			await assert.rejects(setup(p, [ok(data)]).run, NodeApiError);
		}
		await assert.rejects(
			setup(list, [{ statusCode: 200, body: { error: 'private', data: [app] } }]).run,
			NodeApiError,
		);
	});
	it('resolves credentials per input and preserves pairing after an error', async () => {
		const batch = [list, installed];
		const t = setup(
			list,
			[
				{ statusCode: 429, headers: { 'retry-after': '7' }, body: { error: 'private' } },
				ok([active]),
			],
			{
				continueOnFail: true,
				inputItems: batch.map(() => ({ json: {} })),
				parametersByItem: batch,
				credentialsByItem: ['first', 'second'].map((apiKey) => ({ trmnlAccountApi: { apiKey } })),
			},
		);
		const result = await t.run();
		assert.deepEqual(
			t.calls.map((c) => c.key),
			['first', 'second'],
		);
		assert.deepEqual(
			result.map((r) => r.pairedItem.item),
			[0, 1],
		);
		assert.equal(result[0].json.retryAfter, '7');
		assert.ok(!JSON.stringify(result).includes('private'));
		assert.deepEqual(result[1].json, active);
	});
});
