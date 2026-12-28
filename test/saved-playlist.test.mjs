import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, executeWith, reloadNode } from './helpers/execute-node.mjs';

const list = { resource: 'savedPlaylist', operation: 'list' };
const switches = { ...list, operation: 'listSwitches', deviceId: '11' };
const save = { ...switches, operation: 'saveFromDevice', playlistName: ' Weekend ' };
const restore = {
	...switches,
	operation: 'restoreToDevice',
	savedPlaylistId: '22',
	confirmRestore: true,
};
const remove = { ...list, operation: 'delete', savedPlaylistId: 22, confirmDeletePlaylist: true };
const unschedule = {
	...switches,
	operation: 'deleteSwitch',
	switchId: '33',
	confirmDeleteSwitch: true,
};
const weekly = {
	...switches,
	operation: 'createSwitch',
	savedPlaylistId: '22',
	atTime: '06:05',
	weekDays: [6, 0],
};
const yearly = {
	...weekly,
	switchFrequency: 'yearly',
	yearlyDate: '2026-12-24',
	yearlyUntilDate: '2027-01-03',
};
const date = '2026-01-01T10:00:00Z';
const copy = { id: 22, name: 'Weekend', item_count: 2, created_at: date, updated_at: date };
const sw = {
	id: 33,
	saved_playlist_id: 22,
	saved_playlist_name: 'Weekend',
	at_time: '06:05',
	week_days: [0, 6],
	last_switched_at: date,
	next_switch_at: null,
};
const annual = { ...sw, week_days: [], yearly_date: '2027-12-24', yearly_until_date: '2028-01-03' };
const ok = (data, statusCode = 200) => ({ statusCode, body: { data } });
const gone = { statusCode: 204, body: '' };
const endpoint = 'https://trmnl.com/api';
const secret = 'synthetic-private-value';

async function attempt(parameters, httpResponse, options = {}) {
	return await executeWith({ parameters, httpResponse, continueOnFail: true, ...options });
}

