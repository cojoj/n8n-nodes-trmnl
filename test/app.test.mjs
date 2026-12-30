import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, reloadNode } from './helpers/execute-node.mjs';

const { NodeHelpers, NodeApiError, NodeOperationError } = createRequire(import.meta.url)(
	'n8n-workflow',
);
const list = { resource: 'app', operation: 'list' };
const installed = { resource: 'app', operation: 'listInstallations' };
const app = { app_key: 'demo', name: 'Demo', tagline: 'Example', installed: false };
const active = {
	app_key: 'demo',
	name: 'Demo',
	id: 'aa000000-1100-4000-8000-000000000001',
	summary: null,
	created_at: '2026-02-01T10:00:00Z',
};
const ok = (data) => ({ statusCode: 200, body: { data } });
function setup(parameters, responses = [], options = {}) {
	const { context } = createExecuteContext({ parameters, typeVersion: 1.3, ...options });
	const calls = [];
	context.helpers.httpRequestWithAuthentication = async (auth, req, opts) => {
		calls.push({ auth, req, key: opts.credentialsDecrypted.data.apiKey });
		return responses[calls.length - 1];
	};
	return { context, calls, run: async () => (await new Trmnl().execute.call(context))[0] };
}
describe('App', () => {
	it('requires the account key and clears stale controls when reloaded', () => {
		const description = new Trmnl().description;
		for (const typeVersion of [1, 1.1, 1.2, 1.3])
			for (const p of [list, installed]) {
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
	it('reads fixed authenticated paths without redirects or fallback requests', async () => {
		for (const [p, path] of [
			[list, ''],
			[installed, '/installations'],
		]) {
			const t = setup(p, [ok([])]);
			await t.run();
			assert.equal(t.calls.length, 1);
			const [{ auth, req }] = t.calls;
			assert.equal(auth, 'trmnlAccountApi');
			assert.equal(req.method, 'GET');
			assert.equal(req.url, 'https://trmnl.com/api/apps' + path);
			assert.equal(req.disableFollowRedirect, true);
			assert.equal(req.ignoreHttpStatusErrors, true);
		}
		const t = setup({ ...list, operation: 'install' });
		await assert.rejects(t.run, NodeOperationError);
		assert.equal(t.calls.length, 0);
	});
	it('returns only documented fields, including nullable summaries, and permits empty lists', async () => {
		for (const [p, row] of [
			[list, app],
			[list, { ...app, installed: true }],
			[installed, active],
			[installed, { ...active, summary: 'One device' }],
		]) {
			assert.deepEqual(await setup(p, [ok([{ ...row, raw: 'ignored' }])]).run(), [
				{ json: row, pairedItem: { item: 0 } },
			]);
			assert.deepEqual(await setup(p, [ok([])]).run(), []);
		}
	});
	it('rejects invalid IDs, dates, duplicates, mixed responses and error envelopes', async () => {
		for (const [p, data] of [
			[list, null],
			[list, {}],
			[list, [app, null]],
			[list, [app, app]],
			[list, [active]],
			[list, [{ ...app, installed: 0 }]],
			[list, [{ ...app, app_key: ' ' }]],
			[installed, [app]],
			[installed, [active, { ...active, id: active.id.toUpperCase() }]],
			[installed, [{ ...active, created_at: '2026-02-30T00:00:00Z' }]],
			[installed, [{ ...active, id: '../item' }]],
			[installed, [{ ...active, summary: 42 }]],
		]) {
			await assert.rejects(setup(p, [ok(data)]).run, NodeApiError);
		}
		await assert.rejects(
			setup(list, [{ statusCode: 200, body: { error: 'private', data: [app] } }]).run,
			NodeApiError,
		);
	});
	it('resolves credentials per input and preserves pairing after an error', async () => {
		const batch = [list, installed];
		const t = setup(
			list,
			[
				{ statusCode: 429, headers: { 'retry-after': '7' }, body: { error: 'private' } },
				ok([active]),
			],
			{
				continueOnFail: true,
				inputItems: batch.map(() => ({ json: {} })),
				parametersByItem: batch,
				credentialsByItem: ['first', 'second'].map((apiKey) => ({ trmnlAccountApi: { apiKey } })),
			},
		);
		const result = await t.run();
		assert.deepEqual(
			t.calls.map((c) => c.key),
			['first', 'second'],
		);
		assert.deepEqual(
			result.map((r) => r.pairedItem.item),
			[0, 1],
		);
		assert.equal(result[0].json.retryAfter, '7');
		assert.ok(!JSON.stringify(result).includes('private'));
		assert.deepEqual(result[1].json, active);
	});
});

describe('App installation changes', () => {
	const install = { resource: 'app', operation: 'install', appKey: 'demo' };
	const uninstall = {
		resource: 'app',
		operation: 'uninstall',
		appInstallationId: active.id,
		confirmUninstallApp: true,
	};
	const removed = { statusCode: 204, body: '' };

	it('keeps confirmations fixed and only saves the selected operation fields', () => {
		const { properties } = new Trmnl().description;
		assert.equal(properties.find((p) => p.name === 'confirmUninstallApp').noDataExpression, true);
		for (const typeVersion of [1, 1.1, 1.2, 1.3]) {
			for (const p of [list, installed, install, uninstall]) {
				assert.deepEqual(
					reloadNode({ typeVersion, parameters: { ...install, ...uninstall, ...p } }).parameters,
					p === uninstall ? { ...p, uninstallAppNotice: '' } : p,
				);
			}
			const fresh = reloadNode({
				typeVersion,
				parameters: { ...uninstall, confirmUninstallApp: undefined },
			});
			assert.equal(fresh.parameters.confirmUninstallApp, false);
		}
	});

	it('warns about subscription cancellation only for Uninstall before confirmation', () => {
		const description = new Trmnl().description;
		const properties = description.properties;
		const warning = properties.find((p) => p.name === 'uninstallAppNotice');
		assert.equal(warning.type, 'notice');
		assert.match(warning.displayName, /cancel its subscription/);
		assert.ok(
			properties.indexOf(warning) < properties.findIndex((p) => p.name === 'confirmUninstallApp'),
		);
		for (const typeVersion of [1, 1.1, 1.2, 1.3])
			for (const parameters of [list, installed, install, uninstall]) {
				const n = reloadNode({ parameters, typeVersion });
				assert.equal(
					NodeHelpers.displayParameter(n.parameters, warning, n, description),
					parameters === uninstall,
				);
			}
	});

	it('keeps 502 billing guidance specific to Uninstall and never retries the delete', async () => {
		const failure = { statusCode: 502, body: { error: 'private processor details' } };
		for (const p of [install, uninstall]) {
			const t = setup(p, [failure], { continueOnFail: true });
			const [row] = await t.run();
			assert.equal(row.json.statusCode, 502);
			assert.equal(row.json.error.includes('billing'), p === uninstall);
			assert.equal(row.json.error.includes('private'), false);
			assert.match(row.json.error, /List Installations/);
			assert.equal(t.calls.length, 1);
		}
	});

	it('accepts a matching existing installation without claiming it was created', async () => {
		const t = setup({ ...install, appKey: ' demo ' }, [ok({ ...active, private: true })]);
		assert.deepEqual(await t.run(), [{ json: active, pairedItem: { item: 0 } }]);
		assert.equal(t.calls.length, 1);
		const [{ auth, req }] = t.calls;
		assert.equal(auth, 'trmnlAccountApi');
		assert.equal(req.method, 'POST');
		assert.equal(req.url, 'https://trmnl.com/api/apps/installations');
		assert.deepEqual(req.body, { app_key: 'demo' });
		assert.equal(req.disableFollowRedirect, true);
		assert.equal(req.ignoreHttpStatusErrors, true);
	});

	it('removes just the confirmed UUID and requires an empty 204', async () => {
		const t = setup({ ...uninstall, appInstallationId: active.id.toUpperCase() }, [removed]);
		assert.deepEqual(await t.run(), [
			{ json: { success: true, operation: 'uninstall', id: active.id }, pairedItem: { item: 0 } },
		]);
		assert.equal(t.calls.length, 1);
		const [{ auth, req }] = t.calls;
		assert.equal(auth, 'trmnlAccountApi');
		assert.equal(req.method, 'DELETE');
		assert.equal(req.url, 'https://trmnl.com/api/apps/installations/' + active.id);
		assert.equal(req.body, undefined);
		assert.equal(req.ignoreHttpStatusErrors, true);
		assert.equal(req.disableFollowRedirect, true);
	});

	it('stops before sending on unsafe input, dynamic confirmations, retries or expression failures', async () => {
		for (const p of [
			...[false, 'true', 1, '={{true}}', undefined].map((confirmUninstallApp) => ({
				...uninstall,
				confirmUninstallApp,
			})),
			...['', null, 2, {}, '../app', active.id + '/extra', 'fleet'].map((appInstallationId) => ({
				...uninstall,
				appInstallationId,
			})),
			...['', null, 2, {}, 'bad key', '/demo'].map((appKey) => ({ ...install, appKey })),
		]) {
			const t = setup(p);
			await assert.rejects(t.run, NodeOperationError);
			assert.deepEqual(t.calls, []);
		}
		for (const p of [install, uninstall]) {
			const t = setup(p);
			t.context.getNode().retryOnFail = true;
			await assert.rejects(t.run, /Retry On Fail/);
			t.context.getNode().retryOnFail = false;
			const read = t.context.getNodeParameter;
			t.context.getNodeParameter = (name, ...args) => {
				if (['appKey', 'appInstallationId'].includes(name)) throw new Error('private');
				return read(name, ...args);
			};
			await assert.rejects(
				t.run,
				(error) => error instanceof NodeOperationError && !error.message.includes('private'),
			);
			assert.deepEqual(t.calls, []);
		}
	});

	it('rejects mismatched acknowledgments and never replays ambiguous writes', async () => {
		for (const [p, response] of [
			[install, ok({ ...active, app_key: 'other' })],
			[install, ok([active])],
			[install, ok({ ...active, id: 'other' })],
			[install, { statusCode: 200, body: { data: active, success: false } }],
			[install, removed],
			[uninstall, ok({})],
			[uninstall, { ...removed, body: { error: 'private' } }],
		]) {
			const t = setup(p, [response]);
			await assert.rejects(
				t.run,
				(error) => error instanceof NodeApiError && error.message.includes('List Installations'),
			);
			assert.equal(t.calls.length, 1);
		}
	});

	it('preserves per-item authentication, pairing and safe guidance for both writes', async () => {
		for (const p of [install, uninstall]) {
			const t = setup(
				p,
				[
					{ statusCode: 429, headers: { 'retry-after': '7' }, body: { error: 'private' } },
					{ statusCode: 403, body: { error: 'private' } },
					p === install ? ok(active) : removed,
				],
				{
					continueOnFail: true,
					inputItems: [1, 2, 3].map(() => ({ json: {} })),
					credentialsByItem: ['first', 'second', 'third'].map((apiKey) => ({
						trmnlAccountApi: { apiKey },
					})),
				},
			);
			const rows = await t.run();
			assert.deepEqual(
				t.calls.map((c) => c.key),
				['first', 'second', 'third'],
			);
			assert.deepEqual(
				rows.map((r) => r.pairedItem.item),
				[0, 1, 2],
			);
			assert.equal(rows[0].json.retryAfter, '7');
			assert.match(rows[0].json.error, /Leave Retry On Fail off/);
			assert.match(rows[1].json.error, p === install ? /apps access/ : /delete access/);
			assert.equal(rows[2].json.id, active.id);
			assert.equal(JSON.stringify(rows).includes('private'), false);
		}
	});
});

describe('Fleet reads', () => {
	const get = { resource: 'app', operation: 'getFleet', appInstallationId: active.id };
	const devices = { ...get, operation: 'listFleetDevices' };
	const master = {
		device_id: 1,
		name: 'Lobby',
		role: 'master',
		check_in_state: 'on_time',
		expected_check_in_at: '2026-03-01T04:30:00Z',
		last_pushed_at: null,
		in_sync: true,
	};
	const mirror = {
		...master,
		device_id: 2,
		name: null,
		role: 'mirror',
		check_in_state: null,
		expected_check_in_at: null,
		in_sync: false,
	};
	const alerts = { enabled: true, threshold_minutes: 60 };
	const fleet = {
		id: active.id,
		name: 'Fleet',
		master,
		mirror_count: 1,
		needs_push_count: 1,
		overdue_count: 0,
		last_pushed_at: null,
		inherited_settings: ['refresh_interval', 'orientation', 'sleep', 'palette'],
		alerts,
	};
	const address = 'example@example.invalid';
	const raw = {
		...fleet,
		other: 'private',
		alerts: { ...alerts, email: address, extra: 'private' },
		master: { ...master, extra: 'private' },
	};

	it('keeps the installation ID across reads and drops unrelated controls', () => {
		const { properties } = new Trmnl().description;
		assert.equal(properties.find((p) => p.name === 'includeFleetEmail').noDataExpression, true);
		for (const typeVersion of [1, 1.1, 1.2, 1.3])
			for (const p of [get, devices]) {
				const n = reloadNode({
					typeVersion,
					parameters: { ...p, confirmUninstallApp: true, appKey: 'demo', includeFleetEmail: true },
				});
				assert.deepEqual(n.parameters, p === get ? { ...get, includeFleetEmail: true } : devices);
				assert.deepEqual(
					reloadNode({ typeVersion, parameters: p }).parameters,
					p === get ? { ...get, includeFleetEmail: false } : devices,
				);
			}
	});

	it('uses fixed GETs with validated installation IDs and no fallback paths', async () => {
		for (const [p, data, path] of [
			[get, raw, ''],
			[devices, [], '/devices'],
		]) {
			const t = setup({ ...p, appInstallationId: active.id.toUpperCase() }, [ok(data)]);
			await t.run();
			assert.equal(t.calls.length, 1);
			const [{ auth, req }] = t.calls;
			assert.equal(auth, 'trmnlAccountApi');
			assert.equal(req.method, 'GET');
			assert.equal(req.url, 'https://trmnl.com/api/apps/fleet/' + active.id + path);
			assert.equal(req.ignoreHttpStatusErrors, true);
			assert.equal(req.disableFollowRedirect, true);
			for (const appInstallationId of ['', null, 1, [active.id], active.id + '/devices', 'fleet']) {
				const bad = setup({ ...p, appInstallationId });
				await assert.rejects(bad.run, NodeOperationError);
				assert.deepEqual(bad.calls, []);
			}
		}
	});

	it('filters nested metadata and requires a fixed opt-in for alert email', async () => {
		for (const flag of [false, undefined, 'true', '={{true}}', true]) {
			const [r] = await setup({ ...get, includeFleetEmail: flag }, [ok(raw)]).run();
			assert.deepEqual(
				r.json,
				flag === true ? { ...fleet, alerts: { ...alerts, email: address } } : fleet,
			);
		}
		const empty = {
			...fleet,
			master: null,
			mirror_count: 0,
			needs_push_count: 0,
			inherited_settings: [],
			alerts: { ...alerts, email: null },
		};
		const [row] = await setup({ ...get, includeFleetEmail: true }, [ok(empty)]).run();
		assert.deepEqual(row.json, empty);
	});

	it('preserves member order and nullable reset fields without returning extra data', async () => {
		assert.deepEqual(await setup(devices, [ok([])]).run(), []);
		const out = await setup(devices, [ok([raw.master, { ...mirror, extra: 'private' }])]).run();
		assert.deepEqual(
			out,
			[master, mirror].map((json) => ({ json, pairedItem: { item: 0 } })),
		);
		for (const check_in_state of ['asleep', 'overdue', 'never_seen']) {
			const [r] = await setup(devices, [ok([{ ...mirror, check_in_state }])]).run();
			assert.equal(r.json.check_in_state, check_in_state);
		}
	});

	it('rejects invalid counts, mismatched IDs, timestamps and mixed error envelopes', async () => {
		for (const patch of [
			{ id: 'bb000000-1100-4000-8000-000000000001' },
			{ master: mirror },
			{ master: null, mirror_count: -1 },
			{ needs_push_count: 2 },
			{ last_pushed_at: '2026-02-29T00:00:00Z' },
			{ overdue_count: 0.1 },
			{ alerts: { ...raw.alerts, email: [] } },
			{ alerts: { ...raw.alerts, enabled: 'yes' } },
			{ alerts: { ...raw.alerts, error: 'private' } },
			{ inherited_settings: ['private'] },
			{ success: false },
		]) {
			await assert.rejects(setup(get, [ok({ ...raw, ...patch })]).run, NodeApiError);
		}
		for (const rows of [
			[master, master],
			[mirror, master],
			[master, null],
			[mirror, mirror],
			null,
			...[
				{ device_id: 0 },
				{ role: 'user' },
				{ check_in_state: 'bad' },
				{ last_pushed_at: 'bad' },
				{ in_sync: 1 },
				{ expected_check_in_at: 'bad' },
				{ error: 'private' },
			].map((patch) => [master, { ...mirror, ...patch }]),
		]) {
			await assert.rejects(setup(devices, [ok(rows)]).run, NodeApiError);
		}
	});

	it('keeps failed responses private and resolves a different key for each item', async () => {
		for (const p of [get, devices]) {
			const t = setup(
				p,
				[
					{ statusCode: 429, headers: { 'retry-after': '9' }, body: { error: address } },
					ok(p === get ? raw : [master, mirror]),
				],
				{
					continueOnFail: true,
					inputItems: [{ json: {} }, { json: {} }],
					credentialsByItem: ['first', 'second'].map((apiKey) => ({ trmnlAccountApi: { apiKey } })),
				},
			);
			const out = await t.run();
			assert.deepEqual(
				t.calls.map((c) => c.key),
				['first', 'second'],
			);
			assert.deepEqual(
				out.map((r) => r.pairedItem.item),
				p === get ? [0, 1] : [0, 1, 1],
			);
			assert.equal(out[0].json.retryAfter, '9');
			assert.equal(JSON.stringify(out).includes(address), false);
		}
	});
});

describe('Fleet settings and alert changes', () => {
	const settings = {
		resource: 'app',
		operation: 'updateFleetSettings',
		appInstallationId: active.id,
		fleetPlaylistOnly: false,
		fleetInheritedSettings: ['sleep', 'palette'],
	};
	const alerts = {
		resource: 'app',
		operation: 'updateFleetAlerts',
		appInstallationId: active.id,
		fleetAlertRecipient: 'keep',
		fleetAlertChanges: { enabled: false },
	};
	const email = 'synthetic@example.invalid';
	const response = {
		id: active.id,
		name: 'Fleet',
		master: null,
		mirror_count: 0,
		needs_push_count: 0,
		overdue_count: 0,
		inherited_settings: ['palette', 'sleep'],
		last_pushed_at: null,
		alerts: { enabled: false, threshold_minutes: 60, email },
	};
	it('saves only active controls and requires fixed switches for clearing and routing', () => {
		for (const key of ['fleetPlaylistOnly', 'fleetAlertRecipient']) {
			assert.equal(
				new Trmnl().description.properties.find((p) => p.name === key).noDataExpression,
				true,
			);
		}
		for (const typeVersion of [1, 1.1, 1.2, 1.3])
			for (const p of [
				settings,
				alerts,
				{ ...alerts, fleetAlertRecipient: 'custom', fleetAlertEmail: email },
				{ ...alerts, fleetAlertRecipient: 'owner', fleetAlertChanges: { threshold: 240 } },
			]) {
				const node = reloadNode({
					typeVersion,
					parameters: {
						...settings,
						...alerts,
						fleetAlertEmail: email,
						confirmUninstallApp: true,
						...p,
					},
				});
				assert.deepEqual(node.parameters, p);
			}
	});
	it('sends one PATCH and compares the returned field set regardless of order', async () => {
		for (const [p, body, data, path] of [
			[settings, { inherited_settings: ['sleep', 'palette'] }, response, 'settings'],
			[
				{ ...settings, fleetPlaylistOnly: true },
				{ inherited_settings: [] },
				{ ...response, inherited_settings: [] },
				'settings',
			],
			[alerts, { overdue_alert_enabled: false }, response, 'alerts'],
			[
				{
					...alerts,
					fleetAlertRecipient: 'custom',
					fleetAlertEmail: email,
					fleetAlertChanges: { threshold: 60 },
				},
				{ overdue_alert_threshold_minutes: 60, overdue_alert_email: email },
				response,
				'alerts',
			],
			[
				{ ...alerts, fleetAlertRecipient: 'owner', fleetAlertChanges: {} },
				{ overdue_alert_email: null },
				{ ...response, alerts: { ...response.alerts, email: null } },
				'alerts',
			],
		]) {
			const t = setup(p, [ok(data)]);
			assert.deepEqual(await t.run(), [
				{ json: { success: true, operation: p.operation, id: active.id }, pairedItem: { item: 0 } },
			]);
			assert.equal(t.calls.length, 1);
			const [{ req, auth }] = t.calls;
			assert.equal(auth, 'trmnlAccountApi');
			assert.equal(req.method, 'PATCH');
			assert.equal(req.url, 'https://trmnl.com/api/apps/fleet/' + active.id + '/' + path);
			assert.deepEqual(req.body, body);
			assert.equal(req.disableFollowRedirect, true);
			assert.equal(req.ignoreHttpStatusErrors, true);
		}
	});
	it('rejects invalid updates, implicit clears and automatic retries before sending', async () => {
		for (const p of [
			...[[], ['sleep', 'sleep'], ['other'], 'palette', null].map((fleetInheritedSettings) => ({
				...settings,
				fleetInheritedSettings,
			})),
			{ ...settings, fleetPlaylistOnly: 'true' },
			{ ...settings, appInstallationId: '../wrong' },
			...[{}, null, { enabled: 'false' }, { threshold: 120 }, { other: true }].map(
				(fleetAlertChanges) => ({ ...alerts, fleetAlertChanges }),
			),
			{ ...alerts, fleetAlertRecipient: '={{"owner"}}' },
			...[
				'',
				'wrong',
				'a@example.invalid,b@example.invalid',
				email + '\ncc:another@example.invalid',
			].map((fleetAlertEmail) => ({ ...alerts, fleetAlertRecipient: 'custom', fleetAlertEmail })),
		]) {
			const t = setup(p);
			await assert.rejects(t.run, NodeOperationError);
			assert.equal(t.calls.length, 0);
		}
		for (const p of [settings, alerts]) {
			const t = setup(p);
			t.context.getNode().retryOnFail = true;
			await assert.rejects(t.run, /Retry On Fail/);
			assert.equal(t.calls.length, 0);
		}
	});
	it('never reports a mismatched write as successful or exposes alert addresses', async () => {
		for (const [p, data] of [
			[settings, { ...response, id: 'bb000000-1100-4000-8000-000000000001' }],
			[settings, { ...response, inherited_settings: ['sleep', 'sleep'] }],
			[settings, { ...response, inherited_settings: ['sleep'] }],
			[{ ...alerts, fleetAlertChanges: { enabled: true } }, response],
			[{ ...alerts, fleetAlertChanges: { threshold: 30 } }, response],
			[{ ...alerts, fleetAlertRecipient: 'owner' }, response],
			[
				{ ...alerts, fleetAlertRecipient: 'custom', fleetAlertEmail: 'new@example.invalid' },
				response,
			],
		]) {
			const t = setup(p, [ok(data)]);
			await assert.rejects(
				t.run,
				(e) =>
					e instanceof NodeApiError &&
					e.message.includes('Get Fleet') &&
					!JSON.stringify({ ...e }).includes('@example.invalid'),
			);
			assert.equal(t.calls.length, 1);
		}
	});
	it('skips hidden expressions and sanitizes failures in active fields', async () => {
		for (const [p, field, data] of [
			[
				{ ...settings, fleetPlaylistOnly: true },
				'fleetInheritedSettings',
				{ ...response, inherited_settings: [] },
			],
			[alerts, 'fleetAlertEmail', response],
		]) {
			const t = setup({ ...p }, [ok(data)]);
			const read = t.context.getNodeParameter;
			t.context.getNodeParameter = (name, ...args) => {
				if (name === field) throw new Error(email);
				return read(name, ...args);
			};
			await t.run();
			Object.assign(t.context.getNode().parameters, {
				fleetPlaylistOnly: false,
				fleetAlertRecipient: 'custom',
			});
			await assert.rejects(
				t.run,
				(e) => e instanceof NodeOperationError && !e.message.includes(email),
			);
			assert.equal(t.calls.length, 1);
		}
	});
	it('preserves item pairing and credentials without replaying failed writes', async () => {
		for (const p of [settings, alerts]) {
			const t = setup(
				p,
				[
					{ statusCode: 429, headers: { 'retry-after': '7' }, body: { error: email } },
					ok(response),
				],
				{
					inputItems: [{ json: {} }, { json: {} }],
					continueOnFail: true,
					credentialsByItem: ['first', 'second'].map((apiKey) => ({ trmnlAccountApi: { apiKey } })),
				},
			);
			const out = await t.run();
			assert.deepEqual(
				t.calls.map((c) => c.key),
				['first', 'second'],
			);
			assert.deepEqual(
				out.map((r) => r.pairedItem.item),
				[0, 1],
			);
			assert.equal(out[0].json.retryAfter, '7');
			assert.match(out[0].json.error, /Get Fleet/);
			assert.equal(out[1].json.success, true);
			assert.equal(JSON.stringify(out).includes(email), false);
		}
	});
});

describe('Fleet membership', () => {
	const add = {
		resource: 'app',
		operation: 'addFleetDevice',
		appInstallationId: active.id,
		fleetDeviceId: '123',
	};
	const remove = { ...add, operation: 'removeFleetDevice', confirmFleetRemoval: true };
	const mirror = {
		device_id: 123,
		name: null,
		role: 'mirror',
		check_in_state: 'never_seen',
		expected_check_in_at: null,
		last_pushed_at: null,
		in_sync: false,
	};
	const removed = { statusCode: 204, body: '' };
	it('keeps confirmations isolated across operations and saved versions', () => {
		const confirmation = new Trmnl().description.properties.find(
			(p) => p.name === 'confirmFleetRemoval',
		);
		assert.equal(confirmation.noDataExpression, true);
		assert.equal(confirmation.default, false);
		for (const typeVersion of [1, 1.1, 1.2, 1.3])
			for (const p of [add, remove]) {
				const node = reloadNode({
					typeVersion,
					parameters: {
						...remove,
						...p,
						appKey: 'demo',
						confirmUninstallApp: true,
						fleetAlertEmail: 'stale',
					},
				});
				assert.deepEqual(node.parameters, p);
			}
	});

	it('targets one mirror and returns only fleet member fields', async () => {
		const t = setup(add, [ok({ ...mirror, extra: 'private' })]);
		assert.deepEqual(await t.run(), [{ json: mirror, pairedItem: { item: 0 } }]);
		assert.equal(t.calls.length, 1);
		const [{ auth, req }] = t.calls;
		assert.equal(auth, 'trmnlAccountApi');
		assert.equal(req.method, 'POST');
		assert.equal(req.url, 'https://trmnl.com/api/apps/fleet/' + active.id + '/devices');
		assert.deepEqual(req.body, { device_id: 123 });
		assert.equal(req.ignoreHttpStatusErrors, true);
		assert.equal(req.disableFollowRedirect, true);
	});

	it('requires the empty removal response and keeps both target IDs in the result', async () => {
		const t = setup(remove, [removed]);
		assert.deepEqual(await t.run(), [
			{
				json: { success: true, operation: remove.operation, id: active.id, device_id: 123 },
				pairedItem: { item: 0 },
			},
		]);
		assert.equal(t.calls.length, 1);
		const [{ auth, req }] = t.calls;
		assert.equal(auth, 'trmnlAccountApi');
		assert.equal(req.method, 'DELETE');
		assert.equal(req.url, 'https://trmnl.com/api/apps/fleet/' + active.id + '/devices/123');
		assert.equal(req.body, undefined);
		assert.equal(req.ignoreHttpStatusErrors, true);
		assert.equal(req.disableFollowRedirect, true);
	});

	it('rejects invalid IDs, expressions, missing confirmation and automatic retries before HTTP', async () => {
		for (const p of [add, remove]) {
			for (const patch of [
				{ appInstallationId: '../wrong' },
				...[null, 0, '-1', '1/2', [], [123], 1.3, Number.MAX_SAFE_INTEGER + 1].map(
					(fleetDeviceId) => ({ fleetDeviceId }),
				),
				...(p === remove
					? [undefined, false, 'true', 1, '={{true}}'].map((confirmFleetRemoval) => ({
							confirmFleetRemoval,
						}))
					: []),
			]) {
				const t = setup({ ...p, ...patch });
				await assert.rejects(t.run, NodeOperationError);
				assert.deepEqual(t.calls, []);
			}
			const t = setup({ ...p });
			t.context.getNode().retryOnFail = true;
			await assert.rejects(t.run, /Retry On Fail/);
			t.context.getNode().retryOnFail = false;
			const read = t.context.getNodeParameter;
			t.context.getNodeParameter = (name, ...args) => {
				if (name === 'fleetDeviceId') throw new Error('private');
				return read(name, ...args);
			};
			await assert.rejects(
				t.run,
				(e) => e instanceof NodeOperationError && !e.message.includes('private'),
			);
			assert.deepEqual(t.calls, []);
		}
	});

	it('never acknowledges an unexpected role, different device or ambiguous removal', async () => {
		for (const [p, response] of [
			[add, ok({ ...mirror, role: 'master' })],
			[add, ok({ ...mirror, device_id: 456 })],
			[add, ok({ ...mirror, error: 'private' })],
			[add, removed],
			[remove, ok({})],
			[remove, { ...removed, body: { error: 'private' } }],
		]) {
			const t = setup(p, [response]);
			await assert.rejects(
				t.run,
				(e) => e instanceof NodeApiError && e.message.includes('List Fleet Devices'),
			);
			assert.equal(t.calls.length, 1);
		}
	});

	it('separates credentials and devices after a rate limit without replay', async () => {
		for (const p of [add, remove]) {
			const t = setup(
				p,
				[
					{ statusCode: 429, headers: { 'retry-after': '7' }, body: { error: 'private' } },
					p === add ? ok({ ...mirror, device_id: 456 }) : removed,
				],
				{
					continueOnFail: true,
					inputItems: [{ json: {} }, { json: {} }],
					parametersByItem: [p, { ...p, fleetDeviceId: 456 }],
					credentialsByItem: ['first', 'second'].map((apiKey) => ({ trmnlAccountApi: { apiKey } })),
				},
			);
			const out = await t.run();
			assert.deepEqual(
				t.calls.map((c) => c.key),
				['first', 'second'],
			);
			assert.deepEqual(
				out.map((r) => r.pairedItem.item),
				[0, 1],
			);
			assert.equal(out[0].json.retryAfter, '7');
			assert.match(out[0].json.error, /List Fleet Devices/);
			assert.equal(out[1].json.device_id, 456);
			assert.equal(JSON.stringify(out).includes('private'), false);
		}
	});
});
