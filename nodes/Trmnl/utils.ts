import type { IDataObject, IExecuteFunctions, INode } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

// n8n stores the error's node, including literal parameter values, in execution data.
export function nodeForError(node: INode): INode {
	if (
		node.parameters?.themeShare === undefined &&
		node.parameters?.discoveryCursor === undefined &&
		node.parameters?.recipeCustomFields === undefined &&
		node.parameters?.pluginFields === undefined &&
		node.parameters?.pluginFiles === undefined &&
		node.parameters?.pluginChanges === undefined
	)
		return node;
	const parameters = { ...node.parameters };
	delete parameters.themeShare;
	delete parameters.discoveryCursor;
	delete parameters.recipeCustomFields;
	delete parameters.pluginFields;
	delete parameters.pluginFiles;
	delete parameters.pluginChanges;
	return { ...node, parameters };
}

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
			nodeForError(executeFunctions.getNode()),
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

	throw new NodeOperationError(nodeForError(executeFunctions.getNode()), result.error, {
		itemIndex,
	});
}
