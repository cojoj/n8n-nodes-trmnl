import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';

import { TrmnlTrigger } from '../dist/nodes/Trmnl/TrmnlTrigger.node.js';
import { loadFixture } from './helpers/load-fixture.mjs';

const load = createRequire(import.meta.url);
const { Expression, NodeHelpers, Workflow } = load('n8n-workflow');

// Newer n8n versions leave evaluator registration to the host. Use its bundled version.
if (Expression.registerLegacyEvaluator) {
	const loadFromWorkflow = createRequire(load.resolve('n8n-workflow'));
	Expression.registerLegacyEvaluator(loadFromWorkflow('@n8n/tournament').Tournament);
}

function createWebhookContext({
	parameters = { httpMethod: 'GET', authentication: 'none' },
	headers = {},
	body = {},
	query = {},
	params = {},
	credentials = { headerName: 'X-TRMNL-Token', headerValue: 'expected-token' },
	credentialError,
	typeVersion = 1,
} = {}) {
	const response = {
		statusCode: undefined,
		headers: {},
		ended: false,
		status(code) {
			this.statusCode = code;
			return this;
		},
		setHeader(name, value) {
			this.headers[name] = value;
		},
		end() {
			this.ended = true;
		},
	};

	return {
		context: {
			getNode: () => ({ typeVersion }),
			getNodeParameter: (name, fallback) =>
				Object.prototype.hasOwnProperty.call(parameters, name) ? parameters[name] : fallback,
			getCredentials: async () => {
				if (credentialError) {
					throw credentialError;
				}

				return credentials;
			},
			getHeaderData: () => headers,
			getBodyData: () => body,
			getQueryData: () => query,
			getParamsData: () => params,
			getRequestObject: () => ({ method: parameters.httpMethod }),
			getResponseObject: () => response,
		},
		response,
	};
}

