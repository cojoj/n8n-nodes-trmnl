import { timingSafeEqual } from 'node:crypto';

import type {
	ICredentialDataDecryptedObject,
	ICredentialsDecrypted,
	ICredentialTestFunctions,
	IDataObject,
	IHookFunctions,
	INodeCredentialTestResult,
	INodeExecutionData,
	INodeProperties,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';

import { isAsyncCallbackUrl } from './helpers/asyncPolling';

type HttpHeaderAuthCredentials = {
	headerName: string;
	headerValue: string;
};

const HTTP_HEADER_NAME_PATTERN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

function authenticationProperties(
	version: 1 | 1.1,
	defaultValue: 'headerAuth' | 'none',
): INodeProperties[] {
	const common = {
		displayName: 'Authentication',
		name: 'authentication',
		default: defaultValue,
		noDataExpression: true,
	};
	return [
		// n8n drops parameters excluded by displayOptions. Keep the saved Polling choice
		// while Async Polling enforces Header Auth independently.
		{
			...common,
			type: 'hidden',
			displayOptions: { show: { '@version': [version], strategy: ['asyncPolling'] } },
		},
		{
			...common,
			type: 'options',
			options: [
				{
					name: 'Header Auth',
					value: 'headerAuth',
				},
				{
					name: 'None',
					value: 'none',
				},
			],
			description:
				'Header Auth is recommended. Enter the same Name: Value pair in TRMNL Polling Headers.',
			displayOptions: {
				show: {
					'@version': [version],
				},
				hide: { strategy: ['asyncPolling'] },
			},
		},
	];
}

export class TrmnlTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'TRMNL Trigger',
		name: 'trmnlTrigger',
		icon: { light: 'file:trmnl.svg', dark: 'file:trmnl.dark.svg' },
		group: ['trigger'],
		version: [1, 1.1],
		subtitle: '={{ $parameter["strategy"] === "asyncPolling" ? "Async Polling" : "Polling" }}',
		description: 'Starts the workflow when TRMNL requests Private Plugin data',
		eventTriggerDescription: 'Waiting for TRMNL to request Private Plugin data',
		activationMessage: 'TRMNL can now call the production polling URL.',
		defaults: {
			name: 'TRMNL Trigger',
		},
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'trmnlPollingHeaderAuthApi',
				required: true,
				testedBy: 'testPollingHeaderAuthCredential',
				displayOptions: {
					hide: { anonymousPolling: [true] },
				},
			},
		],
		webhooks: [
			{
				name: 'default',
				httpMethod: '={{$parameter["httpMethod"]}}',
				responseMode:
					'={{ $parameter["strategy"] === "asyncPolling" ? "onReceived" : "lastNode" }}',
				responseCode: '={{ $parameter["strategy"] === "asyncPolling" ? 202 : 200 }}',
				responseData:
					'={{ $parameter["strategy"] === "asyncPolling" ? "noData" : "firstEntryJson" }}',
				path: 'poll',
			},
		],
		properties: [
			{
				displayName: 'Strategy',
				name: 'strategy',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Polling', value: 'polling' },
					{ name: 'Async Polling', value: 'asyncPolling' },
				],
				default: 'polling',
			},
			{
				displayName:
					'Async Polling requires Header Auth. Set the same header in TRMNL. Append ?callback={{ callback_url | url_encode }} to the production Polling URL in TRMNL. Use a real refresh. This trigger answers 202 immediately. Finish with Async Polling → Send Callback.',
				name: 'asyncPollingSetupNotice',
				type: 'notice',
				default: '',
				displayOptions: { show: { strategy: ['asyncPolling'] } },
			},
			{
				displayName: 'HTTP Method',
				name: 'httpMethod',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'GET',
						value: 'GET',
					},
					{
						name: 'POST',
						value: 'POST',
					},
				],
				default: 'GET',
				description: 'Must match the Polling Verb configured in the TRMNL Private Plugin',
			},
			...authenticationProperties(1, 'none'),
			...authenticationProperties(1.1, 'headerAuth'),
			// Credential hide rules match any condition. Only this combination needs no header.
			{
				displayName: 'Anonymous Polling',
				name: 'anonymousPolling',
				type: 'hidden',
				default: true,
				displayOptions: { show: { strategy: ['polling'], authentication: ['none'] } },
			},
			{
				displayName:
					"Use this node's production URL in TRMNL. The workflow must be active and publicly reachable over HTTPS; TRMNL receives the final node's first root JSON object.",
				name: 'pollingSetupNotice',
				displayOptions: { show: { strategy: ['polling'] } },
				type: 'notice',
				default: '',
			},
		],
	};

	methods = {
		credentialTest: {
			async testPollingHeaderAuthCredential(
				this: ICredentialTestFunctions,
				credential: ICredentialsDecrypted<ICredentialDataDecryptedObject>,
			): Promise<INodeCredentialTestResult> {
				const validation = validateHeaderAuthCredentials({
					headerName: String(credential.data?.headerName ?? ''),
					headerValue: String(credential.data?.headerValue ?? ''),
				});

				if (!validation.ok) {
					return {
						status: 'Error',
						message: validation.error,
					};
				}

				return {
					status: 'OK',
					message:
						'Local Header Auth configuration is valid. This does not contact TRMNL or test the production URL.',
				};
			},
		},
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				return true;
			},
			async create(this: IHookFunctions): Promise<boolean> {
				return true;
			},
			async delete(this: IHookFunctions): Promise<boolean> {
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const asyncPolling = this.getNodeParameter('strategy', 'polling') === 'asyncPolling';
		if (!(await authenticateRequest.call(this, asyncPolling))) {
			const response = this.getResponseObject();

			response.status(401).setHeader('WWW-Authenticate', 'Header realm="TRMNL Trigger"');
			response.end();

			return { noWebhookResponse: true };
		}

		const request = this.getRequestObject();
		const query = this.getQueryData() as IDataObject;
		const item: INodeExecutionData = {
			json: {
				event: asyncPolling ? 'asyncPolling' : 'polling',
				requestMethod: request.method,
				query,
				params: this.getParamsData() as IDataObject,
				body: this.getBodyData(),
			},
		};

		if (asyncPolling) {
			if (!isAsyncCallbackUrl(query.callback)) {
				this.getResponseObject().status(400).end();
				return { noWebhookResponse: true };
			}

			const { callback, ...otherQuery } = query;
			item.json.callbackUrl = callback;
			item.json.query = otherQuery;
		}

		return {
			workflowData: [[item]],
		};
	}
}

