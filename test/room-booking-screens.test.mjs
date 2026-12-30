import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, reloadNode } from './helpers/execute-node.mjs';
const { NodeApiError, NodeOperationError } = createRequire(import.meta.url)('n8n-workflow');
const installation = 'bb000000-1100-4000-8000-000000000001';
const actions = [
	['listCalendarScreens', 'bookingCalendarId', 'ical:3', 'calendars/ical:3'],
	['listCollectionScreens', 'bookingCollectionId', '4', 'collections/4'],
];
const screen = {
	filename: 'room-screen',
	playlist_item_id: 12,
	plugin_setting_id: 14,
	mashup_id: null,
	rendered_at: '2026-03-05T04:03:02Z',
};
const image_url = 'https://example.test/temporary?key=private';
const row = { device_id: 3, device_name: 'Boardroom', screen };
const waiting = { device_id: 4, device_name: 'Lobby', screen: null };
const params = ([operation, field, value]) => ({
	resource: 'roomBooking',
	operation,
	appInstallationId: installation,
	[field]: value,
});
const ok = (data) => ({ statusCode: 200, body: { data } });
function setup(action, httpResponse, options = {}) {
	const { context, requests } = createExecuteContext({
		typeVersion: 1.3,
		parameters: params(action),
		httpResponse,
		...options,
	});
	return { context, requests, run: async () => (await new Trmnl().execute.call(context))[0] };
}
describe('Room Booking screens', () => {
	it('exposes only the selected ID and keeps image links private on reload', async () => {
		for (const a of actions) {
			const { parameters } = reloadNode({
				typeVersion: 1.3,
				parameters: {
					...params(actions[0]),
					...params(actions[1]),
					...params(a),
					includeBookingTitles: true,
				},
			});
			assert.deepEqual(parameters, { ...params(a), includeBookingScreenUrl: false });
			const t = setup(a, ok([]));
			assert.deepEqual(await t.run(), []);
			assert.equal(t.requests.length, 1);
			const [{ options, authentication }] = t.requests;
			assert.equal(
				options.url,
				'https://trmnl.com/api/apps/room_booking/' + installation + '/' + a[3] + '/screens',
			);
			assert.equal(options.method, 'GET');
			assert.equal(authentication, 'trmnlAccountApi');
			assert.equal(options.disableFollowRedirect, true);
			assert.equal(options.ignoreHttpStatusErrors, true);
		}
	});
	it('keeps waiting devices in order and includes only explicitly requested URLs', async () => {
		for (const a of actions)
			for (const value of [false, true, '={{ true }}']) {
				const data = [
					{ ...row, extra: 'private', screen: { ...screen, image_url, extra: 'private' } },
					waiting,
				];
				const rows = await setup(a, ok(data), {
					parameters: { ...params(a), includeBookingScreenUrl: value },
				}).run();
				assert.deepEqual(
					rows.map((r) => r.json),
					[value === true ? { ...row, screen: { ...screen, image_url } } : row, waiting],
				);
			}
	});
	it('rejects invalid IDs without making requests', async () => {
		for (const a of actions) {
			for (const value of [
				0,
				null,
				['4'],
				'../',
				'4?query',
				'ical:0',
				a[1] === 'bookingCalendarId' ? '1' : 'ical:3',
			]) {
				const t = setup(a, ok([]), { parameters: { ...params(a), [a[1]]: value } });
				await assert.rejects(t.run, NodeOperationError);
				assert.equal(t.requests.length, 0);
			}
			const t = setup(a, ok([]));
			const get = t.context.getNodeParameter;
			t.context.getNodeParameter = (k, ...args) => {
				if (k === a[1]) throw new Error('private');
				return get(k, ...args);
			};
			await assert.rejects(
				t.run,
				(e) => e instanceof NodeOperationError && !JSON.stringify(e).includes('private'),
			);
			assert.equal(t.requests.length, 0);
		}
	});
	it('validates complete rows and signed links without following them', async () => {
		const a = actions[0];
		for (const data of [
			{},
			[row, row],
			[row, null],
			[{ ...row, device_id: 0 }],
			[{ ...row, device_name: '' }],
			[{ ...row, screen: undefined }],
			...[
				{ filename: '' },
				{ rendered_at: 'bad' },
				{ playlist_item_id: 0 },
				{ plugin_setting_id: 0 },
				{ mashup_id: -1 },
				{ success: false },
			].map((change) => [{ ...row, screen: { ...screen, ...change } }]),
		]) {
			await assert.rejects(setup(a, ok(data)).run, NodeApiError);
		}
		for (const url of [
			undefined,
			'http://example.test',
			'https://user@example.test',
			'https://[',
			'https://exa mple.test',
		]) {
			const t = setup(a, ok([{ ...row, screen: { ...screen, image_url: url } }]), {
				parameters: { ...params(a), includeBookingScreenUrl: true },
			});
			await assert.rejects(t.run, NodeApiError);
			assert.equal(t.requests.length, 1);
		}
	});
	it('pairs multiple screens after a failed request and keeps errors private', async () => {
		const t = setup(actions[1], undefined, {
			inputItems: [{ json: {} }, { json: {} }],
			continueOnFail: true,
		});
		let calls = 0;
		t.context.helpers.httpRequestWithAuthentication = async () =>
			++calls === 1
				? { statusCode: 429, headers: { 'retry-after': '9' }, body: { error: image_url } }
				: ok([row, waiting]);
		const rows = await t.run();
		assert.deepEqual(
			rows.map((x) => x.pairedItem.item),
			[0, 1, 1],
		);
		assert.equal(rows[0].json.retryAfter, '9');
		assert.equal(JSON.stringify(rows).includes('private'), false);
	});
});

