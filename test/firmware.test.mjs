import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, reloadNode } from './helpers/execute-node.mjs';

const { NodeHelpers, NodeApiError, NodeOperationError } = createRequire(import.meta.url)(
	'n8n-workflow',
);
const list = { resource: 'device', operation: 'listFirmware' };
const get = { ...list, operation: 'getFirmware', firmwareModel: 'demo_v1' };
const flash = { ...list, operation: 'listFlashFirmware' };
const release = { version: '1.0', url: 'https://example.invalid/release.bin' };
const model = {
	model: get.firmwareModel,
	label: 'Demo',
	chip_family: 'Demo',
	latest: release.version,
	url: release.url,
	versions: [release],
};
const empty = {
	...model,
	model: 'other',
	chip_family: null,
	latest: null,
	url: null,
	versions: [],
};
const kit = {
	keyname: 'kit',
	label: 'Kit',
	chipFamily: 'Demo',
	versions: [{ ...release, elf_url: 'https://example.invalid/debug.elf' }],
};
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
	return { calls, context, run: async () => (await new Trmnl().execute.call(context))[0] };
}

describe('Public firmware catalogs', () => {
	it('exposes a model only for Get Firmware and hides account credentials', () => {
		const description = new Trmnl().description;
		for (const typeVersion of [1, 1.1, 1.2, 1.3])
			for (const p of [list, get, flash]) {
				const n = reloadNode({
					parameters: { deviceId: '88', modelName: 'stale', ...get, ...p },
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
	it('makes one public GET without redirects or any firmware download', async () => {
		for (const [p, data, path] of [
			[list, [model], ''],
			[get, model, '/demo_v1'],
			[flash, { models: [kit] }, '/flash'],
		]) {
			const t = setup(p, [ok(data)]);
			await t.run();
			assert.equal(t.calls.length, 1);
			const [req] = t.calls;
			assert.equal(req.method, 'GET');
			assert.equal(req.url, 'https://trmnl.com/api/firmware' + path);
			assert.equal(req.disableFollowRedirect, true);
			assert.equal(req.headers, undefined);
		}
	});
	it('returns one item per model, including unreleased models and optional debug links', async () => {
		for (const [p, data, rows] of [
			[list, [model, empty], [model, empty]],
			[get, model, [model]],
			[
				flash,
				{ models: [kit, { ...kit, keyname: 'alt', versions: [release] }] },
				[kit, { ...kit, keyname: 'alt', versions: [release] }],
			],
		]) {
			assert.deepEqual(
				await setup(p, [ok(data)]).run(),
				rows.map((json) => ({ json, pairedItem: { item: 0 } })),
			);
		}
	});
	it('preserves literal spaces in public flash filenames without fetching the build', async () => {
		const row = {
			...kit,
			versions: [{ version: '1.0', url: 'https://example.invalid/flash/Demo Build 1.0.bin' }],
		};
		const t = setup(flash, [ok({ models: [row] })]);
		assert.deepEqual((await t.run())[0].json, row);
		assert.equal(t.calls.length, 1);
	});
	it('rejects invalid path segments and expression failures before HTTP', async () => {
		for (const firmwareModel of [
			' ',
			null,
			{},
			[],
			71,
			'../x',
			'x/y',
			'x%2Fy',
			'.',
			'x?y',
			'x#y',
			'FLASH',
			'flash',
			'x.json',
			'x\\y',
		]) {
			const t = setup({ ...get, firmwareModel });
			await assert.rejects(t.run, NodeOperationError);
			assert.equal(t.calls.length, 0);
		}
		const t = setup(get);
		const param = t.context.getNodeParameter;
		t.context.getNodeParameter = (name, ...args) => {
			if (name === 'firmwareModel') throw new Error('private');
			return param(name, ...args);
		};
		await assert.rejects(t.run, /Could not evaluate Firmware Model/);
		assert.equal(t.calls.length, 0);
	});
	it('rejects mismatches, ambiguous releases and malformed lists as a whole', async () => {
		for (const [p, data] of [
			[get, empty],
			[get, { ...model, latest: 'unknown' }],
			[get, { ...model, latest: null }],
			[get, { ...model, url: null }],
			[get, { ...model, url: 'https://example.invalid/other.bin' }],
			[get, { ...model, versions: [release, release] }],
			[get, { ...model, chip_family: 77 }],
			[list, [model, model]],
			[list, [model, { ...empty, url: release.url }]],
			[list, []],
			[list, { models: [model] }],
			[flash, [kit]],
			[flash, { models: [kit, kit] }],
			[flash, { models: [{ ...kit, chipFamily: null }] }],
			[
				flash,
				{ models: [{ ...kit, versions: [{ ...release, elf_url: 'http://example.invalid' }] }] },
			],
			...[
				'javascript:bad',
				'https://',
				'https:///example.invalid/file',
				'https://demo@example.invalid/file',
				'https://example.invalid/path ',
				'https://example.invalid/path\nsegment',
			].map((url) => [
				list,
				[model, { ...empty, latest: '1.0', url, versions: [{ ...release, url }] }],
			]),
		]) {
			await assert.rejects(setup(p, [ok(data)]).run, NodeApiError);
		}
	});
	it('keeps pairing through errors without exposing response text', async () => {
		const batch = [get, { ...get, firmwareModel: ' other ' }];
		const t = setup(
			get,
			[{ statusCode: 429, headers: { 'retry-after': '7' }, body: { error: 'private' } }, ok(empty)],
			{
				continueOnFail: true,
				inputItems: batch.map(() => ({ json: {} })),
				parametersByItem: batch,
			},
		);
		const [first, second] = await t.run();
		assert.equal(first.pairedItem.item, 0);
		assert.match(first.json.error, /firmware catalog/);
		assert.equal(first.json.retryAfter, '7');
		assert.ok(!JSON.stringify(first).includes('private'));
		assert.deepEqual(second, { json: empty, pairedItem: { item: 1 } });
		assert.equal(t.calls[1].url, 'https://trmnl.com/api/firmware/other');
	});
});
