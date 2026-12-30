import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, reloadNode } from './helpers/execute-node.mjs';

const { NodeHelpers, NodeApiError, NodeOperationError } = createRequire(import.meta.url)(
	'n8n-workflow',
);
const analytics = { resource: 'author', operation: 'getAnalytics' };
const search = { resource: 'author', operation: 'listSearchInsights' };
const plugin = { name: 'Example', installs: 2, forks: 0, state: 'healthy' };
const report = {
	plugins: [plugin],
	stats: { plugins: 1, connections: 2, pageviews: 10 },
	health: { healthy: { percent: 100 }, degraded: { percent: 0 }, erroring: { percent: 0 } },
	growth: [
		['2024-02-28', 1],
		['2024-02-29', 2],
	],
};
const insights = [
	{ query: 'Example one', demand: '20+' },
	{ query: 'Example two', demand: '5+' },
];
const ok = (data) => ({ statusCode: 200, body: { data } });
function setup(parameters, httpResponse, options = {}) {
	const { context, requests } = createExecuteContext({
		parameters,
		httpResponse,
		typeVersion: 1.3,
		...options,
	});
	return { context, requests, run: async () => (await new Trmnl().execute.call(context))[0] };
}
describe('Author', () => {
	it('exposes only the selected account operation after reload', () => {
		const description = new Trmnl().description;
		for (const typeVersion of [1, 1.1, 1.2, 1.3])
			for (const p of [analytics, search]) {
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
	it('uses the account key once on fixed paths and rejects unsupported routes locally', async () => {
		for (const [p, data, path] of [
			[analytics, report, 'analytics'],
			[search, insights, 'search_insights'],
		]) {
			const t = setup(p, ok(data));
			await t.run();
			assert.equal(t.requests.length, 1);
			const [{ authentication, options }] = t.requests;
			assert.equal(authentication, 'trmnlAccountApi');
			assert.equal(options.method, 'GET');
			assert.equal(options.url, 'https://trmnl.com/api/' + path);
			assert.equal(options.disableFollowRedirect, true);
			assert.equal(options.ignoreHttpStatusErrors, true);
		}
		const t = setup({ ...search, operation: 'search' });
		await assert.rejects(t.run, NodeOperationError);
		assert.equal(t.requests.length, 0);
	});
	it('preserves plugin health, null values, daily counts and demand bands without extras', async () => {
		const none = {
			plugins: [],
			stats: { plugins: 0, connections: 0, pageviews: 0 },
			health: {
				healthy: { percent: null },
				degraded: { percent: null },
				erroring: { percent: null },
			},
			growth: [['2024-02-29', 0]],
		};
		for (const value of [report, none, { ...report, plugins: [{ ...plugin, state: null }] }]) {
			const data = {
				...value,
				raw: 'ignored',
				stats: { ...value.stats, hidden: true },
				plugins: value.plugins.map((p) => ({ ...p, extra: 'ignored' })),
			};
			assert.deepEqual(await setup(analytics, ok(data)).run(), [
				{ json: value, pairedItem: { item: 0 } },
			]);
		}
		assert.deepEqual(
			await setup(search, ok(insights.map((r) => ({ ...r, extra: 1 })))).run(),
			insights.map((json) => ({ json, pairedItem: { item: 0 } })),
		);
		assert.deepEqual(await setup(search, ok([])).run(), []);
	});
	it('rejects invalid counts, percentages, dates, states and ambiguous bands', async () => {
		for (const data of [
			null,
			[],
			{},
			{ ...report, stats: { ...report.stats, pageviews: -1 } },
			{ ...report, health: {} },
			...[101, -1, NaN, '0'].map((percent) => ({
				...report,
				health: { ...report.health, healthy: { percent } },
			})),
			...[{ forks: 1.5 }, { name: ' ' }, { state: 'unknown' }, { installs: 2 ** 53 }].map(
				(fields) => ({ ...report, plugins: [{ ...plugin, ...fields }] }),
			),
			...[
				[['2023-02-29', 2]],
				[['2024-02-29', 2, 3]],
				[['2024-02-29', -1]],
				[report.growth[0], report.growth[0]],
			].map((growth) => ({ ...report, growth })),
		]) {
			await assert.rejects(setup(analytics, ok(data)).run, NodeApiError);
		}
		for (const data of [
			null,
			{},
			[...insights, null],
			[{ query: ' ', demand: '5+' }],
			[{ query: 'sample', demand: '5' }],
			[{ query: 'sample', demand: 10 }],
		])
			await assert.rejects(setup(search, ok(data)).run, NodeApiError);
	});
	it('keeps pairing through failed reads and removes server details from errors', async () => {
		const t = setup(analytics, null, {
			inputItems: [{ json: {} }, { json: {} }],
			parametersByItem: [analytics, search],
			credentialsByItem: ['first', 'second'].map((apiKey) => ({ trmnlAccountApi: { apiKey } })),
			continueOnFail: true,
		});
		const keys = [];
		t.context.helpers.httpRequestWithAuthentication = async (auth, req, opts) => {
			keys.push(opts.credentialsDecrypted.data.apiKey);
			return keys.length === 1
				? { statusCode: 429, headers: { 'retry-after': '9' }, body: { error: 'private' } }
				: ok(insights);
		};
		const rows = await t.run();
		assert.deepEqual(keys, ['first', 'second']);
		assert.deepEqual(
			rows.map((r) => r.pairedItem.item),
			[0, 1, 1],
		);
		assert.equal(rows[0].json.retryAfter, '9');
		assert.ok(!JSON.stringify(rows).includes('private'));
	});
});
