import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { isTimestamp } from '../helpers/diagnostics';
import { versionSizes } from '../helpers/markupSizes';
import { requestAccountData } from '../transport';
import { isObject, requireNumericId } from '../utils';
import { pluginParameter, pluginTarget } from './pluginSetting';

const labels = {
	listMarkupVersions: 'listing markup versions',
	getMarkupVersion: 'reading a markup version',
	restoreMarkupVersion: 'restoring a markup version',
};

type VersionOperation = keyof typeof labels;

function isId(value: unknown): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function versionList(values: unknown): IDataObject[] | undefined {
	if (!Array.isArray(values) || values.length > 30) return;
	const versions: IDataObject[] = [];
	const seen = new Set<number>();
	let previous = Infinity;
	for (const value of values) {
		if (!isObject(value)) return;
		const { id, created_at, bytes, copied_from_plugin_setting_id: source } = value;
		if (
			!isId(id) ||
			seen.has(id) ||
			!isTimestamp(created_at) ||
			typeof bytes !== 'number' ||
			!Number.isSafeInteger(bytes) ||
			bytes < 0 ||
			(source != null && !isId(source))
		)
			return;
		const time = Date.parse(created_at);
		if (time > previous) return;
		previous = time;
		seen.add(id);
		versions.push({
			id,
			created_at,
			bytes,
			...(source !== undefined && { copied_from_plugin_setting_id: source }),
		});
	}
	return versions;
}

function parseVersion(
	data: unknown,
	operation: VersionOperation,
	size: string,
	versionId?: number,
): IDataObject | undefined {
	if (!isObject(data) || data.size !== size) return;
	switch (operation) {
		case 'listMarkupVersions': {
			const versions = versionList(data.versions);
			return versions && { size, versions };
		}
		case 'getMarkupVersion': {
			const { id, created_at, content, diff } = data;
			if (
				id !== versionId ||
				!isTimestamp(created_at) ||
				typeof content !== 'string' ||
				typeof diff !== 'string'
			)
				return;
			return { id, size, created_at, content, diff };
		}
		case 'restoreMarkupVersion':
			if (data.success !== true || !isId(data.version_id) || data.version_id === versionId) return;
			return { success: true, size, version_id: data.version_id };
	}
}

export async function markupVersions(
	this: IExecuteFunctions,
	itemIndex: number,
	operation: VersionOperation,
): Promise<IDataObject> {
	const { path, reference } = pluginTarget(this, itemIndex);
	const size = pluginParameter(this, itemIndex, 'versionSize', 'markup_full');
	if (typeof size !== 'string' || !versionSizes.some((option) => option.value === size)) {
		throw new NodeOperationError(this.getNode(), 'Select a supported Markup Size.', { itemIndex });
	}
	const restore = operation === 'restoreMarkupVersion';
	let url = `${path}/markup/${size}/versions`;
	let versionId: number | undefined;
	if (operation !== 'listMarkupVersions') {
		versionId = requireNumericId(
			this,
			itemIndex,
			'Version ID',
			pluginParameter(this, itemIndex, 'versionId'),
		);
		url += `/${versionId}${restore ? '/restore' : ''}`;
	}
	let qs: IDataObject | undefined;
	if (operation === 'getMarkupVersion') {
		const compareTo = pluginParameter(this, itemIndex, 'compareTo');
		if (compareTo !== '')
			qs = { compare_to: requireNumericId(this, itemIndex, 'Compare to Version ID', compareTo) };
	}

	const data = await requestAccountData(
		this,
		{ method: restore ? 'POST' : 'GET', url, ...(qs && { qs }) },
		{
			itemIndex,
			operation,
			operationLabel: labels[operation],
			resource: 'pluginSetting',
			target: 'Plugin Setting markup version',
			write: restore,
		},
		(status, value) =>
			status === 200 ? parseVersion(value, operation, size, versionId) : undefined,
	);
	if (restore) {
		return { operation, success: true, ...reference, size, versionId, response: { data } };
	}
	return { ...reference, data };
}
