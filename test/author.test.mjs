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

const errors = { resource: 'author', operation: 'listPluginErrors' };
const feedback = { resource: 'author', operation: 'getUninstallFeedback' };
const privateText = 'synthetic-user-text';
const timestamp = '2026-01-02T03:04:05Z';
const errorRow = {
	kind: 'recipe',
	subject_id: 71,
	owner: 'installer_setup',
	plugin_name: null,
	last_seen: timestamp,
	count: 2,
	hidden: true,
};
const comment = {
	plugin_name: 'Example',
	created_at: timestamp,
	reason_label: null,
	kind_label: null,
};
const totals = {
	total: 1,
	typical_days_installed: null,
	window_days: 30,
	reason_breakdown: [['Example', 1]],
};
const messages = [{ ...errorRow, message: privateText }];
const comments = { ...totals, recent_comments: [{ ...comment, detail: privateText }] };
describe('Author feedback', () => {
	it('exposes a separate fixed opt-in for each kind of text', () => {
		const description = new Trmnl().description;
		for (const [parameters, key] of [
			[errors, 'includeAuthorMessages'],
			[feedback, 'includeFeedbackText'],
		]) {
			const prop = description.properties.find((p) => p.name === key);
			assert.equal(prop.noDataExpression, true);
			assert.equal(prop.default, false);
			for (const typeVersion of [1, 1.1, 1.2, 1.3]) {
				const node = reloadNode({
					parameters: { ...parameters, includeAuthorMessages: true, includeFeedbackText: true },
					typeVersion,
				});
				assert.deepEqual(node.parameters, { ...parameters, [key]: true });
				assert.deepEqual(
					description.credentials
						.filter((c) => NodeHelpers.displayParameter(node.parameters, c, node, description))
						.map((c) => c.name),
					['trmnlAccountApi'],
				);
			}
		}
	});
	it('requests authenticated feedback and error reports with redirects disabled', async () => {
		for (const [p, data, path] of [
			[feedback, comments, 'uninstall_feedback'],
			[errors, messages, 'errors'],
		]) {
			const t = setup(p, ok(data));
			await t.run();
			assert.equal(t.requests.length, 1);
			const [{ authentication, options }] = t.requests;
			assert.equal(authentication, 'trmnlAccountApi');
			assert.equal(options.method, 'GET');
			assert.equal(options.url, 'https://trmnl.com/api/analytics/' + path);
			assert.equal(options.disableFollowRedirect, true);
			assert.equal(options.ignoreHttpStatusErrors, true);
		}
	});
	it('drops free text by default and only returns it with the matching fixed switch', async () => {
		for (const [p, key, data, redacted, full] of [
			[
				errors,
				'includeAuthorMessages',
				[{ ...messages[0], extra: privateText }],
				[errorRow],
				messages,
			],
			[
				feedback,
				'includeFeedbackText',
				{ ...comments, recent_comments: [{ ...comments.recent_comments[0], extra: privateText }] },
				[{ ...totals, recent_comments: [comment] }],
				[comments],
			],
		]) {
			for (const flag of [undefined, false, 1, 'true', '={{ true }}', true]) {
				const params = {
					...p,
					includeAuthorMessages: true,
					includeFeedbackText: true,
					[key]: flag,
				};
				const rows = await setup(params, ok(data)).run();
				assert.deepEqual(
					rows.map((r) => r.json),
					flag === true ? full : redacted,
				);
			}
		}
	});
	it('handles empty reports without dropping zero counts or nulls', async () => {
		const none = { ...totals, total: 0, recent_comments: [], reason_breakdown: [] };
		assert.deepEqual(await setup(errors, ok([])).run(), []);
		assert.deepEqual((await setup(feedback, ok(none)).run())[0].json, none);
	});
	it('rejects malformed or mixed reports and never echoes private text in failures', async () => {
		for (const [p, data] of [
			[errors, null],
			[feedback, []],
			[errors, [null]],
			...[
				{ count: -1 },
				{ subject_id: 0 },
				{ owner: 'unknown' },
				{ message: 1 },
				{ hidden: 1 },
				{ kind: 'other' },
				{ last_seen: 'invalid' },
				{ plugin_name: [] },
			].map((change) => [errors, [...messages, { ...messages[0], ...change }]]),
			...[
				{ window_days: 0 },
				{ total: -1 },
				{ typical_days_installed: 1.2 },
				{ reason_breakdown: [['demo', -1]] },
				{ recent_comments: [null] },
				{ recent_comments: [{ ...comments.recent_comments[0], created_at: 'invalid' }] },
			].map((change) => [feedback, { ...comments, ...change }]),
		]) {
			const t = setup({ ...p, includeAuthorMessages: true, includeFeedbackText: true }, ok(data));
			await assert.rejects(
				t.run,
				(e) => e instanceof NodeApiError && !JSON.stringify({ ...e }).includes(privateText),
			);
		}
	});
});

