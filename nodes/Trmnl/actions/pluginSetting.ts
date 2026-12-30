import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { assignmentsToJsonObject, parseJsonObject } from '../helpers/payload';
import { trmnlAccountApiRequest } from '../transport';
import { isObject, normalizeResponse, unwrapValidationResult } from '../utils';

const PLUGIN_SETTING_UUID_PATTERN = /^(?=.*[A-Za-z0-9])[A-Za-z0-9_-]+$/;
const MARKUP_SIZE_PATTERN = /^(?=.*[A-Za-z0-9])[A-Za-z0-9_-]+$/;

function validatePositiveInteger(value: unknown): boolean {
	if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0;
	if (typeof value !== 'string') return false;
	const numericValue = Number(value);

	return /^\d+$/.test(value) && Number.isSafeInteger(numericValue) && numericValue > 0;
}

function getMarkupSize(executeFunctions: IExecuteFunctions, itemIndex: number): string {
	const raw = pluginParameter(executeFunctions, itemIndex, 'markupSize');
	const value = typeof raw === 'string' ? raw.trim() : '';

	if (!MARKUP_SIZE_PATTERN.test(value)) {
		throw new NodeOperationError(
			executeFunctions.getNode(),
			'Markup Size may only contain letters, numbers, underscores, or hyphens.',
			{ itemIndex },
		);
	}

	return value;
}

export function isPluginKey(value: unknown): value is string {
	return typeof value === 'string' && /^[a-zA-Z0-9_-]+$/.test(value);
}

export function pluginParameter(
	ctx: IExecuteFunctions,
	itemIndex: number,
	name: string,
	fallback: string | boolean = '',
): unknown {
	try {
		return ctx.getNodeParameter(name, itemIndex, fallback);
	} catch {
		// Expression failures can include the resolved value or source expression.
		throw new NodeOperationError(
			ctx.getNode(),
			`Could not evaluate the ${name} parameter for this item.`,
			{ itemIndex },
		);
	}
}

export function pluginTarget(
	ctx: IExecuteFunctions,
	itemIndex: number,
	acceptId?: (id: string) => boolean,
) {
	const id = getPluginSettingId(ctx, itemIndex);
	if (acceptId && !acceptId(id)) {
		throw new NodeOperationError(
			ctx.getNode(),
			'Use a positive decimal Plugin Setting ID or a valid UUID.',
			{ itemIndex },
		);
	}
	// A UUID can also authorize Webhook writes. Only forward numeric IDs.
	return {
		path: `/api/plugin_settings/${encodeURIComponent(id)}`,
		reference: /^\d+$/.test(id) ? { pluginSettingId: id } : {},
	};
}

function getPluginSettingId(
	executeFunctions: IExecuteFunctions,
	itemIndex: number,
	name: 'pluginSettingId' | 'pluginSettingUuid' = 'pluginSettingId',
): string {
	const raw = pluginParameter(executeFunctions, itemIndex, name);
	if (typeof raw === 'number' && validatePositiveInteger(raw)) {
		return String(raw);
	}
	if (typeof raw === 'string') {
		const value = raw.trim();
		// A minus sign is legal in UUIDs, but a negative ID is not a UUID.
		if (
			/^-?\d+$/.test(value)
				? validatePositiveInteger(value)
				: PLUGIN_SETTING_UUID_PATTERN.test(value)
		) {
			return value;
		}
	}

	throw new NodeOperationError(
		executeFunctions.getNode(),
		'Plugin Setting ID must be a positive integer or a UUID containing only letters, numbers, underscores, or hyphens.',
		{ itemIndex },
	);
}

function isHealthAndLogsResponse(response: unknown): boolean {
	if (!isObject(response) || !isObject(response.data)) return false;
	const { health, logs_status: status, logs } = response.data;
	return (
		isObject(health) &&
		typeof health.state === 'string' &&
		health.state.trim().length > 0 &&
		(status === 'available' || status === 'unavailable') &&
		Array.isArray(logs) &&
		logs.every(isObject)
	);
}

function isMergeVariablesResponse(response: unknown): boolean {
	if (!isObject(response) || !isObject(response.data)) return false;
	const { strategy, variables, schema, global_variables: globals } = response.data;
	return (
		(strategy === null || typeof strategy === 'string') &&
		(isObject(variables) || Array.isArray(variables)) &&
		(isObject(schema) || Array.isArray(schema)) &&
		isObject(globals)
	);
}

