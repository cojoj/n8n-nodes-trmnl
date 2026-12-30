import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createRequire } from 'node:module';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, reloadNode } from './helpers/execute-node.mjs';

const { NodeApiError, NodeOperationError } = createRequire(import.meta.url)('n8n-workflow');
const target = { resource: 'device', deviceId: '11' };
const refresh = { ...target, operation: 'setRefreshInterval', refreshInterval: 300 };
const alerts = { ...target, operation: 'updateNotifications', notifications: { offline: false } };
const rename = { ...target, operation: 'rename', deviceName: '  Kitchen  ' };
const rotate = { ...target, operation: 'setOrientation', orientation: 0 };
const advance = { ...target, operation: 'setAutoAdvance', autoAdvance: false };
const sleepScreen = { ...target, operation: 'setSleepScreen', sleepScreenEnabled: false };
const firmware = {
	...target,
	operation: 'setFirmwareUpdates',
	firmwareUpdatesEnabled: false,
	confirmFirmwareUpdates: true,
};
const identify = { ...target, operation: 'identify', confirmIdentify: true };
const secret = 'synthetic-private-value';
const management = {
	writable_fields: [
		'name',
		'refresh_interval',
		'orientation',
		'auto_advance',
		'ota_enabled',
		'sleep_screen_enabled',
		'low_battery_notification_enabled',
		'offline_notification_enabled',
	],
	refresh_interval: { minimum: 300, maximum: 86400 },
	orientations: [0, 1],
	actions: { identify: true },
};
const device = {
	id: 11,
	management,
	name: secret,
	orientation: 1,
	auto_advance: true,
	ota_enabled: true,
	firmware_channel: 'production',
	pinned_firmware_version: null,
	sleep_screen_enabled: true,
	sleep_mode_enabled: false,
	sleep_start_time: 1320,
	sleep_end_time: 480,
	refresh_interval: 900,
	low_battery_notification_enabled: false,
	offline_notification_enabled: true,
	friendly_id: secret,
};
const ok = (data, statusCode = 200) => ({ statusCode, body: { data } });
const before = ok(device);
const updated = (settings) => ok({ ...device, ...settings });
const ack = updated({ refresh_interval: 300 });
const queued = ok({ success: true }, 202);
const url = 'https://trmnl.com/api/devices/11';

function setup(parameters, responses = [], options = {}) {
	const { context } = createExecuteContext({
		parameters,
		continueOnFail: true,
		typeVersion: 1.3,
		...options,
	});
	const calls = [];
	context.helpers.httpRequestWithAuthentication = async (auth, request, opts) => {
		calls.push({ auth, request, key: opts.credentialsDecrypted.data.apiKey });
		const result = responses[calls.length - 1];
		if (result instanceof Error) throw result;
		return result;
	};
	const run = async () => (await new Trmnl().execute.call(context))[0];
	const methods = () => calls.map((c) => c.request.method);
	return { context, run, calls, methods };
}

