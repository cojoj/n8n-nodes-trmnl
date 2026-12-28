import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, executeWith, reloadNode } from './helpers/execute-node.mjs';

const plugin = { resource: 'pluginSetting', pluginSettingId: '101' };
const list = { ...plugin, operation: 'listMarkupVersions' };
const read = { ...plugin, operation: 'getMarkupVersion', versionId: '12' };
const restore = { ...read, operation: 'restoreMarkupVersion' };
const start = { ...plugin, operation: 'startPreview' };
const get = { ...plugin, operation: 'getPreview', jobId: 'job-1' };
const root = 'https://trmnl.com/api/plugin_settings/101';
const size = 'markup_full';
const created_at = '2026-01-02T03:04:05Z';
const summary = { id: 12, created_at, bytes: 0, copied_from_plugin_setting_id: null };
const version = { id: 12, created_at, size, content: '{{ value }}', diff: '+{{ value }}' };
const restored = { success: true, size, version_id: 14 };
const pending = { job_id: 'job-1', status: 'pending' };
const png =
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const complete = { job_id: 'job-1', status: 'complete', preview_base64: png };
const response = (data, statusCode = 200) => ({ statusCode, body: { data } });

async function request(parameters, data, status) {
	const {
		requests,
		result: [[item]],
	} = await executeWith({ parameters, httpResponse: response(data, status) });
	assert.equal(requests.length, 1);
	const [{ authentication, options }] = requests;
	assert.equal(authentication, 'trmnlAccountApi');
	assert.equal(options.disableFollowRedirect, true);
	assert.equal(options.returnFullResponse, true);
	assert.equal(options.json, true);
	assert.deepEqual(item.pairedItem, { item: 0 });
	return { item, options };
}