function extractMarkupContent(response: unknown): string | undefined {
	if (typeof response === 'string') {
		return response;
	}

	if (!response || typeof response !== 'object' || Array.isArray(response)) {
		return undefined;
	}

	const responseObject = response as Record<string, unknown>;
	const data = responseObject.data;

	if (data && typeof data === 'object' && !Array.isArray(data)) {
		const dataObject = data as Record<string, unknown>;

		if (typeof dataObject.markup === 'string') {
			return dataObject.markup;
		}

		if (typeof dataObject.content === 'string') {
			return dataObject.content;
		}
	}

	if (typeof responseObject.markup === 'string') {
		return responseObject.markup;
	}

	if (typeof responseObject.content === 'string') {
		return responseObject.content;
	}

	return undefined;
}

export async function listPluginSettings(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject[]> {
	const raw = pluginParameter(this, itemIndex, 'pluginId');
	const pluginId = typeof raw === 'string' ? raw.trim() : raw;
	const options: { method: 'GET'; url: string; qs?: IDataObject } = {
		method: 'GET',
		url: '/api/plugin_settings',
	};

	if (pluginId !== '') {
		if (pluginId !== 'calendars' && !validatePositiveInteger(pluginId)) {
			throw new NodeOperationError(
				this.getNode(),
				'Plugin ID must be a positive integer or the documented value "calendars".',
				{ itemIndex },
			);
		}

		options.qs = { plugin_id: String(pluginId) };
	}

	const response = await trmnlAccountApiRequest.call(this, options, {
		itemIndex,
		operation: 'list',
		operationLabel: 'listing Plugin Settings',
		resource: 'pluginSetting',
		target: 'Plugin Setting list',
	});
	const normalizedResponse = normalizeResponse(response);

	if (!Array.isArray(normalizedResponse.data)) {
		return [normalizedResponse];
	}

	return normalizedResponse.data.map((pluginSetting) => normalizeResponse(pluginSetting));
}

export async function getPluginSettingDetails(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const pluginSettingUuid = getPluginSettingId(this, itemIndex, 'pluginSettingUuid');
	const response = await trmnlAccountApiRequest.call(
		this,
		{
			method: 'GET',
			url: `/api/plugin_settings/${encodeURIComponent(pluginSettingUuid)}/details`,
		},
		{
			itemIndex,
			operation: 'getDetails',
			operationLabel: 'getting Plugin Setting details',
			resource: 'pluginSetting',
			target: 'Plugin Setting',
		},
	);

	return normalizeResponse(response);
}

export async function getPluginSettingData(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const pluginSettingId = getPluginSettingId(this, itemIndex);
	const response = await trmnlAccountApiRequest.call(
		this,
		{
			method: 'GET',
			url: `/api/plugin_settings/${encodeURIComponent(pluginSettingId)}/data`,
		},
		{
			itemIndex,
			operation: 'getData',
			operationLabel: 'getting Plugin Setting data',
			resource: 'pluginSetting',
			target: 'Plugin Setting data',
		},
	);

	return normalizeResponse(response);
}

export async function getPluginSettingHealthAndLogs(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const pluginSettingId = getPluginSettingId(this, itemIndex);
	const level = this.getNodeParameter('logLevel', itemIndex, 'all');
	const limit = this.getNodeParameter('logLimit', itemIndex, 20);

	if (typeof level !== 'string' || !['all', 'debug', 'info', 'warn', 'error'].includes(level)) {
		throw new NodeOperationError(
			this.getNode(),
			'Log Level must be All, Debug, Info, Warn, or Error.',
			{ itemIndex },
		);
	}
	if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 50) {
		throw new NodeOperationError(this.getNode(), 'Log Limit must be an integer from 1 to 50.', {
			itemIndex,
		});
	}

	const response = await trmnlAccountApiRequest.call(
		this,
		{
			method: 'GET',
			url: `/api/plugin_settings/${encodeURIComponent(pluginSettingId)}/logs`,
			qs: level === 'all' ? { limit } : { level, limit },
		},
		{
			itemIndex,
			operation: 'getHealthAndLogs',
			operationLabel: 'getting Plugin Setting health and logs',
			resource: 'pluginSetting',
			target: 'Plugin Setting',
		},
		isHealthAndLogsResponse,
	);

	return normalizeResponse(response);
}

