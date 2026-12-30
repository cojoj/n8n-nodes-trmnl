import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { crc32, deflateRawSync } from 'node:zlib';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { archiveFiles, archiveRequest } from '../dist/nodes/Trmnl/helpers/pluginArchive.js';
import { fileLimit } from '../dist/nodes/Trmnl/helpers/pluginFiles.js';
import { createExecuteContext, reloadNode } from './helpers/execute-node.mjs';

const { NodeApiError, NodeOperationError } = createRequire(import.meta.url)('n8n-workflow');
const plugin = { resource: 'pluginSetting', pluginSettingId: '71' };
const read = { ...plugin, operation: 'getFiles', confirmPluginExport: true };
const download = { ...read, operation: 'downloadArchive' };
const upload = {
	...plugin,
	operation: 'uploadArchive',
	confirmPluginImport: true,
	archiveBinaryProperty: 'backup',
};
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

// Build small synthetic ZIPs with or without the ZIP64 size fields used by TRMNL.
function zip(entries = Object.entries(files), { stored = false, wide = true } = {}) {
	const local = [],
		central = [];
	let offset = 0;
	for (const [name, value] of entries) {
		const filename = Buffer.from(name);
		const bytes = Buffer.from(value);
		const compressed = stored ? bytes : deflateRawSync(bytes);
		const extra = Buffer.alloc(wide ? 20 : 0);
		if (wide) {
			extra.writeUInt16LE(1);
			extra.writeUInt16LE(16, 2);
			extra.writeUInt32LE(bytes.length, 4);
			extra.writeUInt32LE(compressed.length, 12);
		}
		const header = Buffer.alloc(30);
		header.writeUInt32LE(0x04034b50);
		header.writeUInt16LE(wide ? 45 : 20, 4);
		header.writeUInt16LE(stored ? 0 : 8, 8);
		header.writeUInt32LE(crc32(bytes), 14);
		header.writeUInt32LE(wide ? 0xffffffff : compressed.length, 18);
		header.writeUInt32LE(wide ? 0xffffffff : bytes.length, 22);
		header.writeUInt16LE(filename.length, 26);
		header.writeUInt16LE(extra.length, 28);
		const record = Buffer.alloc(46);
		record.writeUInt32LE(0x02014b50);
		header.copy(record, 6, 4);
		record.writeUInt32LE(offset, 42);
		central.push(record, filename, extra);
		local.push(header, filename, extra, compressed);
		offset += header.length + filename.length + extra.length + compressed.length;
	}
	const directory = Buffer.concat(central);
	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50);
	end.writeUInt16LE(entries.length, 8);
	end.writeUInt16LE(entries.length, 10);
	end.writeUInt32LE(directory.length, 12);
	end.writeUInt32LE(offset, 16);
	return Buffer.concat([...local, directory, end]);
}
const archive = zip();
const binary = { statusCode: 200, body: archive };
function setup(parameters, responses = [], input = archive, options = {}) {
	const { context } = createExecuteContext({ parameters, typeVersion: 1.3, ...options });
	const calls = [],
		reads = [],
		stored = [];
	context.helpers.httpRequestWithAuthentication = async (auth, request, opts) => {
		calls.push({ ...request, auth, key: opts.credentialsDecrypted.data.apiKey });
		const reply = responses[calls.length - 1];
		if (reply instanceof Error) throw reply;
		return reply;
	};
	const source = Buffer.isBuffer(input) ? input : archive;
	context.helpers.assertBinaryData = () => ({
		data: source.toString('base64'),
		bytes: source.length,
	});
	context.helpers.getBinaryDataBuffer = async (i, name) => {
		reads.push([i, name]);
		if (input instanceof Error) throw input;
		return input;
	};
	context.helpers.prepareBinaryData = async (bytes, name, mimeType) => {
		stored.push([bytes, name, mimeType]);
		return { data: 'stored', mimeType, fileName: name };
	};
	return {
		calls,
		reads,
		stored,
		context,
		run: async () => (await new Trmnl().execute.call(context))[0],
	};
}

