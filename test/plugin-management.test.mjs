import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createRequire } from 'node:module';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, reloadNode } from './helpers/execute-node.mjs';

const { NodeApiError, NodeOperationError } = createRequire(import.meta.url)('n8n-workflow');
const catalog = {
	resource: 'pluginCatalog',
	operation: 'install',
	catalogPluginId: 'text',
	pluginSettingName: 'Example',
	pluginFields: '{"line":"A"}',
};
const recipe = {
	resource: 'recipe',
	operation: 'install',
	recipeId: '19',
	addRecipeToDevice: false,
	inheritRecipeOAuth: false,
};
const place = { ...recipe, addRecipeToDevice: true, recipeDeviceId: '45' };
const copy = { resource: 'pluginSetting', operation: 'copy', pluginSettingId: '12' };
const changes = {
	name: 'Edited',
	description: '',
	refresh_interval: 5,
	health_notification_enabled: false,
	stopped_notification_enabled: true,
};
const update = { ...copy, operation: 'update', pluginChanges: changes };
const fields = { ...copy, operation: 'updateFields', pluginFields: { line: 'A' } };
const existing = { id: 12, plugin_id: 7, name: 'Original' };
const created = { id: 17, plugin_id: 7, name: 'Example' };
const changed = { ...existing, ...changes, description: null, refresh_interval: 15 };
const item = { id: 7, name: 'Text', keyname: 'text', installable: true };
const source = { id: 19, name: 'Clock', install_method: 'simple_install' };
const ok = (data) => ({ statusCode: 200, body: { data } });
const intervals = ok({ refresh_interval_options: [60, 30, 15] });
const before = ok([existing]);
const deletion = {
	...copy,
	operation: 'delete',
	expectedPluginName: existing.name,
	confirmPluginDeletion: true,
};
const deleted = { statusCode: 204, body: '' };
const transform = { ...copy, operation: 'removeTransform', confirmRemoveTransform: true };
const script = (markup) => ok({ size: 'transform_js', markup });
const after = ok([existing, created]);
const installed = ok({ plugin_setting: created, install_method: source.install_method });
const placed = { id: 37, device_id: 45, plugin_setting_id: 17 };
const api = 'https://trmnl.com/api/';
const settings = api + 'plugin_settings';
const redacted = 'synthetic-field-content';

function setup(parameters, replies = [], options = {}) {
	const { context } = createExecuteContext({
		parameters,
		continueOnFail: true,
		typeVersion: 1.3,
		...options,
	});
	const calls = [];
	const reads = [];
	const getCredentials = context.getCredentials;
	context.getCredentials = async (type, i) => {
		reads.push([type, i]);
		return getCredentials(type, i);
	};
	context.helpers.httpRequestWithAuthentication = async (auth, request, opts) => {
		calls.push({ ...request, auth, key: opts.credentialsDecrypted.data.apiKey });
		const response = replies[calls.length - 1];
		if (response instanceof Error) throw response;
		return response;
	};
	return { context, calls, reads, run: async () => (await new Trmnl().execute.call(context))[0] };
}