async function authenticateRequest(
	this: IWebhookFunctions,
	requireHeader: boolean,
): Promise<boolean> {
	const defaultAuthentication = this.getNode().typeVersion >= 1.1 ? 'headerAuth' : 'none';
	const authentication = requireHeader
		? 'headerAuth'
		: this.getNodeParameter('authentication', defaultAuthentication);

	if (authentication === 'none') {
		return true;
	}

	if (authentication !== 'headerAuth') {
		return false;
	}

	let credentials: HttpHeaderAuthCredentials;

	try {
		credentials = (await this.getCredentials(
			'trmnlPollingHeaderAuthApi',
		)) as HttpHeaderAuthCredentials;
	} catch {
		return false;
	}

	const validation = validateHeaderAuthCredentials(credentials);

	if (!validation.ok) {
		return false;
	}

	const headerName = validation.headerName.toLowerCase();
	const expectedValue = validation.headerValue;
	const actualValue = Object.entries(this.getHeaderData()).find(
		([name]) => name.toLowerCase() === headerName,
	)?.[1];

	return (
		typeof actualValue === 'string' &&
		isValidHeaderValue(actualValue) &&
		securelyEqual(actualValue, expectedValue)
	);
}

function validateHeaderAuthCredentials(
	credentials: HttpHeaderAuthCredentials,
): { ok: true; headerName: string; headerValue: string } | { ok: false; error: string } {
	const headerName = String(credentials.headerName ?? '').trim();
	const headerValue = String(credentials.headerValue ?? '');

	if (!headerName || !headerValue.trim()) {
		return { ok: false, error: 'Enter both a Polling Header name and value.' };
	}

	if (!HTTP_HEADER_NAME_PATTERN.test(headerName)) {
		return {
			ok: false,
			error: 'Polling Header name must be a valid HTTP header name without spaces or a colon.',
		};
	}

	if (!isValidHeaderValue(headerValue)) {
		return {
			ok: false,
			error: 'Polling Header value must be a single HTTP header value without control characters.',
		};
	}

	return { ok: true, headerName, headerValue };
}

function isValidHeaderValue(value: string): boolean {
	for (const character of value) {
		const codePoint = character.codePointAt(0) ?? 0;

		if (codePoint <= 8 || (codePoint >= 10 && codePoint <= 31) || codePoint === 127) {
			return false;
		}
	}

	return true;
}

function securelyEqual(actualValue: string, expectedValue: string): boolean {
	const actual = Buffer.from(actualValue);
	const expected = Buffer.from(expectedValue);

	return actual.length === expected.length && timingSafeEqual(actual, expected);
}