const mine = { resource: 'author', operation: 'listPlugins' };
const integration = { ...mine, includeAuthorIntegration: true };
const authored = {
	id: 19,
	name: 'Example',
	keyname: 'example',
	category: ['Example'],
	plugin_type: 'third_party',
	status: 'development',
	description: null,
	refresh_every: 15,
	no_screen_padding: false,
	created_at: timestamp,
	updated_at: timestamp,
};
const linked = {
	...authored,
	client_id: 'synthetic-client',
	installation_url: 'https://example.invalid/' + privateText,
	installation_success_webhook_url: null,
	plugin_management_url: null,
	plugin_markup_url: null,
	uninstallation_webhook_url: null,
	knowledge_base_url: null,
};
describe('Authored plugins', () => {
	it('exposes only the fixed integration switch for the account catalog', () => {
		const description = new Trmnl().description;
		const field = description.properties.find((p) => p.name === 'includeAuthorIntegration');
		assert.equal(field.noDataExpression, true);
		assert.equal(field.default, false);
		for (const typeVersion of [1, 1.1, 1.2, 1.3]) {
			const node = reloadNode({
				parameters: { ...integration, includeAuthorMessages: true, includeFeedbackText: true },
				typeVersion,
			});
			assert.deepEqual(node.parameters, integration);
			assert.deepEqual(
				description.credentials
					.filter((c) => NodeHelpers.displayParameter(node.parameters, c, node, description))
					.map((c) => c.name),
				['trmnlAccountApi'],
			);
		}
	});
	it('reads the author endpoint once without fetching configured URLs', async () => {
		const t = setup(integration, ok([linked]));
		await t.run();
		assert.equal(t.requests.length, 1);
		const [{ authentication, options }] = t.requests;
		assert.equal(authentication, 'trmnlAccountApi');
		assert.equal(options.method, 'GET');
		assert.equal(options.url, 'https://trmnl.com/api/my_plugins');
		assert.equal(options.disableFollowRedirect, true);
		assert.equal(options.ignoreHttpStatusErrors, true);
	});
	it('returns all statuses in order without credentials or unrequested URLs', async () => {
		const entries = ['development', 'in_review', 'published'].map((status, i) => ({
			...linked,
			id: i + 1,
			keyname: 'example' + i,
			status,
			client_secret: 'ignored',
		}));
		for (const includeAuthorIntegration of [true, false, undefined, 1, 'true', '={{ true }}']) {
			const rows = await setup({ ...mine, includeAuthorIntegration }, ok(entries)).run();
			assert.deepEqual(
				rows,
				entries.map(({ id, status, keyname }) => ({
					json: { ...(includeAuthorIntegration === true ? linked : authored), id, status, keyname },
					pairedItem: { item: 0 },
				})),
			);
		}
		assert.deepEqual(await setup(mine, ok([])).run(), []);
	});
	it('rejects malformed entries and duplicate IDs without echoing integration details', async () => {
		for (const data of [
			null,
			{},
			[null],
			[linked, linked],
			...[
				{ id: 0 },
				{ name: '' },
				{ status: 'other' },
				{ plugin_type: 'recipe' },
				{ refresh_every: -1 },
				{ category: [1] },
				{ description: 0 },
				{ created_at: 'invalid' },
				{ updated_at: 'invalid' },
				{ client_id: null },
				{ plugin_management_url: { privateText } },
			].map((edits) => [{ ...linked, ...edits }]),
		]) {
			await assert.rejects(
				setup(integration, ok(data)).run,
				(e) => e instanceof NodeApiError && !JSON.stringify({ ...e }).includes(privateText),
			);
		}
	});
});