describe('Plugin management', () => {
	it('reloads only active controls and preserves explicitly selected false and empty values', () => {
		for (const typeVersion of [1, 1.1, 1.2, 1.3]) {
			for (const params of [
				catalog,
				recipe,
				place,
				copy,
				deletion,
				transform,
				update,
				{ ...fields, pluginFields: '{"line":"A"}' },
			]) {
				const { pluginCreationNotice, pluginDeletionNotice, ...reloaded } = reloadNode({
					typeVersion,
					parameters: {
						recipeDeviceId: '999',
						confirmPluginDeletion: true,
						expectedPluginName: 'stale',
						...params,
					},
				}).parameters;
				assert.deepEqual(reloaded, params);
			}
		}
		const props = new Trmnl().description.properties;
		for (const key of ['addRecipeToDevice', 'inheritRecipeOAuth', 'confirmPluginDeletion']) {
			const p = props.find((p) => p.name === key);
			assert.equal(p.noDataExpression, true);
			assert.equal(p.default, false);
		}
		for (const p of props.filter((p) => p.name === 'pluginFields'))
			assert.equal(p.typeOptions.password, true);
	});
	it('uses fixed routes and one authenticated write per operation', async () => {
		for (const [parameters, replies, method, url, body] of [
			[
				catalog,
				[before, ok(item), ok(created), after],
				'POST',
				settings,
				{ name: 'Example', plugin_id: 7, fields: { line: 'A' } },
			],
			[
				{ ...catalog, catalogPluginId: 7, pluginFields: '{}' },
				[before, ok(item), ok(created), after],
				'POST',
				settings,
				{ name: 'Example', plugin_id: 7 },
			],
			[recipe, [before, ok(source), installed, after], 'POST', api + 'recipes/19/installs', {}],
			[
				place,
				[before, ok(source), ok([]), installed, after, ok([placed])],
				'POST',
				api + 'recipes/19/installs',
				{ device_id: 45 },
			],
			[copy, [before, ok(created), after], 'POST', settings + '/12/copies', undefined],
			[deletion, [after, deleted, ok([created])], 'DELETE', settings + '/12', undefined],
			[
				update,
				[before, ok(changed), ok([changed]), intervals],
				'PATCH',
				settings + '/12',
				{ ...changes, description: null },
			],
			[
				fields,
				[before, ok({ success: true })],
				'PATCH',
				settings + '/12/settings',
				{ fields: { line: 'A' } },
			],
		]) {
			const { run, calls, reads } = setup(parameters, replies, { continueOnFail: false });
			await run();
			assert.deepEqual(reads, [['trmnlAccountApi', 0]]);
			assert.equal(calls.length, replies.length);
			for (const call of calls) {
				assert.equal(call.disableFollowRedirect, true);
				assert.equal(call.ignoreHttpStatusErrors, true);
				assert.equal(call.returnFullResponse, true);
				assert.equal(call.auth, 'trmnlAccountApi');
				assert.equal(call.key, 'user_test');
			}
			assert.deepEqual(
				calls.filter((c) => c.method !== 'GET').map((c) => [c.method, c.url, c.body]),
				[[method, url, body]],
			);
		}
	});
	it('requires fixed confirmation, a positive ID and a nonblank expected name before reading credentials', async () => {
		for (const values of [
			...[false, undefined, 1, 'true', '={{true}}'].map((confirmPluginDeletion) => ({
				confirmPluginDeletion,
			})),
			...['', null, ' ', 12, {}].map((expectedPluginName) => ({ expectedPluginName })),
			...[0, 1.2, '12/other', Number.MAX_SAFE_INTEGER + 1].map((pluginSettingId) => ({
				pluginSettingId,
			})),
		]) {
			const { run, reads, calls } = setup({ ...deletion, ...values });
			assert.ok((await run())[0].json.error);
			assert.deepEqual([reads, calls], [[], []]);
		}
		const retry = setup(deletion);
		retry.context.getNode().retryOnFail = true;
		assert.match((await retry.run())[0].json.error, /Retry On Fail/);
		assert.deepEqual(retry.calls, []);
	});
	it('checks the exact name and unique account ID before deletion', async () => {
		for (const row of [
			created,
			{ ...existing, name: 'original' },
			{ ...existing, name: 'Original ' },
			{ ...existing, plugin_id: null },
		]) {
			const { run, calls } = setup(deletion, [ok([row])]);
			assert.ok((await run())[0].json.error);
			assert.deepEqual(
				calls.map((c) => c.method),
				['GET'],
			);
		}
		for (const list of [ok([existing, existing]), ok([]), ok([null]), { statusCode: 403 }]) {
			const { run, calls } = setup(deletion, [list]);
			assert.ok((await run())[0].json.error);
			assert.equal(calls.length, 1);
		}
	});
	it('requires an empty 204 and verifies only the target disappeared without replay', async () => {
		for (const replies of [
			[after, ok({})],
			[after, { ...deleted, body: { error: redacted } }],
			[after, new Error(redacted)],
			[after, deleted, after],
			[after, deleted, ok([])],
			[after, deleted, ok([created, created])],
			[after, deleted, { statusCode: 503, body: redacted }],
			[after, deleted, ok([{ id: '12' }])],
			[after, { statusCode: 429, body: { error: redacted } }],
		]) {
			const { run, calls } = setup(deletion, replies);
			const [r] = await run();
			assert.match(r.json.error, /Plugin Setting List/);
			assert.equal(JSON.stringify(r).includes(redacted), false);
			assert.equal(calls.filter((c) => c.method === 'DELETE').length, 1);
			assert.equal(calls.length, replies.length);
		}
	});
	it('pairs failed and verified deletions using one account per item', async () => {
		const { run, calls } = setup(
			deletion,
			[before, { statusCode: 403 }, after, deleted, ok([created])],
			{
				inputItems: [{ json: {} }, { json: {} }],
				credentialsByItem: ['first', 'second'].map((apiKey) => ({ trmnlAccountApi: { apiKey } })),
			},
		);
		const [failed, result] = await run();
		assert.equal(failed.pairedItem.item, 0);
		assert.match(failed.json.error, /read and delete/);
		assert.deepEqual(result, {
			json: { operation: 'delete', success: true, id: 12 },
			pairedItem: { item: 1 },
		});
		assert.deepEqual(
			calls.map((c) => c.key),
			['first', 'first', 'second', 'second', 'second'],
		);
	});
	it('returns verified settings, effective refresh intervals and placement IDs without raw responses', async () => {
		for (const [parameters, replies, expected] of [
			[catalog, [before, ok(item), ok({ ...created, uuid: redacted }), after], created],
			[
				copy,
				[before, ok(created), ok([existing, { ...created, error_message: redacted }])],
				created,
			],
			[
				update,
				[before, ok(changed), ok([changed]), intervals],
				{ ...changed, requested_refresh_interval: 5 },
			],
			[
				place,
				[before, ok(source), ok([]), installed, after, ok([placed])],
				{ ...created, install_method: 'simple_install', device_id: 45, playlist_item_id: 37 },
			],
			[fields, [before, ok({ success: true, warnings: [redacted] })], { id: 12, warningCount: 1 }],
		]) {
			assert.deepEqual(await setup(parameters, replies).run(), [
				{
					json: { operation: parameters.operation, success: true, ...expected },
					pairedItem: { item: 0 },
				},
			]);
		}
	});
	it('allows one recipe insertion at any position and preserves the original assignments and order', async () => {
		const a = { ...placed, id: 21, plugin_setting_id: existing.id };
		const b = { ...a, id: 22 };
		const install = (rows) =>
			setup(place, [before, ok(source), ok([a, b]), installed, after, ok(rows)], {
				continueOnFail: false,
			});
		for (const rows of [
			[placed, a, b],
			[a, placed, b],
			[a, b, placed],
		]) {
			assert.equal((await install(rows).run())[0].json.playlist_item_id, placed.id);
		}
		for (const rows of [
			[placed],
			[a, { ...placed, id: b.id }, { ...b, id: 23 }],
			[b, placed, a],
			[a, placed, { ...b, plugin_setting_id: 99 }],
			[a, placed, b, { ...a, id: 23 }],
			[a, placed, b, { ...placed, id: 23 }],
		]) {
			const { run, calls } = install(rows);
			await assert.rejects(run, NodeApiError);
			assert.equal(calls.filter((c) => c.method === 'POST').length, 1);
		}
	});

	it('requires the nearest allowed interval for the target when the saved interval differs', async () => {
		const original = { ...existing, refresh_interval: 120 };
		const params = { ...update, pluginChanges: { refresh_interval: 30 } };
		const change = (value, details) => {
			const result = { ...original, refresh_interval: value };
			return setup(params, [ok([original]), ok(result), ok([result]), details], {
				continueOnFail: false,
			});
		};
		const exact = change(30);
		assert.equal((await exact.run())[0].json.refresh_interval, 30);
		assert.equal(exact.calls.length, 3);
		const limited = change(
			60,
			ok({ refresh_interval: 60, refresh_interval_options: [1440, 60, 120] }),
		);
		const [result] = await limited.run();
		assert.equal(result.json.refresh_interval, 60);
		assert.equal(result.json.requested_refresh_interval, 30);
		assert.equal(limited.calls[3].url, settings + '/12/details');
		assert.equal(limited.calls[3].method, 'GET');
		for (const [value, details] of [
			[60, intervals],
			[120, ok({ refresh_interval: 120, refresh_interval_options: [1440, 120] })],
			[60, ok({ refresh_interval: 120, refresh_interval_options: [1440, 60, 120] })],
			[1440, ok({ refresh_interval_options: [1440, 60] })],
			[15, intervals],
			[60, ok({})],
			[60, ok({ refresh_interval_options: [] })],
			[60, ok({ refresh_interval_options: [60, '30'] })],
			[60, ok({ refresh_interval_options: [15] })],
			[60, { statusCode: 403 }],
		]) {
			const { run, calls } = change(value, details);
			await assert.rejects(run, NodeApiError);
			assert.equal(calls.filter((c) => c.method === 'PATCH').length, 1);
		}
	});

	it('does not count an unchanged interval as an adjustment even when the options suggest it', async () => {
		const row = { ...existing, refresh_interval: 60 };
		for (const requested of [5, 60]) {
			const { run, calls } = setup(
				{ ...update, pluginChanges: { refresh_interval: requested } },
				[
					ok([row]),
					ok(row),
					ok([row]),
					ok({ refresh_interval: 60, refresh_interval_options: [1440, 60] }),
				],
				{ continueOnFail: false },
			);
			if (requested === 5) await assert.rejects(run, NodeApiError);
			else assert.equal((await run())[0].json.refresh_interval, 60);
			assert.deepEqual(
				calls.map((c) => c.method),
				['GET', 'PATCH', 'GET'],
			);
		}
	});

	it('checks untouched settings in both the acknowledgment and the saved instance', async () => {
		const original = { ...changed, description: 'Old' };
		const edited = { ...original, description: 'New' };
		const patch = (ack, saved) =>
			setup(
				{ ...update, pluginChanges: { description: 'New' } },
				[ok([original]), ok(ack), ok([saved])],
				{ continueOnFail: false },
			);
		const valid = patch(edited, { ...edited, state: 'healthy' });
		assert.equal((await valid.run())[0].json.description, 'New');
		assert.deepEqual(valid.calls[1].body, { description: 'New' });
		for (const override of [
			{ name: 'Unexpected' },
			{ refresh_interval: 60 },
			{ health_notification_enabled: true },
			{ stopped_notification_enabled: false },
		]) {
			const other = { ...edited, ...override };
			for (const test of [patch(other, edited), patch(edited, other), patch(other, other)]) {
				await assert.rejects(test.run, NodeApiError);
				assert.equal(test.calls.filter((c) => c.method === 'PATCH').length, 1);
			}
		}
		const rename = setup(
			{ ...update, pluginChanges: { name: 'Renamed' } },
			[ok([original]), ok({ ...edited, name: 'Renamed' }), ok([{ ...edited, name: 'Renamed' }])],
			{ continueOnFail: false },
		);
		await assert.rejects(rename.run, NodeApiError);
	});

	it('distinguishes omitted catalog fields from invalid n8n expression results before HTTP', async () => {
		const load = createRequire(import.meta.url);
		const { Expression, Workflow } = load('n8n-workflow');
		if (Expression.registerLegacyEvaluator) {
			const fromWorkflow = createRequire(load.resolve('n8n-workflow'));
			Expression.registerLegacyEvaluator(fromWorkflow('@n8n/tournament').Tournament);
		}
		const install = (pluginFields, json = {}) => {
			const test = setup({ ...catalog, pluginFields }, [before, ok(item), ok(created), after], {
				continueOnFail: false,
			});
			const node = test.context.getNode();
			const workflow = new Workflow({
				id: 'test',
				name: 'test',
				nodes: [node],
				connections: {},
				active: false,
				nodeTypes: { getByNameAndVersion: () => new Trmnl() },
			});
			// Workflow fills in defaults on the node when it loads.
			test.context.getNodeParameter = (key, itemIndex, fallback) =>
				workflow.expression.getParameterValue(
					node.parameters[key] ?? fallback,
					null,
					0,
					itemIndex,
					node.name,
					[{ json }],
					'internal',
					{},
				);
			return test;
		};
		const expression = '={{ $json.fields }}';
		for (const test of [
			install(expression, { fields: '' }),
			install(expression),
			install(expression, { fields: null }),
			install('={{ new Date() }}'),
		]) {
			await assert.rejects(test.run, NodeOperationError);
			assert.equal(test.calls.length, 0);
			assert.equal(test.reads.length, 0);
		}
		for (const test of [install(''), install(undefined), install(expression, { fields: {} })]) {
			await test.run();
			assert.equal('fields' in test.calls[2].body, false);
		}
		const valid = install(expression, { fields: { line: 'A' } });
		await valid.run();
		assert.deepEqual(valid.calls[2].body.fields, { line: 'A' });
	});

	it('requires an explicit saved opt-in and a compatible recipe to inherit OAuth', async () => {
		const opt = { ...recipe, inheritRecipeOAuth: true };
		const oauth = { ...source, install_method: 'oauth_choice', share_oauth_config: true };
		const { run, calls } = setup(
			opt,
			[
				before,
				ok(oauth),
				ok({ plugin_setting: created, install_method: oauth.install_method }),
				after,
			],
			{ continueOnFail: false },
		);
		await run();
		assert.deepEqual(calls[2].body, { inherit_oauth: true });
		const noShare = setup(
			recipe,
			[
				before,
				ok(oauth),
				ok({ plugin_setting: created, install_method: oauth.install_method }),
				after,
			],
			{ continueOnFail: false },
		);
		await noShare.run();
		assert.deepEqual(noShare.calls[2].body, { inherit_oauth: false });
		for (const record of [
			source,
			{ ...oauth, share_oauth_config: false },
			{ ...oauth, share_oauth_config: 'true' },
		]) {
			const test = setup(opt, [before, ok(record)]);
			assert.ok((await test.run())[0].json.error);
			assert.deepEqual(
				test.calls.map((c) => c.method),
				['GET', 'GET'],
			);
		}
	});
	it('fails before HTTP for unsafe paths, invalid fields, empty updates and expression-based switches', async () => {
		for (const parameters of [
			{ ...catalog, catalogPluginId: '../devices' },
			{ ...catalog, pluginSettingName: ' ' },
			{ ...recipe, recipeId: 0 },
			{ ...place, recipeDeviceId: [] },
			{ ...recipe, inheritRecipeOAuth: '={{ true }}' },
			{ ...recipe, addRecipeToDevice: 1 },
			{ ...copy, pluginSettingId: 'a/b' },
			{ ...copy, pluginSettingId: Number.MAX_SAFE_INTEGER + 1 },
			...[
				{},
				null,
				'{',
				'[]',
				'{"x":"1","x":"2"}',
				'{"__proto__":"bad"}',
				{ constructor: 'A' },
				{ n: 1 },
				{ flag: false },
				{ ' x': 'a' },
			].map((pluginFields) => ({ ...fields, pluginFields })),
			...[
				{},
				[],
				{ name: ' ' },
				{ description: 0 },
				{ refresh_interval: 7 },
				{ health_notification_enabled: 'true' },
				{ unexpected: true },
			].map((pluginChanges) => ({ ...update, pluginChanges })),
		]) {
			const { run, calls } = setup(parameters, [], { continueOnFail: false });
			await assert.rejects(run, NodeOperationError);
			assert.equal(calls.length, 0);
		}
		for (const parameters of [recipe, catalog, update, fields, copy]) {
			const test = setup(parameters);
			test.context.getNode().retryOnFail = true;
			assert.match((await test.run())[0].json.error, /Retry On Fail/);
			assert.equal(test.calls.length, 0);
		}
	});
	it('blocks unavailable targets, malformed catalogs and device mismatches before the write', async () => {
		for (const [params, replies] of [
			[copy, [ok([])]],
			[copy, [ok([existing, existing])]],
			[update, [ok([null])]],
			[fields, [{ statusCode: 403 }]],
			[catalog, [before, ok({ ...item, installable: false })]],
			[catalog, [before, ok({ ...item, keyname: 'other' })]],
			[recipe, [before, ok({ ...source, id: 99 })]],
			[place, [before, ok(source), ok([{ ...placed, device_id: 9 }])]],
		]) {
			const { run, calls } = setup(params, replies);
			assert.ok((await run())[0].json.error);
			assert.ok(calls.every((c) => c.method === 'GET'));
		}
	});
	it('rejects mismatched acknowledgments, missing verification and malformed warnings without replay', async () => {
		for (const [params, replies] of [
			[catalog, [before, ok(item), ok({ ...created, name: 'Ignored' })]],
			[catalog, [before, ok(item), ok({ ...created, plugin_id: 8 })]],
			[copy, [before, ok(existing)]],
			[copy, [before, ok(created), before]],
			[copy, [before, ok(created), ok([{ ...created, name: 'changed' }])]],
			[copy, [before, ok({ ...created, id: 0 })]],
			[copy, [before, { statusCode: 201, body: { data: created } }]],
			[update, [before, ok({ ...changed, id: 2 })]],
			[update, [before, ok({ ...changed, health_notification_enabled: true })]],
			[update, [before, ok(changed), ok([{ ...changed, refresh_interval: 30 }])]],
			[update, [before, ok(changed), ok([existing])]],
			[recipe, [before, ok(source), ok({ plugin_setting: created, install_method: 'other' })]],
			[place, [before, ok(source), ok([]), installed, after, ok([])]],
			[fields, [before, ok({ success: false })]],
			[fields, [before, ok({ success: true, warnings: [{}] })]],
			[fields, [before, ok({ success: true, warnings: null })]],
		]) {
			const { run, calls } = setup(params, replies, { continueOnFail: false });
			await assert.rejects(run, NodeApiError);
			assert.equal(calls.filter((c) => c.method !== 'GET').length, 1);
		}
	});
	it('sanitizes field values, expression errors and partial failures in saved errors', async () => {
		const params = { ...fields, pluginFields: JSON.stringify({ line: redacted }) };
		for (const [replies, kind] of [
			[[before, { statusCode: 422, body: { error: redacted } }], NodeApiError],
			[[before, new Error(redacted)], NodeApiError],
			[[], NodeOperationError],
		]) {
			const { context, run } = setup(params, replies, { continueOnFail: false });
			if (!replies.length) {
				const read = context.getNodeParameter;
				context.getNodeParameter = (key, ...args) => {
					if (key === 'pluginFields') throw new Error(redacted);
					return read(key, ...args);
				};
			}
			await assert.rejects(run, (error) => {
				assert.ok(error instanceof kind);
				assert.equal('pluginFields' in error.node.parameters, false);
				assert.equal(JSON.stringify({ ...error }).includes(redacted), false);
				assert.equal(error.context.itemIndex, 0);
				return true;
			});
			assert.equal(context.getNode().parameters.pluginFields, params.pluginFields);
		}
		const [failed] = await setup(copy, [
			before,
			ok(created),
			{ statusCode: 429, headers: { 'retry-after': '9' }, body: { error: redacted } },
		]).run();
		assert.equal(failed.json.retryAfter, '9');
		assert.match(failed.json.error, /may have been applied/);
		assert.equal(JSON.stringify(failed).includes(redacted), false);
	});
	it('pairs items and resolves each account once across successful and failed writes', async () => {
		const { run, calls, reads } = setup(
			copy,
			[before, { statusCode: 401 }, before, ok(created), after],
			{
				inputItems: [{ json: {} }, { json: {} }],
				credentialsByItem: ['first', 'second'].map((apiKey) => ({ trmnlAccountApi: { apiKey } })),
			},
		);
		const result = await run();
		assert.deepEqual(
			result.map((r) => r.pairedItem.item),
			[0, 1],
		);
		assert.equal(result[0].json.statusCode, 401);
		assert.equal(result[1].json.id, 17);
		assert.deepEqual(
			reads.map((r) => r[1]),
			[0, 1],
		);
		assert.deepEqual(
			calls.map((c) => c.key),
			['first', 'first', 'second', 'second', 'second'],
		);
	});
});