export async function getPluginSettingMergeVariables(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const pluginSettingId = getPluginSettingId(this, itemIndex);
	const response = await trmnlAccountApiRequest.call(
		this,
		{
			method: 'GET',
			url: `/api/plugin_settings/${encodeURIComponent(pluginSettingId)}/merge_variables`,
		},
		{
			itemIndex,
			operation: 'getMergeVariables',
			operationLabel: 'getting Plugin Setting merge variables',
			resource: 'pluginSetting',
			target: 'Plugin Setting',
		},
		isMergeVariablesResponse,
	);

	return normalizeResponse(response);
}

export async function updatePluginSettingData(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const pluginSettingId = getPluginSettingId(this, itemIndex);
	const dataMode = this.getNodeParameter('pluginSettingDataMode', itemIndex, 'json') as string;
	const mergeVariables = unwrapValidationResult(
		dataMode === 'fields'
			? assignmentsToJsonObject(
					this.getNodeParameter('pluginSettingDataAssignments', itemIndex, {
						assignments: [],
					}),
					'Merge Variables',
				)
			: parseJsonObject(this.getNodeParameter('pluginSettingData', itemIndex), 'Merge Variables'),
		this,
		itemIndex,
	);
	const response = await trmnlAccountApiRequest.call(
		this,
		{
			method: 'POST',
			url: `/api/plugin_settings/${encodeURIComponent(pluginSettingId)}/data`,
			headers: {
				'Content-Type': 'application/json',
			},
			body: {
				merge_variables: mergeVariables,
			},
		},
		{
			itemIndex,
			operation: 'updateData',
			operationLabel: 'updating Plugin Setting data',
			resource: 'pluginSetting',
			target: 'Plugin Setting data',
			write: true,
		},
	);

	return {
		operation: 'updateData',
		success: true,
		pluginSettingId,
		response: normalizeResponse(response),
	};
}

export async function readPluginSettingMarkup(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const pluginSettingUuid = getPluginSettingId(this, itemIndex, 'pluginSettingUuid');
	const size = getMarkupSize(this, itemIndex);
	const response = await trmnlAccountApiRequest.call(
		this,
		{
			method: 'GET',
			url: `/api/plugin_settings/${encodeURIComponent(pluginSettingUuid)}/markup/${encodeURIComponent(size)}`,
			json: false,
		},
		{
			itemIndex,
			operation: 'readMarkup',
			operationLabel: 'reading Plugin Setting markup',
			resource: 'pluginSetting',
			target: 'Plugin Setting markup',
		},
	);
	const content = extractMarkupContent(response);

	if (content === undefined) {
		throw new NodeOperationError(
			this.getNode(),
			'TRMNL returned markup in an unsupported response shape.',
			{ itemIndex },
		);
	}

	return {
		operation: 'readMarkup',
		success: true,
		pluginSettingUuid,
		size,
		content,
		response: normalizeResponse(response),
	};
}

export async function writePluginSettingMarkup(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const pluginSettingUuid = getPluginSettingId(this, itemIndex, 'pluginSettingUuid');
	const size = getMarkupSize(this, itemIndex);
	const content = this.getNodeParameter('pluginSettingMarkup', itemIndex);
	if (typeof content !== 'string') {
		throw new NodeOperationError(this.getNode(), 'Liquid Markup must be a string.', { itemIndex });
	}
	const response = await trmnlAccountApiRequest.call(
		this,
		{
			method: 'PUT',
			url: `/api/plugin_settings/${encodeURIComponent(pluginSettingUuid)}/markup/${encodeURIComponent(size)}`,
			headers: {
				'Content-Type': 'application/json',
			},
			body: { content },
		},
		{
			itemIndex,
			operation: 'writeMarkup',
			operationLabel: 'writing Plugin Setting markup',
			resource: 'pluginSetting',
			target: 'Plugin Setting markup',
			write: true,
		},
	);

	return {
		operation: 'writeMarkup',
		success: true,
		pluginSettingUuid,
		size,
		response: normalizeResponse(response),
	};
}
