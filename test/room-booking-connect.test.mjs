import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, reloadNode } from './helpers/execute-node.mjs';
const { NodeApiError, NodeOperationError } = createRequire(import.meta.url)('n8n-workflow');
const id = 'bb000000-1100-4000-8000-000000000001';
const providers = ['google_user', 'google_workspace', 'microsoft_user', 'microsoft_workspace'];
const params = (bookingIntegrationType) => ({
	resource: 'roomBooking',
	operation: 'getConnectUrl',
	appInstallationId: id,
	bookingIntegrationType,
});
const form = (type) => ({
	method: 'POST',
	url: 'https://trmnl.com/auth/' + type + '?installation_id=' + id,
	integrations_url: 'https://trmnl.com/apps/room-booking/' + id + '/integrations',
});
const ok = (data) => ({ statusCode: 200, body: { data } });
function setup(type, httpResponse, options = {}) {
	const { context, requests } = createExecuteContext({
		parameters: params(type),
		typeVersion: 1.3,
		httpResponse,
		...options,
	});
	return { context, requests, run: async () => (await new Trmnl().execute.call(context))[0] };
}
describe('Room Booking connection form', () => {
	it('exposes all four types and reads metadata without opening the returned URLs', async () => {
		for (const type of providers) {
			const n = reloadNode({
				typeVersion: 1.3,
				parameters: { ...params(type), confirmDeleteCollection: true, bookingCalendarId: 'ical:3' },
			});
			assert.deepEqual(n.parameters, params(type));
			const t = setup(type, ok({ ...form(type), extra: 'private' }));
			const [r] = await t.run();
			assert.deepEqual(r.json, form(type));
			assert.equal(t.requests.length, 1);
			const [{ options, authentication }] = t.requests;
			assert.equal(
				options.url,
				'https://trmnl.com/api/apps/room_booking/' + id + '/integrations/' + type + '/connect_url',
			);
			assert.equal(options.method, 'GET');
			assert.equal(authentication, 'trmnlAccountApi');
			assert.equal(options.disableFollowRedirect, true);
			assert.equal(options.ignoreHttpStatusErrors, true);
		}
	});
	it('rejects invalid providers and expression failures before HTTP', async () => {
		for (const type of [null, '', '../', 'microsoft', 'google_user?query', ['google_user']]) {
			const t = setup(type, ok({}));
			await assert.rejects(t.run, NodeOperationError);
			assert.equal(t.requests.length, 0);
		}
		const t = setup(providers[0], ok({}));
		const get = t.context.getNodeParameter;
		t.context.getNodeParameter = (k, ...args) => {
			if (k === 'bookingIntegrationType') throw new Error('private');
			return get(k, ...args);
		};
		await assert.rejects(
			t.run,
			(e) => e instanceof NodeOperationError && !JSON.stringify(e).includes('private'),
		);
		assert.equal(t.requests.length, 0);
	});
	it('rejects different installations, wrong providers, external links and extra parameters', async () => {
		const expected = form(providers[0]);
		for (const patch of [
			{ method: 'GET' },
			{ method: undefined },
			{ url: form(providers[1]).url },
			{ url: expected.url + '&token=private' },
			{ url: expected.url.replace(id, 'other') },
			{ integrations_url: expected.integrations_url.replace(id, 'other') },
			{ integrations_url: expected.integrations_url.replace('trmnl.com', 'example.test') },
			{ url: expected.url.replace('https', 'http') },
			{ error: 'private' },
		]) {
			const t = setup(providers[0], ok({ ...expected, ...patch }));
			await assert.rejects(
				t.run,
				(e) => e instanceof NodeApiError && !JSON.stringify(e).includes('private'),
			);
			assert.equal(t.requests.length, 1);
		}
	});
	it('resolves each provider separately and keeps errors private after rate limiting', async () => {
		const t = setup(providers[0], undefined, {
			inputItems: [{ json: {} }, { json: {} }],
			parametersByItem: providers.slice(0, 2).map(params),
			continueOnFail: true,
		});
		const paths = [];
		t.context.helpers.httpRequestWithAuthentication = async (_, options) => {
			paths.push(options.url);
			return paths.length === 1
				? { statusCode: 429, headers: { 'retry-after': '9' }, body: { error: 'private' } }
				: ok(form(providers[1]));
		};
		const rows = await t.run();
		assert.equal(rows[0].json.retryAfter, '9');
		assert.deepEqual(rows[1].json, form(providers[1]));
		assert.deepEqual(
			rows.map((r) => r.pairedItem.item),
			[0, 1],
		);
		assert.equal(paths.length, 2);
		assert.ok(paths[1].endsWith('/google_workspace/connect_url'));
		assert.equal(JSON.stringify(rows).includes('private'), false);
	});
});
