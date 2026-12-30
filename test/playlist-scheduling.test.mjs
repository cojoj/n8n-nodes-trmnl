import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { executeWith, reloadNode, createExecuteContext } from './helpers/execute-node.mjs';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';

const device = { resource: 'playlistItem', deviceId: '101' };
const target = { resource: 'playlistItem', playlistItemId: '301' };
const list = { ...device, operation: 'listByDevice' };
const get = { ...target, operation: 'getSchedule' };
const replace = { ...target, operation: 'replaceSchedule' };
const clear = { ...target, operation: 'clearSchedule' };
const bulk = {
	...device,
	operation: 'setVisibilityInBulk',
	playlistItemIds: [301, 302],
	visible: false,
};
const entries = [301, 302].map((id) => ({ id, device_id: 101, visible: false, extra: 'kept' }));
const window = { week_days: [0, 1, 6], start_time: '09:00', end_time: '17:00' };
const dates = { start_on: '2026-12-24', end_on: '2026-01-03', repeats_yearly: true };
const empty = { week_schedules: [], date_range: null, important: false, always_active: true };
const schedule = {
	week_schedules: [window],
	date_range: dates,
	important: true,
	always_active: false,
};
const fields = {
	...replace,
	weeklyWindows: { windows: [{ weekDays: [0, 1, 6], startTime: '09:00', endTime: '17:00' }] },
	startOn: dates.start_on,
	endOn: dates.end_on,
	repeatsYearly: true,
	schedulePriority: 'important',
};
const json = { ...replace, scheduleMode: 'json', scheduleJson: schedule };
const reload = (parameters) => reloadNode({ parameters, typeVersion: 1.3 }).parameters;
const run = (parameters, data, options = {}) =>
	executeWith({ typeVersion: 1.3, parameters, httpResponse: { data }, ...options });

