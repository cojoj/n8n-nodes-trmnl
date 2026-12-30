import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { fileLimit } from '../dist/nodes/Trmnl/helpers/pluginFiles.js';
import { createExecuteContext, reloadNode } from './helpers/execute-node.mjs';

const { NodeApiError, NodeOperationError } = createRequire(import.meta.url)('n8n-workflow');
const plugin = { resource: 'pluginSetting', pluginSettingId: '71' };
const read = { ...plugin, operation: 'getFiles', confirmPluginExport: true };
const secret = 'synthetic-private-content';
const files = {
	'settings.yml': '---\nname: ' + secret + '\n',
	'full.liquid': '<div>{{ value }} • ✓</div>',
};
const original = { 'settings.yml': 'name: Original\n', 'shared.liquid': 'Shared' };
const change = {
	...plugin,
	operation: 'importFiles',
	confirmPluginImport: true,
	pluginFiles: JSON.stringify(files),
};
const ok = (data) => ({ statusCode: 200, body: { data } });
const target = { id: 71, 'read_only?': false, sync: { upload_allowed: true } };
const owned = ok([target]);
const before = ok({ files: original });
const ack = ok({ settings_yaml: files['settings.yml'] });
const after = ok({ files: { ...original, ...files } });
const replies = [owned, before, ack, after];
const url = 'https://trmnl.com/api/plugin_settings';

function setup(parameters, responses = [], options = {}) {
	const { context } = createExecuteContext({ parameters, typeVersion: 1.3, ...options });
	const calls = [];
	context.helpers.httpRequestWithAuthentication = async (auth, request, opts) => {
		calls.push({ ...request, auth, key: opts.credentialsDecrypted.data.apiKey });
		const reply = responses[calls.length - 1];
		if (reply instanceof Error) throw reply;
		return reply;
	};
	return {
		calls,
		context,
		run: async () => (await new Trmnl().execute.call(context))[0],
	};
}