describe('TRMNL Trigger', () => {
	it('keeps the synchronous response for saved workflows and acknowledges async polls with an empty 202', () => {
		const trigger = new TrmnlTrigger();
		const webhook = trigger.description.webhooks[0];
		assert.equal(trigger.description.usableAsTool, undefined);
		assert.equal(webhook.httpMethod, '={{$parameter["httpMethod"]}}');
		for (const [parameters, expected] of [
			[{}, ['lastNode', 200, 'firstEntryJson']],
			[{ strategy: 'polling' }, ['lastNode', 200, 'firstEntryJson']],
			[{ strategy: 'asyncPolling' }, ['onReceived', 202, 'noData']],
		]) {
			const node = {
				name: 'Trigger',
				id: 'trigger',
				position: [0, 0],
				type: 'test.trmnlTrigger',
				typeVersion: 1.1,
				parameters,
			};
			const workflow = new Workflow({
				id: 'test',
				name: 'test',
				nodes: [node],
				connections: {},
				active: false,
				nodeTypes: { getByNameAndVersion: () => trigger },
			});
			const actual = ['responseMode', 'responseCode', 'responseData'].map((key) =>
				workflow.expression.getSimpleParameterValue(node, webhook[key], 'internal', {}, undefined),
			);
			assert.deepEqual(actual, expected);
		}
	});

	it('preserves one current callback URL and omits the header and duplicate URL from async output', async () => {
		const callback = 'https://trmnl.com/api/async_callbacks/test-123?v=007';
		for (const httpMethod of ['GET', 'POST']) {
			const { context } = createWebhookContext({
				parameters: { strategy: 'asyncPolling', httpMethod, authentication: 'headerAuth' },
				headers: { 'X-TRMNL-Token': 'expected-token' },
				query: { callback, size: 'full' },
				body: { page: 2 },
			});
			assert.deepEqual(await new TrmnlTrigger().webhook.call(context), {
				workflowData: [
					[
						{
							json: {
								event: 'asyncPolling',
								callbackUrl: callback,
								query: { size: 'full' },
								requestMethod: httpMethod,
								body: { page: 2 },
								params: {},
							},
						},
					],
				],
			});
		}
	});

	it('requires the header credential when switching from anonymous polling on either saved version', async () => {
		const trigger = new TrmnlTrigger();
		const { description } = trigger;
		const callback = 'https://trmnl.com/api/async_callbacks/test?v=1';
		for (const [typeVersion, saved] of [
			[1, {}],
			[1.1, { authentication: 'none' }],
		]) {
			for (const strategy of ['polling', 'asyncPolling']) {
				const parameters = { ...saved, strategy, httpMethod: 'GET' };
				const node = { typeVersion, parameters };
				const values = NodeHelpers.getNodeParameters(
					description.properties,
					parameters,
					true,
					false,
					node,
					description,
				);
				const visible = description.credentials.filter(
					(c) => c.required && NodeHelpers.displayParameter(values, c, node, description),
				);
				assert.deepEqual(
					visible.map((c) => c.name),
					strategy === 'polling' ? [] : ['trmnlPollingHeaderAuthApi'],
				);
				assert.equal(values.authentication, 'none');
				if (strategy === 'polling') continue;
				for (const headers of [
					{},
					{ 'x-trmnl-token': 'wrong' },
					{ 'x-trmnl-token': 'expected-token' },
				]) {
					const { context, response } = createWebhookContext({
						typeVersion,
						parameters,
						headers,
						query: { callback },
					});
					const result = await trigger.webhook.call(context);
					if (headers['x-trmnl-token'] === 'expected-token') {
						assert.equal(result.workflowData[0][0].json.callbackUrl, callback);
					} else {
						assert.deepEqual(result, { noWebhookResponse: true });
						assert.equal(response.statusCode, 401);
					}
				}
			}
		}
	});

	it('preserves Polling authentication through strategy changes and workflow saves', async () => {
		const trigger = new TrmnlTrigger();
		const { description } = trigger;
		const credential = description.credentials[0];
		for (const [typeVersion, defaultAuth] of [
			[1, 'none'],
			[1.1, 'headerAuth'],
		]) {
			for (const authentication of [undefined, 'none', 'headerAuth']) {
				const expected = authentication ?? defaultAuth;
				let saved = { authentication };
				for (const strategy of ['polling', 'asyncPolling', 'polling']) {
					const node = { typeVersion, parameters: { ...saved, strategy } };
					const normalize = (params, defaults) =>
						NodeHelpers.getNodeParameters(
							description.properties,
							params,
							defaults,
							false,
							node,
							description,
						);
					// n8n omits default values on save and restores them on load.
					saved = normalize(normalize(node.parameters, true), false);
					const parameters = normalize(saved, true);
					assert.equal(parameters.authentication, expected);
					const needsHeader = strategy === 'asyncPolling' || expected === 'headerAuth';
					assert.equal(
						NodeHelpers.displayParameter(parameters, credential, node, description),
						needsHeader,
					);
					const { context, response } = createWebhookContext({ typeVersion, parameters });
					const result = await trigger.webhook.call(context);
					if (needsHeader) {
						assert.equal(response.statusCode, 401);
						assert.equal(result.workflowData, undefined);
					} else {
						assert.equal(result.workflowData[0][0].json.event, 'polling');
					}
				}
			}
		}
	});

	it('rejects missing credentials before validating an async callback', async () => {
		const { context, response } = createWebhookContext({
			parameters: { strategy: 'asyncPolling' },
			credentialError: new Error('missing'),
		});
		assert.deepEqual(await new TrmnlTrigger().webhook.call(context), { noWebhookResponse: true });
		assert.equal(response.statusCode, 401);
	});

	it('rejects unversioned or ambiguous callbacks before starting an async workflow', async () => {
		const url = 'https://trmnl.com/api/async_callbacks/test';
		for (const callback of [
			url,
			undefined,
			[url + '?v=1', url + '?v=2'],
			'https://example.com/api/async_callbacks/test?v=1',
		]) {
			const { context, response } = createWebhookContext({
				parameters: { strategy: 'asyncPolling', httpMethod: 'GET' },
				query: { callback },
				headers: { 'X-TRMNL-Token': 'expected-token' },
			});
			assert.deepEqual(await new TrmnlTrigger().webhook.call(context), { noWebhookResponse: true });
			assert.equal(response.statusCode, 400);
			assert.equal(response.ended, true);
		}
	});

	it('light-versions Polling authentication without changing saved v1 defaults', () => {
		const { version, properties } = new TrmnlTrigger().description;
		const authenticationProperties = properties.filter(
			(property) => property.name === 'authentication' && property.type === 'options',
		);

		assert.deepEqual(version, [1, 1.1]);
		assert.equal(authenticationProperties.length, 2);
		assert.deepEqual(
			authenticationProperties.map((property) => ({
				default: property.default,
				version: property.displayOptions?.show?.['@version'],
			})),
			[
				{ default: 'none', version: [1] },
				{ default: 'headerAuth', version: [1.1] },
			],
		);
	});

	it('keeps Polling guidance concise while documenting production requirements', () => {
		const properties = new TrmnlTrigger().description.properties;
		const authenticationProperties = properties.filter(
			(property) => property.name === 'authentication' && property.type === 'options',
		);
		const setupNotice = properties.find((property) => property.name === 'pollingSetupNotice');

		const asyncNotice = properties.find((property) => property.name === 'asyncPollingSetupNotice');
		assert.deepEqual(asyncNotice.displayOptions.show.strategy, ['asyncPolling']);
		assert.match(asyncNotice.displayName, /callback_url \| url_encode/);
		assert.deepEqual(setupNotice.displayOptions.show.strategy, ['polling']);
		for (const authenticationProperty of authenticationProperties) {
			assert.match(authenticationProperty.description ?? '', /Name: Value/);
		}
		assert.match(setupNotice?.displayName ?? '', /active and publicly reachable over HTTPS/);
		assert.match(setupNotice?.displayName ?? '', /final node's first root JSON object/);
		assert.doesNotMatch(setupNotice?.displayName ?? '', /\d+ ?(ms|seconds?)/i);
	});

	it('uses no-op webhook lifecycle hooks because TRMNL URLs are configured manually', async () => {
		const trigger = new TrmnlTrigger();

		assert.equal(await trigger.webhookMethods.default.checkExists.call({}), true);
		assert.equal(await trigger.webhookMethods.default.create.call({}), true);
		assert.equal(await trigger.webhookMethods.default.delete.call({}), true);
	});

	it('validates that both Polling Header credential fields are present', async () => {
		const testCredential = new TrmnlTrigger().methods.credentialTest
			.testPollingHeaderAuthCredential;

		assert.deepEqual(
			await testCredential.call(
				{},
				{
					data: { headerName: 'X-TRMNL-Token', headerValue: 'secret' },
				},
			),
			{
				status: 'OK',
				message:
					'Local Header Auth configuration is valid. This does not contact TRMNL or test the production URL.',
			},
		);
		assert.equal((await testCredential.call({}, { data: {} })).status, 'Error');
		assert.equal(
			(
				await testCredential.call(
					{},
					{ data: { headerName: 'Bad Header:', headerValue: 'secret' } },
				)
			).status,
			'Error',
		);
		assert.equal(
			(
				await testCredential.call(
					{},
					{ data: { headerName: 'X-TRMNL-Token', headerValue: 'line\nbreak' } },
				)
			).status,
			'Error',
		);
	});

	it('emits request data without copying inbound headers into the workflow', async () => {
		const pollingRequest = loadFixture('polling-request.json');
		const { context } = createWebhookContext({
			parameters: { httpMethod: 'POST', authentication: 'none' },
			...pollingRequest,
		});
		const result = await new TrmnlTrigger().webhook.call(context);

		assert.deepEqual(result, {
			workflowData: [
				[
					{
						json: {
							event: 'polling',
							requestMethod: 'POST',
							query: pollingRequest.query,
							params: pollingRequest.params,
							body: pollingRequest.body,
						},
					},
				],
			],
		});
		assert.equal(Object.hasOwn(result.workflowData[0][0].json, 'headers'), false);
	});

	it('accepts a matching Header Auth credential for GET and POST', async () => {
		for (const httpMethod of ['GET', 'POST']) {
			const { context, response } = createWebhookContext({
				parameters: { httpMethod, authentication: 'headerAuth' },
				headers: { 'X-TRMNL-TOKEN': 'expected-token' },
			});
			const result = await new TrmnlTrigger().webhook.call(context);

			assert.ok(result.workflowData);
			assert.equal(result.workflowData.length, 1);
			assert.equal(result.workflowData[0].length, 1);
			assert.equal(result.workflowData[0][0].json.requestMethod, httpMethod);
			assert.equal(response.ended, false);
		}
	});

	it('uses versioned authentication defaults while preserving an explicit None opt-out', async () => {
		const savedV1 = createWebhookContext({
			parameters: { httpMethod: 'GET' },
			typeVersion: 1,
		});
		const newV11WithoutHeader = createWebhookContext({
			parameters: { httpMethod: 'GET' },
			typeVersion: 1.1,
		});
		const newV11WithHeader = createWebhookContext({
			parameters: { httpMethod: 'GET' },
			headers: { 'x-trmnl-token': 'expected-token' },
			typeVersion: 1.1,
		});
		const explicitNone = createWebhookContext({
			parameters: { httpMethod: 'GET', authentication: 'none' },
			typeVersion: 1.1,
		});

		assert.ok((await new TrmnlTrigger().webhook.call(savedV1.context)).workflowData);
		assert.deepEqual(await new TrmnlTrigger().webhook.call(newV11WithoutHeader.context), {
			noWebhookResponse: true,
		});
		assert.equal(newV11WithoutHeader.response.statusCode, 401);
		assert.ok((await new TrmnlTrigger().webhook.call(newV11WithHeader.context)).workflowData);
		assert.ok((await new TrmnlTrigger().webhook.call(explicitNone.context)).workflowData);
	});

	it('rejects missing, malformed, or wrong Header Auth without starting the workflow', async () => {
		for (const setup of [
			{ headers: {} },
			{ headers: { 'x-trmnl-token': ['expected-token', 'duplicate'] } },
			{ headers: { 'x-trmnl-token': 'wrong-token' } },
			{ credentials: { headerName: 'Bad Header:', headerValue: 'expected-token' } },
			{ credentialError: new Error('Credential unavailable') },
		]) {
			const { context, response } = createWebhookContext({
				parameters: { httpMethod: 'GET', authentication: 'headerAuth' },
				...setup,
			});
			const result = await new TrmnlTrigger().webhook.call(context);

			assert.deepEqual(result, { noWebhookResponse: true });
			assert.equal(response.statusCode, 401);
			assert.equal(response.headers['WWW-Authenticate'], 'Header realm="TRMNL Trigger"');
			assert.equal(response.ended, true);
		}
	});
});