describe('Playlist scheduling', () => {
	it('rejects array targets from saved Set Visibility expressions before HTTP', async () => {
		for (const typeVersion of [1, 1.1, 1.2, 1.3]) {
			const saved = reloadNode({
				typeVersion,
				parameters: {
					...target,
					operation: 'setVisibility',
					playlistItemId: '={{ $json.id }}',
					visible: false,
				},
			});
			assert.equal(saved.parameters.playlistItemId, '={{ $json.id }}');
			for (const playlistItemId of [[301], ['301'], [[301]]]) {
				const { context, requests } = createExecuteContext({
					...saved,
					parametersByItem: [{ ...saved.parameters, playlistItemId }],
				});
				await assert.rejects(
					new Trmnl().execute.call(context),
					/Playlist Item ID must be a positive integer/,
				);
				assert.equal(requests.length, 0);
			}
		}
	});

	it('updates only scalar visibility targets when continuing after an invalid item', async () => {
		const parameters = { ...target, operation: 'setVisibility', visible: true };
		const { requests, result } = await executeWith({
			parameters,
			parametersByItem: [301, [302], ' 00303 '].map((playlistItemId) => ({
				...parameters,
				playlistItemId,
			})),
			inputItems: [{ json: {} }, { json: {} }, { json: {} }],
			continueOnFail: true,
		});
		assert.deepEqual(
			requests.map(({ options }) => options.url),
			['https://trmnl.com/api/playlists/items/301', 'https://trmnl.com/api/playlists/items/303'],
		);
		assert.deepEqual(
			result[0].map((row) => row.pairedItem.item),
			[0, 1, 2],
		);
		assert.deepEqual(result[0][1].json, { error: 'Playlist Item ID must be a positive integer.' });
	});

	it('keeps saved controls and discards inactive fields after reload', () => {
		for (const typeVersion of [1, 1.1, 1.2, 1.3]) {
			const saved = reloadNode({
				typeVersion,
				parameters: { ...target, operation: 'setVisibility', visible: false },
			}).parameters;
			assert.equal(saved.visible, false);
			assert.equal(saved.playlistItemId, '301');
			assert.equal(
				reloadNode({ typeVersion, parameters: { resource: 'playlistItem' } }).parameters.operation,
				'list',
			);
		}
		assert.equal(reload({ ...list, ...target }).playlistItemId, undefined);
		assert.equal(reload({ ...fields, ...clear }).weeklyWindows, undefined);
		const expr = '={{ $json.data }}';
		assert.equal(reload({ ...fields, ...json, scheduleJson: expr }).scheduleJson, expr);
		assert.equal(reload({ ...fields, ...json }).startOn, undefined);
		assert.equal(reload({ ...fields, scheduleJson: expr }).scheduleJson, undefined);
		assert.deepEqual(reload(fields).weeklyWindows, fields.weeklyWindows);
		assert.equal(reload({ ...bulk, playlistItemIds: expr }).playlistItemIds, expr);
	});
	it('does not turn a lost weekly expression into a date-only write after reload', async () => {
		const expression =
			'={{ ({ windows: [{ weekDays: [1], startTime: "14:00", endTime: "16:00" }] }) }}';
		for (const weeklyWindows of [expression, {}, { windows: [] }]) {
			const params = reload({ ...fields, weeklyWindows });
			const { requests, result } = await run(params, null, { continueOnFail: true });
			assert.equal(requests.length, 0);
			assert.match(result[0][0].json.error, /weekly window/i);
		}
		const individual = {
			windows: [{ weekDays: '={{ [1,3] }}', startTime: '={{ $json.start }}', endTime: '17:00' }],
		};
		assert.deepEqual(reload({ ...fields, weeklyWindows: individual }).weeklyWindows, individual);
	});
	it('rejects incomplete weekly times after n8n reload instead of filling in hours', async () => {
		for (const times of [
			{ start_time: '11:00', end_time: '21:00' },
			{ endTime: '21:00' },
			{ startTime: '15:00' },
			{ startTime: '15:00', endTime: null },
		]) {
			const windows = [...fields.weeklyWindows.windows, { weekDays: [2], ...times }];
			const params = reload({ ...fields, weeklyWindows: { windows } });
			const { requests, result } = await run(params, null, { continueOnFail: true });
			assert.equal(requests.length, 0);
			assert.match(result[0][0].json.error, /start and end times/);
		}
		const { requests } = await run(reload(fields), schedule);
		assert.deepEqual(requests[0].options.body.week_schedules, [window]);
	});
	it('rejects duplicate schedule keys at each depth, including escaped equivalents', async () => {
		const windows = JSON.stringify([window]);
		for (const scheduleJson of [
			'{"week_schedules":' + windows + ',"date_range":{"start_on":"2026-08-01"},"date_range":null}',
			'{"week_schedules":' + windows + ',"important":false,"impor\\u0074ant" : true}',
			'{"week_schedules":[{"week_days":[1],"start_time":"09:00","end_time":"17:00","week_\\u0064ays":[6]}]}',
			'{"week_schedules":[],"date_range":{"start_on":"2026-03-01","start_on":"2026-08-01"}}',
		]) {
			const { requests, result } = await run({ ...json, scheduleJson }, null, {
				continueOnFail: true,
			});
			assert.equal(requests.length, 0);
			assert.match(result[0][0].json.error, /duplicate/i);
		}
		const data = { ...schedule, week_schedules: [window, { ...window, week_days: [3] }] };
		const { requests } = await run({ ...json, scheduleJson: JSON.stringify(data) }, data);
		assert.deepEqual(requests[0].options.body.week_schedules, data.week_schedules);
	});
	it('rejects weekday tokens that JSON can round to a valid day before sending a request', async () => {
		const raw = (day) =>
			'{"week_schedules":[{"week_days":[2,' + day + '],"start_time":"09:00","end_time":"17:00"}]}';
		for (const day of ['1e-500', '1.00000000000000001', '6.0000000000000001', '3E0', '4.0']) {
			const { requests, result } = await run({ ...json, scheduleJson: raw(day) }, null, {
				continueOnFail: true,
			});
			assert.equal(requests.length, 0, day);
			assert.match(result[0][0].json.error, /weekdays/i);
		}
		const week_schedules = [{ ...window, week_days: [2, 0, 6] }];
		const { requests } = await run(
			{ ...json, scheduleJson: raw('0, 6') },
			{ ...schedule, week_schedules, date_range: null },
		);
		assert.deepEqual(requests[0].options.body.week_schedules, week_schedules);
	});
	it('checks raw bulk ID tokens before numeric rounding', async () => {
		for (const playlistItemIds of [
			'[301.00000000000000001,302]',
			'[9007199254740990.9]',
			'[301e0]',
		]) {
			const { requests, result } = await run({ ...bulk, playlistItemIds }, null, {
				continueOnFail: true,
			});
			assert.equal(requests.length, 0);
			assert.match(result[0][0].json.error, /positive integers/);
		}
		const { requests } = await run({ ...bulk, playlistItemIds: ' [301,\n 302] ' }, entries);
		assert.deepEqual(requests[0].options.body.playlist_item_ids, [301, 302]);
	});
	it('tells users to check TRMNL state after an unconfirmed write', async () => {
		for (const parameters of [fields, clear, bulk]) {
			for (const httpError of [
				{ response: { status: 503 } },
				{ statusCode: 408 },
				{ code: 'ETIMEDOUT' },
			]) {
				const { requests, result } = await run(parameters, null, {
					httpError,
					continueOnFail: true,
				});
				assert.equal(requests.length, 1);
				const { error } = result[0][0].json;
				assert.match(error, /may have applied/);
				assert.match(error, parameters === bulk ? /List by Device/ : /Get Schedule/);
				assert.doesNotMatch(error, /Retry On Fail|try again later/);
			}
		}
		const { result } = await run(get, null, {
			httpError: { statusCode: 503 },
			continueOnFail: true,
		});
		assert.match(result[0][0].json.error, /Retry On Fail deliberately/);
	});
	it('requires an explicit dates-only selection and at least one valid date', async () => {
		const params = reload({ ...fields, scheduleMode: 'datesOnly' });
		assert.equal(params.weeklyWindows, undefined);
		assert.equal(params.startOn, dates.start_on);
		const { requests } = await run(params, { ...schedule, week_schedules: [] });
		assert.deepEqual(requests[0].options.body, {
			week_schedules: [],
			date_range: dates,
			important: true,
		});
		await assert.rejects(run({ ...replace, scheduleMode: 'datesOnly' }, null), {
			name: 'NodeOperationError',
		});
	});
	it('distinguishes unresolved JSON expression fields from omitted or intentionally null fields', async () => {
		for (const change of [
			{ date_range: undefined },
			{ important: undefined },
			{ always_active: undefined },
			...['start_on', 'end_on', 'repeats_yearly'].map((key) => ({
				date_range: { ...dates, repeats_yearly: false, end_on: '2026-12-30', [key]: undefined },
			})),
		]) {
			const { requests, result } = await run(
				{ ...json, scheduleJson: { ...schedule, ...change } },
				null,
				{ continueOnFail: true },
			);
			assert.equal(requests.length, 0);
			assert.match(result[0][0].json.error, /undefined/i);
		}
		const open = { start_on: null, end_on: '2026-12-30', repeats_yearly: false };
		const { requests } = await run(
			{ ...json, scheduleJson: { week_schedules: [], date_range: open } },
			{ ...schedule, date_range: open, week_schedules: [] },
		);
		assert.deepEqual(requests[0].options.body, { week_schedules: [], date_range: open });
	});
	it('rejects holes in expression arrays before serialization can turn them into nulls', async () => {
		const holes = Array(1);
		const sparse = (value) => [value].concat(holes);
		for (const params of [
			{ ...bulk, playlistItemIds: holes },
			{ ...bulk, playlistItemIds: sparse(301) },
			{ ...json, scheduleJson: { ...schedule, week_schedules: sparse(window) } },
			{
				...json,
				scheduleJson: { ...schedule, week_schedules: [{ ...window, week_days: sparse(0) }] },
			},
			{ ...fields, weeklyWindows: { windows: sparse(fields.weeklyWindows.windows[0]) } },
			{
				...fields,
				weeklyWindows: { windows: [{ ...fields.weeklyWindows.windows[0], weekDays: holes }] },
			},
		]) {
			const { requests, result } = await run(params, null, { continueOnFail: true });
			assert.equal(requests.length, 0);
			assert.deepEqual(Object.keys(result[0][0].json), ['error']);
		}
	});
	it('rejects duplicate IDs within a device response before emitting any list items', async () => {
		const rows = [...entries, { ...entries[0], visible: true }];
		await assert.rejects(run(list, rows), { name: 'NodeApiError' });
		const { result } = await run(list, rows, { continueOnFail: true });
		assert.equal(result[0].length, 1);
		assert.equal(result[0][0].json.operation, 'listByDevice');
		assert.doesNotMatch(JSON.stringify(result), /301|302/);
	});
	it('copies only writable schedule fields while preserving metadata on reads and strict JSON input', async () => {
		const future = {
			...schedule,
			zone: 'Europe/Warsaw',
			week_schedules: [{ ...window, id: 123 }],
			date_range: { ...dates, description: 'private-marker' },
		};
		const {
			result: [inputItems],
		} = await run(get, future);
		assert.deepEqual(inputItems[0].json.data, future);
		const params = reload({ ...fields, scheduleMode: 'copy', scheduleJson: 'stale' });
		assert.equal(params.weeklyWindows, undefined);
		assert.equal(params.scheduleJson, undefined);
		const { requests } = await run(params, schedule, { inputItems });
		assert.deepEqual(requests[0].options.body, {
			week_schedules: [window],
			date_range: dates,
			important: true,
		});
		await assert.rejects(run({ ...json, scheduleJson: future }, null), {
			name: 'NodeOperationError',
		});
		const weekly = { ...schedule, date_range: null, important: false };
		const copied = await run(params, weekly, { inputItems: [{ json: { data: weekly } }] });
		assert.deepEqual(copied.requests[0].options.body, {
			week_schedules: [window],
			date_range: null,
			important: false,
		});
		for (const data of [
			empty,
			undefined,
			{ ...schedule, important: undefined },
			{ ...schedule, week_schedules: Array(1) },
		]) {
			const invalid = await run(params, null, {
				inputItems: [{ json: { data } }],
				continueOnFail: true,
			});
			assert.equal(invalid.requests.length, 0);
			assert.match(invalid.result[0][0].json.error, /Get Schedule|Clear Schedule/);
		}
	});
	it('blocks unresolved fields and sparse arrays evaluated by n8n, while accepting intentional nulls', async () => {
		const load = createRequire(import.meta.url);
		const { Expression, Workflow } = load('n8n-workflow');
		if (Expression.registerLegacyEvaluator) {
			const loadFromWorkflow = createRequire(load.resolve('n8n-workflow'));
			Expression.registerLegacyEvaluator(loadFromWorkflow('@n8n/tournament').Tournament);
		}
		const node = createExecuteContext({ parameters: replace, typeVersion: 1.3 }).context.getNode();
		const workflow = new Workflow({
			id: 'test',
			name: 'test',
			nodes: [node],
			connections: {},
			active: false,
			nodeTypes: { getByNameAndVersion: () => new Trmnl() },
		});
		const evaluate = (expr) =>
			workflow.expression.getParameterValue(
				expr,
				null,
				0,
				0,
				node.name,
				[{ json: { windows: [window] } }],
				'internal',
				{},
			);
		const incomplete = evaluate(
			'={{ ({week_schedules: $json.windows, date_range: $json.missing}) }}',
		);
		assert.equal(Object.hasOwn(incomplete, 'date_range'), true);
		assert.equal(incomplete.date_range, undefined);
		for (const params of [
			{ ...json, scheduleJson: incomplete },
			{ ...bulk, playlistItemIds: evaluate('={{ [301,,302] }}') },
		]) {
			const { requests, result } = await run(params, null, { continueOnFail: true });
			assert.equal(requests.length, 0);
			assert.ok(result[0][0].json.error);
		}
		const valid = evaluate('={{ ({week_schedules: $json.windows, date_range: null}) }}');
		const { requests } = await run(
			{ ...json, scheduleJson: valid },
			{ ...schedule, date_range: null },
		);
		assert.deepEqual(requests[0].options.body, { week_schedules: [window], date_range: null });
	});
	it('sends one scoped request per operation using the documented paths and bodies', async () => {
		const schedulePath = '/playlists/items/301/schedule';
		const { always_active, ...body } = schedule;
		for (const [parameters, data, method, path, expected] of [
			[list, entries, 'GET', '/devices/101/playlist_items'],
			[get, schedule, 'GET', schedulePath],
			[reload(fields), schedule, 'PUT', schedulePath, body],
			[json, schedule, 'PUT', schedulePath, body],
			[{ ...json, scheduleJson: JSON.stringify(body) }, schedule, 'PUT', schedulePath, body],
			[
				{ ...fields, ...clear },
				empty,
				'PUT',
				schedulePath,
				{ week_schedules: [], date_range: null, important: false },
			],
			[
				bulk,
				entries,
				'POST',
				'/devices/101/playlist_items/bulk',
				{ action_type: 'hide', playlist_item_ids: [301, 302] },
			],
			[
				{ ...bulk, visible: true, playlistItemIds: '[301,302]' },
				entries.map((r) => ({ ...r, visible: true })),
				'POST',
				'/devices/101/playlist_items/bulk',
				{ action_type: 'show', playlist_item_ids: [301, 302] },
			],
		]) {
			const { requests } = await run(parameters, data);
			assert.deepEqual(requests, [
				{
					authentication: 'trmnlAccountApi',
					options: {
						method,
						url: 'https://trmnl.com/api' + path,
						json: true,
						...(expected
							? {
									body: expected,
									headers: { 'Content-Type': 'application/json' },
									disableFollowRedirect: true,
								}
							: {}),
					},
				},
			]);
		}
	});
	it('preserves per-device list order, empty output, and input pairing', async () => {
		const { result } = await run(list, entries, { inputItems: [{ json: {} }, { json: {} }] });
		assert.deepEqual(result, [
			[0, 1].flatMap((item) => entries.map((json) => ({ json, pairedItem: { item } }))),
		]);
		assert.deepEqual((await run(list, [])).result, [[]]);
		for (const data of [schedule, empty]) {
			assert.deepEqual((await run(get, data)).result, [
				[{ json: { data }, pairedItem: { item: 0 } }],
			]);
		}
	});
	it('returns one confirmed write with the original response per input', async () => {
		for (const [parameters, data, ids] of [
			[fields, schedule, { playlistItemId: 301 }],
			[clear, empty, { playlistItemId: 301 }],
			[bulk, entries, { deviceId: 101, visible: false, playlistItemIds: [301, 302] }],
		]) {
			const { result } = await run(parameters, data);
			assert.deepEqual(result, [
				[
					{
						json: { operation: parameters.operation, success: true, ...ids, response: { data } },
						pairedItem: { item: 0 },
					},
				],
			]);
		}
	});
	it('supports date-only and open-ended schedules and preserves priority by omission', async () => {
		for (const start of [true, false]) {
			const range = {
				start_on: start ? '2024-02-29' : null,
				end_on: start ? null : '2026-01-01',
				repeats_yearly: false,
			};
			const data = { ...schedule, week_schedules: [], date_range: range };
			const params = start
				? { ...replace, scheduleMode: 'datesOnly', startOn: range.start_on }
				: { ...json, scheduleJson: { week_schedules: [], date_range: { end_on: range.end_on } } };
			const { requests } = await run(params, data);
			assert.deepEqual(requests[0].options.body, { week_schedules: [], date_range: range });
		}
	});
	it('allows grouped weekdays, multiple windows and explicit normal priority', async () => {
		const windows = [window, { ...window, week_days: [3], start_time: '00:00', end_time: '23:59' }];
		const data = {
			...schedule,
			date_range: null,
			important: false,
			week_schedules: [windows[1], { ...window, week_days: [6, 0] }, { ...window, week_days: [1] }],
		};
		const { requests } = await run(
			{ ...json, scheduleJson: { week_schedules: windows, important: false } },
			data,
		);
		assert.deepEqual(requests[0].options.body, {
			week_schedules: windows,
			date_range: null,
			important: false,
		});
		const plain = await run(
			{ ...fields, schedulePriority: 'normal' },
			{ ...schedule, important: false },
		);
		assert.equal(plain.requests[0].options.body.important, false);
	});
	it('blocks malformed or empty writes and invalid IDs before HTTP', async () => {
		for (const parameters of [
			...[list, bulk, get, clear, fields].flatMap((p) =>
				[[1], true, 0, -1, '1.2', Number.MAX_SAFE_INTEGER + 1].map((id) => ({
					...p,
					[p.deviceId ? 'deviceId' : 'playlistItemId']: id,
				})),
			),
			replace,
			{ ...replace, scheduleMode: 'unknown' },
			{ ...replace, weeklyWindows: null },
			{ ...fields, weeklyWindows: { windows: 'bad' } },
			{ ...fields, weeklyWindows: { windows: [null] } },
			{ ...fields, schedulePriority: 'bad' },
			{ ...fields, repeatsYearly: 'false' },
			...[
				'private-marker',
				null,
				[],
				{},
				empty,
				{ week_schedules: [] },
				{ ...schedule, always_active: true },
				{ ...schedule, important: 'false' },
				{ ...schedule, unexpected: true },
				...[
					{},
					1,
					{ start_on: '2026-02-29' },
					{ start_on: '2026-01-01', repeats_yearly: true },
					{ ...dates, repeats_yearly: false },
					{ end_on: 'tomorrow' },
					{ ...dates, extra: 1 },
				].map((date_range) => ({ ...schedule, date_range })),
				...[
					{ week_days: [] },
					{ week_days: [1, 1] },
					{ week_days: [-1] },
					{ week_days: [7] },
					{ week_days: ['1'] },
					{ week_days: [1.5] },
					{ start_time: '24:00' },
					{ end_time: '12:60' },
					{ end_time: '9:00' },
					{ extra: 1 },
				].map((v) => ({ ...schedule, week_schedules: [{ ...window, ...v }] })),
			].map((scheduleJson) => ({ ...json, scheduleJson })),
			...[
				'private-marker',
				'{}',
				[],
				[0],
				[1, 1],
				['1'],
				[null],
				[[1]],
				[1.2],
				[Number.MAX_SAFE_INTEGER + 1],
			].map((playlistItemIds) => ({ ...bulk, playlistItemIds })),
			{ ...bulk, visible: 'false' },
		]) {
			const { result, requests } = await run(parameters, null, { continueOnFail: true });
			assert.equal(requests.length, 0, JSON.stringify(parameters));
			assert.deepEqual(Object.keys(result[0][0].json), ['error']);
			assert.doesNotMatch(result[0][0].json.error, /private-marker/);
		}
		await assert.rejects(run(replace, null), {
			name: 'NodeOperationError',
			message: /Clear Schedule/,
		});
	});
	it('rejects malformed, mismatched and partial responses with safe context', async () => {
		for (const [parameters, data] of [
			[list, {}],
			[list, [null]],
			[list, [{ ...entries[0], device_id: 102 }]],
			[list, [{ ...entries[0], id: 0 }]],
			[get, null],
			[get, { ...empty, important: true }],
			[get, { ...schedule, always_active: true }],
			[get, { ...schedule, date_range: {} }],
			[get, { ...schedule, week_schedules: [{}] }],
			[fields, null],
			[fields, empty],
			[fields, { ...schedule, date_range: null }],
			[fields, { ...schedule, important: false }],
			[fields, { ...schedule, week_schedules: [{ ...window, week_days: [1] }] }],
			[fields, { ...schedule, date_range: { ...dates, start_on: '2026-12-23' } }],
			[clear, schedule],
			[bulk, entries.slice(1)],
			[bulk, entries.slice().reverse()],
			[bulk, entries.map((r) => ({ ...r, visible: true }))],
			[bulk, entries.map((r) => ({ ...r, device_id: 2 }))],
			[bulk, {}],
		]) {
			const httpResponse = { data, secret: 'private-marker' };
			await assert.rejects(run(parameters, data, { httpResponse }), { name: 'NodeApiError' });
			const { result, requests } = await run(parameters, data, {
				httpResponse,
				continueOnFail: true,
			});
			assert.equal(requests.length, 1);
			const item = result[0][0].json;
			assert.deepEqual(Object.keys(item).sort(), ['error', 'operation', 'resource']);
			assert.equal(item.operation, parameters.operation);
			assert.doesNotMatch(JSON.stringify(item), /private-marker/);
		}
	});
	it('resolves credentials per input and skips an invalid schedule without changing pairing', async () => {
		const { context } = createExecuteContext({
			parameters: fields,
			parametersByItem: [fields, replace, { ...fields, playlistItemId: 304 }],
			inputItems: [{ json: {} }, { json: {} }, { json: {} }],
			continueOnFail: true,
		});
		const calls = [];
		context.getCredentials = async (_, i) => ({ apiKey: 'synthetic-' + i });
		context.helpers.httpRequestWithAuthentication = async (_, options, extra) => {
			calls.push([options.url.split('/').at(-2), extra.credentialsDecrypted.data.apiKey]);
			return { data: schedule };
		};
		const [out] = await new Trmnl().execute.call(context);
		assert.deepEqual(calls, [
			['301', 'synthetic-0'],
			['304', 'synthetic-2'],
		]);
		assert.deepEqual(
			out.map((r) => [r.pairedItem.item, !!r.json.error]),
			[
				[0, false],
				[1, true],
				[2, false],
			],
		);
	});
	it('never retries a rejected request or exposes remote error details', async () => {
		for (const parameters of [list, get, fields, clear, bulk]) {
			for (const statusCode of [403, 404, 422, 429, 500]) {
				const { requests, result } = await run(parameters, null, {
					httpError: { statusCode, message: 'private-marker' },
					continueOnFail: true,
				});
				assert.equal(requests.length, 1);
				const error = result[0][0].json;
				assert.equal(error.statusCode, statusCode);
				assert.doesNotMatch(JSON.stringify(error), /private-marker|301|302/);
				if (statusCode === 403)
					assert.match(error.error, [list, get].includes(parameters) ? /read/ : /content/);
			}
		}
	});
});