describe('Plugin transform removal', () => {
	it('requires its own fixed confirmation and a safe numeric ID before authentication', async () => {
		const p = new Trmnl().description.properties.find((p) => p.name === 'confirmRemoveTransform');
		assert.equal(p.default, false);
		assert.equal(p.noDataExpression, true);
		for (const values of [
			...[false, undefined, 'true', 1, '={{true}}'].map((confirmRemoveTransform) => ({
				confirmRemoveTransform,
			})),
			...['12/transform', '1.2', 'abc', 0, null, {}, -1].map((pluginSettingId) => ({
				pluginSettingId,
			})),
		]) {
			const { run, reads, calls } = setup({ ...transform, confirmPluginDeletion: true, ...values });
			assert.ok((await run())[0].json.error);
			assert.deepEqual([reads, calls], [[], []]);
		}
		const retry = setup(transform);
		retry.context.getNode().retryOnFail = true;
		assert.match((await retry.run())[0].json.error, /Retry On Fail/);
		assert.equal(retry.calls.length, 0);
	});
	it('keeps script values and failed ID expressions out of saved errors', async () => {
		const { context, run, calls } = setup({ ...transform, pluginSettingMarkup: redacted }, [], {
			continueOnFail: false,
		});
		const get = context.getNodeParameter;
		context.getNodeParameter = (key, ...args) => {
			if (key === 'pluginSettingId') throw new Error(redacted);
			return get(key, ...args);
		};
		await assert.rejects(run, (e) => {
			assert.ok(e instanceof NodeOperationError);
			assert.equal(JSON.stringify({ ...e }).includes(redacted), false);
			return true;
		});
		assert.equal(calls.length, 0);
	});
	it('checks the exact markup size before and after a single empty deletion', async () => {
		const { run, calls, reads } = setup(transform, [script(redacted), deleted, script(null)], {
			continueOnFail: false,
		});
		assert.deepEqual(await run(), [
			{ json: { operation: 'removeTransform', success: true, id: 12 }, pairedItem: { item: 0 } },
		]);
		assert.deepEqual(reads, [['trmnlAccountApi', 0]]);
		const markup = settings + '/12/markup/transform_js';
		assert.deepEqual(
			calls.map((c) => [c.method, c.url]),
			[
				['GET', markup],
				['DELETE', settings + '/12/transform'],
				['GET', markup],
			],
		);
		for (const c of calls) {
			assert.equal(c.body, undefined);
			assert.equal(c.disableFollowRedirect, true);
			assert.equal(c.returnFullResponse, true);
			assert.equal(c.ignoreHttpStatusErrors, true);
			assert.equal(c.auth, 'trmnlAccountApi');
		}
	});
	it('stops on an absent script or an invalid read without deleting anything', async () => {
		for (const r of [
			script(null),
			script(0),
			script({}),
			ok({ size: 'markup_full', markup: redacted }),
			ok({ size: 'transform_js' }),
			{ statusCode: 403 },
			new Error(redacted),
		]) {
			const { run, calls } = setup(transform, [r]);
			const [result] = await run();
			assert.ok(result.json.error);
			assert.equal(JSON.stringify(result).includes(redacted), false);
			assert.deepEqual(
				calls.map((c) => c.method),
				['GET'],
			);
		}
	});
	it('requires an empty 204 followed by explicit null and omits the script from errors', async () => {
		for (const rest of [
			[ok({})],
			[{ ...deleted, body: redacted }],
			[{ statusCode: 422, body: { error: redacted } }],
			[new Error(redacted)],
			[deleted, script(redacted)],
			[deleted, script('')],
			[deleted, ok({ size: 'transform_js' })],
			[deleted, ok({ size: 'markup_full', markup: null })],
			[deleted, { statusCode: 503 }],
		]) {
			const { run, calls } = setup(
				{ ...transform, pluginSettingMarkup: redacted },
				[script(redacted), ...rest],
				{ continueOnFail: false },
			);
			await assert.rejects(run, (e) => {
				assert.ok(e instanceof NodeApiError);
				assert.match(e.message, /transform may have been removed/);
				assert.equal(JSON.stringify({ ...e }).includes(redacted), false);
				return true;
			});
			assert.equal(calls.filter((c) => c.method === 'DELETE').length, 1);
		}
	});
	it('isolates failed verification and a second account with no script', async () => {
		const { run, calls } = setup(
			transform,
			[
				script(redacted),
				deleted,
				{ statusCode: 429, headers: { 'retry-after': '22' } },
				script(null),
			],
			{
				inputItems: [{ json: {} }, { json: {} }],
				credentialsByItem: ['first', 'second'].map((apiKey) => ({ trmnlAccountApi: { apiKey } })),
			},
		);
		const [first, second] = await run();
		assert.equal(first.pairedItem.item, 0);
		assert.equal(first.json.retryAfter, '22');
		assert.equal(second.pairedItem.item, 1);
		assert.match(second.json.error, /no JavaScript transform/);
		assert.deepEqual(
			calls.map((c) => c.key),
			['first', 'first', 'first', 'second'],
		);
	});
});

