import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, reloadNode } from './helpers/execute-node.mjs';
const params = {
	resource: 'pluginSetting',
	operation: 'uploadImage',
	pluginSettingId: '71',
	imageBinaryProperty: 'screen',
	confirmUploadImage: true,
};
const receipt = { operation: 'uploadImage', id: 71, success: true };
const secret = 'synthetic-private-data';
const ok = (data) => ({ statusCode: 200, body: { data } });
const message = { message: secret };
const png = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUAAScY42YAAAAASUVORK5CYII=',
	'base64',
);
const jpeg = Buffer.from([255, 216, 255, 224, 0, 2, 255, 217]);
const webp = Buffer.alloc(28);
webp.write('RIFF');
webp.writeUInt32LE(20, 4);
webp.write('WEBPVP8L', 8);
webp.writeUInt32LE(8, 16);
const first = '2026-03-31T12:15:00Z';
const second = '2026-03-31T12:30:00Z';
function setup(parameters = params, bytes = png, replies = [ok(message)], opts = {}) {
	const { context } = createExecuteContext({
		parameters,
		continueOnFail: true,
		typeVersion: 1.3,
		...opts,
	});
	const calls = [],
		reads = [];
	Object.assign(context.helpers, {
		assertBinaryData: (i, field) => ({
			data: bytes.toString('base64'),
			fileName: secret,
			mimeType: 'application/octet-stream',
		}),
		getBinaryDataBuffer: async (i, field) => {
			reads.push([i, field]);
			return bytes;
		},
		httpRequestWithAuthentication: async (auth, req, options) => {
			const reply = replies[calls.length];
			calls.push({ auth, req, key: options.credentialsDecrypted.data.apiKey });
			if (reply instanceof Error) throw reply;
			return reply;
		},
	});
	return { context, calls, reads, run: async () => (await new Trmnl().execute.call(context))[0] };
}
describe('Plugin Setting Upload Image', () => {
	it('rejects broken dimensions, missing end markers and oversized WebP chunks', async () => {
		const zeroWidth = Buffer.from(png);
		zeroWidth.writeUInt32BE(0, 16);
		const inconsistent = Buffer.from(webp);
		inconsistent.writeUInt32LE(20, 16);
		for (const bytes of [zeroWidth, inconsistent, png.subarray(0, -10), jpeg.subarray(0, -1)]) {
			const { run, calls } = setup(params, bytes);
			assert.ok((await run())[0].json.error);
			assert.equal(calls.length, 0);
		}
	});
	it('exposes a separate binary field and a fixed confirmation with retries off', () => {
		const field = new Trmnl().description.properties.find((p) => p.name === 'confirmUploadImage');
		assert.equal(field.noDataExpression, true);
		assert.equal(field.default, false);
		for (const typeVersion of [1, 1.1, 1.2, 1.3]) {
			const saved = reloadNode({
				typeVersion,
				parameters: {
					...params,
					archiveBinaryProperty: secret,
					confirmPluginImport: true,
					confirmGenerateFeaturedImage: true,
					pluginSettingUuid: secret,
				},
			}).parameters;
			assert.deepEqual(saved, params);
		}
	});
	it('sends one account request for PNG, JPEG and WebP and returns only a receipt', async () => {
		for (const bytes of [png, jpeg, webp]) {
			const { calls, reads, run } = setup(
				params,
				bytes,
				[ok({ ...message, image_base64: secret })],
				{ continueOnFail: false },
			);
			assert.deepEqual(await run(), [{ json: receipt, pairedItem: { item: 0 } }]);
			assert.deepEqual(reads, [[0, 'screen']]);
			assert.equal(calls.length, 1);
			const [{ auth, req, key }] = calls;
			assert.equal(auth, 'trmnlAccountApi');
			assert.equal(key, 'user_test');
			assert.equal(req.method, 'POST');
			assert.equal(req.url, 'https://trmnl.com/api/plugin_settings/71/image');
			assert.ok(req.ignoreHttpStatusErrors && req.returnFullResponse && req.disableFollowRedirect);
			assert.deepEqual(req.body, { image_base64: bytes.toString('base64') });
		}
	});
	it('checks stored size before reading and returns valid optional check-in times', async () => {
		for (const times of [
			{ next_check_in_at: first },
			{ next_check_in_at: first, following_check_in_at: second },
		]) {
			const { context, run } = setup(params, png, [ok({ ...message, ...times })]);
			context.helpers.assertBinaryData = () => ({ id: 'store', data: 'filesystem-v2' });
			context.helpers.getBinaryMetadata = async (id) => {
				assert.equal(id, 'store');
				return { fileSize: png.length };
			};
			assert.deepEqual((await run())[0].json, { ...receipt, ...times });
		}
	});
	it('stops invalid inputs and unsafe confirmation values before reading bytes', async () => {
		for (const change of [
			{ pluginSettingId: '71/other' },
			{ pluginSettingId: [71] },
			{ pluginSettingId: 0 },
			{ imageBinaryProperty: ' ' },
			{ imageBinaryProperty: [] },
			{ confirmUploadImage: false },
			{ confirmUploadImage: '={{true}}' },
			{ confirmUploadImage: 1 },
		]) {
			const { calls, reads, run } = setup({ ...params, ...change });
			assert.ok((await run())[0].json.error);
			assert.equal(reads.length + calls.length, 0);
		}
		const { context, run, calls, reads } = setup();
		context.getNode().retryOnFail = true;
		assert.match((await run())[0].json.error, /Retry On Fail/);
		assert.equal(reads.length + calls.length, 0);
	});
	it('rejects unknown, mismatched and oversized inputs without a transfer', async () => {
		for (const binary of [
			{ id: 'store', bytes: 10485761 },
			{ id: 'store', bytes: 0 },
			{ id: 'store', bytes: 1.1 },
			{ id: 'store' },
			{ bytes: 1, data: png.toString('base64') },
		]) {
			const { run, context, calls, reads } = setup();
			context.helpers.assertBinaryData = () => binary;
			context.helpers.getBinaryMetadata = async () => ({});
			assert.ok((await run())[0].json.error);
			assert.equal(calls.length + reads.length, 0);
		}
		for (const bytes of [
			Buffer.alloc(0),
			Buffer.from('<svg></svg>'),
			png.subarray(0, 32),
			jpeg.subarray(0, 4),
			webp.subarray(0, 24),
			Buffer.alloc(44),
		]) {
			const { calls, run } = setup(params, bytes);
			assert.ok((await run())[0].json.error);
			assert.equal(calls.length, 0);
		}
		const { context, run, calls } = setup();
		context.helpers.assertBinaryData = () => ({ id: 'store', bytes: png.length + 1 });
		assert.ok((await run())[0].json.error);
		assert.equal(calls.length, 0);
	});
	it('keeps storage and expression errors out of failed items', async () => {
		for (const field of ['imageBinaryProperty', 'pluginSettingId', 'binary']) {
			const { context, run, calls } = setup();
			const read = context.getNodeParameter;
			context.getNodeParameter = (name, ...args) => {
				if (name === field) throw new Error(secret);
				return read(name, ...args);
			};
			context.helpers.getBinaryDataBuffer = async () => {
				throw new Error(secret);
			};
			const [item] = await run();
			assert.ok(item.json.error);
			assert.equal(JSON.stringify(item).includes(secret), false);
			assert.equal(calls.length, 0);
		}
	});
	it('rejects unexpected acknowledgments without replay or response text', async () => {
		for (const reply of [
			ok({}),
			ok({ message: ' ' }),
			ok({ ...message, success: false }),
			ok({ ...message, next_check_in_at: 'invalid' }),
			ok({ ...message, following_check_in_at: first }),
			ok({ ...message, next_check_in_at: second, following_check_in_at: first }),
			{ statusCode: 200, body: { error: secret, data: message } },
			{ ...ok(message), statusCode: 201 },
			{ statusCode: 503, body: secret },
			new Error(secret),
		]) {
			const { run, calls } = setup(params, png, [reply]);
			const [item] = await run();
			assert.match(item.json.error, /Webhook Image/);
			assert.equal(JSON.stringify(item).includes(secret), false);
			assert.equal(calls.length, 1);
		}
	});
	it('pairs rate limits, validation failures and successes with each credential', async () => {
		const keys = ['one', 'two', 'three'];
		const { calls, reads, run } = setup(
			params,
			png,
			[
				{ statusCode: 429, headers: { 'retry-after': '20' }, body: secret },
				{ statusCode: 422, body: secret },
				ok(message),
			],
			{
				inputItems: keys.map(() => ({ json: {} })),
				credentialsByItem: keys.map((apiKey) => ({ trmnlAccountApi: { apiKey } })),
			},
		);
		const rows = await run();
		assert.deepEqual(
			rows.map((row) => row.pairedItem.item),
			[0, 1, 2],
		);
		assert.equal(rows[0].json.retryAfter, '20');
		assert.match(rows[0].json.error, /Retry On Fail off/);
		assert.match(rows[1].json.error, /dimensions/);
		assert.deepEqual(rows[2].json, receipt);
		assert.deepEqual(
			calls.map((c) => c.key),
			keys,
		);
		assert.deepEqual(
			reads.map(([i]) => i),
			[0, 1, 2],
		);
		assert.equal(JSON.stringify(rows).includes(secret), false);
	});
});