describe('Room Booking screen removal', () => {
	for (const [i, a] of actions.entries()) {
		const name = i ? 'Collection' : 'Calendar';
		const id = i ? 4 : a[2];
		const operation = 'remove' + name + 'Screen';
		const confirm = 'confirmRemove' + name + 'Screen';
		const parameters = {
			...params(a),
			operation,
			[confirm]: true,
			bookingScreenTarget: 'device',
			bookingDeviceId: '3',
		};
		const listUrl =
			'https://trmnl.com/api/apps/room_booking/' + installation + '/' + a[3].split('/')[0];
		const before = { id, bound_device_ids: [3, 4], url_display_url: image_url, extra: 'private' };
		const done = { statusCode: 204, body: '' };
		const detached = { ...before, bound_device_ids: [4] };
		const responses = [ok([before]), done, ok([detached])];
		function removal(sequence, options = {}) {
			const t = setup(a, undefined, { parameters, ...options });
			t.context.helpers.httpRequestWithAuthentication = async (authentication, options, extra) => {
				const call = t.requests.length;
				t.requests.push({ authentication, options, extra });
				return sequence[call];
			};
			return t;
		}
		it(operation + ' removes only the selected target and checks its final state', async () => {
			for (const browser of [true, false])
				for (const was_assigned of [true, false]) {
					const after = browser ? { ...before, url_display_url: null } : detached;
					const device_id = browser ? 'url' : 3;
					const selected = { ...parameters, bookingScreenTarget: browser ? 'url' : 'device' };
					const reloaded = reloadNode({ typeVersion: 1.3, parameters: selected }).parameters;
					assert.equal(reloaded.bookingDeviceId, browser ? undefined : '3');
					assert.equal(reloaded[confirm], true);
					const t = removal([ok([was_assigned ? before : after]), done, ok([after])], {
						parameters: reloaded,
					});
					const rows = await t.run();
					assert.deepEqual(
						rows.map((x) => x.json),
						[{ success: true, operation, id, device_id, was_assigned }],
					);
					assert.deepEqual(
						t.requests.map((r) => [r.options.method, r.options.url]),
						[
							['GET', listUrl],
							['DELETE', listUrl + '/' + id + '/devices/' + device_id],
							['GET', listUrl],
						],
					);
					for (const { authentication, options, extra } of t.requests) {
						assert.equal(authentication, 'trmnlAccountApi');
						assert.equal(options.body, undefined);
						assert.equal(options.disableFollowRedirect, true);
						assert.equal(options.ignoreHttpStatusErrors, true);
						assert.equal(extra.credentialsDecrypted, t.requests[0].extra.credentialsDecrypted);
					}
				}
		});
		it(operation + ' blocks stale consent, dynamic targets, invalid IDs and retries', async () => {
			for (const changes of [
				{ [confirm]: '={{true}}' },
				{ [confirm]: false },
				{ [confirm]: undefined },
				{ bookingScreenTarget: '={{"url"}}' },
				{ bookingScreenTarget: null },
				{ bookingScreenTarget: '' },
				{ [a[1]]: '0' },
				{ appInstallationId: '../' },
				...['url', '3?x', -1, 0, 1.3, Number.MAX_SAFE_INTEGER + 1, null, ['3']].map(
					(bookingDeviceId) => ({ bookingDeviceId }),
				),
			]) {
				const t = removal(responses, { parameters: { ...parameters, ...changes } });
				await assert.rejects(t.run, NodeOperationError);
				assert.equal(t.requests.length, 0);
			}
			for (const retry of [true, false]) {
				const t = removal(responses);
				if (retry) t.context.getNode().retryOnFail = true;
				else
					t.context.getNodeParameter = (k) => {
						if (k === 'bookingDeviceId') throw Error('private');
						return parameters[k];
					};
				await assert.rejects(
					t.run,
					(e) => e instanceof NodeOperationError && !JSON.stringify(e).includes('private'),
				);
				assert.equal(t.requests.length, 0);
			}
		});
		it(operation + ' fails closed on ambiguous assignments or wrong IDs', async () => {
			for (const [browser, invalid] of [
				[false, []],
				[false, [before, before]],
				[false, [{ ...before, id: i ? '4' : 'ical:4' }]],
				[false, [{ ...before, bound_device_ids: [3, '4'] }]],
				[false, [{ ...before, bound_device_ids: [4, 4] }]],
				[true, [{ ...before, url_display_url: undefined }]],
				[true, [{ ...before, url_display_url: false }]],
				[true, [{ ...before, url_display_url: 'private' }]],
			])
				for (const phase of [0, 2]) {
					const t = removal(responses.with(phase, ok(invalid)), {
						parameters: { ...parameters, bookingScreenTarget: browser ? 'url' : 'device' },
					});
					await assert.rejects(
						t.run,
						(e) =>
							e instanceof NodeApiError &&
							(phase === 0 ? /No screen removal/ : /already be detached/).test(e.message),
					);
					assert.equal(t.requests.length, phase + 1);
				}
			for (const target of ['device', 'url']) {
				const t = removal([...responses.slice(0, 2), ok([before])], {
					parameters: { ...parameters, bookingScreenTarget: target },
				});
				await assert.rejects(t.run, /already be detached/);
				assert.equal(t.requests.length, 3);
			}
		});
		it(
			operation + ' distinguishes refusal, uncertainty and failed verification without replay',
			async () => {
				for (const [phase, reply, pattern] of [
					[0, { statusCode: 403 }, /No screen removal/],
					[1, { statusCode: 403 }, /rejected the removal/],
					[1, ok([before]), /already be detached/],
					[1, { ...done, body: { error: 'private' } }, /already be detached/],
					[1, { statusCode: 502 }, /already be detached/],
					[2, { statusCode: 403 }, /already be detached/],
				]) {
					const t = removal(responses.with(phase, reply));
					await assert.rejects(
						t.run,
						(e) => pattern.test(e.message) && !JSON.stringify(e).includes('private'),
					);
					assert.equal(t.requests.length, phase + 1);
				}
			},
		);
		it(
			operation + ' pairs errors, redacts links and isolates credentials across inputs',
			async () => {
				const t = removal(
					[
						responses[0],
						done,
						{ statusCode: 429, headers: { 'retry-after': '7' }, body: { error: image_url } },
						...responses,
					],
					{
						inputItems: [{ json: {} }, { json: {} }],
						continueOnFail: true,
						credentialsByItem: ['first', 'second'].map((apiKey) => ({
							trmnlAccountApi: { apiKey },
						})),
					},
				);
				const rows = await t.run();
				assert.deepEqual(
					rows.map((x) => x.pairedItem.item),
					[0, 1],
				);
				assert.equal(rows[0].json.retryAfter, '7');
				assert.equal(rows[1].json.success, true);
				assert.equal(JSON.stringify(rows).includes('private'), false);
				assert.deepEqual(
					t.requests.map((r) => r.extra.credentialsDecrypted.data.apiKey),
					['first', 'first', 'first', 'second', 'second', 'second'],
				);
			},
		);
	}
});
