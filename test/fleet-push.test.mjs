import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, reloadNode } from './helpers/execute-node.mjs';

const { NodeApiError, NodeOperationError } = createRequire(import.meta.url)('n8n-workflow');
const id = 'bb000000-1100-4000-8000-000000000001';
const common = { resource: 'app', appInstallationId: id };
const all = { ...common, operation: 'pushFleet', confirmFleetPush: true };
const one = {
	...common,
	operation: 'pushFleetDevice',
	fleetDeviceId: '123',
	confirmFleetDevicePush: true,
};
const queued = { statusCode: 202, body: '' };

function setup(parameters, httpResponse = queued, options = {}) {
	const { context, requests } = createExecuteContext({
		parameters: { ...parameters },
		typeVersion: 1.3,
		httpResponse,
		...options,
	});
	return { context, requests, run: async () => (await new Trmnl().execute.call(context))[0] };
}

describe('Fleet push queue', () => {
	it('isolates single-device and all-device confirmation across saved versions', () => {
		for (const name of ['confirmFleetPush', 'confirmFleetDevicePush']) {
			const p = new Trmnl().description.properties.find((x) => x.name === name);
			assert.equal(p.noDataExpression, true);
			assert.equal(p.default, false);
		}
		for (const typeVersion of [1, 1.1, 1.2, 1.3])
			for (const p of [all, one]) {
				const n = reloadNode({
					typeVersion,
					parameters: { ...all, ...one, ...p, confirmFleetRemoval: true, includeFleetEmail: true },
				});
				assert.deepEqual(n.parameters, p);
			}
	});

	it('queues once on the selected endpoint and does not claim delivery', async () => {
		for (const p of [all, one]) {
			const t = setup(p);
			assert.deepEqual(await t.run(), [
				{
					json: {
						queued: true,
						operation: p.operation,
						id,
						...(p === one ? { device_id: 123 } : {}),
					},
					pairedItem: { item: 0 },
				},
			]);
			assert.equal(t.requests.length, 1);
			const [{ authentication, options }] = t.requests;
			assert.equal(authentication, 'trmnlAccountApi');
			assert.equal(
				options.url,
				'https://trmnl.com/api/apps/fleet/' + id + (p === one ? '/devices/123' : '') + '/pushes',
			);
			assert.equal(options.method, 'POST');
			assert.equal(options.body, undefined);
			assert.equal(options.disableFollowRedirect, true);
			assert.equal(options.ignoreHttpStatusErrors, true);
		}
	});

	it('accepts a broadcast count including zero without returning private fields', async () => {
		for (const mirror_count of [0, 1, 7]) {
			const t = setup(all, { statusCode: 202, body: { data: { mirror_count, extra: 'private' } } });
			assert.deepEqual(await t.run(), [
				{ json: { queued: true, operation: all.operation, id }, pairedItem: { item: 0 } },
			]);
			assert.equal(t.requests.length, 1);
		}
	});

	it('rejects invalid counts, nested errors and broadcast responses for one mirror', async () => {
		for (const [p, body] of [
			[one, { data: { mirror_count: 1 } }],
			[all, { error: 'private', data: { mirror_count: 0 } }],
			[all, { data: { success: false, mirror_count: 1 } }],
			...[undefined, null, '0', -1, 0.5, Number.MAX_SAFE_INTEGER + 1].map((mirror_count) => [
				all,
				{ data: { mirror_count } },
			]),
		]) {
			const t = setup(p, { statusCode: 202, body });
			await assert.rejects(t.run, NodeApiError);
			assert.equal(t.requests.length, 1);
		}
	});

	it('never promotes a missing mirror to a broadcast and prevents automatic retries', async () => {
		for (const [p, key] of [
			[all, 'confirmFleetPush'],
			[one, 'confirmFleetDevicePush'],
		]) {
			for (const patch of [
				{ appInstallationId: '../wrong' },
				...[undefined, false, 'true', 1, '={{true}}'].map((v) => ({ [key]: v })),
				...(p === one
					? [null, undefined, 0, 1.1, '12/3', [123]].map((fleetDeviceId) => ({ fleetDeviceId }))
					: []),
			]) {
				const t = setup({ ...all, ...one, ...p, ...patch });
				await assert.rejects(t.run, NodeOperationError);
				assert.deepEqual(t.requests, []);
			}
			const t = setup(p);
			t.context.getNode().retryOnFail = true;
			await assert.rejects(t.run, /Retry On Fail/);
			assert.deepEqual(t.requests, []);
		}
	});

	it('rejects ambiguous acknowledgments and never returns diagnostic bodies', async () => {
		for (const p of [all, one])
			for (const response of [
				{ statusCode: 200, body: '' },
				{ statusCode: 204 },
				{ statusCode: 202, body: { error: 'private' } },
				{ statusCode: 202, body: { data: 'private' } },
				{ statusCode: 503, body: 'private' },
			]) {
				const t = setup(p, response);
				await assert.rejects(
					t.run,
					(e) =>
						e instanceof NodeApiError &&
						e.message.includes('queued') &&
						!JSON.stringify({ ...e }).includes('private'),
				);
				assert.equal(t.requests.length, 1);
			}
	});

	it('returns actionable errors for a missing master or an unknown mirror', async () => {
		for (const [p, statusCode, hint] of [
			[all, 422, /master/],
			[one, 404, /mirror/],
		]) {
			const t = setup(p, { statusCode, body: { error: 'private' } }, { continueOnFail: true });
			const [r] = await t.run();
			assert.equal(r.json.statusCode, statusCode);
			assert.match(r.json.error, hint);
			assert.equal(JSON.stringify(r).includes('private'), false);
			assert.equal(t.requests.length, 1);
		}
	});

	it('keeps rate limits and credentials paired without retrying either endpoint', async () => {
		for (const p of [all, one]) {
			const t = setup(p, queued, {
				inputItems: [{ json: {} }, { json: {} }],
				continueOnFail: true,
				credentialsByItem: ['first', 'second'].map((apiKey) => ({ trmnlAccountApi: { apiKey } })),
			});
			const keys = [];
			t.context.helpers.httpRequestWithAuthentication = async (_auth, _opts, extra) => {
				keys.push(extra.credentialsDecrypted.data.apiKey);
				return keys.length === 1
					? { statusCode: 429, headers: { 'retry-after': '9' }, body: { error: 'private' } }
					: queued;
			};
			const rows = await t.run();
			assert.deepEqual(keys, ['first', 'second']);
			assert.deepEqual(
				rows.map((r) => r.pairedItem.item),
				[0, 1],
			);
			assert.equal(rows[0].json.retryAfter, '9');
			assert.match(rows[0].json.error, /Leave Retry On Fail off/);
			assert.equal(rows[1].json.queued, true);
			assert.equal(JSON.stringify(rows).includes('private'), false);
		}
	});
});
