import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, reloadNode } from './helpers/execute-node.mjs';

const { NodeHelpers, NodeApiError, NodeOperationError } = createRequire(import.meta.url)(
	'n8n-workflow',
);
const framework = { resource: 'platform', operation: 'getFramework' };
const servers = { resource: 'platform', operation: 'getServerIps' };
const first = { version: '2.0', released_at: '2024-02-29' };
const versions = {
	latest: '2.0',
	versions: [first, { version: '1.0', released_at: '2023-02-28' }],
};
const ips = { ipv4: ['192.0.2.1'], ipv6: ['2001:db8::1'] };
const ok = (data) => ({ statusCode: 200, body: { data } });
function setup(parameters, responses = [], options = {}) {
	const { context } = createExecuteContext({ parameters, typeVersion: 1.3, ...options });
	const calls = [];
	context.getCredentials = async () => assert.fail('Public operation requested credentials');
	context.helpers.httpRequestWithAuthentication = async () =>
		assert.fail('Public operation used authentication');
	context.helpers.httpRequest = async (req) => {
		calls.push(req);
		return responses[calls.length - 1];
	};
	return { calls, run: async () => (await new Trmnl().execute.call(context))[0] };
}
describe('Platform', () => {
	it('exposes both operations without credentials or stale inputs', () => {
		const description = new Trmnl().description;
		for (const typeVersion of [1, 1.1, 1.2, 1.3])
			for (const p of [servers, framework]) {
				const n = reloadNode({
					parameters: { deviceId: '88', firmwareModel: 'demo', ...p },
					typeVersion,
				});
				assert.deepEqual(n.parameters, p);
				assert.ok(
					description.credentials.every(
						(c) => !NodeHelpers.displayParameter(n.parameters, c, n, description),
					),
				);
			}
	});
	it('uses only public TRMNL GET requests with redirects disabled', async () => {
		for (const [p, data, path] of [
			[framework, versions, 'framework'],
			[servers, ips, 'ips'],
		]) {
			const t = setup(p, [ok(data)]);
			await t.run();
			assert.equal(t.calls.length, 1);
			const [req] = t.calls;
			assert.equal(req.method, 'GET');
			assert.equal(req.url, 'https://trmnl.com/api/' + path);
			assert.equal(req.disableFollowRedirect, true);
			assert.equal(req.headers, undefined);
		}
		const t = setup({ ...framework, operation: 'listFirmware' });
		await assert.rejects(t.run, NodeOperationError);
		assert.equal(t.calls.length, 0);
	});
	it('keeps release order and returns each address family in one item', async () => {
		for (const [p, data] of [
			[framework, versions],
			[servers, ips],
			[servers, { ...ips, ipv4: [] }],
			[servers, { ...ips, ipv6: [] }],
		]) {
			assert.deepEqual(await setup(p, [ok({ ...data, unknown: 'ignored' })]).run(), [
				{ json: data, pairedItem: { item: 0 } },
			]);
		}
	});
	it('rejects invalid dates, duplicate versions and absent latest versions', async () => {
		for (const data of [
			null,
			{},
			[],
			{ ...versions, latest: 'unknown' },
			{ ...versions, versions: [first, first] },
			{ ...versions, versions: [{ ...first, released_at: '2023-02-29' }] },
			{ ...versions, versions: [first, null] },
		]) {
			await assert.rejects(setup(framework, [ok(data)]).run, NodeApiError);
		}
	});
	it('rejects empty or incomplete responses, wrong families, duplicates and non-address values', async () => {
		for (const data of [
			null,
			{},
			[],
			{ ipv4: ips.ipv4 },
			{ ipv4: [], ipv6: [] },
			{ ...ips, ipv4: [...ips.ipv4, ...ips.ipv4] },
			{ ...ips, ipv6: ['2001:db8::1', '2001:0db8:0:0:0:0:0:1'] },
			...[
				1,
				'192.0.2.256',
				'192.0.2.01',
				'192.0.2.1/24',
				'192.0.2.1:42',
				'192.0.2',
				'2001:db8::1',
				'example.invalid',
			].map((value) => ({ ...ips, ipv4: [value] })),
			...['192.0.2.1', '2001:db8::1/64', '[2001:db8::1]:42', '2001:::1', 'fe80::a%eth0'].map(
				(value) => ({ ...ips, ipv6: [value] }),
			),
		]) {
			await assert.rejects(setup(servers, [ok(data)]).run, NodeApiError);
		}
	});
	it('keeps paired items and filters errors on redirects and rate limits', async () => {
		const batch = [framework, servers, framework];
		const t = setup(
			framework,
			[
				{ statusCode: 302, headers: { location: 'https://example.invalid' } },
				{ statusCode: 429, headers: { 'retry-after': '7' }, body: { error: 'private' } },
				ok(versions),
			],
			{
				continueOnFail: true,
				inputItems: batch.map(() => ({ json: {} })),
				parametersByItem: batch,
			},
		);
		const result = await t.run();
		assert.deepEqual(
			result.map((r) => r.pairedItem.item),
			[0, 1, 2],
		);
		assert.equal(t.calls.length, 3);
		assert.equal(result[0].json.statusCode, 302);
		assert.equal(result[1].json.retryAfter, '7');
		assert.ok(!JSON.stringify(result).includes('private'));
		assert.deepEqual(result[2].json, versions);
	});
});