describe('Saved Playlist', () => {
	it('exposes seven operations without changing the existing defaults', () => {
		const { properties } = new Trmnl().description;
		const op = properties.find(
			(p) => p.name === 'operation' && p.displayOptions.show.resource.includes('savedPlaylist'),
		);
		assert.deepEqual(
			op.options.map((x) => x.value),
			[
				'createSwitch',
				'delete',
				'deleteSwitch',
				'list',
				'listSwitches',
				'restoreToDevice',
				'saveFromDevice',
			],
		);
		assert.equal(op.default, 'list');
		assert.equal(properties.find((p) => p.name === 'resource').default, 'privatePlugin');
		const reload = (parameters) => reloadNode({ typeVersion: 1.3, parameters }).parameters;
		for (const name of ['restoreNotice', 'switchNotice']) {
			assert.match(properties.find((p) => p.name === name).displayName, /playlist item IDs/);
		}
		assert.equal(reload(save).allowOverwrite, false);
		assert.equal(reload({ ...restore, confirmRestore: undefined }).confirmRestore, false);
		assert.equal(reload(restore).confirmRestore, true);
		assert.equal(reload({ ...restore, operation: 'delete' }).confirmRestore, undefined);
		assert.equal(
			reload({ ...weekly, weekDays: '={{ $json.days }}' }).weekDays,
			'={{ $json.days }}',
		);
		assert.equal(reload(yearly).weekDays, undefined);
		assert.equal(reload(yearly).yearlyUntilDate, yearly.yearlyUntilDate);
		assert.equal(reload({ ...yearly, switchFrequency: 'weekly' }).yearlyDate, undefined);
	});
	it('maps all routes to fixed authenticated requests without redirects', async () => {
		for (const [parameters, method, path, body] of [
			[list, 'GET', '/saved_playlists'],
			[switches, 'GET', '/devices/11/saved_playlist_switches'],
			[
				{ ...save, allowOverwrite: true },
				'POST',
				'/devices/11/saved_playlists',
				{ name: 'Weekend' },
			],
			[restore, 'POST', '/devices/11/saved_playlist_restores', { saved_playlist_id: 22 }],
			[remove, 'DELETE', '/saved_playlists/22'],
			[unschedule, 'DELETE', '/devices/11/saved_playlist_switches/33'],
			[
				weekly,
				'POST',
				'/devices/11/saved_playlist_switches',
				{ saved_playlist_id: 22, at_time: '06:05', week_days: [6, 0] },
			],
			[
				yearly,
				'POST',
				'/devices/11/saved_playlist_switches',
				{
					saved_playlist_id: 22,
					at_time: '06:05',
					yearly_date: '2026-12-24',
					yearly_until_date: '2027-01-03',
				},
			],
		]) {
			const { requests } = await attempt(parameters, ok(null));
			assert.deepEqual(requests, [
				{
					authentication: 'trmnlAccountApi',
					options: {
						url: endpoint + path,
						method,
						...(body ? { body } : {}),
						returnFullResponse: true,
						json: true,
						disableFollowRedirect: true,
						ignoreHttpStatusErrors: true,
					},
				},
			]);
		}
	});
	it('returns only documented fields, scopes switches to their device and reports a queue separately', async () => {
		for (const [parameters, res, expected] of [
			[list, ok([]), []],
			[switches, ok([]), []],
			[list, ok([{ ...copy, private: secret }]), [copy]],
			[switches, ok([{ ...sw, private: secret }]), [{ ...sw, device_id: 11 }]],
			[weekly, ok(sw), [{ ...sw, device_id: 11 }]],
			[yearly, ok(annual), [{ ...annual, device_id: 11 }]],
			[{ ...save, allowOverwrite: true }, ok(copy), [copy]],
			[
				restore,
				ok({ queued: true, success: true, private: secret }, 202),
				[{ device_id: 11, saved_playlist_id: 22, queued: true }],
			],
			[remove, gone, [{ id: 22, deleted: true }]],
			[unschedule, { statusCode: 204 }, [{ id: 33, deleted: true, device_id: 11 }]],
		]) {
			const { result } = await executeWith({ parameters, httpResponse: res });
			assert.deepEqual(result, [expected.map((json) => ({ json, pairedItem: { item: 0 } }))]);
		}
	});
	it('checks names with the same per-item credential and pairs each output', async () => {
		const { context } = createExecuteContext({
			parameters: save,
			inputItems: [{ json: {} }, { json: {} }],
			parametersByItem: [save, { ...save, deviceId: 12 }],
		});
		let resolutions = 0;
		context.getCredentials = async (_, i) => ({ apiKey: 'key-' + i + '-' + ++resolutions });
		const calls = [];
		context.helpers.httpRequestWithAuthentication = async (_, opts, { credentialsDecrypted }) => {
			calls.push([opts.method, opts.url.slice(endpoint.length), credentialsDecrypted.data.apiKey]);
			return ok(opts.method === 'GET' ? [] : copy);
		};
		const [items] = await new Trmnl().execute.call(context);
		assert.equal(resolutions, 2);
		assert.deepEqual(calls, [
			['GET', '/saved_playlists', 'key-0-1'],
			['POST', '/devices/11/saved_playlists', 'key-0-1'],
			['GET', '/saved_playlists', 'key-1-2'],
			['POST', '/devices/12/saved_playlists', 'key-1-2'],
		]);
		assert.deepEqual(
			items.map((i) => i.pairedItem),
			[{ item: 0 }, { item: 1 }],
		);
	});
	it('blocks existing names and incomplete preflight responses before saving', async () => {
		for (const response of [
			ok([{ ...copy, name: '  WEEKEND' }]),
			ok([{ ...copy, name: 'Ｗｅｅｋｅｎｄ' }]),
			ok([{}]),
			ok({}),
			{ statusCode: 403 },
		]) {
			const {
				requests,
				result: [[item]],
			} = await attempt({ ...save, allowOverwrite: '={{ true }}' }, response);
			assert.deepEqual(
				requests.map((r) => r.options.method),
				['GET'],
			);
			assert.match(item.json.error, /already|invalid response|denied/);
		}
	});
	for (const [playlistName, returnedName] of [
		['Trip 1', 'Trip ①'],
		['Case', 'ＣＡＳＥ'],
	]) {
		it(`rejects a save confirmation of "${returnedName}" for "${playlistName}"`, async () => {
			for (const allowOverwrite of [false, true]) {
				const { context } = createExecuteContext({
					parameters: { ...save, playlistName, allowOverwrite },
					continueOnFail: true,
				});
				const methods = [];
				context.helpers.httpRequestWithAuthentication = async (_, options) => {
					methods.push(options.method);
					return options.method === 'GET' ? ok([]) : ok({ ...copy, name: returnedName });
				};
				const [[item]] = await new Trmnl().execute.call(context);
				assert.match(item.json.error, /invalid response.*Check Saved Playlist List/);
				assert.equal(item.json.id, undefined);
				assert.deepEqual(methods, allowOverwrite ? ['POST'] : ['GET', 'POST']);
			}
		});
	}
	it('reports a reused ID only for the item whose name check saw that ID', async () => {
		const { context } = createExecuteContext({
			parameters: save,
			inputItems: [{ json: {} }, { json: {} }],
			credentialsByItem: ['first', 'second'].map((apiKey) => ({ trmnlAccountApi: { apiKey } })),
			continueOnFail: true,
		});
		const calls = [];
		context.helpers.httpRequestWithAuthentication = async (
			_,
			options,
			{ credentialsDecrypted },
		) => {
			const key = credentialsDecrypted.data.apiKey;
			calls.push([key, options.method]);
			if (options.method === 'POST') return ok(copy);
			return ok([
				{ ...copy, id: 11, name: 'Other' },
				{ ...copy, id: key === 'first' ? copy.id : 33, name: secret },
			]);
		};
		const [[failure, success]] = await new Trmnl().execute.call(context);
		assert.match(
			failure.json.error,
			/existing saved playlist ID.*overwritten.*Check Saved Playlist List/,
		);
		assert.equal(failure.json.operation, 'saveFromDevice');
		assert.equal(failure.json.resource, 'savedPlaylist');
		assert.equal(failure.json.id, undefined);
		assert.ok(!JSON.stringify(failure).includes(secret));
		assert.deepEqual(failure.pairedItem, { item: 0 });
		assert.deepEqual(success, { json: copy, pairedItem: { item: 1 } });
		assert.deepEqual(calls, [
			['first', 'GET'],
			['first', 'POST'],
			['second', 'GET'],
			['second', 'POST'],
		]);
	});
	it('stops after a failed name check and keeps Retry On Fail off', async () => {
		for (const [statusCode, pattern] of [
			[401, /authentication/],
			[403, /read access.*content access/],
			[429, /rate limit.*Retry after 32 seconds/],
			[503, /HTTP 503/],
			[200, /invalid response/],
			[undefined, /name check failed/],
		]) {
			const {
				requests,
				result: [[item]],
			} = await attempt(
				save,
				{
					statusCode,
					body: { error: secret },
					headers: { 'retry-after': '32' },
				},
				statusCode === undefined ? { httpError: { code: 'ETIMEDOUT', message: secret } } : {},
			);
			assert.deepEqual(
				requests.map((r) => r.options.method),
				['GET'],
			);
			assert.match(item.json.error, pattern);
			assert.match(
				item.json.error,
				/No save request was sent for this item.*Leave Retry On Fail off/,
			);
			assert.doesNotMatch(item.json.error, /configure n8n|Use n8n|may have applied/);
			assert.equal(item.json.retryAfter, statusCode === 429 ? '32' : undefined);
			assert.equal(item.json.statusCode, statusCode === 200 ? undefined : statusCode);
			assert.ok(!JSON.stringify(item).includes(secret));
		}
	});
	it('distinguishes a denied save from a denied name check', async () => {
		const { context } = createExecuteContext({ parameters: save, continueOnFail: true });
		const methods = [];
		context.helpers.httpRequestWithAuthentication = async (_, options) => {
			methods.push(options.method);
			return options.method === 'GET' ? ok([]) : { statusCode: 403, body: { error: secret } };
		};
		const [[item]] = await new Trmnl().execute.call(context);
		assert.deepEqual(methods, ['GET', 'POST']);
		assert.equal(item.json.statusCode, 403);
		assert.match(item.json.error, /content access.*device/);
		assert.doesNotMatch(item.json.error, /No save request|read access/);
		assert.ok(!JSON.stringify(item).includes(secret));
	});
	it('requires separate literal confirmation switches and blocks retries on every write', async () => {
		for (const [p, key] of [
			[restore, 'confirmRestore'],
			[remove, 'confirmDeletePlaylist'],
			[unschedule, 'confirmDeleteSwitch'],
		]) {
			for (const flag of [false, 'true', 1, undefined, '={{ true }}']) {
				const {
					requests,
					result: [[item]],
				} = await attempt({ ...p, [key]: flag }, gone);
				assert.equal(requests.length, 0);
				assert.match(item.json.error, /Confirm/);
			}
		}
		for (const parameters of [save, restore, weekly, remove, unschedule]) {
			const { context, requests } = createExecuteContext({ parameters });
			context.getNode().retryOnFail = true;
			await assert.rejects(new Trmnl().execute.call(context), /Retry On Fail/);
			assert.equal(requests.length, 0);
		}
	});
	it('rejects invalid names, IDs, frequency, time, weekdays and calendar dates locally', async () => {
		for (const p of [
			{ ...list, operation: 'custom' },
			{ ...weekly, deviceId: '../1' },
			{ ...remove, savedPlaylistId: 0 },
			{ ...unschedule, switchId: '1e2' },
			...['', '  ', [], '💡'.repeat(81)].map((playlistName) => ({ ...save, playlistName })),
			...[[], [1, 1], [1, , 4], [-1], [7], ['2'], [1.1], '1,2'].map((weekDays) => ({
				...weekly,
				weekDays,
			})),
			...['9:00', '24:00', '09:60', '00:00:00', 123].map((atTime) => ({ ...weekly, atTime })),
			{ ...weekly, switchFrequency: 'daily' },
			{ ...yearly, yearlyDate: '2026-02-29' },
			{ ...yearly, yearlyUntilDate: '' },
			{ ...yearly, yearlyUntilDate: '2028-12-24' },
		]) {
			const {
				requests,
				result: [[item]],
			} = await attempt(p, ok(sw));
			assert.equal(requests.length, 0);
			assert.ok(item.json.error);
		}
	});
	it('rejects ambiguous writes, wrong targets and malformed lists', async () => {
		for (const [parameters, response] of [
			[list, ok([copy, copy])],
			[list, ok([{ ...copy, item_count: -1 }])],
			[list, ok([{ ...copy, updated_at: 'bad' }])],
			[switches, ok([{ ...sw, device_id: 23 }])],
			[switches, ok([{ ...sw, week_days: [] }])],
			[switches, ok([{ ...sw, at_time: '25:00' }])],
			[switches, ok([{ ...annual, week_days: [1] }])],
			[switches, ok([{ ...annual, yearly_until_date: '2025-02-29' }])],
			[weekly, ok({ ...sw, saved_playlist_id: 23 })],
			[weekly, ok({ ...sw, week_days: [1] })],
			[weekly, ok({ ...sw, at_time: '07:10' })],
			[yearly, ok({ ...annual, yearly_date: '2026-12-25' })],
			[yearly, ok(sw)],
			[{ ...save, allowOverwrite: true }, ok({ ...copy, name: 'different' })],
			[weekly, ok({ ...sw, success: false })],
			[{ ...save, allowOverwrite: true }, ok({ ...copy, error: secret })],
			[restore, ok({ queued: true, device_id: 12 }, 202)],
			[restore, ok({ queued: true, saved_playlist_id: 23 }, 202)],
			[restore, ok({ queued: true })],
			[restore, ok({ queued: false }, 202)],
			[restore, ok({ queued: true, success: false }, 202)],
			[remove, ok({ deleted: true })],
			[unschedule, { statusCode: 204, body: secret }],
		]) {
			const {
				result: [[item]],
			} = await attempt(parameters, response);
			assert.match(item.json.error, /invalid response/);
			assert.equal(item.json.operation, parameters.operation);
			assert.ok(!JSON.stringify(item).includes(secret));
		}
	});
	it('handles failures once and strips sensitive upstream details', async () => {
		for (const [p, statusCode, pattern] of [
			[restore, 401, /authentication/],
			[remove, 403, /permissions/],
			[unschedule, 404, /could not find/],
			[restore, 422, /restore/],
			[weekly, 422, /enabled/],
			[{ ...save, allowOverwrite: true }, 422, /50/],
			[weekly, 429, /List Switches/],
			[restore, 503, /queued/],
			[remove, 307, /Saved Playlist List/],
		]) {
			const {
				requests,
				result: [[item]],
			} = await attempt(p, {
				statusCode,
				body: { error: secret },
				headers: { 'retry-after': '32', location: secret },
			});
			assert.equal(requests.length, 1);
			assert.equal(item.json.statusCode, statusCode);
			assert.match(item.json.error, pattern);
			if (statusCode === 429) assert.equal(item.json.retryAfter, '32');
			assert.ok(!JSON.stringify(item).includes(secret));
		}
	});
	it('never sends a second request after an uncertain restore or exposes expression errors', async () => {
		const {
			requests,
			result: [[item]],
		} = await attempt(restore, undefined, { httpError: { code: 'ETIMEDOUT', message: secret } });
		assert.equal(requests.length, 1);
		assert.match(item.json.error, /queued/);
		const c = createExecuteContext({ parameters: weekly, continueOnFail: true });
		const read = c.context.getNodeParameter;
		c.context.getNodeParameter = (key, ...args) => {
			if (key === 'atTime') throw new Error(secret);
			return read(key, ...args);
		};
		const [[error]] = await new Trmnl().execute.call(c.context);
		assert.match(error.json.error, /Could not evaluate/);
		assert.ok(!JSON.stringify(error).includes(secret));
		assert.equal(c.requests.length, 0);
	});
});
