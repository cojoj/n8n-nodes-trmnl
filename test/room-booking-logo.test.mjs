import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, reloadNode } from './helpers/execute-node.mjs';
const { NodeApiError, NodeOperationError } = createRequire(import.meta.url)('n8n-workflow');
const id = 'bb000000-1100-4000-8000-000000000001';
const svg = Buffer.from(
	'<?xml version="1.0"?>\n<!-- sample -->\n<svg xmlns="http://www.w3.org/2000/svg"><title>private</title></svg>',
);
const settings = {
	timezone: null,
	time_format: null,
	walk_up_booking_window_days: 2,
	public_bookings: false,
	dark_mode: false,
	show_company_logo: false,
	show_next_meeting: false,
	daily_public_booking_url_rotation: true,
	walk_up_calendar: false,
	company_logo_attached: true,
	color_company_logo_attached: true,
};
const actions = [
	['uploadLogo', 'confirmUploadLogo', 'company_logo', 'PUT'],
	['uploadColorLogo', 'confirmUploadColorLogo', 'color_company_logo', 'PUT'],
	['removeLogo', 'confirmRemoveLogo', 'company_logo', 'DELETE'],
	['removeColorLogo', 'confirmRemoveColorLogo', 'color_company_logo', 'DELETE'],
];
const params = ([operation, confirm, , method]) => ({
	resource: 'roomBooking',
	operation,
	appInstallationId: id,
	[confirm]: true,
	...(method === 'PUT' ? { bookingLogoField: 'logo' } : {}),
});
function setup(action, options = {}, bytes = svg) {
	const { context, requests } = createExecuteContext({
		parameters: params(action),
		typeVersion: 1.3,
		httpResponse:
			action[3] === 'PUT'
				? { statusCode: 200, body: { data: settings } }
				: { statusCode: 204, body: '' },
		...options,
	});
	const calls = [];
	context.helpers.assertBinaryData = (item, field) => {
		calls.push([item, field]);
		return { data: bytes.toString('base64') };
	};
	context.helpers.getBinaryDataBuffer = async () => bytes;
	return {
		context,
		requests,
		calls,
		run: async () => (await new Trmnl().execute.call(context))[0],
	};
}

