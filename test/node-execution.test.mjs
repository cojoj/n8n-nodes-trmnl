import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { TrmnlPrivatePluginApi } from '../dist/credentials/TrmnlPrivatePluginApi.credentials.js';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { loadFixture } from './helpers/load-fixture.mjs';

function createExecuteContext({
	parameters,
	parametersByItem,
	credentials = {
		trmnlPrivatePluginApi: { webhookUrlOrUuid: 'test-plugin-uuid' },
		trmnlAccountApi: { apiKey: 'user_test' },
	},
	credentialsByItem,
	inputItems = [{ json: {} }],
	typeVersion = 1,
	httpResponse = { accepted: true },
	httpError,
	continueOnFail = false,
}) {
	const requests = [];
	const node = {
		id: 'trmnl-test-node',
		name: 'TRMNL',
		type: 'n8n-nodes-trmnl.trmnl',
		typeVersion,
		position: [0, 0],
		parameters,
	};

	const request = async (authentication, options) => {
		requests.push({ authentication, options });

		if (httpError) {
			throw httpError;
		}

		return httpResponse;
	};
	const privatePluginCredential = new TrmnlPrivatePluginApi();

	return {
		context: {
			getInputData: () => inputItems,
			getNodeParameter: (name, itemIndex, fallback) => {
				const itemParameters = parametersByItem?.[itemIndex] ?? parameters;

				return Object.prototype.hasOwnProperty.call(itemParameters, name)
					? itemParameters[name]
					: fallback;
			},
			getNode: () => node,
			getCredentials: async (credentialType, itemIndex) =>
				credentialsByItem?.[itemIndex]?.[credentialType] ?? credentials[credentialType],
			continueOnFail: () => continueOnFail,
			helpers: {
				httpRequestWithAuthentication: async (
					authentication,
					options,
					additionalCredentialOptions,
				) => {
					if (authentication !== 'trmnlPrivatePluginApi') {
						return await request(authentication, options);
					}

					const credentialData =
						additionalCredentialOptions?.credentialsDecrypted?.data ?? credentials[authentication];
					const authenticatedOptions = await privatePluginCredential.authenticate(
						credentialData,
						options,
					);

					return await request(authentication, authenticatedOptions);
				},
				httpRequest: async (options) => request(undefined, options),
			},
		},
		requests,
	};
}

async function executeWith(options) {
	const { context, requests } = createExecuteContext(options);
	const result = await new Trmnl().execute.call(context);

	return { result, requests };
}

function setContentParameters(overrides = {}) {
	return {
		resource: 'privatePlugin',
		operation: 'setContent',
		mergeVariablesMode: 'json',
		mergeVariables: '{"title":"Hello"}',
		mergeStrategy: 'replace',
		options: {},
		...overrides,
	};
}

function updateDataParameters(overrides = {}) {
	return {
		resource: 'pluginSetting',
		operation: 'updateData',
		pluginSettingId: '31001',
		pluginSettingDataMode: 'json',
		pluginSettingData: '{"status":"ready"}',
		...overrides,
	};
}

function updateSleepModeParameters(overrides = {}) {
	return {
		resource: 'device',
		operation: 'updateSleepMode',
		deviceId: '101001',
		sleepModeEnabled: true,
		sleepStartTime: 1320,
		sleepEndTime: 480,
		...overrides,
	};
}

function setVisibilityParameters(overrides = {}) {
	return {
		resource: 'playlistItem',
		operation: 'setVisibility',
		playlistItemId: '41001',
		visible: false,
		...overrides,
	};
}