describe('Plugin files and backups', () => {
	it('reloads only active fields and requires explicit fixed confirmation for each direction', async () => {
		for (const p of [read, change]) {
			for (const typeVersion of [1, 1.1, 1.2, 1.3]) {
				assert.deepEqual(
					reloadNode({ parameters: { ...read, ...change, ...p }, typeVersion }).parameters,
					p,
				);
			}
			const key = p.confirmPluginImport ? 'confirmPluginImport' : 'confirmPluginExport';
			const prop = new Trmnl().description.properties.find((x) => x.name === key);
			assert.equal(prop.noDataExpression, true);
			assert.equal(prop.default, false);
			for (const value of [false, undefined, '={{ true }}', 1]) {
				const t = setup({ ...p, [key]: value });
				await assert.rejects(t.run, NodeOperationError);
				assert.deepEqual(t.calls, []);
			}
		}
	});
	it('exports only the approved file map', async () => {
		const text = setup(read, [ok({ files, ignored: 'other' })]);
		assert.deepEqual(await text.run(), [{ json: { id: 71, files }, pairedItem: { item: 0 } }]);
		assert.equal(text.calls[0].url, url + '/71/files');
		assert.equal(text.calls.length, 1);
		assert.equal(text.calls[0].disableFollowRedirect, true);
		assert.equal(text.calls[0].method, 'GET');
	});
	it('sends one scoped import, preserves omitted markup and verifies through a separate read', async () => {
		for (const p of [change, { ...change, pluginFiles: files }]) {
			const { run, calls } = setup(p, replies);
			const [result] = await run();
			assert.deepEqual(result.json, {
				operation: p.operation,
				id: 71,
				success: true,
				fileNames: Object.keys(files),
			});
			assert.deepEqual(
				calls.map((c) => [c.method, c.url]),
				[
					['GET', url],
					['GET', url + '/71/files'],
					['PUT', url + '/71/files'],
					['GET', url + '/71/files'],
				],
			);
			assert.ok(
				calls.every(
					(c) =>
						c.disableFollowRedirect && c.ignoreHttpStatusErrors && c.auth === 'trmnlAccountApi',
				),
			);
			assert.deepEqual(calls[2].body, { files });
		}
	});
	it('checks the requested settings even when the response and readback agree', async () => {
		for (const p of [change, { ...change, pluginFiles: files }]) {
			for (const yaml of [original['settings.yml'], 'name: Other\n', 'name: Wrong\n' + secret]) {
				const t = setup(p, [
					owned,
					before,
					ok({ settings_yaml: yaml }),
					ok({ files: { ...original, ...files, 'settings.yml': yaml } }),
				]);
				await assert.rejects(t.run, /Get Files/);
				assert.equal(t.calls.length, 4);
			}
			const yaml = 'name: ' + secret + '\r\n';
			const saved = ok({ files: { ...original, ...files, 'settings.yml': yaml } });
			const t = setup(p, [owned, saved, ok({ settings_yaml: yaml }), saved]);
			assert.equal((await t.run())[0].json.success, true);
		}
	});
	it('requires explicit upload access and a writable account plugin before import', async () => {
		for (const row of [
			{ id: 71 },
			{ ...target, 'read_only?': true },
			{ ...target, 'read_only?': 'false' },
			{ ...target, sync: null },
			{ ...target, sync: { upload_allowed: false } },
			{ ...target, sync: { upload_allowed: 'true' } },
		]) {
			for (const p of [change, { ...change, pluginFiles: files }]) {
				const t = setup(p, [ok([row])]);
				await assert.rejects(t.run, /permits uploads/);
				assert.deepEqual(
					t.calls.map((c) => c.method),
					['GET'],
				);
			}
		}
	});
	it('counts retained Liquid files but excludes replaced files from the projected size', async () => {
		const large = 'é'.repeat(fileLimit / 2 - 15);
		for (const p of [change, { ...change, pluginFiles: files }]) {
			const t = setup(p, [owned, ok({ files: { ...original, 'shared.liquid': large } })]);
			await assert.rejects(t.run, /together exceed/);
			assert.deepEqual(
				t.calls.map((c) => c.method),
				['GET', 'GET'],
			);
			const replaced = setup(p, [
				owned,
				ok({ files: { ...original, 'full.liquid': large } }),
				ack,
				after,
			]);
			assert.equal((await replaced.run())[0].json.success, true);
		}
	});
	it('rejects invalid IDs, unsupported names, blank settings, invalid UTF-8 and duplicate keys before HTTP', async () => {
		for (const p of [
			{ ...change, pluginSettingId: '../1' },
			...[
				null,
				[],
				{},
				'{"settings.yml":"a","settings.yml":"b"}',
				{ ...files, 'settings.yml': ' ' },
				{ ...files, 'full.liquid': false },
				{ ...files, 'full.liquid': '\ud800' },
				{ ...files, 'full.liquid': '\0' },
				{ ...files, '../other.liquid': 'unsafe' },
				{ ...files, 'settings.yaml': 'invalid' },
				{ ...files, 'quadrant.liquid': 'a'.repeat(fileLimit) },
			].map((pluginFiles) => ({ ...change, pluginFiles })),
		]) {
			const t = setup(p);
			await assert.rejects(t.run, NodeOperationError);
			assert.equal(t.calls.length, 0);
		}
		for (const p of [change, { ...change, pluginFiles: files }]) {
			const t = setup(p);
			t.context.getNode().retryOnFail = true;
			await assert.rejects(t.run, /Retry On Fail/);
			assert.equal(t.calls.length, 0);
		}
	});
	it('rejects missing ownership, unexpected responses and incomplete readbacks without replay', async () => {
		for (const [responses, writes] of [
			[[ok([])], 0],
			[[ok([target, target])], 0],
			[[ok([null])], 0],
			[[owned, ok({ files: {} })], 0],
			[[owned, before, { statusCode: 401 }], 1],
			[[owned, before, ok({ settings_yaml: '' })], 1],
			[[owned, before, ok({ success: false, settings_yaml: secret })], 1],
			[[owned, before, ack, ok({ files })], 1],
			[[owned, before, ack, ok({ files: { ...original, ...files, 'settings.yml': 'wrong' } })], 1],
			[[owned, before, ack, ok({ files: { ...original, ...files, 'full.liquid': 'wrong' } })], 1],
			[[owned, before, ack, { statusCode: 429, headers: { 'retry-after': '9' } }], 1],
		]) {
			for (const p of [change, { ...change, pluginFiles: files }]) {
				const { calls, run } = setup(p, responses, { continueOnFail: true });
				const [result] = await run();
				assert.ok(result.json.error);
				assert.equal(calls.filter((c) => c.method !== 'GET').length, writes);
				if (writes) assert.match(result.json.error, /Get Files/);
			}
		}
	});
	it('keeps backup content out of execution errors', async () => {
		for (const t of [
			setup(change, [owned, before, new Error(secret)]),
			setup(change, [owned, before, { statusCode: 422, body: { error: secret } }]),
			setup(read, [ok({ files: { ...files, other: secret } })]),
		]) {
			await assert.rejects(t.run, (e) => {
				assert.ok(e instanceof NodeOperationError || e instanceof NodeApiError);
				assert.equal('pluginFiles' in e.node.parameters, false);
				assert.equal(JSON.stringify({ ...e }).includes(secret), false);
				return true;
			});
		}
		const local = setup(change);
		const readParam = local.context.getNodeParameter;
		local.context.getNodeParameter = (name, ...args) => {
			if (name === 'pluginFiles') throw new Error(secret);
			return readParam(name, ...args);
		};
		await assert.rejects(local.run, /Could not evaluate/);
		assert.equal(local.calls.length, 0);
	});
	it('pairs each input with the correct credential through a failed write and a successful import', async () => {
		const t = setup(
			change,
			[
				owned,
				before,
				{ statusCode: 429, headers: { 'retry-after': '7' }, body: { error: secret } },
				...replies,
			],
			{
				continueOnFail: true,
				inputItems: [{ json: {} }, { json: {} }],
				credentialsByItem: ['first', 'second'].map((apiKey) => ({ trmnlAccountApi: { apiKey } })),
			},
		);
		const result = await t.run();
		assert.deepEqual(
			result.map((r) => r.pairedItem.item),
			[0, 1],
		);
		assert.equal(result[0].json.retryAfter, '7');
		assert.equal(result[1].json.success, true);
		assert.equal(JSON.stringify(result).includes(secret), false);
		assert.deepEqual(
			t.calls.map((c) => c.key),
			['first', 'first', 'first', 'second', 'second', 'second', 'second'],
		);
	});
});
