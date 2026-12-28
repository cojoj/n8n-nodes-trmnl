import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, executeWith, reloadNode } from './helpers/execute-node.mjs';

const common = { resource: 'pluginSetting', pluginSettingId: '101' };
const debug = { ...common, operation: 'enableDebugLogs' };
const reset = { ...common, operation: 'resetHealth' };
const clear = { ...common, operation: 'clearState', confirmClearState: true };
const operations = [debug, reset, clear];
const expires = new Date(Date.now() + 86_400_000).toISOString();
const empty = { statusCode: 204, body: '' };
const secret = 'synthetic-private-value';
const enabled = {
	statusCode: 200,
	body: { data: { debug_logs_until: expires, request: secret }, private: secret },
};

describe('Plugin Setting recovery', () => {
	it('keeps state deletion off by default and isolates the switch on reload', () => {
		const reload = (parameters) => reloadNode({ typeVersion: 1.3, parameters }).parameters;
		const field = new Trmnl().description.properties.find((p) => p.name === 'confirmClearState');
		assert.equal(field.noDataExpression, true);
		assert.equal(reload({ ...common, operation: 'clearState' }).confirmClearState, false);
		assert.equal(reload(clear).confirmClearState, true);
		for (const p of [reset, debug, { ...common, operation: 'startRefresh' }]) {
			assert.equal(reload({ ...p, confirmClearState: true }).confirmClearState, undefined);
		}
		for (const p of operations) {
			const pluginSettingId = '={{ $json.pluginSettingId }}';
			assert.equal(reload({ ...p, pluginSettingId }).pluginSettingId, pluginSettingId);
		}
	});

	it('uses fixed Account API POSTs without bodies, redirects or recipe-wide resets', async () => {
		for (const [parameters, endpoint] of [
			[debug, 'debug_logs'],
			[reset, 'health_resets'],
			[clear, 'state_clears'],
		]) {
			const { requests } = await executeWith({
				parameters: { ...parameters, include_forks: true, includeForks: true },
				httpResponse: parameters === debug ? enabled : empty,
			});
			assert.deepEqual(requests, [
				{
					authentication: 'trmnlAccountApi',
					options: {
						method: 'POST',
						url: 'https://trmnl.com/api/plugin_settings/101/' + endpoint,
						json: true,
						ignoreHttpStatusErrors: true,
						disableFollowRedirect: true,
						returnFullResponse: true,
					},
				},
			]);
		}
	});

	it('returns only the expiry or a 204 acknowledgement and a numeric reference', async () => {
		for (const parameters of operations) {
			const { result } = await executeWith({
				parameters,
				httpResponse: parameters === debug ? enabled : empty,
			});
			const data = parameters === debug ? { debug_logs_until: expires } : { success: true };
			assert.deepEqual(result, [
				[{ json: { pluginSettingId: '101', data }, pairedItem: { item: 0 } }],
			]);
		}
	});

	it('never takes destructive confirmation from input data, strings or expressions', async () => {
		for (const confirmClearState of [
			undefined,
			null,
			false,
			1,
			'true',
			'=true',
			'={{ $json.authorize }}',
			{},
		]) {
			const { context, requests } = createExecuteContext({
				parameters: { ...clear, confirmClearState },
				parametersByItem: [clear],
				inputItems: [{ json: { authorize: true } }],
				continueOnFail: true,
			});
			const [[item]] = await new Trmnl().execute.call(context);
			assert.match(item.json.error, /Confirm Clear State/);
			assert.equal(requests.length, 0);
		}
	});

	it('rejects invalid targets and automatic node retries before writing', async () => {
		for (const parameters of operations) {
			const { context, requests } = createExecuteContext({ parameters });
			context.getNode().retryOnFail = true;
			await assert.rejects(new Trmnl().execute.call(context), /Retry On Fail/);
			assert.equal(requests.length, 0);
			for (const pluginSettingId of [
				'../foo',
				'',
				0,
				[],
				false,
				'1?include_forks=true',
				'1e3',
				'1E-2',
				'0xff',
				'false',
				'true',
				'null',
				'undefined',
				'NaN',
				'-Infinity',
			]) {
				const failed = await executeWith({
					parameters: { ...parameters, pluginSettingId },
					continueOnFail: true,
				});
				assert.equal(failed.requests.length, 0);
				assert.match(failed.result[0][0].json.error, /Plugin Setting ID/);
			}
		}
	});

	it('keeps expression and credential failures local and private', async () => {
		for (const parameters of operations) {
			for (const method of ['getNodeParameter', 'getCredentials']) {
				const { context, requests } = createExecuteContext({ parameters, continueOnFail: true });
				const original = context[method];
				context[method] = (...args) => {
					if (method === 'getCredentials' || args[0] === 'pluginSettingId') throw new Error(secret);
					return original(...args);
				};
				const [[item]] = await new Trmnl().execute.call(context);
				assert.equal(requests.length, 0);
				assert.match(item.json.error, /Could not evaluate|Could not resolve/);
				assert.ok(!JSON.stringify(item).includes(secret));
			}
		}
	});

	it('keeps item pairing and per-item credentials without returning a Webhook UUID', async () => {
		const uuid = '00000000-0000-4000-8000-000000000001';
		const { context } = createExecuteContext({
			parameters: reset,
			parametersByItem: [reset, { ...reset, pluginSettingId: uuid }],
			credentialsByItem: ['first', 'second'].map((apiKey) => ({ trmnlAccountApi: { apiKey } })),
			inputItems: [{ json: {} }, { json: {} }],
			continueOnFail: true,
		});
		const calls = [];
		context.helpers.httpRequestWithAuthentication = async (
			_,
			options,
			{ credentialsDecrypted },
		) => {
			calls.push([options.url, credentialsDecrypted.data.apiKey]);
			return calls.length === 1 ? { statusCode: 403, body: secret } : empty;
		};
		const [items] = await new Trmnl().execute.call(context);
		assert.deepEqual(calls, [
			['https://trmnl.com/api/plugin_settings/101/health_resets', 'first'],
			['https://trmnl.com/api/plugin_settings/' + uuid + '/health_resets', 'second'],
		]);
		assert.equal(items[0].json.statusCode, 403);
		assert.deepEqual(
			items.map((i) => i.pairedItem),
			[{ item: 0 }, { item: 1 }],
		);
		assert.deepEqual(items[1].json, { data: { success: true } });
		assert.ok(!JSON.stringify(items).includes(secret));
	});

	it('rejects contradictory acknowledgements and expired debug sessions', async () => {
		for (const [parameters, httpResponse] of [
			[clear, { statusCode: 204, body: { error: secret } }],
			[reset, { statusCode: 204, body: { data: { success: false } } }],
			[debug, { statusCode: 200, body: { ...enabled.body, error: secret } }],
			[debug, { statusCode: 200, body: { ...enabled.body, success: 'false' } }],
			[debug, { statusCode: 200, body: { data: { debug_logs_until: expires, success: false } } }],
			[debug, { statusCode: 200, body: { data: { debug_logs_until: '2000-01-01T00:00:00Z' } } }],
		]) {
			const {
				requests,
				result: [[item]],
			} = await executeWith({ parameters, httpResponse, continueOnFail: true });
			assert.equal(requests.length, 1);
			assert.match(item.json.error, /invalid response/);
			assert.equal(item.json.operation, parameters.operation);
			assert.ok(!JSON.stringify(item).includes(secret));
			assert.equal(item.json.data, undefined);
		}
	});

	it('accepts empty 204 variants and preserves an offset and fractional seconds', async () => {
		for (const body of [undefined, null, '']) {
			const {
				result: [[item]],
			} = await executeWith({ parameters: reset, httpResponse: { statusCode: 204, body } });
			assert.equal(item.json.data.success, true);
		}
		const debug_logs_until = '2099-03-01T10:11:12.123456+01:00';
		const {
			result: [[item]],
		} = await executeWith({
			parameters: debug,
			httpResponse: { statusCode: 200, body: { data: { debug_logs_until } } },
		});
		assert.deepEqual(item.json.data, { debug_logs_until });
	});

	it('rejects unexpected statuses, missing expiries and invalid calendar dates', async () => {
		for (const [parameters, httpResponse] of [
			[reset, enabled],
			[clear, { statusCode: 202 }],
			[debug, empty],
			[debug, {}],
			[debug, { statusCode: 200, body: { data: null } }],
			...[undefined, secret, 123, '2026-02-29T13:00:00Z', '2026-03-01T12:00:00'].map(
				(debug_logs_until) => [debug, { statusCode: 200, body: { data: { debug_logs_until } } }],
			),
		]) {
			const {
				requests,
				result: [[item]],
			} = await executeWith({ parameters, httpResponse, continueOnFail: true });
			assert.equal(requests.length, 1);
			assert.match(item.json.error, /invalid response/);
			assert.equal(item.json.operation, parameters.operation);
			assert.ok(!JSON.stringify(item).includes(secret));
		}
	});

	it('handles HTTP errors once, without returning private content', async () => {
		for (const [parameters, statusCode, pattern] of [
			[clear, 401, /authentication/],
			[debug, 422, /private plugin/],
			[clear, 422, /private plugin/],
			[reset, 404, /could not find/],
			[reset, 429, /Leave Retry On Fail off/],
			[clear, 503, /delete new state/],
			[debug, 307, /already be recording/],
			[reset, 503, /Get Health & Logs/],
		]) {
			const httpResponse = {
				statusCode,
				headers: { 'retry-after': '42', location: secret },
				body: { error: secret },
			};
			const {
				requests,
				result: [[item]],
			} = await executeWith({ parameters, httpResponse, continueOnFail: true });
			assert.equal(requests.length, 1);
			assert.match(item.json.error, pattern);
			assert.equal(item.json.statusCode, statusCode);
			assert.equal(item.json.retryAfter, statusCode === 429 ? '42' : undefined);
			assert.ok(!JSON.stringify(item).includes(secret));
			await assert.rejects(executeWith({ parameters, httpResponse }), (err) => {
				assert.match(err.message, pattern);
				assert.ok(!JSON.stringify(err).includes(secret));
				return true;
			});
		}
	});

	it('reports an uncertain outcome on timeout without reissuing the write', async () => {
		for (const parameters of operations) {
			const {
				requests,
				result: [[item]],
			} = await executeWith({
				parameters,
				httpError: { code: 'ETIMEDOUT', message: secret },
				continueOnFail: true,
			});
			assert.equal(requests.length, 1);
			assert.equal(item.json.networkErrorCode, 'ETIMEDOUT');
			assert.match(item.json.error, /No automatic retry/);
			assert.ok(!JSON.stringify(item).includes(secret));
		}
	});
});
