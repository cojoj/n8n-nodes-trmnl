import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createRequire } from 'node:module';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, reloadNode } from './helpers/execute-node.mjs';

const { NodeApiError, NodeOperationError, NodeHelpers } = createRequire(import.meta.url)(
	'n8n-workflow',
);
const categories = { resource: 'pluginCatalog', operation: 'listCategories' };
const plugins = { ...categories, operation: 'search' };
const recipes = { resource: 'recipe', operation: 'search' };
const plugin = { id: 8, name: 'Test plugin', keyname: 'test_plugin' };
const recipe = { id: 12, name: 'Test recipe' };
const getPlugin = { ...plugins, operation: 'get', catalogPluginId: '8' };
const getRecipe = { ...recipes, operation: 'get', recipeId: '12' };
const sizes = [
	'markup_full',
	'markup_half_horizontal',
	'markup_half_vertical',
	'markup_quadrant',
	'markup_shared',
];
const markup = { ...getRecipe, operation: 'getMarkup' };
const verify = {
	resource: 'recipe',
	operation: 'verifyCustomFields',
	recipeCustomFields: '- keyname: greeting\n  field_type: string\n  name: Greeting\n',
};
const cursor = 'opaque+/value==';
const next = { ...recipes, searchOutput: 'nextPage', discoveryCursor: cursor };
const base = 'https://trmnl.com/api/';
const ok = (data) => ({ statusCode: 200, body: { data } });

function setup(parameters, responses = [], options = {}) {
	const { context } = createExecuteContext({
		parameters,
		continueOnFail: true,
		typeVersion: 1.3,
		...options,
	});
	const calls = [];
	function send(request) {
		calls.push(request);
		const result = responses[calls.length - 1];
		if (result instanceof Error) throw result;
		return result;
	}
	context.helpers.httpRequest = async (request) => send(request);
	context.helpers.httpRequestWithAuthentication = async (auth, request, opts) =>
		send({ ...request, auth, key: opts.credentialsDecrypted.data.apiKey });
	const run = async () => (await new Trmnl().execute.call(context))[0];
	return { context, calls, run };
}