describe('Plugin Setting development', () => {
	it('preserves expressions, size defaults and operation boundaries across save and reload', () => {
		const reload = (parameters) => reloadNode({ typeVersion: 1.3, parameters }).parameters;
		const expr = '={{ $json.data.id }}';
		assert.equal(reload(list).versionSize, size);
		assert.equal(reload(start).previewSize, size);
		assert.equal(reload({ ...read, compareTo: expr }).compareTo, expr);
		const write = reload({
			...restore,
			versionId: expr,
			versionSize: 'transform_js',
			compareTo: expr,
			jobId: expr,
			deviceModel: 'v2',
		});
		assert.equal(write.versionId, expr);
		assert.equal(write.versionSize, 'transform_js');
		for (const key of ['compareTo', 'jobId', 'deviceModel', 'previewSize', 'pluginSettingUuid'])
			assert.equal(write[key], undefined);
		assert.equal(reload({ ...get, jobId: expr }).jobId, expr);
		assert.equal(reload({ ...start, versionSize: 'transform_js' }).versionSize, undefined);
	});

	it('preserves empty and populated lists and only requests documented version sizes', async () => {
		const sizes = [
			'markup_full',
			'markup_half_horizontal',
			'markup_half_vertical',
			'markup_quadrant',
			'markup_shared',
			'tidbyt_canvas',
			'vestaboard_canvas',
			'vestaboard_note_canvas',
			'transform_js',
		];
		for (const versionSize of sizes) {
			const data = {
				size: versionSize,
				versions:
					versionSize === size
						? []
						: [summary, { ...summary, id: 11, copied_from_plugin_setting_id: 9 }],
			};
			const { item, options } = await request({ ...list, versionSize }, data);
			assert.deepEqual(item.json, { pluginSettingId: plugin.pluginSettingId, data });
			assert.equal(options.method, 'GET');
			assert.equal(options.url, root + '/markup/' + versionSize + '/versions');
			assert.equal(options.qs, undefined);
		}
	});

	it('reads literal source and diffs with an optional numeric comparison', async () => {
		for (const [compareTo, diff] of [
			['', ''],
			[7, version.diff],
			[' 7 ', version.diff],
		]) {
			const data = { ...version, diff };
			const { item, options } = await request({ ...read, pluginSettingId: 25, compareTo }, data);
			assert.deepEqual(item.json, { pluginSettingId: '25', data });
			assert.equal(
				options.url,
				'https://trmnl.com/api/plugin_settings/25/markup/markup_full/versions/12',
			);
			assert.equal(options.method, 'GET');
			assert.deepEqual(options.qs, compareTo ? { compare_to: 7 } : undefined);
		}
	});

	it('restores exactly once and distinguishes the selected and newly saved versions', async () => {
		const { item, options } = await request(
			{ ...restore, versionId: 12, compareTo: 'unused' },
			restored,
		);
		assert.equal(options.method, 'POST');
		assert.equal(options.url, root + '/markup/markup_full/versions/12/restore');
		assert.equal(options.qs, undefined);
		assert.equal(options.body, undefined);
		assert.deepEqual(item.json, {
			pluginSettingId: plugin.pluginSettingId,
			operation: restore.operation,
			versionId: 12,
			success: true,
			size,
			response: { data: restored },
		});
	});

	it('requests one preview and permits only the four screen layouts', async () => {
		for (const previewSize of [
			undefined,
			'markup_half_horizontal',
			'markup_half_vertical',
			'markup_quadrant',
		]) {
			const deviceModel = previewSize ? ' v2 ' : '';
			const { item, options } = await request(
				{ ...start, previewSize, deviceModel },
				{ ...pending, extra: 'private' },
				202,
			);
			assert.equal(options.method, 'POST');
			assert.equal(options.url, root + '/screenshots');
			assert.deepEqual(
				options.body,
				previewSize ? { size: previewSize, device_model: 'v2' } : { size },
			);
			assert.deepEqual(item.json, { pluginSettingId: plugin.pluginSettingId, data: pending });
		}
	});

	it('checks a pending preview once and keeps the job ID for the next check', async () => {
		const { item, options } = await request(get, pending, 202);
		assert.equal(options.method, 'GET');
		assert.equal(options.url, root + '/screenshots/job-1');
		assert.deepEqual(item.json, { pluginSettingId: plugin.pluginSettingId, data: pending });
		assert.equal(item.binary, undefined);
	});
	it('stores the PNG via n8n, with credentials and binary output paired to the right item', async () => {
		const { context } = createExecuteContext({
			parameters: get,
			inputItems: [{ json: {} }, { json: {} }],
			parametersByItem: [get, { ...get, jobId: 'job-2', pluginSettingId: '27' }],
			credentialsByItem: ['first', 'second'].map((apiKey) => ({ trmnlAccountApi: { apiKey } })),
		});
		const calls = [];
		context.helpers.httpRequestWithAuthentication = async (
			type,
			options,
			{ credentialsDecrypted },
		) => {
			calls.push([type, options.url, credentialsDecrypted.data.apiKey]);
			return calls.length === 1
				? response(pending, 202)
				: response({ ...complete, job_id: 'job-2', private: 'omit' });
		};
		const stored = { data: 'filesystem-v2', id: 'test-id', mimeType: 'image/png' };
		context.helpers.prepareBinaryData = async (bytes, name, mime) => {
			assert.deepEqual(bytes, Buffer.from(png, 'base64'));
			assert.equal(name, 'trmnl-preview.png');
			assert.equal(mime, 'image/png');
			return stored;
		};
		const [items] = await new Trmnl().execute.call(context);
		assert.deepEqual(calls, [
			['trmnlAccountApi', root + '/screenshots/job-1', 'first'],
			['trmnlAccountApi', 'https://trmnl.com/api/plugin_settings/27/screenshots/job-2', 'second'],
		]);
		assert.deepEqual(items, [
			{ json: { pluginSettingId: plugin.pluginSettingId, data: pending }, pairedItem: { item: 0 } },
			{
				json: { pluginSettingId: '27', data: { job_id: 'job-2', status: 'complete' } },
				binary: { data: stored },
				pairedItem: { item: 1 },
			},
		]);
	});

	it('rejects invalid expressions before sending a request', async () => {
		const invalid = [
			{ ...start, previewSize: 'transform_js' },
			{ ...start, deviceModel: ['v2'] },
			{ ...start, deviceModel: '../../' },
			{ ...list, versionSize: 'markup_full/../other' },
			{ ...list, versionSize: ['markup_full'] },
			{ ...restore, pluginSettingId: [1] },
		];
		for (const jobId of ['', '.', '..', 'a/b', 'a?b', '%2F', 12, ['ok']])
			invalid.push({ ...get, jobId });
		for (const id of [null, false, [], [1], '0', -1, 0, 1.5, '1e2', '../2', '9007199254740992']) {
			invalid.push({ ...read, compareTo: id }, { ...restore, versionId: id });
		}
		for (const parameters of invalid) {
			const {
				requests,
				result: [[item]],
			} = await executeWith({ parameters, continueOnFail: true });
			assert.equal(requests.length, 0);
			assert.match(item.json.error, /ID|Size|Device Model/);
		}
	});

	it('rejects malformed or mismatched successes without leaking bodies or replaying writes', async () => {
		for (const [parameters, data, code = 200] of [
			[list, { size, versions: [{ ...summary, bytes: -1 }] }],
			[list, { size, versions: [null] }],
			[list, { size, versions: [{ ...summary, copied_from_plugin_setting_id: 'abc' }] }],
			[list, { size, versions: {} }],
			[list, { size: 'markup_shared', versions: [] }],
			[read, { ...version, id: 17 }],
			[read, { ...version, diff: null }],
			[read, { ...version, content: null }],
			[restore, { ...restored, success: false }],
			[restore, { ...restored, version_id: 12 }],
			[restore, { ...restored, version_id: null }],
			[restore, restored, 202],
			[start, pending],
			[start, { ...pending, job_id: '../' }, 202],
			[start, complete, 202],
			[get, pending],
			[get, complete, 202],
			[get, { ...complete, job_id: 'job-2' }],
			[get, { ...complete, preview_base64: null }],
			[get, { ...complete, preview_base64: png.slice(0, 20) }],
			[get, { ...complete, preview_base64: png + '%' }],
			[get, { ...complete, preview_base64: png.slice(0, 80) + 'AAAA' }],
		]) {
			const {
				requests,
				result: [[item]],
			} = await executeWith({
				parameters,
				continueOnFail: true,
				httpResponse: response({ ...data, private: 'sensitive' }, code),
			});
			assert.equal(requests.length, 1);
			assert.match(item.json.error, /invalid response/);
			assert.equal(item.json.operation, parameters.operation);
			assert.doesNotMatch(JSON.stringify(item), /sensitive|iVBOR/);
		}
	});

	it('reports expired jobs, render failures, scoped permissions and ambiguous writes safely', async () => {
		for (const [parameters, statusCode, pattern] of [
			[get, 410, /expired/],
			[get, 422, /render/],
			[start, 422, /Device Model/],
			[start, 403, /permissions/],
			[read, 422, /version IDs/],
			[restore, 422, /Read-only/],
			[restore, 503, /List Markup Versions/],
			[start, 429, /rate limit/],
			[start, undefined, /allowance/],
		]) {
			const {
				requests,
				result: [[item]],
			} = await executeWith({
				parameters,
				continueOnFail: true,
				httpError: { statusCode, message: 'sensitive', response: { data: complete } },
			});
			assert.equal(requests.length, 1);
			assert.match(item.json.error, pattern);
			assert.equal(item.json.statusCode, statusCode);
			assert.doesNotMatch(JSON.stringify(item), /sensitive|iVBOR|job-1/);
		}
	});

	it('hides local binary storage errors', async () => {
		const { context } = createExecuteContext({
			parameters: get,
			httpResponse: response(complete),
			continueOnFail: true,
		});
		context.helpers.prepareBinaryData = async () => {
			throw new Error('sensitive path');
		};
		const [[item]] = await new Trmnl().execute.call(context);
		assert.match(item.json.error, /store the preview/);
		assert.doesNotMatch(JSON.stringify(item), /sensitive|iVBOR/);
	});
});

