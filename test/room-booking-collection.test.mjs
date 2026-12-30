import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext, reloadNode } from './helpers/execute-node.mjs';
const { NodeApiError, NodeOperationError } = createRequire(import.meta.url)('n8n-workflow');
const installation = 'bb000000-1100-4000-8000-000000000001';
const root = 'https://trmnl.com/api/apps/room_booking/' + installation + '/collections';
const group = {
	id: 5,
	name: 'Rooms',
	collection_type: 'rooms',
	resource_ids: ['ical:3', 'microsoft:2'],
	display_layout: 'list',
	show_company_logo: true,
	show_booking_qr: false,
	bound_device_ids: [],
};
const base = { resource: 'roomBooking', appInstallationId: installation };
const add = {
	...base,
	operation: 'createCollection',
	confirmCreateCollection: true,
	bookingCollectionFields: { name: group.name, calendarIds: 'ical:3, microsoft:2' },
};
const remove = {
	...base,
	operation: 'deleteCollection',
	confirmDeleteCollection: true,
	bookingCollectionId: '5',
};
const edit = {
	...base,
	operation: 'updateCollection',
	confirmUpdateCollection: true,
	bookingCollectionId: '5',
	bookingCollectionFields: { showQr: false },
};
const actions = [add, edit, remove];
const ok = (data) => ({ statusCode: 200, body: { data } });
function setup(parameters, httpResponse = ok(group), options = {}) {
	const { context, requests } = createExecuteContext({
		parameters,
		typeVersion: 1.3,
		httpResponse,
		...options,
	});
	return { context, requests, run: async () => (await new Trmnl().execute.call(context))[0] };
}
describe('Room Booking collection changes', () => {
	it('isolates confirmations and disabled fields on reload and prevents automatic retries', async () => {
		for (const a of actions) {
			const all = { ...add, ...edit, ...remove, ...a };
			assert.deepEqual(reloadNode({ typeVersion: 1.3, parameters: all }).parameters, a);
			const confirm = Object.keys(a).find((k) => k.startsWith('confirm'));
			for (const value of [undefined, false, '={{true}}']) {
				const t = setup({ ...all, [confirm]: value });
				await assert.rejects(t.run, NodeOperationError);
				assert.equal(t.requests.length, 0);
			}
			const t = setup(a);
			t.context.getNode().retryOnFail = true;
			await assert.rejects(t.run, /Retry On Fail/);
			assert.equal(t.requests.length, 0);
		}
	});
	it('targets the correct endpoint and sends only selected keys', async () => {
		for (const a of actions) {
			const t = setup(
				a,
				a === remove
					? { statusCode: 204, body: '' }
					: ok({ ...group, public_booking_token: 'private', url_display_url: 'private' }),
			);
			const [r] = await t.run();
			assert.equal(t.requests.length, 1);
			const [{ options, authentication }] = t.requests;
			assert.equal(options.url, root + (a === add ? '' : '/5'));
			assert.equal(options.method, a === remove ? 'DELETE' : a === edit ? 'PATCH' : 'POST');
			assert.equal(options.ignoreHttpStatusErrors, true);
			assert.equal(options.disableFollowRedirect, true);
			assert.equal(authentication, 'trmnlAccountApi');
			assert.deepEqual(
				options.body,
				a === add
					? { name: 'Rooms', resource_ids: group.resource_ids }
					: a === edit
						? { show_booking_qr: false }
						: undefined,
			);
			assert.deepEqual(
				r.json,
				a === remove ? { success: true, operation: a.operation, id: 5 } : group,
			);
		}
	});
	it('allows valid replacement sets in a different response order and verifies every field', async () => {
		const fields = {
			name: 'Desks',
			collectionType: 'desks',
			showQr: false,
			showLogo: false,
			layout: 'grid',
			calendarIds: ['microsoft:2', 'ical:3'],
		};
		const changed = {
			...group,
			name: fields.name,
			collection_type: 'desks',
			display_layout: 'grid',
			show_company_logo: false,
		};
		const t = setup({ ...edit, bookingCollectionFields: fields }, ok(changed));
		const [r] = await t.run();
		assert.deepEqual(r.json, changed);
		assert.deepEqual(t.requests[0].options.body, {
			name: fields.name,
			resource_ids: fields.calendarIds,
			display_layout: 'grid',
			collection_type: 'desks',
			show_company_logo: false,
			show_booking_qr: false,
		});
	});
	it('rejects invalid membership, partial responses and unexpected fields before success', async () => {
		for (const patch of [{ name: '' }, { name: 'Rooms' }, { calendarIds: 'ical:3' }])
			await assert.rejects(
				setup({ ...add, bookingCollectionFields: patch }).run,
				NodeOperationError,
			);
		for (const fields of [
			null,
			[],
			{},
			{ unknown: true },
			{ showLogo: 1 },
			{ collectionType: 'unknown' },
			{ layout: 'auto' },
			{ name: ' ' },
			...[[], 42, '', 'ical:3,', 'ical:3,ical:3', '1', ['ical:3', 'bad']].map((calendarIds) => ({
				calendarIds,
			})),
		]) {
			const t = setup({ ...edit, bookingCollectionFields: fields });
			await assert.rejects(t.run, NodeOperationError);
			assert.deepEqual(t.requests, []);
		}
		for (const [a, response] of [
			[add, ok({ ...group, resource_ids: ['ical:3'] })],
			[add, ok({ ...group, resource_ids: ['ical:3', 'ical:3'] })],
			[edit, ok({ ...group, id: 6 })],
			[edit, ok({ ...group, show_booking_qr: true })],
			[edit, ok({ ...group, error: 'private' })],
			[remove, { statusCode: 204, body: { error: 'private' } }],
			[remove, ok(group)],
		]) {
			const t = setup(a, response);
			await assert.rejects(
				t.run,
				(e) => e instanceof NodeApiError && /List Collections/.test(e.message),
			);
			assert.equal(t.requests.length, 1);
		}
	});
	it('keeps expression and upstream messages private and uses correct scopes', async () => {
		const t = setup(add);
		const get = t.context.getNodeParameter;
		t.context.getNodeParameter = (k, ...args) => {
			if (k === 'bookingCollectionFields') throw new Error('private');
			return get(k, ...args);
		};
		await assert.rejects(
			t.run,
			(e) => e instanceof NodeOperationError && !JSON.stringify(e).includes('private'),
		);
		assert.equal(t.requests.length, 0);
		for (const a of actions) {
			for (const [statusCode, match] of [
				[403, a === remove ? /delete/ : /apps/],
				[402, /Get Billing/],
				[429, /List Collections/],
			]) {
				const r = setup(a, { statusCode, body: { error: 'private' } });
				await assert.rejects(
					r.run,
					(e) =>
						e instanceof NodeApiError &&
						match.test(e.message) &&
						!JSON.stringify(e).includes('private'),
				);
				assert.equal(r.requests.length, 1);
			}
		}
		await assert.rejects(setup(add, { statusCode: 422 }).run, /layout/);
	});
	it('keeps valid items paired after an invalid membership expression', async () => {
		const t = setup(edit, ok(group), {
			continueOnFail: true,
			inputItems: [{ json: {} }, { json: {} }],
			parametersByItem: [{ ...edit, bookingCollectionFields: { calendarIds: '' } }, edit],
		});
		const [bad, good] = await t.run();
		assert.ok(bad.json.error);
		assert.equal(bad.pairedItem.item, 0);
		assert.equal(good.pairedItem.item, 1);
		assert.deepEqual(good.json, group);
		assert.equal(t.requests.length, 1);
	});
});
