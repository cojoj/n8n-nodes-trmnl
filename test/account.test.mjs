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

const change = {
	resource: 'account',
	operation: 'updateProfile',
	expectedAccountId: '91',
	profileChanges: { title_bar_enabled: true },
	confirmProfileUpdate: true,
};
const updated = { ...user, title_bar_enabled: true };
function write(parameters, replies = [], options = {}) {
	const { context, run } = setup(parameters, undefined, { continueOnFail: true, ...options });
	const calls = [];
	context.helpers.httpRequestWithAuthentication = async (auth, req, opts) => {
		calls.push({ auth, req, key: opts.credentialsDecrypted.data.apiKey });
		const reply = replies[calls.length - 1];
		if (reply instanceof Error) throw reply;
		return reply;
	};
	return { context, calls, run };
}
describe('Account profile updates', () => {
	it('keeps false, explicit clears and the fixed confirmation separate from profile reads', () => {
		for (const typeVersion of [1, 1.1, 1.2, 1.3]) {
			const params = {
				...change,
				profileChanges: { title_bar_enabled: false, clearAccountName: true },
			};
			assert.deepEqual(
				reloadNode({ typeVersion, parameters: { ...detailed, ...params } }).parameters,
				params,
			);
			assert.deepEqual(
				reloadNode({ typeVersion, parameters: { ...params, ...detailed } }).parameters,
				detailed,
			);
		}
		const field = new Trmnl().description.properties.find((p) => p.name === 'confirmProfileUpdate');
		assert.equal(field.noDataExpression, true);
		assert.equal(field.default, false);
	});
	it('writes only selected values and verifies the saved profile without returning personal data', async () => {
		const values = {
			first_name: 'Test',
			last_name: 'Person',
			account_name: 'Team',
			locale: 'de',
			time_zone: 'Europe/Berlin',
			title_bar_enabled: false,
			low_battery_notification_email: 'alerts@example.invalid',
		};
		const saved = {
			...user,
			...values,
			name: 'Test Person',
			time_zone: 'Berlin',
			time_zone_iana: 'Europe/Berlin',
			utc_offset: 3600,
		};
		const { run, calls } = write(
			{ ...change, profileChanges: values, includeProfileDetails: true },
			[ok(updated), ok(saved), ok(saved)],
			{ continueOnFail: false },
		);
		const [result] = await run();
		assert.deepEqual(result, {
			json: { operation: 'updateProfile', success: true, id: 91, fields: Object.keys(values) },
			pairedItem: { item: 0 },
		});
		assert.deepEqual(
			calls.map((c) => [c.req.method, c.req.body]),
			[
				['GET', undefined],
				['PATCH', values],
				['GET', undefined],
			],
		);
		for (const { auth, req, key } of calls) {
			assert.equal(auth, 'trmnlAccountApi');
			assert.equal(key, 'user_test');
			assert.equal(req.url, 'https://trmnl.com/api/me');
			assert.ok(req.ignoreHttpStatusErrors && req.disableFollowRedirect && req.returnFullResponse);
		}
	});
	it('sends null only for explicit clear switches', async () => {
		const params = {
			...change,
			profileChanges: { clearAccountName: true, clearNotificationEmail: true },
		};
		const { run, calls } = write(params, [
			ok({
				...user,
				account_name: 'Example',
				low_battery_notification_email: 'test@example.invalid',
			}),
			ok(user),
			ok(user),
		]);
		assert.ok((await run())[0].json.success);
		assert.deepEqual(calls[1].req.body, {
			account_name: null,
			low_battery_notification_email: null,
		});
		const stale = write(params);
		stale.context.getNode().parameters.profileChanges = '={{$json}}';
		assert.ok((await stale.run())[0].json.error);
		assert.equal(stale.calls.length, 0);
	});
	it('rejects invalid fields, account IDs, retries and dynamic confirmation before HTTP', async () => {
		for (const patch of [
			...[false, 'true', 1, '={{true}}', undefined].map((confirmProfileUpdate) => ({
				confirmProfileUpdate,
			})),
			...['91/other', null, 0, 1.2].map((expectedAccountId) => ({ expectedAccountId })),
			...[
				{},
				[],
				null,
				{ api_key: echoed },
				{ email: echoed },
				{ password: echoed },
				{ locale: ' ' },
				{ first_name: 12 },
				{ last_name: 'a\nb' },
				{ title_bar_enabled: 'false' },
				{ time_zone: null },
				{ clearAccountName: false },
				{ account_name: 'a', clearAccountName: true },
				{ account_name: '' },
				{ low_battery_notification_email: 'a@b,c@d' },
				{ low_battery_notification_email: 'abc' },
				{ low_battery_notification_email: 'a@b', clearNotificationEmail: true },
			].map((profileChanges) => ({ profileChanges })),
		]) {
			const { run, calls } = write({ ...change, ...patch });
			const [failed] = await run();
			assert.ok(failed.json.error);
			assert.equal(JSON.stringify(failed).includes(echoed), false);
			assert.equal(calls.length, 0);
		}
		const retry = write(change);
		retry.context.getNode().retryOnFail = true;
		assert.match((await retry.run())[0].json.error, /Retry On Fail/);
		assert.equal(retry.calls.length, 0);
	});
	it('refuses a credential or echoed API key in a proposed name before the write', async () => {
		for (const value of [echoed, 'user_test']) {
			const { run, calls } = write(
				{ ...change, profileChanges: { account_name: 'Prefix ' + value } },
				[ok(user)],
			);
			const [result] = await run();
			assert.ok(result.json.error);
			assert.equal(JSON.stringify(result).includes(value), false);
			assert.deepEqual(
				calls.map((c) => c.req.method),
				['GET'],
			);
		}
	});
	it('refuses another account, incomplete profiles and echoed keys before writing', async () => {
		for (const reply of [
			ok({ ...user, id: 92 }),
			ok({ ...user, email: null }),
			ok({ ...user, locale: echoed }),
			{ statusCode: 403 },
			new Error(echoed),
		]) {
			const { run, calls } = write(change, [reply]);
			assert.ok((await run())[0].json.error);
			assert.deepEqual(
				calls.map((c) => c.req.method),
				['GET'],
			);
		}
	});
	it('rejects ignored changes, account swaps and unexpected changes to unrelated fields at either stage', async () => {
		for (const bad of [
			user,
			{ ...updated, id: 9 },
			{ ...updated, email: 'changed@example.invalid' },
			{ ...updated, account_name: 'Changed' },
			{ ...updated, time_zone_iana: 'UTC' },
			{ ...updated, api_key: echoed, first_name: echoed },
		]) {
			for (const replies of [
				[ok(user), ok(bad)],
				[ok(user), ok(updated), ok(bad)],
			]) {
				const { run, calls } = write(change, replies);
				const [failed] = await run();
				assert.match(failed.json.error, /Get Profile/);
				assert.equal(calls.filter((c) => c.req.method === 'PATCH').length, 1);
				assert.equal(calls.length, replies.length);
				assert.equal(JSON.stringify(failed).includes(echoed), false);
			}
		}
	});
	it('masks evaluated personal values and raw API errors in saved failures', async () => {
		const secret = 'private-profile-value';
		for (const replies of [
			[],
			[ok(user), new Error(secret)],
			[ok(user), { statusCode: 422, body: { error: secret } }],
		]) {
			const { run, context } = write(
				{ ...change, profileChanges: { account_name: secret } },
				replies,
				{ continueOnFail: false },
			);
			if (!replies.length) {
				const get = context.getNodeParameter;
				context.getNodeParameter = (name, ...args) => {
					if (name === 'profileChanges') throw new Error(secret);
					return get(name, ...args);
				};
			}
			await assert.rejects(run, (e) => {
				assert.ok(replies.length ? e instanceof NodeApiError : e instanceof NodeOperationError);
				assert.equal(JSON.stringify({ ...e }).includes(secret), false);
				assert.equal(e.context.itemIndex, 0);
				return true;
			});
		}
	});
	it('keeps credentials paired when verification is rate limited', async () => {
		const { run, calls } = write(
			change,
			[
				ok(user),
				ok(updated),
				{ statusCode: 429, headers: { 'retry-after': '9' } },
				ok(user),
				ok(updated),
				ok(updated),
			],
			{
				inputItems: [{ json: {} }, { json: {} }],
				credentialsByItem: ['first', 'second'].map((apiKey) => ({ trmnlAccountApi: { apiKey } })),
			},
		);
		const [failed, result] = await run();
		assert.equal(failed.pairedItem.item, 0);
		assert.equal(failed.json.retryAfter, '9');
		assert.match(failed.json.error, /profile may have changed/);
		assert.equal(result.pairedItem.item, 1);
		assert.equal(result.json.success, true);
		assert.deepEqual(
			calls.map((c) => c.key),
			['first', 'first', 'first', 'second', 'second', 'second'],
		);
	});
});