describe('Room Booking company logos', () => {
	it('keeps confirmations separate on reload and rejects expressions and retries', async () => {
		for (const a of actions) {
			const all = Object.fromEntries(actions.map(([, confirm]) => [confirm, true]));
			for (const typeVersion of [1, 1.1, 1.2, 1.3]) {
				const n = reloadNode({
					typeVersion,
					parameters: { ...all, bookingLogoField: 'logo', ...params(a) },
				});
				assert.deepEqual(n.parameters, params(a));
			}
			for (const value of [false, undefined, 'true', '={{ true }}']) {
				const t = setup(a, { parameters: { ...params(a), ...all, [a[1]]: value } });
				await assert.rejects(t.run, NodeOperationError);
				assert.deepEqual(t.calls, []);
				assert.deepEqual(t.requests, []);
			}
			const retry = setup(a);
			retry.context.getNode().retryOnFail = true;
			await assert.rejects(retry.run, /Retry On Fail/);
			assert.equal(retry.requests.length, 0);
		}
	});
	it('sends one fixed request per action and returns only a receipt', async () => {
		for (const a of actions) {
			const [operation, , field, method] = a;
			const t = setup(a);
			const [row] = await t.run();
			assert.deepEqual(row, { json: { id, operation, success: true }, pairedItem: { item: 0 } });
			assert.deepEqual(t.calls, method === 'PUT' ? [[0, 'logo']] : []);
			assert.equal(t.requests.length, 1);
			const [{ authentication, options }] = t.requests;
			assert.equal(
				options.url,
				'https://trmnl.com/api/apps/room_booking/' + id + '/settings/' + field,
			);
			assert.equal(options.method, method);
			assert.equal(authentication, 'trmnlAccountApi');
			assert.equal(options.ignoreHttpStatusErrors, true);
			assert.equal(options.disableFollowRedirect, true);
			assert.deepEqual(
				options.body,
				method === 'PUT' ? { image_base64: svg.toString('base64') } : undefined,
			);
		}
	});
	it('supports stored PNG and JPEG data and checks actual size', async () => {
		const png = Buffer.from(
			'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
			'base64',
		);
		for (const bytes of [png, Buffer.from([255, 216, 255, 224, 255, 217])]) {
			const t = setup(actions[0], {}, bytes);
			t.context.helpers.assertBinaryData = () => ({ id: 'store' });
			t.context.helpers.getBinaryMetadata = async () => ({ fileSize: bytes.length });
			await t.run();
			assert.equal(t.requests[0].options.body.image_base64, bytes.toString('base64'));
		}
		const mismatch = setup(actions[0]);
		mismatch.context.helpers.assertBinaryData = () => ({ id: 'store', bytes: 5 });
		await assert.rejects(mismatch.run, NodeOperationError);
		assert.equal(mismatch.requests.length, 0);
	});
	it('rejects oversize, invalid, missing and unreadable input without echoing private data', async () => {
		for (const binary of [
			{ id: 'store', bytes: 2 * 1024 * 1024 + 1 },
			{ id: 'store', bytes: -1 },
			{ data: '', bytes: 1 },
			{ data: 'AAAA', bytes: 1 },
		]) {
			const t = setup(actions[0]);
			let loaded = false;
			t.context.helpers.assertBinaryData = () => binary;
			t.context.helpers.getBinaryDataBuffer = async () => {
				loaded = true;
				return svg;
			};
			await assert.rejects(t.run, NodeOperationError);
			assert.equal(loaded, false);
			assert.equal(t.requests.length, 0);
		}
		for (const bytes of [
			Buffer.from('private'),
			Buffer.from('<!--<svg>'),
			Buffer.from('<svgx>'),
			Buffer.from('<html><svg>'),
		]) {
			const t = setup(actions[1], {}, bytes);
			await assert.rejects(t.run, NodeOperationError);
			assert.equal(t.requests.length, 0);
		}
		const blank = setup(actions[1], {
			parameters: { ...params(actions[1]), bookingLogoField: ' ' },
		});
		await assert.rejects(blank.run, NodeOperationError);
		assert.equal(blank.calls.length, 0);
		const failure = setup(actions[1]);
		failure.context.helpers.getBinaryDataBuffer = async () => {
			throw new Error('private');
		};
		await assert.rejects(
			failure.run,
			(e) => e instanceof NodeOperationError && !JSON.stringify(e).includes('private'),
		);
	});
	it('checks the exact attachment flag and rejects ambiguous removals', async () => {
		for (const a of actions) {
			const bad =
				a[3] === 'PUT'
					? { statusCode: 200, body: { data: { ...settings, [a[2] + '_attached']: false } } }
					: { statusCode: 204, body: { error: 'private' } };
			const t = setup(a, { httpResponse: bad });
			await assert.rejects(
				t.run,
				(e) => e instanceof NodeApiError && /Get Settings/.test(e.message),
			);
			assert.equal(t.requests.length, 1);
		}
		for (const a of actions.slice(0, 2))
			await assert.rejects(
				setup(a, { httpResponse: { statusCode: 422 } }).run,
				a === actions[0] ? /PNG/ : /color device/,
			);
	});
	it('pairs binary inputs and never exposes the image in rate limit errors', async () => {
		const t = setup(actions[0], { inputItems: [{ json: {} }, { json: {} }], continueOnFail: true });
		let calls = 0;
		t.context.helpers.httpRequestWithAuthentication = async () =>
			++calls === 1
				? {
						statusCode: 429,
						headers: { 'retry-after': '9' },
						body: { error: svg.toString('base64') },
					}
				: { statusCode: 200, body: { data: settings } };
		const rows = await t.run();
		assert.equal(rows[0].json.retryAfter, '9');
		assert.equal(rows[1].json.success, true);
		assert.deepEqual(
			rows.map((x) => x.pairedItem.item),
			[0, 1],
		);
		assert.deepEqual(t.calls, [
			[0, 'logo'],
			[1, 'logo'],
		]);
		assert.equal(JSON.stringify(rows).includes(svg.toString('base64')), false);
	});
});
