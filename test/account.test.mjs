import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, reloadNode } from './helpers/execute-node.mjs';

const { NodeHelpers, NodeApiError, NodeOperationError } = createRequire(import.meta.url)(
	'n8n-workflow',
);
const profile = { resource: 'account', operation: 'getProfile' };
const detailed = { ...profile, includeProfileDetails: true };
const base = {
	id: 91,
	locale: 'en',
	time_zone: 'London',
	time_zone_iana: 'Europe/London',
	utc_offset: 0,
	title_bar_enabled: false,
};
const identity = {
	name: 'Example User',
	first_name: 'Example',
	last_name: 'User',
	email: 'example@example.invalid',
	account_name: null,
	low_battery_notification_email: null,
};
const echoed = 'synthetic-key-echo';
const user = { ...base, ...identity, api_key: echoed, other: { private: echoed } };
const ok = (data) => ({ statusCode: 200, body: { data } });
function setup(parameters, httpResponse, options = {}) {
	const { context, requests } = createExecuteContext({
		parameters,
		httpResponse,
		typeVersion: 1.3,
		...options,
	});
	return { context, requests, run: async () => (await new Trmnl().execute.call(context))[0] };
}
describe('Account profile', () => {
	it('exposes an explicit account-only profile operation with a fixed privacy switch', () => {
		const description = new Trmnl().description;
		const field = description.properties.find((p) => p.name === 'includeProfileDetails');
		assert.equal(field.noDataExpression, true);
		assert.equal(field.default, false);
		for (const typeVersion of [1, 1.1, 1.2, 1.3]) {
			const node = reloadNode({ parameters: { ...detailed, deviceId: '88' }, typeVersion });
			assert.deepEqual(node.parameters, detailed);
			assert.deepEqual(
				description.credentials
					.filter((c) => NodeHelpers.displayParameter(node.parameters, c, node, description))
					.map((c) => c.name),
				['trmnlAccountApi'],
			);
		}
	});
	it('identifies the profile permission without returning the rejected response', async () => {
		const t = setup(
			profile,
			{ statusCode: 403, body: { error: echoed } },
			{ continueOnFail: true },
		);
		const [row] = await t.run();
		assert.equal(row.json.statusCode, 403);
		assert.match(row.json.error, /profile access/);
		assert.equal(JSON.stringify(row).includes(echoed), false);
		assert.equal(t.requests.length, 1);
	});
	it('requests only the authenticated profile without redirects', async () => {
		const t = setup(profile, ok(user));
		await t.run();
		assert.equal(t.requests.length, 1);
		const [{ authentication, options }] = t.requests;
		assert.equal(authentication, 'trmnlAccountApi');
		assert.equal(options.method, 'GET');
		assert.equal(options.url, 'https://trmnl.com/api/me');
		assert.equal(options.disableFollowRedirect, true);
		assert.equal(options.ignoreHttpStatusErrors, true);
		const wrong = setup({ ...profile, operation: 'get' });
		await assert.rejects(wrong.run, NodeOperationError);
		assert.equal(wrong.requests.length, 0);
	});
	it('omits credentials in every mode and reveals personal fields only for a saved boolean', async () => {
		for (const value of [undefined, false, 1, 'true', '={{ true }}', true]) {
			const [out] = await setup({ ...profile, includeProfileDetails: value }, ok(user)).run();
			assert.deepEqual(out, {
				json: value === true ? { ...base, ...identity } : base,
				pairedItem: { item: 0 },
			});
		}
		const other = {
			...identity,
			account_name: 'Demo',
			low_battery_notification_email: 'other@example.invalid',
		};
		assert.deepEqual((await setup(detailed, ok({ ...base, ...other })).run())[0].json, {
			...base,
			...other,
		});
	});
	it('rejects malformed or credential-bearing fields and keeps error objects safe', async () => {
		for (const changes of [
			{ id: 0 },
			{ id: 1.1 },
			{ locale: [] },
			{ time_zone: '' },
			{ time_zone_iana: null },
			{ utc_offset: 0.5 },
			{ title_bar_enabled: 1 },
			{ email: null },
			{ account_name: [] },
			{ first_name: { api_key: echoed } },
			{ email: 'prefix' + echoed },
			{ locale: 'prefix-user_test' },
		]) {
			const t = setup(detailed, ok({ ...user, ...changes }));
			await assert.rejects(
				t.run,
				(e) =>
					e instanceof NodeApiError &&
					![echoed, 'user_test', identity.email].some((s) => JSON.stringify({ ...e }).includes(s)),
			);
		}
	});
	it('resolves each key once and keeps profile data out of failed items', async () => {
		const t = setup(detailed, null, {
			inputItems: [{ json: {} }, { json: {} }, { json: {} }],
			credentialsByItem: ['first-key', 'second-key', 'third-key'].map((apiKey) => ({
				trmnlAccountApi: { apiKey },
			})),
			continueOnFail: true,
		});
		const keys = [];
		t.context.helpers.httpRequestWithAuthentication = async (auth, req, opts) => {
			keys.push(opts.credentialsDecrypted.data.apiKey);
			if (keys.length === 1)
				return {
					statusCode: 429,
					headers: { 'retry-after': '9' },
					body: { error: echoed, data: user },
				};
			if (keys.length === 2) return ok({ ...user, first_name: 'second-key' });
			return ok({ ...user, api_key: 'third-key' });
		};
		const rows = await t.run();
		assert.deepEqual(keys, ['first-key', 'second-key', 'third-key']);
		assert.deepEqual(
			rows.map((r) => r.pairedItem.item),
			[0, 1, 2],
		);
		assert.equal(rows[0].json.retryAfter, '9');
		assert.ok(rows[1].json.error);
		assert.deepEqual(rows[2].json, { ...base, ...identity });
		for (const value of [echoed, ...keys]) assert.ok(!JSON.stringify(rows).includes(value));
		assert.ok(!JSON.stringify(rows.slice(0, 2)).includes(identity.email));
	});
});