describe('Device management', () => {
	it('rejects unknown device actions without requesting identification', async () => {
		for (const operation of [
			'Identify',
			'setSleepScreen ',
			'__proto__',
			'toString',
			'constructor',
			'setFirmware',
		]) {
			const t = setup({ ...identify, operation }, [before, queued], { continueOnFail: false });
			await assert.rejects(t.run, NodeOperationError);
			assert.deepEqual(t.methods(), []);
		}
	});
	it('checks nonempty firmware pins and keeps verification fields out of writes and receipts', async () => {
		const pin = { pinned_firmware_version: '1.2.3' };
		const saved = updated({ ...pin, ota_enabled: false });
		const t = setup(firmware, [updated(pin), saved, saved], { continueOnFail: false });
		const [result] = await t.run();
		assert.deepEqual(t.calls[1].request.body, { ota_enabled: false });
		assert.deepEqual(result.json.settings, { ota_enabled: false });
	});
	it('retains explicit values and discards unrelated controls after save and reload', () => {
		for (const typeVersion of [1, 1.1, 1.2, 1.3]) {
			for (const parameters of [
				refresh,
				alerts,
				rename,
				rotate,
				advance,
				firmware,
				sleepScreen,
				identify,
				{ ...alerts, notifications: { lowBattery: true } },
				{ ...alerts, notifications: { offline: '={{ $json.enabled }}' } },
			]) {
				const inputs = { sleepModeEnabled: true, ...parameters };
				assert.deepEqual(reloadNode({ typeVersion, parameters: inputs }).parameters, parameters);
			}
		}
		const props = new Trmnl().description.properties;
		const confirm = props.find((p) => p.name === 'confirmIdentify');
		assert.equal(confirm.noDataExpression, true);
		assert.equal(confirm.default, false);
	});
	it('checks the device, writes only requested fields once and reads it back', async () => {
		for (const [parameters, settings] of [
			[refresh, { refresh_interval: 300 }],
			[{ ...refresh, refreshInterval: '86400' }, { refresh_interval: 86400 }],
			[alerts, { offline_notification_enabled: false }],
			[
				{ ...alerts, notifications: { lowBattery: true } },
				{ low_battery_notification_enabled: true },
			],
			[
				{ ...alerts, notifications: { lowBattery: true, offline: false } },
				{ low_battery_notification_enabled: true, offline_notification_enabled: false },
			],
			[rename, { name: 'Kitchen' }],
			[rotate, { orientation: 0 }],
			[advance, { auto_advance: false }],
			[firmware, { ota_enabled: false }],
			[{ ...firmware, firmwareUpdatesEnabled: true }, { ota_enabled: true }],
			[{ ...advance, autoAdvance: true }, { auto_advance: true }],
			[sleepScreen, { sleep_screen_enabled: false }],
			[{ ...sleepScreen, sleepScreenEnabled: true }, { sleep_screen_enabled: true }],
			[{ ...rotate, orientation: '1' }, { orientation: 1 }],
		]) {
			const { run, calls, methods, context } = setup(
				parameters,
				[before, updated(settings), updated(settings)],
				{ continueOnFail: false },
			);
			let resolutions = 0;
			context.getCredentials = async () => ({ apiKey: 'key' + ++resolutions });
			assert.deepEqual(await run(), [
				{
					json: { operation: parameters.operation, deviceId: 11, success: true, settings },
					pairedItem: { item: 0 },
				},
			]);
			assert.equal(resolutions, 1);
			assert.deepEqual(methods(), ['GET', 'PATCH', 'GET']);
			assert.deepEqual(
				calls.map((c) => c.request.body),
				[undefined, settings, undefined],
			);
			for (const { auth, key, request } of calls) {
				assert.equal(auth, 'trmnlAccountApi');
				assert.equal(key, 'key1');
				assert.equal(request.url, url);
				assert.ok(
					request.disableFollowRedirect &&
						request.ignoreHttpStatusErrors &&
						request.returnFullResponse,
				);
			}
		}
	});
	it('reports only a queued identification on an explicit HTTP 202 success', async () => {
		const { run, calls, methods } = setup(identify, [before, queued]);
		assert.deepEqual(await run(), [
			{ json: { deviceId: 11, operation: 'identify', queued: true }, pairedItem: { item: 0 } },
		]);
		assert.deepEqual(methods(), ['GET', 'POST']);
		assert.equal(calls[1].request.url, url + '/identification');
		assert.equal(calls[1].request.body, undefined);
		assert.ok(calls[1].request.disableFollowRedirect && calls[1].request.ignoreHttpStatusErrors);
		for (const response of [
			ok({ success: true }),
			ok({ success: false }, 202),
			ok({}, 202),
			{ statusCode: 202, body: { error: secret, data: { success: true } } },
			new Error(secret),
		]) {
			const bad = setup(identify, [before, response]);
			const [out] = await bad.run();
			assert.match(out.json.error, /may already be queued/);
			assert.ok(!JSON.stringify(out).includes(secret));
			assert.deepEqual(bad.methods(), ['GET', 'POST']);
		}
	});
	it('stops invalid inputs, expressions and missing literal confirmation before HTTP', async () => {
		for (const parameters of [
			{ ...refresh, deviceId: '11.1' },
			...[299, 86401, 300.5, '1e3', '', null, false, []].map((refreshInterval) => ({
				...refresh,
				refreshInterval,
			})),
			...[
				{},
				[],
				null,
				{ offline: 'false' },
				{ lowBattery: 1 },
				{ email: true },
				{ offline: false, unknown: true },
			].map((notifications) => ({ ...alerts, notifications })),
			...[null, 1, '  '].map((deviceName) => ({ ...rename, deviceName })),
			...[2, '', null, false, 0.5].map((orientation) => ({ ...rotate, orientation })),
			...[undefined, null, 'false', 'true', 0, 1, {}, []].flatMap((value) => [
				{ ...advance, autoAdvance: value },
				{ ...sleepScreen, sleepScreenEnabled: value },
			]),
			...[undefined, false, 'true', '={{true}}'].map((confirmIdentify) => ({
				...identify,
				confirmIdentify,
			})),
		]) {
			const { run, calls } = setup(parameters, [], { continueOnFail: false });
			await assert.rejects(run, NodeOperationError);
			assert.equal(calls.length, 0);
		}
		const { run, calls, context } = setup(rename);
		const get = context.getNodeParameter;
		context.getNodeParameter = (key, ...args) => {
			if (key === 'deviceName') throw new Error(secret);
			return get(key, ...args);
		};
		assert.match((await run())[0].json.error, /Could not evaluate the deviceName/);
		assert.equal(calls.length, 0);
	});
	it('requires the current screen state before a write and checks the requested value twice', async () => {
		for (const [parameters, key] of [
			[advance, 'auto_advance'],
			[sleepScreen, 'sleep_screen_enabled'],
		]) {
			const changed = updated({ [key]: false });
			for (const [replies, count] of [
				[[updated({ [key]: null })], 1],
				[[before, before], 2],
				[[before, changed, before], 3],
			]) {
				const t = setup(parameters, replies, { continueOnFail: false });
				await assert.rejects(t.run, NodeApiError);
				assert.equal(t.calls.length, count);
			}
		}
	});
	it('refuses incomplete sleep schedules and detects unrelated schedule changes', async () => {
		for (const invalid of [-1, 1440, 0.1, '480']) {
			const t = setup(sleepScreen, [updated({ sleep_start_time: invalid })], {
				continueOnFail: false,
			});
			await assert.rejects(t.run, /No device write/);
			assert.deepEqual(t.methods(), ['GET']);
		}
		for (const key of ['sleep_mode_enabled', 'sleep_start_time', 'sleep_end_time']) {
			const t = setup(sleepScreen, [updated({ [key]: undefined })], { continueOnFail: false });
			await assert.rejects(t.run, /No device write/);
			assert.deepEqual(t.methods(), ['GET']);
			const saved = { sleep_screen_enabled: false };
			const after = setup(
				sleepScreen,
				[
					before,
					updated(saved),
					updated({ ...saved, [key]: key === 'sleep_mode_enabled' ? true : 0 }),
				],
				{ continueOnFail: false },
			);
			await assert.rejects(after.run, /did not confirm/);
			assert.deepEqual(after.methods(), ['GET', 'PATCH', 'GET']);
		}
	});
	it('requires fixed firmware consent and never takes it from an expression or another operation', async () => {
		const saved = reloadNode({
			typeVersion: 1.3,
			parameters: { ...target, operation: firmware.operation, confirmIdentify: true },
		}).parameters;
		assert.equal(saved.confirmFirmwareUpdates, false);
		assert.equal(saved.firmwareUpdatesEnabled, true);
		const props = new Trmnl().description.properties;
		for (const key of ['confirmFirmwareUpdates', 'firmwareUpdatesEnabled']) {
			assert.ok(props.find((p) => p.name === key).noDataExpression);
			for (const value of [undefined, null, 'true', '={{ true }}', 0, 1, {}]) {
				const t = setup({ ...firmware, [key]: value }, [], {
					parametersByItem: [firmware],
					continueOnFail: false,
				});
				await assert.rejects(t.run, /fixed firmware/);
				assert.equal(t.calls.length, 0);
			}
		}
		const t = setup(saved, [], { continueOnFail: false });
		await assert.rejects(t.run, /fixed firmware/);
		assert.equal(t.calls.length, 0);
	});
	it('rejects incomplete firmware state before sending a write', async () => {
		for (const change of [
			{ ota_enabled: 'false' },
			{ firmware_channel: '' },
			{ firmware_channel: undefined },
			{ pinned_firmware_version: undefined },
			{ pinned_firmware_version: 1 },
		]) {
			const t = setup(firmware, [updated(change)], { continueOnFail: false });
			await assert.rejects(t.run, /No device write/);
			assert.deepEqual(t.methods(), ['GET']);
		}
	});
	it('requires the selected update flag and preserves the original channel and pin', async () => {
		const prior = updated({ pinned_firmware_version: '1.2.3' });
		const changed = { ota_enabled: false, pinned_firmware_version: '1.2.3' };
		for (const change of [
			{ ota_enabled: true },
			{ firmware_channel: 'development' },
			{ pinned_firmware_version: null },
		]) {
			const t = setup(firmware, [prior, updated(changed), updated({ ...changed, ...change })], {
				continueOnFail: false,
			});
			await assert.rejects(t.run, /did not confirm/);
			assert.deepEqual(t.methods(), ['GET', 'PATCH', 'GET']);
			assert.deepEqual(t.calls[1].request.body, { ota_enabled: false });
		}
		const t = setup(firmware, [prior, prior], { continueOnFail: false });
		await assert.rejects(t.run, NodeApiError);
		assert.deepEqual(t.methods(), ['GET', 'PATCH']);
	});
	it('disables automatic retries for device management', async () => {
		for (const p of [refresh, alerts, rename, rotate, advance, firmware, sleepScreen, identify]) {
			const { run, calls, context } = setup(p);
			context.getNode().retryOnFail = true;
			assert.match((await run())[0].json.error, /Retry On Fail/);
			assert.equal(calls.length, 0);
		}
	});
	it('distinguishes unsupported settings from malformed device capabilities', async () => {
		for (const [p, changes] of [
			[rename, { writable_fields: [] }],
			[advance, { writable_fields: ['sleep_screen_enabled'] }],
			[firmware, { writable_fields: ['firmware_channel'] }],
			[sleepScreen, { writable_fields: ['sleep_mode_enabled', 'auto_advance'] }],
			[alerts, { writable_fields: ['low_battery_notification_enabled'] }],
			[refresh, { refresh_interval: { minimum: 600, maximum: 900 } }],
			[rotate, { writable_fields: ['name'], orientations: null }],
			[rotate, { orientations: [1] }],
			[identify, { actions: { identify: false } }],
		]) {
			const replies = [updated({ management: { ...management, ...changes } })];
			const { run, methods } = setup(p, replies, { continueOnFail: false });
			await assert.rejects(run, NodeOperationError);
			assert.deepEqual(methods(), ['GET']);
			assert.match((await setup(p, replies).run())[0].json.error, /does not advertise/);
		}
	});
	it('reports malformed capability data as a sanitized API error before any write', async () => {
		const invalid = [undefined, null, [], 'invalid', {}, { error: secret }];
		for (const [p, capabilities] of [
			...[refresh, alerts, rename, rotate, advance, firmware, sleepScreen, identify].flatMap((p) =>
				invalid.map((value) => [p, value]),
			),
			[rename, { ...management, writable_fields: ['name', null] }],
			[alerts, { ...management, writable_fields: 'offline_notification_enabled' }],
			[refresh, { ...management, refresh_interval: null }],
			[refresh, { ...management, refresh_interval: { minimum: 300, maximum: '900' } }],
			[refresh, { ...management, refresh_interval: { minimum: 900, maximum: 300 } }],
			[rotate, { ...management, orientations: null }],
			[rotate, { ...management, orientations: [0, '1'] }],
			[identify, { ...management, actions: null }],
			[identify, { ...management, actions: { identify: 'true' } }],
			[identify, { ...management, actions: { identify: true, error: secret } }],
		]) {
			const replies = [updated({ management: capabilities })];
			const strict = setup(p, replies, { continueOnFail: false });
			await assert.rejects(strict.run, NodeApiError);
			assert.deepEqual(strict.methods(), ['GET']);
			const { run, methods } = setup(p, replies);
			const [out] = await run();
			assert.match(out.json.error, /invalid response.*capabilities.*No device write/i);
			assert.equal(out.json.operation, p.operation);
			assert.equal(out.json.resource, 'device');
			assert.ok(!JSON.stringify(out).includes(secret));
			assert.deepEqual(methods(), ['GET']);
		}
	});
	it('reports definite write rejections without suggesting a change or queued screen', async () => {
		for (const p of [refresh, alerts, rename, rotate, advance, firmware, sleepScreen, identify]) {
			for (const statusCode of [400, 401, 403, 404, 409, 422, 429]) {
				const rejection = { statusCode, headers: { 'retry-after': '32' }, body: { error: secret } };
				const { run, methods } = setup(p, [before, rejection]);
				const [out] = await run();
				assert.equal(out.json.statusCode, statusCode);
				assert.match(
					out.json.error,
					p === identify ? /rejected the identification request/ : /rejected the device update/,
				);
				assert.doesNotMatch(out.json.error, /may have been applied|may already be queued/);
				assert.match(out.json.error, /Leave Retry On Fail off/);
				assert.ok(!JSON.stringify(out).includes(secret));
				if (statusCode === 429) assert.match(out.json.error, /32 seconds/);
				assert.deepEqual(methods(), ['GET', p === identify ? 'POST' : 'PATCH']);
			}
		}
	});
	it('keeps uncertainty for transport failures, bad acknowledgments and verification errors', async () => {
		for (const p of [identify, refresh]) {
			for (const response of [
				new Error(secret),
				{ statusCode: 408 },
				{ statusCode: 503 },
				ok({}),
			]) {
				const { run, methods } = setup(p, [before, response]);
				const [out] = await run();
				assert.match(
					out.json.error,
					p === identify ? /may already be queued/ : /may have been applied/,
				);
				assert.doesNotMatch(out.json.error, /rejected/);
				assert.deepEqual(methods(), ['GET', p === identify ? 'POST' : 'PATCH']);
			}
		}
		for (const statusCode of [401, 403, 404, 422, 429]) {
			const { run, methods } = setup(refresh, [before, ack, { statusCode }]);
			const [out] = await run();
			assert.match(out.json.error, /verifying.*may have been applied/);
			assert.doesNotMatch(out.json.error, /rejected/);
			assert.deepEqual(methods(), ['GET', 'PATCH', 'GET']);
		}
	});
	it('requires the unselected notification state before a partial update', async () => {
		for (const [parameters, key] of [
			[alerts, 'low_battery_notification_enabled'],
			[{ ...alerts, notifications: { lowBattery: true } }, 'offline_notification_enabled'],
		]) {
			for (const value of [undefined, null, 'false', 0]) {
				const { run, methods } = setup(parameters, [updated({ [key]: value })]);
				assert.match((await run())[0].json.error, /No device write/);
				assert.deepEqual(methods(), ['GET']);
			}
		}
	});
	it('rejects wrong devices, unconfirmed writes and mismatched readbacks', async () => {
		for (const [p, responses, pattern] of [
			[refresh, [updated({ id: 12 })], /No device write/],
			[refresh, [before, before], /invalid response.*Device Get/],
			[refresh, [before, updated({ id: 12, refresh_interval: 300 })], /invalid response/],
			[refresh, [before, ack, before], /did not confirm/],
			[
				alerts,
				[
					before,
					updated({ offline_notification_enabled: false }),
					updated({ offline_notification_enabled: false, low_battery_notification_enabled: true }),
				],
				/did not confirm/,
			],
			[
				rename,
				[before, updated({ name: 'Kitchen' }), updated({ id: 12, name: 'Kitchen' })],
				/invalid response.*Device Get/,
			],
			[identify, [{ statusCode: 403 }], /read access.*No device write/],
			[refresh, [before, { statusCode: 403 }], /devices access/],
			[refresh, [before, { statusCode: 401 }], /Account API credential/],
			[refresh, [before, { statusCode: 307, headers: { location: secret } }], /307/],
			[refresh, [before, ack, { statusCode: 404 }], /device ID.*Device Get/],
			[
				refresh,
				[before, ack, { statusCode: 429, headers: { 'retry-after': '32' } }],
				/32 seconds.*Device Get/,
			],
			[refresh, [before, ack, new Error(secret)], /may have been applied/],
			[refresh, [before, { statusCode: 422, body: { error: secret } }], /422/],
		]) {
			const { run, calls } = setup(p, responses);
			const [out] = await run();
			assert.match(out.json.error, pattern);
			assert.ok(!JSON.stringify(out).includes(secret));
			assert.equal(calls.length, responses.length);
			assert.ok(calls.filter((c) => c.request.method !== 'GET').length <= 1);
		}
		await assert.rejects(
			setup(refresh, [before, ack, before], { continueOnFail: false }).run,
			NodeApiError,
		);
	});
	it('pairs failed and successful items with independently resolved credentials', async () => {
		const { run, calls } = setup(refresh, [before, { statusCode: 403 }, before, ack, ack], {
			inputItems: [{ json: {} }, { json: {} }],
			credentialsByItem: ['first', 'second'].map((apiKey) => ({ trmnlAccountApi: { apiKey } })),
		});
		const out = await run();
		assert.deepEqual(
			out.map((item) => item.pairedItem.item),
			[0, 1],
		);
		assert.equal(out[0].json.statusCode, 403);
		assert.equal(out[1].json.success, true);
		assert.deepEqual(
			calls.map((c) => c.key),
			['first', 'first', 'second', 'second', 'second'],
		);
	});
});
