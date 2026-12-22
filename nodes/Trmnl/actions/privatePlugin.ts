import type {
	ICredentialDataDecryptedObject,
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
} from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import {
	DEFAULT_STREAM_LIMIT,
	assignmentsToJsonObject,
	buildPrivatePluginPayload,
	getJsonSizeBytes,
	hasSavedJson,
	normalizePrivatePluginEndpoint,
	parseJsonObject,
	resolveWebhookLimit,
} from '../helpers/payload';
import { trmnlPrivatePluginApiRequest } from '../transport';
import { normalizeResponse, unwrapValidationResult } from '../utils';

type TrmnlPrivatePluginCredentials = ICredentialDataDecryptedObject & {
	webhookUrlOrUuid: string;
};

export async function setPrivatePluginContent(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const credentials = (await this.getCredentials(
		'trmnlPrivatePluginApi',
		itemIndex,
	)) as TrmnlPrivatePluginCredentials;
	const url = unwrapValidationResult(
		normalizePrivatePluginEndpoint(credentials.webhookUrlOrUuid),
		this,
		itemIndex,
	);
	const node = this.getNode();
	const mode = this.getNodeParameter(
		'mergeVariablesMode',
		itemIndex,
		node.typeVersion >= 1.3 ? 'auto' : 'json',
	);
	const mergeVariablesMode =
		mode === 'auto' ? (hasSavedJson(node.parameters.mergeVariables) ? 'json' : 'fields') : mode;
	const mergeVariables = unwrapValidationResult(
		mergeVariablesMode === 'fields'
			? assignmentsToJsonObject(
					this.getNodeParameter('mergeVariableAssignments', itemIndex, { assignments: [] }),
				)
			: parseJsonObject(this.getNodeParameter('mergeVariables', itemIndex), 'Merge Variables'),
		this,
		itemIndex,
	);
	// Reading the entire collection evaluates even overridden expressions.
	// Choose the path from the raw controls before resolving this item's value.
	const { mergeStrategy = 'replace', streamLimit = DEFAULT_STREAM_LIMIT } = node.parameters;
	const strategyPath = mergeStrategy === 'replace' ? 'options.mergeStrategy' : 'mergeStrategy';
	const options: IDataObject = {
		mergeStrategy: this.getNodeParameter(strategyPath, itemIndex, 'replace') as string,
	};
	if (options.mergeStrategy === 'stream') {
		const limitPath = streamLimit === DEFAULT_STREAM_LIMIT ? 'options.streamLimit' : 'streamLimit';
		options.streamLimit = this.getNodeParameter(
			limitPath,
			itemIndex,
			DEFAULT_STREAM_LIMIT,
		) as number;
	}
	const body = unwrapValidationResult(
		buildPrivatePluginPayload(mergeVariables, options),
		this,
		itemIndex,
	);

	const savedOptions = node.parameters.options as IDataObject | undefined;
	if (savedOptions?.payloadLimitBytes !== undefined) {
		options.payloadLimitBytes = this.getNodeParameter(
			'options.payloadLimitBytes',
			itemIndex,
		) as number;
	}
	if (options.payloadLimitBytes === undefined) {
		options.payloadLimit = this.getNodeParameter('options.payloadLimit', itemIndex, 'regular') as
			string | number;
	}
	const legacy = node.typeVersion < 1.3;
	const payloadLimitBytes = unwrapValidationResult(
		resolveWebhookLimit(options, legacy),
		this,
		itemIndex,
	);
	// A saved custom cap always refers to the entire request, including after an upgrade.
	const measureRequest = legacy || options.payloadLimitBytes !== undefined;
	const payloadSizeBytes = getJsonSizeBytes(measureRequest ? body : mergeVariables);

	if (payloadSizeBytes > payloadLimitBytes) {
		throw new NodeOperationError(
			this.getNode(),
			`TRMNL payload is ${payloadSizeBytes} bytes, which exceeds the configured ${payloadLimitBytes} byte limit.`,
			{ itemIndex },
		);
	}

	const response = await trmnlPrivatePluginApiRequest.call(
		this,
		{
			method: 'POST',
			url,
			headers: {
				'Content-Type': 'application/json',
			},
			body,
			json: true,
		} as IHttpRequestOptions,
		{
			itemIndex,
			operation: 'setContent',
			operationLabel: 'setting Private Plugin content',
			resource: 'privatePlugin',
			target: 'Private Plugin content endpoint',
			write: true,
		},
		credentials,
	);

	return {
		operation: 'setContent',
		success: true,
		payloadSizeBytes,
		payloadLimitBytes,
		mergeVariables,
		mergeStrategy: body.merge_strategy ?? 'replace',
		...(body.stream_limit === undefined ? {} : { streamLimit: body.stream_limit }),
		deviceUpdate: 'next_refresh',
		response: normalizeResponse(response),
	};
}

export async function getPrivatePluginContent(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const credentials = (await this.getCredentials(
		'trmnlPrivatePluginApi',
		itemIndex,
	)) as TrmnlPrivatePluginCredentials;
	const url = unwrapValidationResult(
		normalizePrivatePluginEndpoint(credentials.webhookUrlOrUuid),
		this,
		itemIndex,
	);
	const response = await trmnlPrivatePluginApiRequest.call(
		this,
		{
			method: 'GET',
			url,
			json: true,
		} as IHttpRequestOptions,
		{
			itemIndex,
			operation: 'getContent',
			operationLabel: 'getting Private Plugin content',
			resource: 'privatePlugin',
			target: 'Private Plugin content endpoint',
		},
		credentials,
	);

	return {
		operation: 'getContent',
		success: true,
		response: normalizeResponse(response),
	};
}
