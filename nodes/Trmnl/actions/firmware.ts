import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { nonEmpty } from '../helpers/discovery';
import { requestPublicData } from '../transport';
import { accepted, nodeForError } from '../utils';

type Operation = 'listFirmware' | 'getFirmware' | 'listFlashFirmware';

function modelName(value: unknown): value is string {
	return (
		typeof value === 'string' &&
		/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(value) &&
		value.toLowerCase() !== 'flash'
	);
}

// Firmware URLs are metadata. The node never follows them.
function downloadUrl(value: unknown): value is string {
	// TRMNL publishes some flash filenames with literal spaces.
	if (
		typeof value !== 'string' ||
		!/^https:\/\/[^/]/.test(value) ||
		value.trim() !== value ||
		/[^\S ]|\\/.test(value)
	)
		return false;
	try {
		const url = new URL(value);
		return Boolean(url.hostname) && !url.username && !url.password;
	} catch {
		return false;
	}
}

function validModel(row: unknown, flash: boolean): row is IDataObject {
	if (!accepted(row) || !nonEmpty(row.label) || !Array.isArray(row.versions)) return false;
	const releases = new Map<string, string>();
	for (const entry of row.versions) {
		if (
			!accepted(entry) ||
			!nonEmpty(entry.version) ||
			releases.has(entry.version) ||
			!downloadUrl(entry.url)
		)
			return false;
		if (entry.elf_url !== undefined && !downloadUrl(entry.elf_url)) return false;
		releases.set(entry.version, entry.url);
	}
	if (flash) return nonEmpty(row.keyname) && nonEmpty(row.chipFamily);
	if (!modelName(row.model) || (row.chip_family !== null && !nonEmpty(row.chip_family)))
		return false;
	if (row.latest === null) return row.url === null && !row.versions.length;
	return nonEmpty(row.latest) && downloadUrl(row.url) && releases.get(row.latest) === row.url;
}

export async function readFirmware(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: Operation,
): Promise<IDataObject[]> {
	const context = {
		resource: 'device',
		operation,
		itemIndex,
		target: 'firmware catalog',
		operationLabel: 'reading device firmware information',
	};
	if (operation === 'getFirmware') {
		let value: unknown;
		try {
			value = ctx.getNodeParameter('firmwareModel', itemIndex, '');
		} catch {
			throw new NodeOperationError(
				nodeForError(ctx.getNode()),
				'Could not evaluate Firmware Model.',
				{ itemIndex },
			);
		}
		const model = typeof value === 'string' ? value.trim() : '';
		if (!modelName(model))
			throw new NodeOperationError(
				nodeForError(ctx.getNode()),
				'Use a model name from Device List Firmware.',
				{ itemIndex },
			);
		return requestPublicData(ctx, `/api/firmware/${model}`, context, (data) =>
			validModel(data, false) && data.model === model ? [data] : undefined,
		);
	}
	const flash = operation === 'listFlashFirmware';
	return requestPublicData(
		ctx,
		flash ? '/api/firmware/flash' : '/api/firmware',
		context,
		(data) => {
			let rows = data;
			if (flash) {
				if (!accepted(data)) return;
				rows = data.models;
			}
			if (!Array.isArray(rows) || !rows.length) return;
			const items: IDataObject[] = [];
			const names = new Set<string>();
			for (const row of rows) {
				if (!validModel(row, flash)) return;
				const name = flash ? row.keyname : row.model;
				if (!nonEmpty(name) || names.has(name)) return;
				names.add(name);
				items.push(row);
			}
			return items;
		},
	);
}
