import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, executeWith, reloadNode } from './helpers/execute-node.mjs';
import { loadFixture } from './helpers/load-fixture.mjs';

const device = { resource: 'device', deviceId: '101001' };
const timeline = { ...device, operation: 'getTimeline' };
const logs = { ...device, operation: 'getLogs' };
const forecast = { ...device, operation: 'getForecast' };
const coverage = { ...device, operation: 'getPlaylistCoverage' };
const plugin = { resource: 'pluginSetting', pluginSettingId: 31001, operation: 'getTimeline' };
const cursor = {
	useLogCursor: true,
	beforeTs: '2024-02-29 08:00:00.001234',
	beforeEventId: '00000000-0000-4000-8000-000000000002',
};

function responseFor(parameters) {
	if (parameters.resource === 'pluginSetting') {
		const { data } = loadFixture('account-device-timeline.json');
		return { data: { ...data, check_in: null, strip: [] } };
	}
	const fixtures = {
		getTimeline: 'timeline',
		getLogs: 'logs',
		getForecast: 'forecast',
		getPlaylistCoverage: 'coverage',
	};
	return loadFixture(`account-device-${fixtures[parameters.operation]}.json`);
}

describe('TRMNL device and plugin diagnostics', () => {
	it('keeps defaults and removes inactive filters on workflow reload', () => {
		const reload = (parameters) => reloadNode({ typeVersion: 1.3, parameters }).parameters;
		const firstPage = reload({
			...logs,
			beforeTs: 'stale',
			beforeEventId: 'stale',
			timelineDate: 'invalid',
		});
		assert.equal(firstPage.deviceLogLimit, 20);
		assert.equal(firstPage.deviceLogLevel, 'all');
		assert.equal(firstPage.deviceLogSource, 'all');
		assert.equal(firstPage.useLogCursor, false);
		assert.equal(firstPage.beforeTs, undefined);
		assert.equal(firstPage.beforeEventId, undefined);
		assert.equal(firstPage.timelineDate, undefined);
		const nextPage = reload({ ...logs, ...cursor });
		assert.equal(nextPage.beforeTs, cursor.beforeTs);
		assert.equal(nextPage.beforeEventId, cursor.beforeEventId);
		assert.equal(reload(timeline).timelineHours, 24);
		assert.equal(reload(forecast).forecastHours, 24);
		const setting = reload({
			...plugin,
			pluginSettingId: '={{ $json.id }}',
			timelineDate: '2024-02-29',
			timelineSource: 'invalid',
			timelineHours: 3,
		});
		assert.equal(setting.pluginSettingId, '={{ $json.id }}');
		assert.equal(setting.timelineDate, '2024-02-29');
		assert.equal(setting.timelineHours, undefined);
		assert.equal(setting.timelineSource, undefined);
	});

	it('uses a single authenticated GET and only supported query parameters', async () => {
		for (const [parameters, path, qs] of [
			[timeline, 'devices/101001/timeline', { hours: 24 }],
			[
				{
					...timeline,
					timelineDate: '2024-02-29',
					timelineSource: 'PluginSetting:31001',
					timelineHours: 3,
				},
				'devices/101001/timeline',
				{ date: '2024-02-29', source: 'PluginSetting:31001', hours: 3 },
			],
			[
				{ ...timeline, timelineSource: 'Mashup:21001', timelineHours: 12 },
				'devices/101001/timeline',
				{ source: 'Mashup:21001', hours: 12 },
			],
			[
				{ ...logs, beforeTs: 'ignored', beforeEventId: 'ignored' },
				'devices/101001/logs',
				{ limit: 20 },
			],
			[
				{
					...logs,
					...cursor,
					deviceLogLimit: 1,
					deviceLogLevel: 'warn',
					deviceLogSource: 'device',
				},
				'devices/101001/logs',
				{
					limit: 1,
					level: 'warn',
					source: 'device',
					before_ts: cursor.beforeTs,
					before_event_id: cursor.beforeEventId,
				},
			],
			[
				{ ...logs, deviceLogLimit: 100, deviceLogSource: 'private_plugin' },
				'devices/101001/logs',
				{ limit: 100, source: 'private_plugin' },
			],
			[forecast, 'devices/101001/forecast', { hours: 24 }],
			[{ ...forecast, forecastHours: 48 }, 'devices/101001/forecast', { hours: 48 }],
			[coverage, 'devices/101001/coverage'],
			[plugin, 'plugin_settings/31001/timeline'],
			[
				{ ...plugin, timelineDate: '2024-02-29', timelineHours: 3, timelineSource: 'ignored' },
				'plugin_settings/31001/timeline',
				{ date: '2024-02-29' },
			],
		]) {
			const { requests } = await executeWith({ parameters, httpResponse: responseFor(parameters) });
			assert.deepEqual(requests, [
				{
					authentication: 'trmnlAccountApi',
					options: {
						method: 'GET',
						url: `https://trmnl.com/api/${path}`,
						json: true,
						...(qs ? { qs } : {}),
					},
				},
			]);
		}
	});

	it('keeps one complete diagnostic response per input without flattening events', async () => {
		for (const parameters of [timeline, logs, forecast, coverage, plugin]) {
			const { result } = await executeWith({
				parameters,
				httpResponse: responseFor(parameters),
				inputItems: [{ json: {} }, { json: {} }],
			});
			assert.deepEqual(result, [
				[0, 1].map((item) => ({ json: responseFor(parameters), pairedItem: { item } })),
			]);
		}
	});

	it('retains telemetry failures, historical days, empty pages and schedules with no gaps', async () => {
		const history = {
			...responseFor(timeline).data,
			date: '2024-02-28',
			truncated: false,
			recorded: [],
			expected: [],
			strip: [],
		};
		for (const [parameters, data] of [
			[
				{ ...timeline, timelineDate: history.date },
				{ ...history, available: false },
			],
			[
				{ ...plugin, timelineDate: history.date },
				{ ...history, check_in: null, query_failed: true },
			],
			[logs, { logs: [], more: false, oldest_cursor: null }],
			[forecast, { steps: [] }],
			[coverage, { gaps: [], period_count: 0 }],
		]) {
			const { result } = await executeWith({
				parameters,
				httpResponse: { data: structuredClone(data) },
			});
			assert.deepEqual(result, [[{ json: { data }, pairedItem: { item: 0 } }]]);
		}
	});

	it('rejects recorded events when telemetry is unavailable or the query failed', async () => {
		for (const parameters of [timeline, plugin]) {
			for (const flags of [{ available: false }, { query_failed: true }]) {
				const httpResponse = responseFor(parameters);
				Object.assign(httpResponse.data, flags, { truncated: false });
				httpResponse.data.recorded[0].name = 'private-marker';
				await assert.rejects(executeWith({ parameters, httpResponse }), {
					name: 'NodeApiError',
					message: /invalid response/,
				});
				const { result } = await executeWith({ parameters, httpResponse, continueOnFail: true });
				const { json } = result[0][0];
				assert.deepEqual(Object.keys(json).sort(), ['error', 'operation', 'resource']);
				assert.equal(json.resource, parameters.resource);
				assert.equal(json.operation, 'getTimeline');
				assert.match(json.error, /invalid response/);
				assert.doesNotMatch(json.error, /private-marker/);

				// Predictions can still be present when recorded telemetry is unavailable.
				httpResponse.data.recorded = [];
				const valid = await executeWith({ parameters, httpResponse });
				assert.deepEqual(valid.result[0][0].json, httpResponse);
			}
		}
	});

	it('rejects substituted dates for both timelines, including under Continue On Fail', async () => {
		for (const params of [timeline, plugin]) {
			for (const timelineDate of ['2024-03-01', '2023-12-01']) {
				const parameters = { ...params, timelineDate };
				const httpResponse = responseFor(params);
				httpResponse.data.extra = 'private-marker';
				await assert.rejects(executeWith({ parameters, httpResponse }), (error) => {
					assert.equal(error.name, 'NodeApiError');
					assert.equal(error.httpCode, null);
					assert.match(error.message, /different timeline date/);
					assert.doesNotMatch(JSON.stringify(error), /private-marker/);
					return true;
				});
				const { result } = await executeWith({
					parameters,
					parametersByItem: [params, parameters, params],
					httpResponse,
					continueOnFail: true,
					inputItems: [{ json: {} }, { json: {} }, { json: {} }],
				});
				assert.deepEqual(
					result[0].map((item) => item.pairedItem.item),
					[0, 1, 2],
				);
				assert.deepEqual(
					result[0].map((item) => !!item.json.error),
					[false, true, false],
				);
				const { json } = result[0][1];
				assert.deepEqual(Object.keys(json).sort(), ['error', 'operation', 'resource']);
				assert.equal(json.resource, params.resource);
				assert.equal(json.operation, 'getTimeline');
				assert.match(json.error, /different timeline date/);
				assert.doesNotMatch(json.error, /private-marker|2024|2023/);
			}
		}
	});

	it('preserves all device states and nullable check-in times', async () => {
		for (const state of ['never_seen', 'asleep', 'overdue', 'on_time']) {
			const expected = responseFor(timeline);
			expected.data.check_in = { state, expected_at: null };
			const { result } = await executeWith({
				parameters: timeline,
				httpResponse: structuredClone(expected),
			});
			assert.deepEqual(result[0][0].json, expected);
		}
	});

	it('forwards fractional seconds and ISO cursor offsets unchanged', async () => {
		for (const beforeTs of [
			'2024-02-29 08:00:00.001234',
			'2024-02-29T08:00:00.001234Z',
			'2024-02-29T09:00:00.001234+01:00',
		]) {
			const { requests } = await executeWith({
				parameters: { ...logs, ...cursor, beforeTs },
				httpResponse: responseFor(logs),
			});
			assert.equal(requests[0].options.qs.before_ts, beforeTs);
		}
	});

	it('rejects a repeated cursor and a response exceeding the log limit', async () => {
		const httpResponse = responseFor(logs);
		const { ts, event_id } = httpResponse.data.oldest_cursor;
		// Check the returned cursor independently of IDs in the log entries.
		delete httpResponse.data.logs[0].event_id;
		for (const beforeTs of [ts, ts.replace(' ', 'T') + 'Z']) {
			const parameters = { ...logs, useLogCursor: true, beforeTs, beforeEventId: event_id };
			await assert.rejects(
				executeWith({ parameters, httpResponse }),
				/repeated the previous log cursor/,
			);
			const { result } = await executeWith({ parameters, httpResponse, continueOnFail: true });
			assert.match(result[0][0].json.error, /Stop pagination/);
			assert.equal(result[0][0].json.operation, 'getLogs');
			assert.ok(!JSON.stringify(result).includes(event_id));
		}
		httpResponse.data.logs.push({ level: 'info' });
		await assert.rejects(
			executeWith({ parameters: { ...logs, deviceLogLimit: 1 }, httpResponse }),
			/requested limit/,
		);
	});

	it('rejects the previous cursor event anywhere in a log page even if the cursor advances', async () => {
		const parameters = {
			...logs,
			useLogCursor: true,
			beforeTs: '2024-02-29 08:00:00.002',
			beforeEventId: 'abcdef00-0000-4000-8000-000000000002',
		};
		for (const position of [0, 1, 2]) {
			const httpResponse = responseFor(logs);
			const { data } = httpResponse;
			data.logs.unshift({ event_id: '00000000-0000-4000-8000-000000000003' });
			data.logs.splice(position, 0, {
				event_id: parameters.beforeEventId.toUpperCase(),
				ts: '2024-02-29 08:00:00.001',
				dump: [{ m: 'private-marker' }],
			});
			if (position === 2) {
				data.more = false;
				data.oldest_cursor = null;
			}
			await assert.rejects(executeWith({ parameters, httpResponse }), {
				name: 'NodeApiError',
				message: /Stop pagination/,
			});
			const { result } = await executeWith({ parameters, httpResponse, continueOnFail: true });
			const { json } = result[0][0];
			assert.deepEqual(Object.keys(json).sort(), ['error', 'operation', 'resource']);
			assert.equal(json.operation, 'getLogs');
			assert.match(json.error, /Stop pagination/);
			assert.doesNotMatch(json.error, /abcdef00|private-marker/i);
		}
	});

	it('accepts distinct events at the same timestamp and a final nonempty page', async () => {
		const expected = responseFor(logs);
		expected.data.more = false;
		const parameters = { ...logs, ...cursor, beforeTs: expected.data.oldest_cursor.ts };
		const { result } = await executeWith({ parameters, httpResponse: structuredClone(expected) });
		assert.deepEqual(result[0][0].json, expected);
	});

	it('rejects array IDs on saved Device Get and Update Sleep Mode nodes before HTTP', async () => {
		for (const typeVersion of [1, 1.1, 1.2, 1.3]) {
			for (const operation of ['get', 'updateSleepMode']) {
				const saved = reloadNode({
					typeVersion,
					parameters: {
						...device,
						operation,
						deviceId: '={{ $json.id }}',
						sleepModeEnabled: false,
					},
				});
				assert.equal(saved.parameters.deviceId, '={{ $json.id }}');
				for (const deviceId of [[101001], ['101001']]) {
					const { context, requests } = createExecuteContext({
						...saved,
						parametersByItem: [{ ...saved.parameters, deviceId }],
					});
					await assert.rejects(
						new Trmnl().execute.call(context),
						/Device ID must be a positive integer/,
					);
					assert.equal(requests.length, 0);
				}
			}
		}
	});

	it('rejects invalid parameters locally without leaking their values', async () => {
		for (const parameters of [
			...[timeline, logs, forecast, coverage].map((item) => ({ ...item, deviceId: [101001] })),
			...['test-uuid', null, false, 0, 1.2, Number.MAX_SAFE_INTEGER + 1].map((pluginSettingId) => ({
				...plugin,
				pluginSettingId,
			})),
			...[
				'2023-02-29',
				'2024-04-31',
				'2024-13-01',
				'2024-2-2',
				'2024-01-01T00:00:00Z',
				'0000-01-01',
				'private-marker',
				false,
			].map((timelineDate) => ({ ...plugin, timelineDate })),
			{ ...timeline, timelineHours: 6 },
			...['Plugin:1', 'Mashup:0', 'PluginSetting:9007199254740992', 'private-marker', true].map(
				(timelineSource) => ({ ...timeline, timelineSource }),
			),
			...[-1, 0, 101, 2.1, true].map((deviceLogLimit) => ({ ...logs, deviceLogLimit })),
			{ ...logs, deviceLogLevel: 'private-marker' },
			{ ...logs, deviceLogSource: 'private-marker' },
			{ ...logs, useLogCursor: 'false' },
			{ ...logs, useLogCursor: true, beforeTs: 'private-marker' },
			{ ...logs, useLogCursor: true, beforeEventId: 'private-marker' },
			...[
				' ',
				'not-a-timestamp',
				'2024-02-30 08:00:00.001',
				'2024-02-29 24:00:00.001',
				'2024-02-29T08:00:00+24:00',
			].map((beforeTs) => ({ ...logs, ...cursor, beforeTs })),
			{ ...logs, ...cursor, beforeEventId: 'not-an-id' },
			{ ...logs, ...cursor, beforeEventId: 'private-marker\n' },
			...[0, 49, 1.1, '2', false].map((forecastHours) => ({ ...forecast, forecastHours })),
		]) {
			const { context, requests } = createExecuteContext({ parameters });
			await assert.rejects(new Trmnl().execute.call(context), (error) => {
				assert.equal(error.name, 'NodeOperationError');
				assert.equal(error.context.itemIndex, 0);
				assert.doesNotMatch(error.message, /private-marker/);
				return true;
			});
			assert.equal(requests.length, 0);
		}
	});

	it('resolves IDs, filters and account credentials per item and skips rejected items', async () => {
		const parametersByItem = [
			{ ...logs, deviceLogLimit: 1 },
			{ ...logs, deviceId: 0 },
			{ ...logs, deviceId: 101003, deviceLogLevel: 'debug' },
		];
		const { context } = createExecuteContext({
			parameters: logs,
			parametersByItem,
			continueOnFail: true,
			inputItems: parametersByItem.map(() => ({ json: {} })),
		});
		const seen = [];
		context.getCredentials = async (_, itemIndex) => ({ apiKey: 'synthetic-' + itemIndex });
		context.helpers.httpRequestWithAuthentication = async (_, options, extra) => {
			seen.push([options.url, options.qs, extra.credentialsDecrypted.data.apiKey]);
			return responseFor(logs);
		};
		await new Trmnl().execute.call(context);
		assert.deepEqual(seen, [
			['https://trmnl.com/api/devices/101001/logs', { limit: 1 }, 'synthetic-0'],
			['https://trmnl.com/api/devices/101003/logs', { limit: 20, level: 'debug' }, 'synthetic-2'],
		]);
	});

	it('rejects malformed success bodies as sanitized API errors', async () => {
		for (const [parameters, badData] of [
			[timeline, { available: 'yes' }],
			[timeline, { expected: {} }],
			[timeline, { check_in: null }],
			[timeline, { check_in: { state: '' } }],
			[timeline, { check_in: { state: 'unexpected' } }],
			[timeline, { check_in: { state: 'asleep', expected_at: 'bad' } }],
			[plugin, { check_in: { state: 'asleep' } }],
			[plugin, { strip: responseFor(timeline).data.strip }],
			[timeline, { recorded: [{}] }],
			[timeline, { expected: [{}] }],
			[timeline, { strip: [{}] }],
			[timeline, { date: '2024-02-28' }],
			[logs, { logs: [], more: true }],
			[logs, { oldest_cursor: { ts: cursor.beforeTs, event_id: 'bad' } }],
			[plugin, { recorded: [null] }],
			[plugin, { check_in: {} }],
			[logs, { logs: 'private-marker' }],
			[logs, { more: true, oldest_cursor: null }],
			[logs, { oldest_cursor: { ts: 'private-marker' } }],
			[forecast, { steps: [{}] }],
			...[
				{ at: 'yesterday' },
				{ at: '2024-02-30T12:00:00Z' },
				{ refresh_seconds: -1 },
				{ refresh_rate_seconds: -1 },
				{ render_at: 'yesterday' },
			].map((bad) => [forecast, { steps: [{ ...responseFor(forecast).data.steps[0], ...bad }] }]),
			[coverage, { period_count: 0 }],
			[coverage, { gaps: null }],
			...[
				[0, 1440],
				[-1, 1439],
				[1000, 900],
				[0, 1.5],
			].map((window) => [
				coverage,
				{ gaps: [{ week_days: [0, 6], covered: [], uncovered: [window] }] },
			]),
			[coverage, { period_count: -1 }],
			[coverage, { gaps: [{ week_days: [0], covered: [[0]], uncovered: [] }] }],
		]) {
			const httpResponse = {
				data: { ...responseFor(parameters).data, ...badData, detail: 'private-marker' },
			};
			await assert.rejects(executeWith({ parameters, httpResponse }), (error) => {
				assert.equal(error.name, 'NodeApiError');
				assert.match(error.message, /invalid response/);
				assert.doesNotMatch(JSON.stringify(error), /private-marker/);
				return true;
			});
		}
	});

	it('keeps paired items and scoped key guidance on access failures', async () => {
		for (const parameters of [timeline, logs, forecast, coverage, plugin]) {
			const { result } = await executeWith({
				parameters,
				continueOnFail: true,
				httpError: { statusCode: 403, message: 'private-marker' },
			});
			const [{ json, pairedItem }] = result[0];
			assert.deepEqual(pairedItem, { item: 0 });
			assert.equal(json.statusCode, 403);
			assert.equal(json.resource, parameters.resource);
			assert.equal(json.operation, parameters.operation);
			assert.match(json.error, /scoped trmnl_ key.*read access.*Legacy user_/);
			assert.doesNotMatch(JSON.stringify(json), /private-marker|101001|31001/);
		}
	});
});