describe('TRMNL node execution', () => {
	it('lists devices with Account API authentication and preserves each device', async () => {
		const httpResponse = loadFixture('account-devices-list.json');
		const devices = httpResponse.data;
		const { result, requests } = await executeWith({
			parameters: { resource: 'device', operation: 'list' },
			httpResponse,
		});

		assert.deepEqual(requests, [
			{
				authentication: 'trmnlAccountApi',
				options: {
					method: 'GET',
					url: 'https://trmnl.com/api/devices',
					json: true,
				},
			},
		]);
		assert.deepEqual(
			result[0].map((item) => item.json),
			devices,
		);
		assert.ok(result[0].every((item) => !Object.hasOwn(item.json, 'deviceUpdate')));
	});

	it('gets a device with Account API authentication and preserves its data', async () => {
		const httpResponse = loadFixture('account-device-get.json');
		const device = httpResponse.data;
		const { result, requests } = await executeWith({
			parameters: { resource: 'device', operation: 'get', deviceId: '101001' },
			httpResponse,
		});

		assert.deepEqual(requests, [
			{
				authentication: 'trmnlAccountApi',
				options: {
					method: 'GET',
					url: 'https://trmnl.com/api/devices/101001',
					json: true,
				},
			},
		]);
		assert.deepEqual(result[0][0].json, device);
		assert.equal(Object.hasOwn(result[0][0].json, 'deviceUpdate'), false);
	});

	it('rejects an invalid Device ID before making an Account API request', async () => {
		const { context, requests } = createExecuteContext({
			parameters: { resource: 'device', operation: 'get', deviceId: '../display' },
		});

		await assert.rejects(new Trmnl().execute.call(context), /Device ID must be a positive integer/);
		assert.equal(requests.length, 0);
	});

	it('rejects a zero Device ID before making an Account API request', async () => {
		const { context, requests } = createExecuteContext({
			parameters: { resource: 'device', operation: 'get', deviceId: '0' },
		});

		await assert.rejects(new Trmnl().execute.call(context), /Device ID must be a positive integer/);
		assert.equal(requests.length, 0);
	});

	it('updates Device sleep mode with only normalized documented settings', async () => {
		const httpResponse = loadFixture('account-device-sleep-update.json');
		const { result, requests } = await executeWith({
			parameters: updateSleepModeParameters({
				percent_charged: 99,
				unrelatedField: 'must-not-be-sent',
			}),
			httpResponse,
		});

		assert.deepEqual(requests, [
			{
				authentication: 'trmnlAccountApi',
				options: {
					method: 'PATCH',
					url: 'https://trmnl.com/api/devices/101001',
					headers: { 'Content-Type': 'application/json' },
					body: {
						sleep_mode_enabled: true,
						sleep_start_time: 1320,
						sleep_end_time: 480,
					},
					json: true,
				},
			},
		]);
		assert.deepEqual(result[0][0], {
			json: {
				operation: 'updateSleepMode',
				success: true,
				deviceId: 101001,
				requestedSettings: {
					sleep_mode_enabled: true,
					sleep_start_time: 1320,
					sleep_end_time: 480,
				},
				response: httpResponse,
			},
			pairedItem: { item: 0 },
		});
	});

	it('accepts minute-of-day boundaries and omits times when sleep mode is disabled', async () => {
		const enabled = await executeWith({
			parameters: updateSleepModeParameters({ sleepStartTime: 0, sleepEndTime: 1439 }),
		});
		const disabled = await executeWith({
			parameters: updateSleepModeParameters({
				sleepModeEnabled: false,
				sleepStartTime: 2000,
				sleepEndTime: -1,
			}),
		});

		assert.deepEqual(enabled.requests[0].options.body, {
			sleep_mode_enabled: true,
			sleep_start_time: 0,
			sleep_end_time: 1439,
		});
		assert.deepEqual(disabled.requests[0].options.body, {
			sleep_mode_enabled: false,
		});
		assert.deepEqual(disabled.result[0][0].json.requestedSettings, {
			sleep_mode_enabled: false,
		});
	});

	it('rejects invalid Device sleep IDs, booleans, and minute-of-day values before HTTP', async () => {
		for (const parameters of [
			updateSleepModeParameters({ deviceId: '0' }),
			updateSleepModeParameters({ sleepModeEnabled: 'true' }),
			updateSleepModeParameters({ sleepStartTime: -1 }),
			updateSleepModeParameters({ sleepStartTime: 1440 }),
			updateSleepModeParameters({ sleepEndTime: 480.5 }),
			updateSleepModeParameters({ sleepEndTime: '' }),
		]) {
			const { context, requests } = createExecuteContext({ parameters });

			await assert.rejects(
				new Trmnl().execute.call(context),
				/Device ID|Sleep Mode Enabled|Sleep Start|Sleep End/,
			);
			assert.equal(requests.length, 0);
		}
	});

	it('lists Playlist Items as individual items while preserving every returned field', async () => {
		const httpResponse = loadFixture('account-playlist-items-list.json');
		const { result, requests } = await executeWith({
			parameters: { resource: 'playlistItem', operation: 'list' },
			httpResponse,
		});

		assert.deepEqual(requests, [
			{
				authentication: 'trmnlAccountApi',
				options: {
					method: 'GET',
					url: 'https://trmnl.com/api/playlists/items',
					json: true,
				},
			},
		]);
		assert.deepEqual(
			result[0].map((item) => item.json),
			httpResponse.data,
		);
		assert.ok(result[0].every((item) => item.pairedItem.item === 0));
	});

	it('keeps a non-array Playlist Item List response as one normalized item', async () => {
		const httpResponse = { data: { message: 'Synthetic response' }, meta: { source: 'fixture' } };
		const { result } = await executeWith({
			parameters: { resource: 'playlistItem', operation: 'list' },
			httpResponse,
		});

		assert.deepEqual(result[0][0].json, httpResponse);
	});

	it('sets Playlist Item visibility with an exact boolean-only PATCH body', async () => {
		const httpResponse = loadFixture('account-playlist-item-visibility-update.json');

		for (const visible of [false, true]) {
			const { result, requests } = await executeWith({
				parameters: setVisibilityParameters({ visible, unrelatedField: 'must-not-be-sent' }),
				httpResponse,
			});

			assert.deepEqual(requests, [
				{
					authentication: 'trmnlAccountApi',
					options: {
						method: 'PATCH',
						url: 'https://trmnl.com/api/playlists/items/41001',
						headers: { 'Content-Type': 'application/json' },
						body: { visible },
						json: true,
					},
				},
			]);
			assert.deepEqual(result[0][0], {
				json: {
					operation: 'setVisibility',
					success: true,
					playlistItemId: 41001,
					visible,
					response: httpResponse,
				},
				pairedItem: { item: 0 },
			});
		}
	});

	it('rejects invalid Playlist Item IDs and non-boolean visibility before HTTP', async () => {
		for (const parameters of [
			setVisibilityParameters({ playlistItemId: '0' }),
			setVisibilityParameters({ playlistItemId: '../items' }),
			setVisibilityParameters({ visible: 'false' }),
		]) {
			const { context, requests } = createExecuteContext({ parameters });

			await assert.rejects(
				new Trmnl().execute.call(context),
				/Playlist Item ID|Visible must resolve to a boolean/,
			);
			assert.equal(requests.length, 0);
		}
	});

	it('lists plugin settings as individual items and preserves every returned field', async () => {
		const httpResponse = loadFixture('account-plugin-settings-list.json');
		const { result, requests } = await executeWith({
			parameters: { resource: 'pluginSetting', operation: 'list', pluginId: '' },
			httpResponse,
		});

		assert.deepEqual(requests, [
			{
				authentication: 'trmnlAccountApi',
				options: {
					method: 'GET',
					url: 'https://trmnl.com/api/plugin_settings',
					json: true,
				},
			},
		]);
		assert.deepEqual(
			result[0].map((item) => item.json),
			httpResponse.data,
		);
	});

	it('passes the documented optional plugin_id filter exactly', async () => {
		for (const pluginId of ['101', 'calendars']) {
			const { requests } = await executeWith({
				parameters: { resource: 'pluginSetting', operation: 'list', pluginId },
				httpResponse: { data: [] },
			});

			assert.deepEqual(requests, [
				{
					authentication: 'trmnlAccountApi',
					options: {
						method: 'GET',
						url: 'https://trmnl.com/api/plugin_settings',
						qs: { plugin_id: pluginId },
						json: true,
					},
				},
			]);
		}
	});

	it('keeps a non-array Plugin Setting List response as one normalized item', async () => {
		const httpResponse = { data: { message: 'Synthetic response' }, meta: { source: 'fixture' } };
		const { result } = await executeWith({
			parameters: { resource: 'pluginSetting', operation: 'list' },
			httpResponse,
		});

		assert.deepEqual(result[0][0].json, httpResponse);
	});

	it('gets Plugin Setting details by UUID and preserves available markup sizes', async () => {
		const httpResponse = loadFixture('account-plugin-setting-details.json');
		const pluginSetting = httpResponse.data;
		const { result, requests } = await executeWith({
			parameters: {
				resource: 'pluginSetting',
				operation: 'getDetails',
				pluginSettingUuid: pluginSetting.uuid,
			},
			httpResponse,
		});

		assert.deepEqual(requests, [
			{
				authentication: 'trmnlAccountApi',
				options: {
					method: 'GET',
					url: `https://trmnl.com/api/plugin_settings/${pluginSetting.uuid}/details`,
					json: true,
				},
			},
		]);
		assert.deepEqual(result[0][0].json, httpResponse);
		assert.deepEqual(result[0][0].json.data.available_markup_sizes, [
			'markup_full',
			'markup_half_horizontal',
			'markup_half_vertical',
			'markup_quadrant',
		]);
	});

	it('gets schema-free Plugin Setting data by numeric ID or UUID', async () => {
		const httpResponse = loadFixture('account-plugin-setting-data.json');
		const numeric = await executeWith({
			parameters: {
				resource: 'pluginSetting',
				operation: 'getData',
				pluginSettingId: '31001',
			},
			httpResponse,
		});
		const uuid = await executeWith({
			parameters: {
				resource: 'pluginSetting',
				operation: 'getData',
				pluginSettingId: '00000000-0000-4000-8000-000000000001',
			},
			httpResponse,
		});

		assert.equal(
			numeric.requests[0].options.url,
			'https://trmnl.com/api/plugin_settings/31001/data',
		);
		assert.equal(
			uuid.requests[0].options.url,
			'https://trmnl.com/api/plugin_settings/00000000-0000-4000-8000-000000000001/data',
		);
		assert.deepEqual(numeric.result[0][0].json, httpResponse);
		assert.deepEqual(uuid.result[0][0].json, httpResponse);
	});

	it('updates Plugin Setting data by numeric ID or UUID with the exact Account API body', async () => {
		const httpResponse = loadFixture('account-plugin-setting-data-update.json');
		const numeric = await executeWith({
			parameters: updateDataParameters(),
			httpResponse,
		});
		const uuid = await executeWith({
			parameters: updateDataParameters({
				pluginSettingId: '00000000-0000-4000-8000-000000000001',
			}),
			httpResponse,
		});

		assert.deepEqual(numeric.requests, [
			{
				authentication: 'trmnlAccountApi',
				options: {
					method: 'POST',
					url: 'https://trmnl.com/api/plugin_settings/31001/data',
					headers: { 'Content-Type': 'application/json' },
					body: { merge_variables: { status: 'ready' } },
					json: true,
				},
			},
		]);
		assert.equal(
			uuid.requests[0].options.url,
			'https://trmnl.com/api/plugin_settings/00000000-0000-4000-8000-000000000001/data',
		);
		assert.deepEqual(numeric.result[0][0].json, {
			operation: 'updateData',
			success: true,
			pluginSettingId: '31001',
			response: httpResponse,
		});
	});

	it('extracts literal markup from the live wrapped Account API response', async () => {
		const httpResponse = loadFixture('account-plugin-setting-markup-response.json');
		const pluginSettingUuid = '00000000-0000-4000-8000-000000000001';
		const { result } = await executeWith({
			parameters: {
				resource: 'pluginSetting',
				operation: 'readMarkup',
				pluginSettingUuid,
				markupSize: 'markup_full',
			},
			httpResponse,
		});

		assert.equal(result[0][0].json.content, httpResponse.data.markup);
		assert.match(result[0][0].json.content, /\r\n/);
		assert.deepEqual(result[0][0].json.response, httpResponse);
	});

	it('builds Plugin Setting data updates from native typed fields', async () => {
		const { requests } = await executeWith({
			parameters: updateDataParameters({
				pluginSettingDataMode: 'fields',
				pluginSettingDataAssignments: {
					assignments: [
						{ name: 'count', type: 'number', value: '2' },
						{ name: 'active', type: 'boolean', value: 'true' },
					],
				},
			}),
		});

		assert.deepEqual(requests[0].options.body, {
			merge_variables: { count: 2, active: true },
		});
	});

	it('rejects invalid Plugin Setting update JSON before making a request', async () => {
		for (const pluginSettingData of ['{"status":}', '[]']) {
			const { context, requests } = createExecuteContext({
				parameters: updateDataParameters({ pluginSettingData }),
			});

			await assert.rejects(new Trmnl().execute.call(context), /Merge Variables must/);
			assert.equal(requests.length, 0);
		}
	});

	it('reads Plugin Setting markup as exact literal text', async () => {
		const { content } = loadFixture('account-plugin-setting-markup.json');
		const pluginSettingUuid = '00000000-0000-4000-8000-000000000001';
		const { result, requests } = await executeWith({
			parameters: {
				resource: 'pluginSetting',
				operation: 'readMarkup',
				pluginSettingUuid,
				markupSize: 'markup_custom_landscape',
			},
			httpResponse: content,
		});

		assert.deepEqual(requests, [
			{
				authentication: 'trmnlAccountApi',
				options: {
					method: 'GET',
					url: `https://trmnl.com/api/plugin_settings/${pluginSettingUuid}/markup/markup_custom_landscape`,
					json: false,
				},
			},
		]);
		assert.deepEqual(result[0][0].json, {
			operation: 'readMarkup',
			success: true,
			pluginSettingUuid,
			size: 'markup_custom_landscape',
			content,
			response: { data: content },
		});
	});

	it('writes Plugin Setting markup literally with the exact Account API body', async () => {
		const httpResponse = loadFixture('account-plugin-setting-markup-write.json');
		const pluginSettingUuid = '00000000-0000-4000-8000-000000000001';
		const content = '<div>{% if status %}{{ status }}{% endif %}</div>\n';
		const { result, requests } = await executeWith({
			parameters: {
				resource: 'pluginSetting',
				operation: 'writeMarkup',
				pluginSettingUuid,
				markupSize: 'markup_full',
				pluginSettingMarkup: content,
			},
			httpResponse,
		});

		assert.deepEqual(requests, [
			{
				authentication: 'trmnlAccountApi',
				options: {
					method: 'PUT',
					url: `https://trmnl.com/api/plugin_settings/${pluginSettingUuid}/markup/markup_full`,
					headers: { 'Content-Type': 'application/json' },
					body: { content },
					json: true,
				},
			},
		]);
		assert.deepEqual(result[0][0].json, {
			operation: 'writeMarkup',
			success: true,
			pluginSettingUuid,
			size: 'markup_full',
			response: httpResponse,
		});
	});

	it('rejects invalid Plugin Setting identifiers before making requests', async () => {
		for (const parameters of [
			{ resource: 'pluginSetting', operation: 'list', pluginId: 'weather' },
			{ resource: 'pluginSetting', operation: 'getDetails', pluginSettingUuid: '../details' },
			{ resource: 'pluginSetting', operation: 'getData', pluginSettingId: '0' },
			updateDataParameters({ pluginSettingId: '../data' }),
			{
				resource: 'pluginSetting',
				operation: 'readMarkup',
				pluginSettingUuid: '00000000-0000-4000-8000-000000000001',
				markupSize: '../markup_full',
			},
			{
				resource: 'pluginSetting',
				operation: 'writeMarkup',
				pluginSettingUuid: 'bad/uuid',
				markupSize: 'markup_full',
				pluginSettingMarkup: 'Synthetic markup',
			},
		]) {
			const { context, requests } = createExecuteContext({ parameters });
			await assert.rejects(new Trmnl().execute.call(context), /Plugin (ID|Setting)|Markup Size/);
			assert.equal(requests.length, 0);
		}
	});

	it('posts Set Content and returns diagnostic output', async () => {
		const httpResponse = loadFixture('private-plugin-set-content.json');
		const { result, requests } = await executeWith({
			parameters: setContentParameters(),
			httpResponse,
		});

		assert.equal(requests.length, 1);
		assert.equal(requests[0].authentication, 'trmnlPrivatePluginApi');
		assert.deepEqual(requests[0].options, {
			method: 'POST',
			url: 'https://trmnl.com/api/custom_plugins/test-plugin-uuid',
			headers: { 'Content-Type': 'application/json' },
			body: { merge_variables: { title: 'Hello' } },
			json: true,
		});
		assert.deepEqual(result[0][0].json, {
			operation: 'setContent',
			success: true,
			payloadSizeBytes: 37,
			payloadLimitBytes: 2048,
			mergeVariables: { title: 'Hello' },
			mergeStrategy: 'replace',
			deviceUpdate: 'next_refresh',
			response: httpResponse,
		});
		assert.deepEqual(result[0][0].pairedItem, { item: 0 });
	});

	it('keeps omitted merge-variable mode as JSON for saved v1 workflows', async () => {
		const parameters = setContentParameters();
		delete parameters.mergeVariablesMode;
		const { requests } = await executeWith({ parameters });

		assert.equal(requests.length, 1);
		assert.deepEqual(requests[0].options.body, {
			merge_variables: { title: 'Hello' },
		});
	});

	it('keeps item-specific parameters, credentials, requests, and pairing across inputs', async () => {
		const parametersByItem = [
			setContentParameters({ mergeVariables: '{"title":"First"}' }),
			setContentParameters({ mergeVariables: '{"title":"Second"}' }),
		];
		const { result, requests } = await executeWith({
			parameters: parametersByItem[0],
			parametersByItem,
			credentialsByItem: [
				{ trmnlPrivatePluginApi: { webhookUrlOrUuid: 'first-plugin-uuid' } },
				{ trmnlPrivatePluginApi: { webhookUrlOrUuid: 'second-plugin-uuid' } },
			],
			inputItems: [{ json: { source: 'first' } }, { json: { source: 'second' } }],
		});

		assert.deepEqual(
			requests.map(({ options }) => ({ url: options.url, body: options.body })),
			[
				{
					url: 'https://trmnl.com/api/custom_plugins/first-plugin-uuid',
					body: { merge_variables: { title: 'First' } },
				},
				{
					url: 'https://trmnl.com/api/custom_plugins/second-plugin-uuid',
					body: { merge_variables: { title: 'Second' } },
				},
			],
		);
		assert.deepEqual(
			result[0].map((item) => item.pairedItem),
			[{ item: 0 }, { item: 1 }],
		);
		assert.deepEqual(
			result[0].map((item) => item.json.mergeVariables),
			[{ title: 'First' }, { title: 'Second' }],
		);
	});

	it('keeps item-specific Private Plugin credentials for Get Content', async () => {
		const { result, requests } = await executeWith({
			parameters: { resource: 'privatePlugin', operation: 'getContent' },
			credentialsByItem: [
				{ trmnlPrivatePluginApi: { webhookUrlOrUuid: 'first-plugin-uuid' } },
				{ trmnlPrivatePluginApi: { webhookUrlOrUuid: 'second-plugin-uuid' } },
			],
			inputItems: [{ json: { source: 'first' } }, { json: { source: 'second' } }],
		});

		assert.deepEqual(
			requests.map(({ options }) => options.url),
			[
				'https://trmnl.com/api/custom_plugins/first-plugin-uuid',
				'https://trmnl.com/api/custom_plugins/second-plugin-uuid',
			],
		);
		assert.deepEqual(
			result[0].map((item) => item.pairedItem),
			[{ item: 0 }, { item: 1 }],
		);
	});

	it('rejects an unsupported Private Plugin endpoint before HTTP without exposing its token', async () => {
		const syntheticSecret = 'synthetic-secret_token-123';
		const { context, requests } = createExecuteContext({
			parameters: setContentParameters(),
			credentials: {
				trmnlPrivatePluginApi: {
					webhookUrlOrUuid: `https://example.com/api/custom_plugins/${syntheticSecret}`,
				},
			},
		});

		await assert.rejects(new Trmnl().execute.call(context), (error) => {
			assert.match(error.message, /documented TRMNL origin/);
			assert.equal(error.message.includes(syntheticSecret), false);
			return true;
		});
		assert.equal(requests.length, 0);
	});

	it('gets current Private Plugin content from the webhook endpoint', async () => {
		const httpResponse = loadFixture('private-plugin-get-content.json');
		const { result, requests } = await executeWith({
			parameters: { resource: 'privatePlugin', operation: 'getContent' },
			httpResponse,
		});

		assert.deepEqual(requests, [
			{
				authentication: 'trmnlPrivatePluginApi',
				options: {
					method: 'GET',
					url: 'https://trmnl.com/api/custom_plugins/test-plugin-uuid',
					json: true,
				},
			},
		]);
		assert.deepEqual(result[0][0].json, {
			operation: 'getContent',
			success: true,
			response: httpResponse,
		});
		assert.deepEqual(result[0][0].pairedItem, { item: 0 });
	});

	it('renders Liquid markup without Private Plugin credentials', async () => {
		const httpResponse = loadFixture('markup-render.json');
		const { result, requests } = await executeWith({
			parameters: {
				resource: 'markup',
				operation: 'render',
				markup: 'Hello, {{ name }}!',
				variablesMode: 'json',
				variables: '{"name":"Fixture"}',
			},
			httpResponse,
		});

		assert.deepEqual(requests, [
			{
				authentication: undefined,
				options: {
					method: 'POST',
					url: 'https://trmnl.com/api/markup',
					headers: { 'Content-Type': 'application/json' },
					body: {
						markup: 'Hello, {{ name }}!',
						variables: { name: 'Fixture' },
					},
					json: true,
				},
			},
		]);
		assert.deepEqual(result[0][0].json, {
			operation: 'render',
			success: true,
			variables: { name: 'Fixture' },
			rendered: 'Hello, Fixture!',
			response: httpResponse,
		});
	});

	it('uses each input item as the default Liquid variables for v1.2', async () => {
		const inputItems = [
			{ json: { greeting: 'Hello', name: 'Ada' } },
			{ json: { greeting: 'Cześć', name: 'Jan' } },
		];
		const { result, requests } = await executeWith({
			typeVersion: 1.2,
			parameters: {
				resource: 'markup',
				operation: 'render',
				markup: '{{ greeting }}, {{ name }}!',
			},
			inputItems,
			httpResponse: { data: 'Rendered' },
		});

		assert.deepEqual(
			requests.map((request) => request.options.body),
			inputItems.map((item) => ({
				markup: '{{ greeting }}, {{ name }}!',
				variables: item.json,
			})),
		);
		assert.deepEqual(
			result[0].map((item) => ({ variables: item.json.variables, pairedItem: item.pairedItem })),
			[
				{ variables: inputItems[0].json, pairedItem: { item: 0 } },
				{ variables: inputItems[1].json, pairedItem: { item: 1 } },
			],
		);
	});

	it('reads each v1.2 Liquid template from its paired input field', async () => {
		const inputItems = [
			{ json: { markup: 'Hello, {{ name }}!', name: 'Ada' } },
			{ json: { markup: 'Cześć, {{ name }}!', name: 'Jan' } },
		];
		const { result, requests } = await executeWith({
			typeVersion: 1.2,
			parameters: {
				resource: 'markup',
				operation: 'render',
				markupSource: 'inputField',
				markupInputField: 'markup',
			},
			inputItems,
			httpResponse: { data: 'Rendered' },
		});

		assert.deepEqual(
			requests.map((request) => request.options.body),
			inputItems.map((item) => ({
				markup: item.json.markup,
				variables: item.json,
			})),
		);
		assert.deepEqual(
			result[0].map((item) => item.pairedItem),
			[{ item: 0 }, { item: 1 }],
		);
	});

	it('rejects a missing or non-string Markup input field before HTTP', async () => {
		for (const inputItems of [[{ json: {} }], [{ json: { markup: { template: 'invalid' } } }]]) {
			const { context, requests } = createExecuteContext({
				typeVersion: 1.2,
				parameters: {
					resource: 'markup',
					operation: 'render',
					markupSource: 'inputField',
					markupInputField: 'markup',
				},
				inputItems,
			});

			await assert.rejects(new Trmnl().execute.call(context), /Markup input field/);
			assert.equal(requests.length, 0);
		}
	});

	it('keeps omitted Markup variablesMode on v1 and v1.1 using saved JSON variables', async () => {
		for (const typeVersion of [1, 1.1]) {
			const { requests } = await executeWith({
				typeVersion,
				parameters: {
					resource: 'markup',
					operation: 'render',
					markup: 'Hello, {{ name }}!',
					variables: '{"name":"Legacy"}',
				},
				inputItems: [{ json: { name: 'Input must not replace saved JSON' } }],
			});

			assert.deepEqual(requests[0].options.body, {
				markup: 'Hello, {{ name }}!',
				variables: { name: 'Legacy' },
			});
		}
	});

	it('preserves the raw Markup response when surfacing an empty rendered value', async () => {
		const { result } = await executeWith({
			parameters: {
				resource: 'markup',
				operation: 'render',
				markup: '',
				variablesMode: 'json',
				variables: '{}',
			},
			httpResponse: { data: '', warning: 'Empty markup' },
		});

		assert.deepEqual(result[0][0].json, {
			operation: 'render',
			success: true,
			variables: {},
			rendered: '',
			response: { data: '', warning: 'Empty markup' },
		});
	});

	it('keeps Markup responses without data unchanged under response', async () => {
		const { result } = await executeWith({
			parameters: {
				resource: 'markup',
				operation: 'render',
				markup: 'Static text',
				variablesMode: 'json',
				variables: '{}',
			},
			httpResponse: { markup: 'Static text' },
		});

		assert.deepEqual(result[0][0].json, {
			operation: 'render',
			success: true,
			variables: {},
			response: { markup: 'Static text' },
		});
	});

	it('passes deep_merge and stream controls in Set Content bodies', async () => {
		const deepMerge = await executeWith({
			parameters: setContentParameters({
				mergeVariables: '{"sensor":{"temperature":42}}',
				mergeStrategy: 'deep_merge',
			}),
		});
		const stream = await executeWith({
			parameters: setContentParameters({
				mergeVariables: '{"temperatures":[40,42]}',
				mergeStrategy: 'stream',
				streamLimit: 10,
			}),
		});

		assert.deepEqual(deepMerge.requests[0].options.body, {
			merge_variables: { sensor: { temperature: 42 } },
			merge_strategy: 'deep_merge',
		});
		assert.deepEqual(stream.requests[0].options.body, {
			merge_variables: { temperatures: [40, 42] },
			merge_strategy: 'stream',
			stream_limit: 10,
		});
	});

	it('rejects invalid JSON before making a request', async () => {
		const { context, requests } = createExecuteContext({
			parameters: setContentParameters({ mergeVariables: '{"title":}' }),
		});

		await assert.rejects(
			new Trmnl().execute.call(context),
			/Merge Variables must contain valid JSON/,
		);
		assert.equal(requests.length, 0);
	});

	it('rejects a non-object JSON value before making a request', async () => {
		const { context, requests } = createExecuteContext({
			parameters: setContentParameters({ mergeVariables: '[]' }),
		});

		await assert.rejects(new Trmnl().execute.call(context), /must be a JSON object/);
		assert.equal(requests.length, 0);
	});

	it('rejects invalid payload limits before making a request', async () => {
		for (const payloadLimitBytes of [
			0,
			-1,
			1.5,
			Number.NaN,
			Number.POSITIVE_INFINITY,
			Number.MAX_SAFE_INTEGER + 1,
			'not-a-number',
		]) {
			const { context, requests } = createExecuteContext({
				parameters: setContentParameters({ options: { payloadLimitBytes } }),
			});

			await assert.rejects(
				new Trmnl().execute.call(context),
				/Payload Limit Bytes must be a positive safe integer/,
			);
			assert.equal(requests.length, 0);
		}
	});

	it('accepts a payload above the Regular limit when TRMNL+ is selected', async () => {
		const { result, requests } = await executeWith({
			parameters: setContentParameters({
				mergeVariables: JSON.stringify({ blob: 'x'.repeat(2100) }),
				options: { payloadLimit: 5120 },
			}),
		});

		assert.equal(requests.length, 1);
		assert.equal(result[0][0].json.payloadLimitBytes, 5120);
		assert.ok(result[0][0].json.payloadSizeBytes > 2048);
		assert.ok(result[0][0].json.payloadSizeBytes < 5120);
	});

	it('rejects a payload limit outside the supported plan choices', async () => {
		const { context, requests } = createExecuteContext({
			parameters: setContentParameters({ options: { payloadLimit: 4096 } }),
		});

		await assert.rejects(
			new Trmnl().execute.call(context),
			/Payload Limit must be Regular \(2 KB\) or TRMNL\+ \(5 KB\)/,
		);
		assert.equal(requests.length, 0);
	});

	it('rejects an oversized payload before making a request', async () => {
		const { context, requests } = createExecuteContext({
			parameters: setContentParameters({
				mergeVariables: JSON.stringify({ blob: 'x'.repeat(100) }),
				options: { payloadLimitBytes: 50 },
			}),
		});

		await assert.rejects(
			new Trmnl().execute.call(context),
			/TRMNL payload is 131 bytes, which exceeds the configured 50 byte limit/,
		);
		assert.equal(requests.length, 0);
	});
});

