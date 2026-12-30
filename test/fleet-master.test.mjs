import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';

import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, reloadNode } from './helpers/execute-node.mjs';

const { NodeApiError, NodeOperationError } = createRequire(import.meta.url)('n8n-workflow');
const id = 'bb000000-1100-4000-8000-000000000001';
const common = { resource: 'app', appInstallationId: id };
const set = {
	...common,
	operation: 'setFleetMaster',
	fleetDeviceId: '123',
	confirmSetFleetMaster: true,
};
const remove = { ...common, operation: 'removeFleetMaster', confirmRemoveFleetMaster: true };
const master = {
	device_id: 123,
	name: null,
	role: 'master',
	check_in_state: null,
	expected_check_in_at: null,
	last_pushed_at: null,
	in_sync: true,
};
const alerts = { enabled: false, threshold_minutes: 60 };
const summary = {
	id,
	name: 'Fleet',
	master,
	mirror_count: 0,
	needs_push_count: 0,
	overdue_count: 0,
	inherited_settings: [],
	last_pushed_at: null,
	alerts,
};
const ok = (data) => ({ statusCode: 200, body: { data } });
const updated = ok({
	...summary,
	alerts: { ...alerts, email: 'synthetic@example.invalid' },
	extra: 'private',
});
const removed = { statusCode: 204, body: '' };

function setup(parameters, httpResponse, options = {}) {
	const { context, requests } = createExecuteContext({
		parameters: { ...parameters },
		typeVersion: 1.3,
		httpResponse,
		...options,
	});
	return { context, requests, run: async () => (await new Trmnl().execute.call(context))[0] };
}

describe('Fleet master', () => {
	it('uses separate fixed confirmations and drops the device ID on removal', () => {
		for (const name of ['confirmSetFleetMaster', 'confirmRemoveFleetMaster']) {
			const p = new Trmnl().description.properties.find((x) => x.name === name);
			assert.equal(p.noDataExpression, true);
			assert.equal(p.default, false);
		}
		for (const typeVersion of [1, 1.1, 1.2, 1.3])
			for (const p of [set, remove]) {
				const n = reloadNode({
					typeVersion,
					parameters: {
						...set,
						...remove,
						...p,
						confirmFleetRemoval: true,
						includeFleetEmail: true,
					},
				});
				assert.deepEqual(n.parameters, p);
			}
	});

	it('uses a single authenticated write and omits the alert email', async () => {
		for (const [p, response, output] of [
			[set, updated, summary],
			[remove, removed, { success: true, operation: remove.operation, id }],
		]) {
			const t = setup(p, response);
			assert.deepEqual(await t.run(), [{ json: output, pairedItem: { item: 0 } }]);
			assert.equal(t.requests.length, 1);
			const [{ authentication, options }] = t.requests;
			assert.equal(authentication, 'trmnlAccountApi');
			assert.equal(options.url, 'https://trmnl.com/api/apps/fleet/' + id + '/master');
			assert.equal(options.method, p === set ? 'PUT' : 'DELETE');
			assert.deepEqual(options.body, p === set ? { device_id: 123 } : undefined);
			assert.equal(options.disableFollowRedirect, true);
			assert.equal(options.ignoreHttpStatusErrors, true);
		}
	});

	it('rejects invalid IDs, the wrong switch, dynamic confirmations and automatic retries', async () => {
		for (const [p, key] of [
			[set, 'confirmSetFleetMaster'],
			[remove, 'confirmRemoveFleetMaster'],
		]) {
			for (const patch of [
				{ appInstallationId: '../wrong' },
				...[undefined, false, 'true', 1, '={{true}}'].map((v) => ({ [key]: v })),
				...(p === set
					? [null, 0, 1.1, '12/3', [123]].map((fleetDeviceId) => ({ fleetDeviceId }))
					: []),
			]) {
				const t = setup({ ...set, ...remove, ...p, ...patch });
				await assert.rejects(t.run, NodeOperationError);
				assert.deepEqual(t.requests, []);
			}
			const t = setup(p);
			t.context.getNode().retryOnFail = true;
			await assert.rejects(t.run, /Retry On Fail/);
			assert.deepEqual(t.requests, []);
		}
	});

	it('ignores hidden device expressions when removing the master', async () => {
		const t = setup({ ...remove, fleetDeviceId: 'stale' }, removed);
		const read = t.context.getNodeParameter;
		t.context.getNodeParameter = (name, ...args) => {
			if (name === 'fleetDeviceId') throw new Error('private');
			return read(name, ...args);
		};
		await t.run();
		assert.equal(t.requests.length, 1);
	});

	it('rejects a different master, installation or unexpected response without replay', async () => {
		for (const [p, r] of [
			[set, removed],
			[set, ok({ ...updated.body.data, id: 'aa000000-1100-4000-8000-000000000001' })],
			[set, ok({ ...updated.body.data, master: null })],
			[set, ok({ ...updated.body.data, master: { ...master, role: 'mirror' } })],
			[set, ok({ ...updated.body.data, master: { ...master, device_id: 456 } })],
			[set, { statusCode: 200, body: { ...updated.body, error: 'private' } }],
			[remove, updated],
			[remove, { ...removed, body: { error: 'private' } }],
		]) {
			const t = setup(p, r);
			await assert.rejects(
				t.run,
				(e) =>
					e instanceof NodeApiError &&
					e.message.includes('Get Fleet') &&
					!JSON.stringify({ ...e }).includes('private'),
			);
			assert.equal(t.requests.length, 1);
		}
	});

	it('handles a failed first item and resolves credentials for the next one', async () => {
		for (const p of [set, remove]) {
			const t = setup(p, undefined, {
				inputItems: [{ json: {} }, { json: {} }],
				continueOnFail: true,
				credentialsByItem: ['first', 'second'].map((apiKey) => ({ trmnlAccountApi: { apiKey } })),
			});
			const keys = [];
			t.context.helpers.httpRequestWithAuthentication = async (_auth, _opts, extra) => {
				keys.push(extra.credentialsDecrypted.data.apiKey);
				return keys.length === 1
					? { statusCode: 429, headers: { 'retry-after': '9' }, body: { error: 'private' } }
					: p === set
						? updated
						: removed;
			};
			const rows = await t.run();
			assert.deepEqual(keys, ['first', 'second']);
			assert.deepEqual(
				rows.map((r) => r.pairedItem.item),
				[0, 1],
			);
			assert.equal(rows[0].json.retryAfter, '9');
			assert.match(rows[0].json.error, /Get Fleet/);
			assert.equal(rows[1].json.id, id);
			assert.equal(JSON.stringify(rows).includes('private'), false);
		}
	});
});
