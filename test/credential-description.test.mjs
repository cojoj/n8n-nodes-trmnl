import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { TrmnlAccountApi } from '../dist/credentials/TrmnlAccountApi.credentials.js';
import { TrmnlPollingHeaderAuthApi } from '../dist/credentials/TrmnlPollingHeaderAuthApi.credentials.js';
import { TrmnlPrivatePluginApi } from '../dist/credentials/TrmnlPrivatePluginApi.credentials.js';

const officialTrmnlIcons = {
	light: 'file:../nodes/Trmnl/trmnl.svg',
	dark: 'file:../nodes/Trmnl/trmnl.dark.svg',
};

describe('TRMNL credential descriptions', () => {
	it('uses themed official glyphs for Private Plugin credentials', () => {
		assert.deepEqual(new TrmnlPrivatePluginApi().icon, officialTrmnlIcons);
	});

	it('uses themed official glyphs for Account API credentials', () => {
		assert.deepEqual(new TrmnlAccountApi().icon, officialTrmnlIcons);
	});

	it('uses themed official glyphs and a masked value for Polling Header Auth', () => {
		const credential = new TrmnlPollingHeaderAuthApi();
		const notice = credential.properties.find(
			(property) => property.name === 'pollingHeaderNotice',
		);
		const headerName = credential.properties.find((property) => property.name === 'headerName');
		const headerValue = credential.properties.find((property) => property.name === 'headerValue');

		assert.deepEqual(credential.icon, officialTrmnlIcons);
		assert.ok(notice);
		assert.match(notice.displayName, /Name: Value \(or name=value\)/);
		assert.match(notice.displayName, /local configuration only/);
		assert.match(notice.displayName, /does not contact TRMNL/);
		assert.match(headerName?.description ?? '', /without a colon or value/);
		assert.ok(headerValue);
		assert.equal(headerValue.required, true);
		assert.equal(headerValue.typeOptions?.password, true);
	});

	it('authenticates Account API requests with a Bearer token and checks read access without profile access', async () => {
		const credential = new TrmnlAccountApi();

		assert.deepEqual(credential.authenticate, {
			type: 'generic',
			properties: {
				headers: {
					Authorization: '=Bearer {{$credentials.apiKey}}',
				},
			},
		});
		const requests = [];
		const context = {
			helpers: {
				request: async (options) => {
					requests.push(options);
					return { statusCode: 200, body: { data: [] } };
				},
			},
		};
		for (const apiKey of ['user_synthetic', 'trmnl_synthetic']) {
			const result = await credential.test.call(context, { data: { apiKey } });
			assert.equal(result.status, 'OK');
			assert.deepEqual(requests.at(-1), {
				uri: 'https://trmnl.com/api/devices',
				method: 'GET',
				headers: { Authorization: 'Bearer ' + apiKey },
				followRedirect: false,
				resolveWithFullResponse: true,
				simple: false,
				json: true,
			});
		}
		assert.equal(requests.length, 2);
	});

	it('distinguishes a missing read capability from invalid or unconfirmed credentials', async () => {
		const credential = new TrmnlAccountApi();
		for (const [statusCode, error, expected] of [
			[403, 'This key requires the read capability', 'OK'],
			[403, 'Missing scope: read', 'OK'],
			[403, 'This API key is missing the read capability.', 'OK'],
			[403, 'Invalid API key. Read permission required.', 'Error'],
			[403, 'Token expired. This resource requires the read scope.', 'Error'],
			[403, 'Missing scope: devices. Read permission was granted.', 'Error'],
			[403, 'Missing scope: read. Token expired.', 'Error'],
			[403, 'Missing scope: read and devices', 'Error'],
			[403, 'Access denied', 'Error'],
			[403, 'Missing devices permission', 'Error'],
			[403, 'Unable to read permission settings', 'Error'],
			[401, 'Missing scope: read', 'Error'],
			[429, 'Try again', 'Error'],
			[200, 'Bad response', 'Error'],
			[0, 'unreachable', 'Error'],
		]) {
			const context = {
				helpers: {
					request: async () => {
						if (!statusCode) throw new Error('sensitive network error');
						return { statusCode, body: { error, details: 'sensitive details' } };
					},
				},
			};
			const result = await credential.test.call(context, { data: { apiKey: 'trmnl_synthetic' } });
			assert.equal(result.status, expected, error);
			if (expected === 'OK') assert.match(result.message, /Write permissions were not tested/);
			assert.doesNotMatch(result.message, /sensitive|synthetic/);
		}
		const empty = await credential.test.call({}, { data: { apiKey: ' ' } });
		assert.equal(empty.status, 'Error');
	});

	it('keeps the Private Plugin endpoint secret and required', () => {
		const credential = new TrmnlPrivatePluginApi();
		const endpoint = credential.properties.find((property) => property.name === 'webhookUrlOrUuid');

		assert.ok(endpoint);
		assert.equal(endpoint.required, true);
		assert.equal(endpoint.typeOptions?.password, true);
		assert.equal(endpoint.displayName, 'Webhook URL or Plugin Setting UUID');
		assert.match(endpoint.description ?? '', /saved Private Plugin/);
		assert.deepEqual(credential.test, {
			request: {
				url: 'https://trmnl.com',
				method: 'GET',
			},
		});
	});

	it('normalizes Private Plugin credential test requests like node execution', async () => {
		const { authenticate } = new TrmnlPrivatePluginApi();
		assert.equal(typeof authenticate, 'function');

		await assert.doesNotReject(async () => {
			assert.deepEqual(
				await authenticate(
					{ webhookUrlOrUuid: '  test-plugin_uuid  ' },
					{ method: 'GET', url: 'https://trmnl.com' },
				),
				{
					method: 'GET',
					url: 'https://trmnl.com/api/custom_plugins/test-plugin_uuid',
				},
			);
		});

		assert.deepEqual(
			await authenticate(
				{ webhookUrlOrUuid: ' HTTPS://TRMNL.COM/api/custom_plugins/test-plugin/ ' },
				{ method: 'GET', url: 'https://trmnl.com' },
			),
			{
				method: 'GET',
				url: 'https://trmnl.com/api/custom_plugins/test-plugin',
			},
		);

		await assert.rejects(
			authenticate(
				{ webhookUrlOrUuid: 'bad plugin uuid' },
				{ method: 'GET', url: 'https://trmnl.com' },
			),
			/Plugin Setting UUID may only contain letters, numbers, underscores, or hyphens/,
		);
	});

	it('explains the separate scope of Private Plugin and Account API credentials', () => {
		const privatePluginCredential = new TrmnlPrivatePluginApi();
		const accountCredential = new TrmnlAccountApi();
		const privatePluginNotice = privatePluginCredential.properties.find(
			(property) => property.name === 'privatePluginNotice',
		);
		const accountNotice = accountCredential.properties.find(
			(property) => property.name === 'accountApiNotice',
		);
		const accountApiKey = accountCredential.properties.find(
			(property) => property.name === 'apiKey',
		);

		assert.ok(privatePluginNotice);
		assert.equal(privatePluginNotice.type, 'notice');
		assert.match(privatePluginNotice.displayName, /Webhook strategy/);
		assert.match(privatePluginNotice.displayName, /read-only content request/);
		assert.ok(accountNotice);
		assert.equal(accountNotice.type, 'notice');
		assert.match(accountNotice.displayName, /read.*content.*devices/);
		assert.match(accountNotice.displayName, /Save From Device.*read and content/);
		assert.match(accountNotice.displayName, /only lists devices/);
		assert.ok(accountApiKey);
		assert.equal(accountApiKey.typeOptions.password, true);
		assert.match(accountApiKey.description, /trmnl_.*user_/);
		assert.match(accountApiKey.description ?? '', /Markup Render requires read access/);
		assert.match(accountApiKey.description ?? '', /developer license/);
		assert.match(accountApiKey.description ?? '', /Do not enter a Private Plugin UUID/);
	});
});