const resetCredential = {
	...copy,
	operation: 'resetCredentials',
	expectedPluginName: existing.name,
	expectedPluginId: '7',
	confirmCredentialReset: true,
};
describe('Plugin credential reset and deletion', () => {
	it('keeps confirmations independent on reload', () => {
		for (const typeVersion of [1, 1.1, 1.2, 1.3]) {
			for (const expected of [deletion, resetCredential]) {
				const { credentialResetNotice, pluginDeletionNotice, ...saved } = reloadNode({
					typeVersion,
					parameters: { ...resetCredential, ...deletion, ...expected },
				}).parameters;
				assert.deepEqual(saved, expected);
			}
		}
		const field = new Trmnl().description.properties.find(
			(p) => p.name === 'confirmCredentialReset',
		);
		assert.equal(field.noDataExpression, true);
		assert.equal(field.default, false);
	});
	it('requires its own fixed confirmation, a plugin ID and an exact setting name', async () => {
		for (const params of [
			{ ...deletion, operation: 'resetCredentials', expectedPluginId: '7' },
			{ ...resetCredential, operation: 'delete' },
			...['={{true}}', 1, false].map((confirmCredentialReset) => ({
				...resetCredential,
				confirmCredentialReset,
			})),
			...['', '7/other', {}, [7], true, 0].map((expectedPluginId) => ({
				...resetCredential,
				expectedPluginId,
			})),
			{ ...resetCredential, expectedPluginName: ' ' },
		]) {
			const { run, calls } = setup(params);
			assert.ok((await run())[0].json.error);
			assert.equal(calls.length, 0);
		}
		const { run, calls, context } = setup(resetCredential);
		context.getNode().retryOnFail = true;
		assert.match((await run())[0].json.error, /Retry On Fail/);
		assert.equal(calls.length, 0);
	});
	it('refuses a mismatched account, plugin or setting before sending a deletion', async () => {
		for (const [parameters, reply] of [
			[resetCredential, ok([created])],
			[{ ...resetCredential, expectedPluginId: 8 }, before],
			[{ ...resetCredential, expectedPluginName: 'original' }, before],
			[{ ...resetCredential, expectedPluginName: 'Original ' }, before],
			[resetCredential, ok([existing, existing])],
			[resetCredential, ok([{ ...existing, plugin_id: null }])],
		]) {
			const { run, calls } = setup(parameters, [reply]);
			assert.ok((await run())[0].json.error);
			assert.deepEqual(
				calls.map((c) => c.method),
				['GET'],
			);
		}
	});
	it('uses the credentials endpoint once and checks the remaining setting IDs', async () => {
		const { run, calls, reads } = setup(resetCredential, [after, deleted, ok([created])], {
			continueOnFail: false,
		});
		assert.deepEqual(await run(), [
			{ json: { operation: 'resetCredentials', success: true, id: 12 }, pairedItem: { item: 0 } },
		]);
		assert.deepEqual(
			calls.map((c) => [c.method, c.url]),
			[
				['GET', settings],
				['DELETE', settings + '/12/credentials'],
				['GET', settings],
			],
		);
		assert.ok(
			calls.every(
				(c) =>
					c.disableFollowRedirect &&
					c.ignoreHttpStatusErrors &&
					c.returnFullResponse &&
					c.auth === 'trmnlAccountApi' &&
					c.body === undefined,
			),
		);
		assert.deepEqual(reads, [['trmnlAccountApi', 0]]);
	});
	it('reports uncertainty without repeating a write or exposing credentials', async () => {
		for (const replies of [
			[after, ok({ success: true })],
			[after, { ...deleted, body: redacted }],
			[after, new Error(redacted)],
			[after, { statusCode: 503 }],
			[after, deleted, after],
			[after, deleted, ok([])],
			[after, deleted, { statusCode: 403, body: redacted }],
		]) {
			const { run, calls } = setup(resetCredential, replies);
			const [item] = await run();
			assert.match(item.json.error, /credential/i);
			assert.equal(JSON.stringify(item).includes(redacted), false);
			assert.equal(calls.length, replies.length);
			assert.equal(calls.filter((c) => c.method === 'DELETE').length, 1);
		}
	});
	it('keeps scoped credentials and retry delays paired across items', async () => {
		const { run, calls } = setup(
			resetCredential,
			[
				before,
				{ statusCode: 429, headers: { 'retry-after': '90' } },
				after,
				deleted,
				ok([created]),
			],
			{
				inputItems: [{ json: {} }, { json: {} }],
				credentialsByItem: ['first', 'second'].map((apiKey) => ({ trmnlAccountApi: { apiKey } })),
			},
		);
		const [one, two] = await run();
		assert.equal(one.json.retryAfter, '90');
		assert.ok(two.json.success);
		assert.deepEqual([one.pairedItem.item, two.pairedItem.item], [0, 1]);
		assert.deepEqual(
			calls.map((c) => c.key),
			['first', 'first', 'second', 'second', 'second'],
		);
	});
});
