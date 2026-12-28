import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, executeWith, reloadNode } from './helpers/execute-node.mjs';

const start = { resource: 'pluginSetting', operation: 'startRefresh', pluginSettingId: '101' };
const get = { ...start, operation: 'getRefresh', refreshJobId: 'job-1' };
const pending = { status: 'pending', job_id: 'job-1' };
const queued = { status: 'queued' };
const complete = {
	status: 'complete',
	job_id: 'job-1',
	success: true,
	variables: { title: 'Updated', count: 0 },
	schema: { title: 'string', count: 'number' },
};
const url = 'https://poll.example.invalid/data?token=private-value';
const response = (data, statusCode = 202) => ({ statusCode, body: { data } });

describe('Plugin Setting refresh', () => {
	it('isolates preview and refresh job IDs and keeps logs off on reload', () => {
		const reload = (parameters) => reloadNode({ typeVersion: 1.3, parameters }).parameters;
		const expr = '={{ $json.data.job_id }}';
		const saved = reload({ ...get, refreshJobId: expr, jobId: 'preview' });
		assert.equal(saved.refreshJobId, expr);
		assert.equal(saved.jobId, undefined);
		assert.equal(saved.includeRefreshLogs, false);
		assert.equal(reload({ ...get, includeRefreshLogs: true }).includeRefreshLogs, true);
		const submit = reload({ ...start, refreshJobId: expr, includeRefreshLogs: true });
		assert.equal(submit.refreshJobId, undefined);
		assert.equal(submit.includeRefreshLogs, undefined);
		assert.equal(reload({ ...get, operation: 'getPreview', jobId: expr }).refreshJobId, undefined);
	});

	it('uses one authenticated request per item, with fixed paths and no redirects', async () => {
		for (const [parameters, method, path] of [
			[start, 'POST', ''],
			[get, 'GET', '/job-1'],
		]) {
			const { requests } = await executeWith({ parameters, httpResponse: response(pending) });
			assert.deepEqual(requests, [
				{
					authentication: 'trmnlAccountApi',
					options: {
						method,
						url: 'https://trmnl.com/api/plugin_settings/101/refreshes' + path,
						json: true,
						disableFollowRedirect: true,
						returnFullResponse: true,
						ignoreHttpStatusErrors: true,
					},
				},
			]);
		}
	});

	it('distinguishes queued renders from pollable jobs without copying private fields', async () => {
		for (const data of [queued, pending]) {
			const { result } = await executeWith({
				parameters: start,
				httpResponse: response({ ...data, polling_url: url }),
			});
			assert.deepEqual(result, [
				[{ json: { pluginSettingId: '101', data }, pairedItem: { item: 0 } }],
			]);
		}
		const { result } = await executeWith({ parameters: get, httpResponse: response(pending) });
		assert.deepEqual(result[0][0].json, { pluginSettingId: '101', data: pending });
	});

	it('keeps failure and stale data separate from completion and omits logs by default', async () => {
		for (const data of [
			complete,
			{ ...complete, warning: 'Transform failed. Data is stale.' },
			{ job_id: 'job-1', status: 'complete', success: false },
			{ ...complete, success: false, variables: null, schema: null },
			{ ...complete, variables: { data: '404: Not Found' }, schema: { data: 'string' } },
			{ ...complete, variables: [{ link: url }], schema: [{ link: 'string' }] },
		]) {
			const {
				result: [[item]],
			} = await executeWith({
				parameters: get,
				httpResponse: response({ ...data, logs: [url], polling_url: url, private: 'omit' }, 200),
			});
			assert.deepEqual(item.json, { pluginSettingId: '101', data });
			assert.equal(item.binary, undefined);
		}
	});

	it('handles a failed job with no variables or logs when logs are requested', async () => {
		const data = { ...pending, status: 'complete', success: false };
		const {
			result: [[item]],
		} = await executeWith({
			parameters: { ...get, includeRefreshLogs: true },
			httpResponse: response(data, 200),
		});
		assert.deepEqual(item.json.data, { ...data, logs: [] });
	});

	it('returns opt-in log messages with polling URLs removed', async () => {
		const data = {
			...complete,
			polling_url: url,
			warning: 'Stale data from ' + url,
			logs: ['GET ' + url, { message: 'Fetching ' + url, private: 'omit' }, null],
		};
		const {
			result: [[item]],
		} = await executeWith({
			parameters: { ...get, includeRefreshLogs: true },
			httpResponse: response(data, 200),
		});
		assert.deepEqual(item.json.data, {
			...complete,
			warning: 'Stale data from [URL omitted]',
			logs: ['GET [URL omitted]', 'Fetching [URL omitted]', '[Unrecognized log entry]'],
		});
		assert.doesNotMatch(JSON.stringify(item), /private-value|example\.invalid/);
	});

	it('redacts sensitive diagnostics without modifying the source data', async () => {
		const address = "https://poll.example.invalid/O'Connor?key=private-value";
		const data = {
			...complete,
			success: false,
			warning: 'Could not fetch ' + address,
			logs: [
				{ message: 'GET ' + address.replaceAll('/', '\\/') },
				encodeURIComponent(address),
				'Authorization: Basic private-value',
				'Cookie: private-value',
				'{"api_key":"private-value"}',
			],
		};
		for (const includeRefreshLogs of [false, true]) {
			const {
				result: [[item]],
			} = await executeWith({
				parameters: { ...get, includeRefreshLogs },
				httpResponse: response(data, 200),
			});
			assert.doesNotMatch(JSON.stringify(item), /private-value|example\.invalid|Connor/);
			assert.equal(item.json.data.warning, 'Could not fetch [URL omitted]');
			assert.deepEqual(
				item.json.data.logs,
				includeRefreshLogs
					? ['GET [URL omitted]', '[URL omitted]', ...Array(3).fill('[Sensitive message omitted]')]
					: undefined,
			);
		}
	});

	it('resolves credentials per item and only echoes numeric plugin IDs', async () => {
		const uuid = '00000000-0000-4000-8000-000000000001';
		const { context } = createExecuteContext({
			parameters: get,
			inputItems: [{ json: {} }, { json: {} }],
			parametersByItem: [get, { ...get, pluginSettingId: uuid, refreshJobId: 'job-2' }],
			credentialsByItem: ['first', 'second'].map((apiKey) => ({ trmnlAccountApi: { apiKey } })),
		});
		const calls = [];
		context.helpers.httpRequestWithAuthentication = async (
			_,
			options,
			{ credentialsDecrypted },
		) => {
			calls.push([options.url, credentialsDecrypted.data.apiKey]);
			return calls.length === 1
				? response(pending)
				: response({ ...complete, job_id: 'job-2' }, 200);
		};
		const [items] = await new Trmnl().execute.call(context);
		assert.deepEqual(calls, [
			['https://trmnl.com/api/plugin_settings/101/refreshes/job-1', 'first'],
			['https://trmnl.com/api/plugin_settings/' + uuid + '/refreshes/job-2', 'second'],
		]);
		assert.deepEqual(
			items.map((item) => item.pairedItem),
			[{ item: 0 }, { item: 1 }],
		);
		assert.equal(items[1].json.pluginSettingId, undefined);
		assert.equal(items[1].json.data.job_id, 'job-2');
	});

	it('blocks invalid expressions before HTTP', async () => {
		for (const parameters of [
			...['', '..', '/other', 'job?key=1', '%2F', 42, ['job-1']].map((refreshJobId) => ({
				...get,
				refreshJobId,
			})),
			{ ...get, includeRefreshLogs: 'false' },
			{ ...start, pluginSettingId: '../1' },
		]) {
			const {
				requests,
				result: [[item]],
			} = await executeWith({ parameters, continueOnFail: true });
			assert.equal(requests.length, 0);
			assert.match(item.json.error, /ID|Include Logs/);
		}
	});

	it('fails closed on ambiguous starts, mismatched jobs and malformed results', async () => {
		for (const [parameters, data, code] of [
			[start, queued, 200],
			[start, pending, 200],
			[start, { ...queued, job_id: 'job-1' }],
			[start, { status: 'pending' }],
			[start, { ...pending, job_id: '../' }],
			[start, null],
			[start, { ...queued, success: true }],
			[start, { ...pending, success: false }],
			[start, { ...pending, warning: 'failed' }],
			[get, { ...pending, variables: {} }],
			[get, { ...pending, schema: {} }],
			[get, { ...pending, success: false }],
			[get, pending, 200],
			[get, complete],
			[get, queued],
			[get, { ...pending, job_id: 'other' }],
			[get, { ...complete, job_id: 'other' }, 200],
			[get, { ...complete, success: 1 }, 200],
			[get, { ...complete, warning: {} }, 200],
			[get, { ...complete, variables: undefined }, 200],
			[get, { ...complete, variables: null }, 200],
			[get, { ...complete, variables: 'unexpected' }, 200],
			[get, { ...complete, schema: 17 }, 200],
			[{ ...get, includeRefreshLogs: true }, { ...complete, logs: 'bad' }, 200],
		]) {
			const {
				requests,
				result: [[item]],
			} = await executeWith({
				parameters,
				httpResponse: response(data, code),
				continueOnFail: true,
			});
			assert.equal(requests.length, 1);
			assert.match(item.json.error, /invalid response/);
			assert.equal(item.json.operation, parameters.operation);
			if (parameters === start) assert.match(item.json.error, /Get Health & Logs/);
		}
	});

	it('handles full HTTP errors once and only exposes safe retry delays', async () => {
		for (const [parameters, statusCode, pattern, retryAfter] of [
			[start, 401, /authentication failed/],
			[start, 307, /Get Health & Logs/],
			[start, 429, /Retry after 42 seconds/, '42'],
			[start, 422, /polling URL/],
			[start, 503, /Get Health & Logs/],
			[get, 410, /already read.*expired/],
			[get, 429, /rate limit.*Leave Retry On Fail off/],
			[get, 503, /previous output/],
		]) {
			const httpResponse = {
				...response(pending, statusCode),
				headers: { 'Retry-After': retryAfter ?? url, location: url },
				body: { data: pending, detail: url },
			};
			const {
				requests,
				result: [[item]],
			} = await executeWith({
				parameters,
				httpResponse,
				continueOnFail: true,
			});
			assert.equal(requests.length, 1);
			assert.equal(item.json.statusCode, statusCode);
			assert.equal(item.json.retryAfter, retryAfter);
			assert.match(item.json.error, pattern);
			assert.doesNotMatch(JSON.stringify(item), /private-value|example\.invalid|job-1/);
			await assert.rejects(executeWith({ parameters, httpResponse }), (error) => {
				assert.match(error.message, pattern);
				assert.doesNotMatch(JSON.stringify(error), /private-value|example\.invalid|job-1/);
				return true;
			});
		}
	});

	it('reports upstream failures safely without retrying a refresh', async () => {
		for (const [parameters, statusCode, pattern] of [
			[start, 403, /permissions/],
			[start, 422, /polling URL/],
			[start, 429, /rate limit/],
			[start, 503, /Get Health & Logs/],
			[start, undefined, /Get Health & Logs/],
			[get, 410, /already read.*expired/],
			[get, undefined, /previous output/],
			[get, 422, /Refresh Job ID/],
		]) {
			const {
				requests,
				result: [[item]],
			} = await executeWith({
				parameters,
				httpError: { statusCode, message: url },
				continueOnFail: true,
			});
			assert.equal(requests.length, 1);
			assert.equal(item.json.statusCode, statusCode);
			assert.match(item.json.error, pattern);
			assert.doesNotMatch(JSON.stringify(item), /private-value|example\.invalid/);
		}
	});
});