describe('Plugin Setting response boundaries', () => {
	it('uses UUIDs only for routing and drops undocumented response fields', async () => {
		const uuid = '00000000-0000-4000-8000-000000000001';
		for (const [parameters, data, status] of [
			[list, { size, versions: [{ ...summary, internal: uuid }] }, 200],
			[read, version, 200],
			[restore, restored, 200],
			[start, pending, 202],
			[get, pending, 202],
			[get, complete, 200],
		]) {
			const { context, requests } = createExecuteContext({
				parameters: { ...parameters, pluginSettingId: uuid },
				httpResponse: {
					statusCode: status,
					body: { internal: uuid, data: { ...data, internal: uuid } },
				},
			});
			context.helpers.prepareBinaryData = async () => ({ data: 'test', mimeType: 'image/png' });
			const [[item]] = await new Trmnl().execute.call(context);
			assert.equal(requests.length, 1);
			assert.ok(requests[0].options.url.includes('/plugin_settings/' + uuid + '/'));
			assert.equal(item.json.pluginSettingId, undefined);
			assert.equal(item.json.error, undefined);
			assert.ok(!JSON.stringify(item).includes(uuid));
		}
	});

	it('rejects duplicate, invalid and out-of-order versions before downstream selection', async () => {
		for (const versions of [
			[summary, summary],
			[{ ...summary, created_at: '2026-02-29T04:05:06Z' }],
			[summary, { ...summary, id: 13, created_at: '2026-01-03T03:04:05Z' }],
			Array.from({ length: 31 }, (_, i) => ({ ...summary, id: i + 1 })),
		]) {
			const {
				result: [[item]],
			} = await executeWith({
				parameters: list,
				httpResponse: response({ size, versions }),
				continueOnFail: true,
			});
			assert.match(item.json.error, /invalid response/);
			assert.equal(item.json.data, undefined);
		}
		const versions = Array.from({ length: 30 }, (_, i) => ({ ...summary, id: 30 - i }));
		assert.deepEqual((await request(list, { size, versions })).item.json.data.versions, versions);
		await assert.rejects(
			request(read, { ...version, created_at: 'not a date' }),
			/invalid response/,
		);
	});

	it('keeps literal content and empty diffs for a self-comparison', async () => {
		const data = { ...version, content: '={{ $json.secret }}', diff: '' };
		const { item, options } = await request({ ...read, compareTo: 12 }, data);
		assert.deepEqual(item.json.data, data);
		assert.deepEqual(options.qs, { compare_to: 12 });
	});

	it('rejects damaged chunks, missing image data and trailing bytes before binary storage', async () => {
		const original = Buffer.from(png, 'base64');
		const corrupt = Buffer.from(original);
		corrupt[44] ^= 1;
		const overrun = Buffer.from(original);
		overrun.writeUInt32BE(0xffffffff, 33);
		const header = original.subarray(0, 33);
		for (const bytes of [
			corrupt,
			overrun,
			Buffer.concat([header, original.subarray(-12)]),
			Buffer.concat([header, original.subarray(8)]),
			Buffer.concat([original, Buffer.from('extra')]),
			original.subarray(0, -12),
		]) {
			const { context } = createExecuteContext({
				parameters: get,
				httpResponse: response({ ...complete, preview_base64: bytes.toString('base64') }),
				continueOnFail: true,
			});
			let stored = false;
			context.helpers.prepareBinaryData = async () => {
				stored = true;
			};
			const [[item]] = await new Trmnl().execute.call(context);
			assert.match(item.json.error, /invalid response/);
			assert.equal(stored, false);
			assert.equal(item.binary, undefined);
		}
	});

	it('keeps expression details out of failures and never sends an unresolved write', async () => {
		for (const [parameters, field] of [
			[restore, 'versionId'],
			[restore, 'pluginSettingId'],
			[start, 'deviceModel'],
		]) {
			const { context, requests } = createExecuteContext({ parameters, continueOnFail: true });
			const resolve = context.getNodeParameter;
			context.getNodeParameter = (name, ...args) => {
				if (name === field) throw new Error('sensitive input');
				return resolve(name, ...args);
			};
			const [[item]] = await new Trmnl().execute.call(context);
			assert.match(item.json.error, /Could not evaluate/);
			assert.doesNotMatch(JSON.stringify(item), /sensitive/);
			assert.equal(requests.length, 0);
		}
	});

	it('keeps the correct item index and write guidance on an ambiguous restore', async () => {
		const { context } = createExecuteContext({
			parameters: restore,
			inputItems: [{ json: {} }, { json: {} }],
			continueOnFail: true,
		});
		let calls = 0;
		context.helpers.httpRequestWithAuthentication = async () =>
			++calls === 1 ? response(restored) : { body: { data: restored } };
		const [items] = await new Trmnl().execute.call(context);
		assert.equal(calls, 2);
		assert.equal(items[0].json.success, true);
		assert.equal(items[1].json.success, undefined);
		assert.match(items[1].json.error, /List Markup Versions/);
		assert.deepEqual(items[1].pairedItem, { item: 1 });
	});
});