describe('Plugin files and backups', () => {
	it('reloads only active fields and requires explicit fixed confirmation for each direction', async () => {
		for (const p of [read, download, change, upload]) {
			for (const typeVersion of [1, 1.1, 1.2, 1.3]) {
				assert.deepEqual(
					reloadNode({ parameters: { ...read, ...upload, ...change, ...p }, typeVersion })
						.parameters,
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
				assert.deepEqual([t.calls, t.reads], [[], []]);
			}
		}
	});
	it('exports only the approved file map or the original ZIP as binary data', async () => {
		const text = setup(read, [ok({ files, ignored: 'other' })]);
		assert.deepEqual(await text.run(), [{ json: { id: 71, files }, pairedItem: { item: 0 } }]);
		assert.equal(text.calls[0].url, url + '/71/files');
		const data = setup(download, [binary]);
		const [result] = await data.run();
		assert.deepEqual(data.stored, [[archive, 'trmnl-plugin-71.zip', 'application/zip']]);
		assert.deepEqual(result.json, { id: 71 });
		assert.equal(result.binary.data.data, 'stored');
		assert.equal(data.calls[0].url, url + '/71/archive');
		assert.equal(data.calls[0].encoding, 'arraybuffer');
		assert.equal(data.calls[0].json, false);
		assert.equal(data.calls[0].maxResponseBodyBytes, fileLimit);
		for (const t of [text, data]) {
			assert.equal(t.calls.length, 1);
			assert.equal(t.calls[0].disableFollowRedirect, true);
			assert.equal(t.calls[0].method, 'GET');
		}
	});
	it('sends one scoped import, preserves omitted markup and verifies through a separate read', async () => {
		for (const p of [change, { ...change, pluginFiles: files }, upload]) {
			const { run, calls, reads } = setup(p, replies);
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
					p === upload ? ['POST', url + '/71/archive'] : ['PUT', url + '/71/files'],
					['GET', url + '/71/files'],
				],
			);
			assert.ok(
				calls.every(
					(c) =>
						c.disableFollowRedirect && c.ignoreHttpStatusErrors && c.auth === 'trmnlAccountApi',
				),
			);
			if (p === upload) {
				assert.deepEqual(reads, [[0, 'backup']]);
				const boundary = calls[2].headers['Content-Type'].split('boundary=')[1];
				const start = Buffer.from(
					'--' +
						boundary +
						'\r\nContent-Disposition: form-data; name="file"; filename="plugin.zip"\r\nContent-Type: application/zip\r\n\r\n',
				);
				assert.deepEqual(
					calls[2].body,
					Buffer.concat([start, archive, Buffer.from('\r\n--' + boundary + '--\r\n')]),
				);
			} else assert.deepEqual(calls[2].body, { files });
		}
	});
	it('checks the requested settings even when the response and readback agree', async () => {
		for (const p of [change, upload]) {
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
			for (const p of [change, upload]) {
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
		for (const p of [change, upload]) {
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
	it('uses the exact binary property and rejects known oversized inputs before loading them', async () => {
		const key = ' backup ';
		const t = setup({ ...upload, archiveBinaryProperty: key }, replies);
		t.context.helpers.assertBinaryData = (i, name) =>
			({ backup: { bytes: 0 }, [key]: { data: archive.toString('base64') } })[name];
		assert.equal((await t.run())[0].json.success, true);
		assert.deepEqual(t.reads, [[0, key]]);
		for (const meta of [
			{ id: 'stored', bytes: fileLimit + 1 },
			{ bytes: 42, data: 'a'.repeat(Math.ceil((fileLimit * 4) / 3) + 4) },
			{ data: 'a'.repeat(Math.ceil((fileLimit * 4) / 3) + 4) },
			{ id: 'stored' },
		]) {
			const u = setup(upload);
			u.context.helpers.assertBinaryData = () => meta;
			u.context.helpers.getBinaryMetadata = async () => ({ fileSize: fileLimit + 1 });
			await assert.rejects(u.run, /10 MiB/);
			assert.deepEqual([u.reads, u.calls], [[], []]);
		}
		const stored = setup(upload, replies);
		stored.context.helpers.assertBinaryData = () => ({ id: 'stored' });
		stored.context.helpers.getBinaryMetadata = async () => ({ fileSize: archive.length });
		assert.equal((await stored.run())[0].json.success, true);
		assert.deepEqual(stored.reads, [[0, 'backup']]);
	});
	it('chooses a multipart boundary outside the archive and rejects exhausted choices', () => {
		const prefix = '----n8n-trmnl-archive';
		const body = zip([['settings.yml', prefix]], { stored: true });
		const request = archiveRequest(body);
		assert.equal(request.headers['Content-Type'], 'multipart/form-data; boundary=' + prefix + 'x');
		assert.ok(request.body.includes(body));
		assert.equal(archiveRequest(Buffer.from(prefix + 'x'.repeat(70))), undefined);
	});
	it('rejects a valid ZIP when storage returns a different size before any HTTP request', async () => {
		for (const bytes of [archive.length - 1, archive.length + 1]) {
			const t = setup(upload, replies);
			t.context.helpers.assertBinaryData = () => ({ id: 'store', bytes });
			await assert.rejects(t.run, /ZIP/);
			assert.deepEqual(t.reads, [[0, 'backup']]);
			assert.equal(t.calls.length, 0);
		}
	});
	it('rejects a changed inline ZIP before the ownership read', async () => {
		const t = setup(upload, replies);
		t.context.helpers.assertBinaryData = () => ({ data: archive.subarray(1).toString('base64') });
		await assert.rejects(t.run, /ZIP/);
		assert.equal(t.calls.length, 0);
	});
	it('rejects invalid IDs, unsupported names, blank settings, invalid UTF-8 and duplicate keys before HTTP', async () => {
		for (const p of [
			{ ...change, pluginSettingId: '../1' },
			{ ...upload, archiveBinaryProperty: ' ' },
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
		for (const p of [upload, change]) {
			const t = setup(p);
			t.context.getNode().retryOnFail = true;
			await assert.rejects(t.run, /Retry On Fail/);
			assert.equal(t.calls.length, 0);
			assert.equal(t.reads.length, 0);
		}
	});
	it('checks both ZIP headers, compressed data, text encoding, sizes and checksums', async () => {
		for (const wide of [true, false]) {
			for (const stored of [true, false]) {
				assert.deepEqual(await archiveFiles(zip(undefined, { wide, stored })), files);
			}
		}
		const changed = (modify) => {
			const copy = Buffer.from(archive);
			modify(copy, copy.readUInt32LE(copy.length - 6));
			return copy;
		};
		const broken = [
			new Error(secret),
			Buffer.from('not a zip'),
			Buffer.alloc(fileLimit + 1),
			archive.subarray(0, archive.length - 1),
			zip([['full.liquid', 'abc']]),
			zip([...Object.entries(files), ['settings.yml', secret]]),
			zip([...Object.entries(files), ['../shared.liquid', secret]]),
			zip([['settings.yml', Buffer.from([255])]]),
			changed((b) => b.writeUInt16LE(1, 6)),
			changed((b) => b.writeUInt16LE(20, 4)),
			changed((b, d) => b.writeUInt32LE(0x10, d + 38)),
			changed((b) => b.writeUInt8(0, 30)),
			changed((b) => b.writeUInt32LE(1, 42 + 4)),
			changed((b, d) => b.writeUInt32LE(1, d + 42)),
			changed((b, d) => b.writeUInt32LE(0xa0000000, d + 38)),
			changed((b, d) => {
				b.writeUInt32LE(0, 14);
				b.writeUInt32LE(0, d + 16);
			}),
			changed((b, d) => {
				b.writeUInt16LE(1, 6);
				b.writeUInt16LE(1, d + 8);
			}),
			changed((b, d) => {
				b.writeUInt16LE(12, 8);
				b.writeUInt16LE(12, d + 10);
			}),
			changed((b) => b.writeUInt8(255, 62)),
			...[1, fileLimit + 1, 800].map((n) =>
				changed((b, d) => {
					b.writeUInt32LE(n, 46);
					b.writeUInt32LE(n, d + 62);
				}),
			),
		];
		for (const input of broken) {
			const t = setup(upload, [], input);
			await assert.rejects(t.run, NodeOperationError);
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
			for (const p of [upload, change]) {
				const { calls, run } = setup(p, responses, archive, { continueOnFail: true });
				const [result] = await run();
				assert.ok(result.json.error);
				assert.equal(calls.filter((c) => c.method !== 'GET').length, writes);
				if (writes) assert.match(result.json.error, /Get Files/);
			}
		}
	});
	it('keeps backup content and binary errors out of execution errors', async () => {
		for (const t of [
			setup(change, [owned, before, new Error(secret)]),
			setup(change, [owned, before, { statusCode: 422, body: { error: secret } }]),
			setup(upload, [], new Error(secret)),
			setup(download, [{ statusCode: 200, body: Buffer.from(secret) }]),
			setup(read, [ok({ files: { ...files, other: secret } })]),
		]) {
			await assert.rejects(t.run, (e) => {
				assert.ok(e instanceof NodeOperationError || e instanceof NodeApiError);
				assert.equal('pluginFiles' in e.node.parameters, false);
				assert.equal(JSON.stringify({ ...e }).includes(secret), false);
				return true;
			});
		}
		const store = setup(download, [binary]);
		store.context.helpers.prepareBinaryData = async () => {
			throw new Error(secret);
		};
		await assert.rejects(store.run, /Could not store/);
		const local = setup(change);
		const readParam = local.context.getNodeParameter;
		local.context.getNodeParameter = (name, ...args) => {
			if (name === 'pluginFiles') throw new Error(secret);
			return readParam(name, ...args);
		};
		await assert.rejects(local.run, /Could not evaluate/);
		assert.equal(local.calls.length, 0);
	});
	it('pairs binary input with the correct credential through a failed write and a successful import', async () => {
		const t = setup(
			upload,
			[
				owned,
				before,
				{ statusCode: 429, headers: { 'retry-after': '7' }, body: { error: secret } },
				...replies,
			],
			archive,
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
		assert.deepEqual(t.reads, [
			[0, 'backup'],
			[1, 'backup'],
		]);
		assert.deepEqual(
			t.calls.map((c) => c.key),
			['first', 'first', 'first', 'second', 'second', 'second', 'second'],
		);
	});
});
