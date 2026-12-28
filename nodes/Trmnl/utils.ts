import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

export function isObject(value: unknown): value is IDataObject {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function accepted(value: unknown): value is IDataObject {
	return (
		isObject(value) &&
		value.error == null &&
		(value.success === undefined || value.success === true)
	);
}

export function getNumericId(
	executeFunctions: IExecuteFunctions,
	itemIndex: number,
	name: 'deviceId' | 'pluginSettingId' | 'playlistItemId',
): number {
	const label = {
		deviceId: 'Device ID',
		pluginSettingId: 'Plugin Setting ID',
		playlistItemId: 'Playlist Item ID',
	}[name];
	return requireNumericId(
		executeFunctions,
		itemIndex,
		label,
		executeFunctions.getNodeParameter(name, itemIndex),
	);
}

export function requireNumericId(
	executeFunctions: IExecuteFunctions,
	itemIndex: number,
	label: string,
	raw: unknown,
): number {
	const id = typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? Number(raw) : raw;
	if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) {
		throw new NodeOperationError(
			executeFunctions.getNode(),
			`${label} must be a positive integer.`,
			{ itemIndex },
		);
	}
	return id;
}

export function normalizeResponse(response: unknown): IDataObject {
	if (response && typeof response === 'object' && !Array.isArray(response)) {
		return response as IDataObject;
	}

	return {
		data: response as IDataObject[string],
	};
}

export function unwrapValidationResult<T>(
	result: { ok: true; value: T } | { ok: false; error: string },
	executeFunctions: IExecuteFunctions,
	itemIndex: number,
): T {
	if (result.ok) {
		return result.value;
	}

	throw new NodeOperationError(executeFunctions.getNode(), result.error, { itemIndex });
}