describe('Async Polling → Send Callback', () => {
	const url = 'https://trmnl.com/api/async_callbacks/test-123?v=007';
	const parameters = {
		resource: 'asyncPolling',
		operation: 'sendCallback',
		callbackUrl: url,
		callbackVariables: '{"message":"test"}',
	};

	it('posts each version once without credentials or redirects and returns only the acknowledgment', async () => {
		const { result, requests } = await executeWith({
			parameters,
			parametersByItem: [
				parameters,
				{ ...parameters, callbackUrl: url + '1', callbackVariables: { value: 42 } },
			],
			inputItems: [{ json: {} }, { json: {} }],
			httpResponse: { statusCode: 200, body: { status: 'ok', extra: 'private' } },
		});
		assert.deepEqual(
			requests,
			[{ message: 'test' }, { value: 42 }].map((variables, i) => ({
				authentication: undefined,
				options: {
					method: 'POST',
					url: i ? url + '1' : url,
					headers: { 'Content-Type': 'application/json' },
					body: { merge_variables: variables },
					json: true,
					disableFollowRedirect: true,
					returnFullResponse: true,
				},
			})),
		);
		assert.deepEqual(result, [
			[0, 1].map((item) => ({ pairedItem: { item }, json: { status: 'ok' } })),
		]);
	});

	it('rejects repeated URLs anywhere in a batch before the first POST', async () => {
		for (const callbackUrl of [url, url.replace('007', '7')]) {
			const { context, requests } = createExecuteContext({
				parameters,
				parametersByItem: [
					{ ...parameters, callbackUrl: url + '9' },
					parameters,
					{ ...parameters, callbackUrl },
				],
				inputItems: [{ json: {} }, { json: {} }, { json: {} }],
			});
			await assert.rejects(new Trmnl().execute.call(context), (error) => {
				assert.equal(error.name, 'NodeOperationError');
				assert.equal(error.context.itemIndex, 2);
				assert.match(error.message, /Aggregate/);
				assert.doesNotMatch(error.message, /test-123|trmnl.com/);
				return true;
			});
			assert.equal(requests.length, 0);
		}
	});

	it('pairs safe errors for the entire rejected batch under Continue On Fail', async () => {
		for (const second of [
			parameters,
			{ ...parameters, callbackUrl: url + '1', callbackVariables: {} },
		]) {
			const { requests, result } = await executeWith({
				parameters,
				parametersByItem: [parameters, second],
				inputItems: [{ json: {} }, { json: {} }],
				continueOnFail: true,
			});
			assert.equal(requests.length, 0);
			assert.deepEqual(
				result[0].map((item) => item.pairedItem.item),
				[0, 1],
			);
			assert.ok(
				result[0].every((item) => item.json.error && item.json.operation === 'sendCallback'),
			);
			assert.doesNotMatch(JSON.stringify(result), /test-123|trmnl.com/);
		}
	});

	it('evaluates each callback expression once and redacts expression errors', async () => {
		for (const fail of [false, true]) {
			const { context, requests } = createExecuteContext({
				parameters,
				continueOnFail: true,
				httpResponse: { statusCode: 200, body: { status: 'ok' } },
			});
			const original = context.getNodeParameter;
			const calls = [];
			context.getNodeParameter = (key, ...args) => {
				if (key === 'callbackUrl' || key === 'callbackVariables') calls.push(key);
				if (fail && key === 'callbackVariables') throw new Error(url);
				return original(key, ...args);
			};
			const result = await new Trmnl().execute.call(context);
			assert.deepEqual(calls, ['callbackUrl', 'callbackVariables']);
			assert.equal(requests.length, fail ? 0 : 1);
			if (fail) assert.match(result[0][0].json.error, /expressions/);
			assert.doesNotMatch(JSON.stringify(result), /test-123|trmnl.com/);
		}
	});

	it('never posts empty merge variables from defaults, saved JSON or expressions', async () => {
		const fields = new Trmnl().description.properties;
		const field = fields.find((property) => property.name === 'callbackVariables');
		assert.equal(field.default, '');
		assert.equal(field.required, true);
		for (const callbackVariables of [field.default, undefined, '{}', {}]) {
			const { context, requests } = createExecuteContext({
				parameters: { ...parameters, callbackVariables },
			});
			await assert.rejects(new Trmnl().execute.call(context), /Merge Variables/);
			assert.equal(requests.length, 0);
		}
	});

	it('rejects the entire batch if a later expression cannot produce a non-empty JSON object', async () => {
		for (const callbackVariables of [
			{ message: undefined },
			new Date(0),
			{ toJSON: () => [] },
			{
				toJSON: () => {
					throw new Error(url);
				},
			},
		]) {
			const { context, requests } = createExecuteContext({
				parameters,
				parametersByItem: [
					parameters,
					{ ...parameters, callbackUrl: url + '1', callbackVariables },
				],
				inputItems: [{ json: {} }, { json: {} }],
			});
			await assert.rejects(new Trmnl().execute.call(context), (error) => {
				assert.equal(error.name, 'NodeOperationError');
				assert.equal(error.context.itemIndex, 1);
				assert.match(error.message, /Merge Variables/);
				assert.doesNotMatch(error.message, /test-123|trmnl.com/);
				return true;
			});
			assert.equal(requests.length, 0);
		}
	});

	it('sends the validated JSON snapshot once and keeps zero and false', async () => {
		let calls = 0;
		const callbackVariables = {
			toJSON() {
				calls++;
				return { count: 0, visible: false, missing: undefined };
			},
		};
		const { requests } = await executeWith({
			parameters: { ...parameters, callbackVariables },
			httpResponse: { statusCode: 200, body: { status: 'ok' } },
		});
		assert.deepEqual(requests[0].options.body, { merge_variables: { count: 0, visible: false } });
		assert.equal(calls, 1);
	});

	it('refuses other destinations, ambiguous URLs, and invalid or oversized variables before HTTP', async () => {
		for (const change of [
			...[
				undefined,
				'test',
				url.replace('https', 'http'),
				url.replace('trmnl.com', 'trmnl.com.example.org'),
				url.replace('trmnl.com', 'user@trmnl.com'),
				url.replace('trmnl.com', 'trmnl.com:443'),
				url.replace('test-123', '../other'),
				url.replace('test-123', '%2e%2e'),
				url.replace('async_callbacks', 'custom_plugins'),
				url.split('?')[0],
				url + '#',
				url + '&v=2',
				url + '&extra=x',
				url + '\n',
				url.replace('007', '-1'),
			].map((callbackUrl) => ({ callbackUrl })),
			{ callbackVariables: '[]' },
			{ callbackVariables: 'not JSON' },
			{ callbackVariables: { message: '😀'.repeat(2600) } },
		]) {
			const { result, requests } = await executeWith({
				parameters: { ...parameters, ...change },
				continueOnFail: true,
			});
			assert.equal(requests.length, 0);
			assert.ok(result[0][0].json.error);
			assert.doesNotMatch(JSON.stringify(result), /test-123|trmnl.com|😀/);
		}
	});

	it('sanitizes failed callbacks and never retries or reports an unexpected response as success', async () => {
		for (const statusCode of [401, 403, 404, 410, 422, 429, 500, undefined, 200, 302]) {
			const { result, requests } = await executeWith({
				parameters,
				continueOnFail: true,
				httpError: [200, 302].includes(statusCode)
					? undefined
					: { statusCode, message: url, headers: { 'retry-after': url } },
				httpResponse: { statusCode, body: { error: url } },
			});
			assert.equal(requests.length, 1);
			const item = result[0][0].json;
			assert.equal(item.operation, 'sendCallback');
			assert.equal(item.resource, 'asyncPolling');
			assert.equal(item.statusCode, statusCode);
			assert.doesNotMatch(JSON.stringify(item), /test-123|trmnl.com|retryAfter/);
			if (statusCode === 410) assert.match(item.error, /next refresh/);
		}
	});
});