describe('Plugin Catalog and Recipe', () => {
	it('shows only the YAML input for recipe validation and drops it on operation changes', () => {
		for (const typeVersion of [1, 1.1, 1.2, 1.3]) {
			const reload = (parameters) => reloadNode({ parameters, typeVersion }).parameters;
			assert.deepEqual(reload({ ...getRecipe, ...verify }), verify);
			assert.deepEqual(reload({ ...verify, ...getRecipe }), getRecipe);
		}
	});

	it('sends the original YAML once per input with its own account and no recipe ID', async () => {
		const yaml = '  - keyname: line\n    name: Display\n    field_type: string\n';
		const batches = [verify, { ...verify, recipeCustomFields: yaml }];
		const { run, calls } = setup(
			verify,
			[ok({ valid: true, errors: [] }), ok({ valid: false, errors: ['unknown'] })],
			{
				inputItems: batches.map(() => ({ json: {} })),
				parametersByItem: batches,
				credentialsByItem: ['first', 'second'].map((apiKey) => ({ trmnlAccountApi: { apiKey } })),
				continueOnFail: false,
			},
		);
		const results = await run();
		assert.equal(calls.length, 2);
		for (const [i, call] of calls.entries()) {
			assert.equal(call.url, base + 'plugin_settings/custom_fields/verifications');
			assert.equal(call.method, 'POST');
			assert.equal(call.auth, 'trmnlAccountApi');
			assert.equal(call.key, ['first', 'second'][i]);
			assert.equal(call.ignoreHttpStatusErrors, true);
			assert.equal(call.disableFollowRedirect, true);
			assert.deepEqual(call.body, { custom_fields: batches[i].recipeCustomFields });
			assert.equal(results[i].pairedItem.item, i);
		}
	});

	it('returns validation failures as data and filters diagnostics that could quote YAML', async () => {
		const syntax = 'Custom Fields YAML syntax is invalid';
		for (const [valid, errors, expected] of [
			[true, [], []],
			[false, [syntax], [syntax]],
			[false, [verify.recipeCustomFields], ['Check the custom field definitions in TRMNL.']],
		]) {
			const test = setup(verify, [ok({ valid, errors, raw: verify.recipeCustomFields })], {
				continueOnFail: false,
			});
			assert.deepEqual((await test.run())[0].json, { valid, errors: expected });
		}
	});

	it('rejects invalid YAML input types, unsupported routes and malformed responses safely', async () => {
		for (const params of [
			...['  ', null, {}, [], true, 42].map((recipeCustomFields) => ({
				...verify,
				recipeCustomFields,
			})),
			{ ...verify, resource: 'pluginCatalog' },
		]) {
			const { run, calls } = setup(params, [], { continueOnFail: false });
			await assert.rejects(run, NodeOperationError);
			assert.equal(calls.length, 0);
		}
		for (const reply of [
			ok({ valid: 'false', errors: [] }),
			ok({ valid: true, errors: ['unexpected'] }),
			ok({ valid: false }),
			ok({ valid: false, errors: [null] }),
			ok({ valid: false, errors: [' '] }),
			{
				statusCode: 200,
				body: { error: verify.recipeCustomFields, data: { valid: true, errors: [] } },
			},
			{ statusCode: 403, body: { error: verify.recipeCustomFields } },
			{ statusCode: 422, body: { error: verify.recipeCustomFields } },
			new Error(verify.recipeCustomFields),
		]) {
			const { run, calls, context } = setup(verify, [reply], { continueOnFail: false });
			await assert.rejects(run, (e) => {
				assert.ok(e instanceof NodeApiError);
				assert.equal('recipeCustomFields' in e.node.parameters, false);
				assert.equal(JSON.stringify({ ...e }).includes('greeting'), false);
				return true;
			});
			assert.equal(calls.length, 1);
			assert.equal(context.getNode().parameters.recipeCustomFields, verify.recipeCustomFields);
		}
	});

	it('does not expose failed expressions or API messages with Continue On Fail', async () => {
		const { context, run, calls } = setup(verify);
		const read = context.getNodeParameter;
		context.getNodeParameter = (key, ...args) => {
			if (key === 'recipeCustomFields') throw new Error(verify.recipeCustomFields);
			return read(key, ...args);
		};
		const [local] = await run();
		assert.match(local.json.error, /evaluate/);
		assert.equal(calls.length, 0);
		const [remote] = await setup(verify, [
			{
				statusCode: 429,
				headers: { 'retry-after': '12' },
				body: { error: verify.recipeCustomFields },
			},
		]).run();
		assert.equal(remote.json.operation, verify.operation);
		assert.equal(remote.json.retryAfter, '12');
		assert.equal(JSON.stringify([local, remote]).includes('greeting'), false);
	});

	it('reloads Search defaults and removes controls from other operations and output modes', () => {
		for (const typeVersion of [1, 1.1, 1.2, 1.3]) {
			const reload = (parameters) => reloadNode({ parameters, typeVersion }).parameters;
			const defaults = { searchQuery: '', searchOutput: 'items' };
			assert.deepEqual(reload({ resource: 'pluginCatalog' }), {
				...plugins,
				...defaults,
				pluginCategory: '',
				catalogSort: 'newest',
			});
			assert.deepEqual(reload({ resource: 'recipe' }), {
				...recipes,
				...defaults,
				recipeLimit: 10,
				recipeSort: 'default',
			});
			for (const params of [categories, getPlugin, getRecipe, { ...markup, recipeSizes: sizes }]) {
				assert.deepEqual(reload({ ...next, recipeLimit: 1, ...params }), params);
			}
			assert.deepEqual(reload({ ...next, recipeLimit: 2, pluginCategory: 'test' }), {
				...next,
				recipeSort: 'newest',
				searchQuery: '',
				discoveryPageSize: 25,
			});
			assert.deepEqual(reload(markup).recipeSizes, sizes);
		}
	});
	it('shows a single recipe sort control for each query and output mode after reload', () => {
		const description = new Trmnl().description;
		const dates = ['newest', 'oldest'];
		const full = [
			'default',
			'fork',
			'install',
			...dates,
			'popularity',
			'recently_updated',
			'trending',
		];
		for (const [searchQuery, options] of [
			['', full],
			[' #news ', full],
			['weather', ['default', 'trending']],
			['#news weather', ['default', 'trending']],
			['={{ $json.query }}', full],
		]) {
			for (const searchOutput of ['items', 'firstPage', 'nextPage']) {
				const expected = searchOutput === 'items' ? options : dates;
				const node = reloadNode({
					parameters: { ...recipes, searchOutput, searchQuery },
					typeVersion: 1.3,
				});
				const controls = description.properties.filter(
					(p) =>
						p.name === 'recipeSort' &&
						NodeHelpers.displayParameter(node.parameters, p, node, description),
				);
				assert.deepEqual(
					controls.map((c) => c.options.map((o) => o.value)),
					[expected],
				);
				assert.equal(node.parameters.recipeSort, expected[0]);
				for (const recipeSort of expected) {
					const saved = reloadNode({
						parameters: { ...node.parameters, recipeSort },
						typeVersion: 1.3,
					});
					assert.equal(saved.parameters.recipeSort, recipeSort);
				}
			}
		}
	});
	it('omits sort_by for API Default and sends only supported ranking requests', async () => {
		for (const [searchQuery, orders] of [
			['weather', ['default', 'trending']],
			[
				'',
				[
					'default',
					'fork',
					'install',
					'newest',
					'oldest',
					'recently_updated',
					'popularity',
					'trending',
				],
			],
			[
				' #news ',
				[
					'default',
					'fork',
					'install',
					'newest',
					'oldest',
					'recently_updated',
					'popularity',
					'trending',
				],
			],
		]) {
			for (const recipeSort of orders) {
				const { run, calls } = setup({ ...recipes, searchQuery, recipeSort }, [ok([])]);
				assert.deepEqual(await run(), []);
				assert.deepEqual(
					calls.map((c) => c.qs),
					[
						{
							...(searchQuery ? { query: searchQuery.trim() } : {}),
							...(recipeSort === 'default' ? {} : { sort_by: recipeSort }),
							limit: 10,
						},
					],
				);
			}
		}
		for (const searchOutput of ['firstPage', 'nextPage']) {
			for (const recipeSort of ['newest', 'oldest']) {
				const { run, calls } = setup({ ...next, searchQuery: 'clock', searchOutput, recipeSort }, [
					ok({ items: [], next_cursor: null }),
				]);
				assert.deepEqual((await run())[0].json, { items: [], next_cursor: null });
				assert.deepEqual(calls[0].qs, {
					query: 'clock',
					sort_by: recipeSort,
					page_size: 25,
					...(searchOutput === 'nextPage' ? { cursor } : {}),
				});
			}
		}
	});
	it('blocks unsupported rankings before HTTP including stale values and resolved expressions', async () => {
		for (const searchOutput of ['firstPage', 'nextPage']) {
			for (const recipeSort of [
				'install',
				'fork',
				'popularity',
				'recently_updated',
				'trending',
				'default',
			]) {
				const { run, calls } = setup({ ...next, searchOutput, recipeSort }, [], {
					continueOnFail: false,
				});
				await assert.rejects(
					run,
					(e) => e instanceof NodeOperationError && /Newest or Oldest/.test(e.message),
				);
				assert.equal(calls.length, 0);
			}
		}
		for (const searchQuery of ['clock', ' #news weather ', '#', 'hello #news']) {
			for (const recipeSort of [
				'newest',
				'oldest',
				'install',
				'fork',
				'popularity',
				'recently_updated',
			]) {
				const { run, calls } = setup({ ...recipes, searchQuery, recipeSort });
				assert.match((await run())[0].json.error, /API Default or Trending/);
				assert.equal(calls.length, 0);
			}
		}
		const parametersByItem = ['#news', 'weather', ''].map((searchQuery) => ({
			...recipes,
			searchQuery,
			recipeSort: 'install',
		}));
		const { run, calls } = setup(
			{ ...recipes, searchQuery: '={{ $json.query }}', recipeSort: 'install' },
			[ok([recipe]), ok([recipe])],
			{ parametersByItem, inputItems: parametersByItem.map(() => ({ json: {} })) },
		);
		const rows = await run();
		assert.deepEqual(
			rows.map((row) => row.pairedItem.item),
			[0, 1, 2],
		);
		assert.match(rows[1].json.error, /API Default/);
		assert.deepEqual(
			calls.map((c) => c.qs),
			[
				{ query: '#news', sort_by: 'install', limit: 10 },
				{ sort_by: 'install', limit: 10 },
			],
		);
	});
	it('lists categories anonymously even with an account attached', async () => {
		const { run, context, calls } = setup(categories, [ok(['News', 'Weather'])]);
		let reads = 0;
		context.getCredentials = async () => {
			reads++;
			throw new Error('unused');
		};
		assert.deepEqual(
			await run(),
			['News', 'Weather'].map((category) => ({ json: { category }, pairedItem: { item: 0 } })),
		);
		assert.equal(reads, 0);
		assert.equal(calls.length, 1);
		const [req] = calls;
		assert.equal(req.method, 'GET');
		assert.equal(req.url, base + 'categories');
		assert.equal(req.auth, undefined);
		assert.equal(req.headers?.Authorization, undefined);
		assert.equal(req.disableFollowRedirect, true);
	});
	it('keeps queries in query parameters and uses the selected account per item including empty and failed searches', async () => {
		const parametersByItem = [
			{ ...plugins, searchQuery: ' a & b ', pluginCategory: ' News ', catalogSort: 'oldest' },
			plugins,
			recipes,
			{ ...recipes, searchQuery: ' #News ', recipeSort: 'fork', recipeLimit: 1 },
		];
		const { run, calls } = setup(
			plugins,
			[
				ok([plugin, { ...plugin, id: 9, keyname: 'other' }]),
				ok([]),
				{ statusCode: 401 },
				ok([recipe]),
			],
			{
				parametersByItem,
				inputItems: parametersByItem.map(() => ({ json: {} })),
				credentialsByItem: parametersByItem.map((_, i) => ({
					trmnlAccountApi: { apiKey: 'key' + i },
				})),
			},
		);
		const result = await run();
		assert.deepEqual(
			result.map((r) => r.pairedItem.item),
			[0, 0, 2, 3],
		);
		assert.equal(result[2].json.statusCode, 401);
		assert.deepEqual(result[3].json, recipe);
		assert.deepEqual(
			calls.map((c) => c.qs),
			[
				{ query: 'a & b', category: 'News', sort_by: 'oldest' },
				{ sort_by: 'newest' },
				{ limit: 10 },
				{ query: '#News', sort_by: 'fork', limit: 1 },
			],
		);
		for (const [i, c] of calls.entries()) {
			assert.equal(c.url, base + (i < 2 ? 'plugins' : 'recipes'));
			assert.equal(c.auth, 'trmnlAccountApi');
			assert.equal(c.key, 'key' + i);
			assert.equal(c.method, 'GET');
			assert.equal(c.disableFollowRedirect, true);
			assert.equal(c.ignoreHttpStatusErrors, true);
			assert.equal(c.returnFullResponse, true);
		}
	});
	it('reads one cursor page at a time and preserves a terminal empty page', async () => {
		for (const [params, row] of [
			[plugins, plugin],
			[recipes, recipe],
		]) {
			for (const more of [false, true]) {
				const page = more
					? { items: [], next_cursor: null }
					: { items: [row], next_cursor: cursor };
				const { run, calls } = setup(
					{
						...params,
						searchQuery: 'test',
						searchOutput: more ? 'nextPage' : 'firstPage',
						discoveryCursor: cursor,
						discoveryPageSize: 100,
						recipeLimit: 0,
					},
					[ok({ ...page, private: 'omit' })],
				);
				assert.deepEqual(await run(), [{ json: page, pairedItem: { item: 0 } }]);
				assert.deepEqual(
					calls.map((c) => c.qs),
					[{ query: 'test', sort_by: 'newest', page_size: 100, ...(more ? { cursor } : {}) }],
				);
			}
		}
	});
	it('looks up catalog IDs, keynames and recipe IDs with their respective fields', async () => {
		const official = {
			...plugin,
			form_fields: [
				{ keyname: 'location', optional: null, options: 'places' },
				{ optional: false, options: [] },
			],
			oauth: true,
		};
		const community = {
			...recipe,
			custom_fields: [],
			install_method: 'read_only_fork',
			stats: { forks: 3 },
		};
		for (const [params, path, item] of [
			[getPlugin, 'plugins/8', official],
			[getPlugin, 'plugins/8', { ...plugin, form_fields: null }],
			[{ ...getPlugin, catalogPluginId: ' test_plugin ' }, 'plugins/test_plugin', official],
			[{ ...getRecipe, recipeId: 12 }, 'recipes/12', community],
		]) {
			const { run, calls } = setup(params, [ok({ ...item, private: 'omit' })]);
			assert.deepEqual((await run())[0].json, item);
			assert.deepEqual(
				calls.map((c) => c.url),
				[base + path],
			);
		}
	});
	it('preserves literal Liquid and allows missing sizes including absent shared markup', async () => {
		const source = '={{ $json.secret }}\n{% if true %} hello {% endif %}\n';
		for (const [params, selected, markups] of [
			[markup, sizes, { markup_full: source, markup_shared: source }],
			[{ ...markup, recipeSizes: ['markup_shared'] }, ['markup_shared'], {}],
		]) {
			const item = { ...recipe, markups, custom_fields: [] };
			const { run, calls } = setup(params, [ok(item)]);
			assert.deepEqual((await run())[0].json, item);
			assert.equal(calls[0].url, base + 'recipes/12/markup');
			assert.deepEqual(calls[0].qs, { sizes: selected.join(',') });
		}
	});
	it('rejects invalid selectors, search controls, sizes and operations before HTTP', async () => {
		for (const params of [
			...[
				'../plugins',
				'key?x',
				'a/b',
				'a%20b',
				'-1',
				0,
				null,
				{},
				2.1,
				Number.MAX_SAFE_INTEGER + 1,
			].map((catalogPluginId) => ({ ...getPlugin, catalogPluginId })),
			{ ...getRecipe, recipeId: 'key' },
			{ ...markup, recipeId: -1 },
			...[
				[],
				'markup_full',
				['markup_full', 'markup_full'],
				['shared_markup'],
				['transform_js'],
				[null],
				Array(1),
			].map((recipeSizes) => ({ ...markup, recipeSizes })),
			{ ...recipes, recipeSort: 'old' },
			{ ...plugins, catalogSort: 'fork' },
			{ ...plugins, pluginCategory: 1 },
			{ ...recipes, searchQuery: {} },
			{ ...recipes, searchOutput: 'all' },
			{ ...recipes, recipeLimit: 26 },
			{ ...recipes, recipeLimit: 0 },
			{ ...recipes, recipeLimit: '1' },
			{ ...next, discoveryPageSize: 101 },
			{ ...next, discoveryPageSize: 0.5 },
			{ ...next, discoveryCursor: ' ' },
			{ ...next, discoveryCursor: null },
			{ ...plugins, operation: 'getMarkup' },
			{ ...recipes, operation: 'listCategories' },
		]) {
			const { run, calls } = setup(params);
			assert.ok((await run())[0].json.error);
			assert.equal(calls.length, 0);
		}
	});
	it('validates installation metadata without dropping false, nullable or compact fields', async () => {
		const data = {
			...plugin,
			form_type: null,
			form_fields: null,
			oauth: false,
			installable: false,
			category: null,
			refresh_every: null,
		};
		const details = {
			...recipe,
			share_oauth_config: false,
			custom_fields: [],
			requirements: [],
			install_choices: [{}],
			compatibility: {},
			stats: { forks: 0, installs: 1 },
		};
		for (const [params, row] of [
			[getPlugin, data],
			...['simple_install', 'read_only_fork', 'oauth_choice'].map((install_method) => [
				getRecipe,
				{ ...details, install_method },
			]),
		]) {
			assert.deepEqual((await setup(params, [ok(row)]).run())[0].json, row);
		}
		const page = {
			items: [
				{ ...recipe, kind: 'recipe', categories: null, published_at: null, description: null },
			],
			next_cursor: null,
		};
		assert.deepEqual((await setup(next, [ok(page)]).run())[0].json, page);
	});
	it('rejects wrong-resource records and invalid field types even on HTTP 200', async () => {
		const detail = { ...recipe, install_method: 'simple_install' };
		for (const [params, data] of [
			[getRecipe, { ...plugin, id: recipe.id }],
			[getRecipe, recipe],
			[recipes, [plugin]],
			[plugins, [{ ...plugin, install_method: 'simple_install' }]],
			[getRecipe, { ...detail, keyname: 'other' }],
			[getRecipe, { ...detail, kind: 'official' }],
			...[
				{ installable: 'false' },
				{ oauth: [] },
				{ plugin_type: 'other' },
				{ form_type: {} },
				{ refresh_every: '10' },
				{ category: [true] },
				{ requirements: null },
				{ form_fields: [null] },
				{ form_fields: [{ optional: 'false' }] },
				{ form_fields: [{ keyname: 42 }] },
				{ form_fields: [{ description: [] }] },
				{ form_fields: [{ options: 123 }] },
			].map((fields) => [getPlugin, { ...plugin, ...fields }]),
			...[
				{ install_method: {} },
				{ install_method: 'unknown' },
				{ share_oauth_config: 'false' },
				{ custom_fields: [true] },
				{ stats: { installs: '2' } },
				{ stats: { forks: 1.5 } },
				{ compatibility: [] },
				{ install_choices: ['wrong'] },
				{ ai_tags: {} },
				{ strategy: 123 },
			].map((fields) => [getRecipe, { ...detail, ...fields }]),
			[next, { items: [{ ...recipe, categories: 'news' }], next_cursor: null }],
			[next, { items: [{ ...recipe, published_at: {} }], next_cursor: null }],
			[markup, { ...recipe, markups: {}, author: {} }],
			[markup, { ...recipe, markups: {}, kind: 'official' }],
			[markup, { ...recipe, markups: {}, keyname: 'other' }],
			[recipes, [recipe, { ...recipe, id: 55, share_oauth_config: 0 }]],
		]) {
			const rows = await setup(params, [ok(data)]).run();
			assert.equal(rows.length, 1);
			assert.match(rows[0].json.error, /invalid response/);
		}
	});
	it('rejects malformed, duplicate or unrequested records without partial results', async () => {
		for (const [params, data] of [
			[categories, ['News', 'News']],
			[categories, ['News', ' ']],
			[categories, [{}]],
			[plugins, [plugin, plugin]],
			[plugins, [recipe]],
			[plugins, [{ ...plugin, kind: 'recipe' }]],
			[recipes, [recipe, { id: 5, name: '' }]],
			[recipes, [{ ...recipe, success: false }]],
			[recipes, { items: [recipe], next_cursor: null }],
			[{ ...recipes, recipeLimit: 1 }, [recipe, { ...recipe, id: 18 }]],
			[next, [recipe]],
			[next, { items: [] }],
			[next, { items: [], next_cursor: '' }],
			[next, { items: [recipe], next_cursor: cursor }],
			[
				{ ...next, discoveryPageSize: 1 },
				{ items: [recipe, { ...recipe, id: 18 }], next_cursor: null },
			],
			[getRecipe, { ...recipe, id: 9 }],
			[getRecipe, { ...recipe, custom_fields: {} }],
			[getRecipe, { ...recipe, custom_fields: [null] }],
			[getPlugin, { ...plugin, form_fields: 'bad' }],
			[{ ...getPlugin, catalogPluginId: 'other' }, plugin],
			[markup, recipe],
			[markup, { ...recipe, id: 1, markups: {} }],
			[markup, { ...recipe, markups: [] }],
			[markup, { ...recipe, custom_fields: null, markups: {} }],
			[markup, { ...recipe, markups: { markup_full: 2 } }],
			[
				{ ...markup, recipeSizes: ['markup_full'] },
				{ ...recipe, markups: { markup_shared: 'x' } },
			],
		]) {
			const { run } = setup(params, [ok(data)]);
			const rows = await run();
			assert.equal(rows.length, 1);
			assert.match(rows[0].json.error, /invalid response/);
		}
		for (const response of [
			{ statusCode: 202, body: { data: [recipe] } },
			{ statusCode: 200, body: { data: [recipe], error: cursor } },
		]) {
			assert.match((await setup(recipes, [response]).run())[0].json.error, /invalid response/);
		}
	});
	it('reports safe guidance without replaying failures or including response details', async () => {
		for (const [params, statusCode, message] of [
			[categories, 403, /categories/],
			[next, 400, /same account/],
			[next, 422, /cursor/],
			[markup, 422, /sizes/],
			[plugins, 403, /403/],
			[getRecipe, 404, /could not find the requested recipe/],
			[recipes, 429, /18 seconds/],
		]) {
			const { run, calls } = setup(params, [
				{ statusCode, headers: { 'retry-after': '18' }, body: { error: cursor } },
			]);
			const [{ json }] = await run();
			assert.equal(json.statusCode, statusCode);
			assert.match(json.error, message);
			assert.equal(JSON.stringify(json).includes(cursor), false);
			assert.equal(calls.length, 1);
		}
	});
	it('omits cursors from persisted errors and preserves the original workflow', async () => {
		for (const [response, kind, fail] of [
			[{ statusCode: 422, body: { error: cursor } }, NodeApiError],
			[new Error(cursor), NodeApiError],
			[ok({ items: [], next_cursor: cursor }), NodeApiError],
			[null, NodeOperationError, 'expression'],
			[null, NodeOperationError, 'credential'],
		]) {
			const { run, context } = setup(next, [response], { continueOnFail: false });
			if (fail === 'expression') {
				const read = context.getNodeParameter;
				context.getNodeParameter = (key, ...args) => {
					if (key === 'discoveryCursor') throw new Error(cursor);
					return read(key, ...args);
				};
			}
			if (fail === 'credential')
				context.getCredentials = async () => {
					throw new Error(cursor);
				};
			await assert.rejects(run, (error) => {
				assert.ok(error instanceof kind);
				assert.equal(error.context.itemIndex, 0);
				assert.equal('discoveryCursor' in error.node.parameters, false);
				assert.equal(JSON.stringify({ ...error }).includes(cursor), false);
				return true;
			});
			assert.equal(context.getNode().parameters.discoveryCursor, cursor);
		}
	});
});
