import type { IDataObject } from 'n8n-workflow';

import { isObject } from '../utils';

const fields = {
	fontFamily: 'font_family',
	paletteId: 'palette_id',
	textScale: 'text_scale',
	theme: 'theme',
} as const;

export type Appearance = Partial<Record<(typeof fields)[keyof typeof fields], string | null>>;

function isField(key: unknown): key is keyof typeof fields {
	return typeof key === 'string' && Object.prototype.hasOwnProperty.call(fields, key);
}

export function parseAppearance(raw: unknown, reset: boolean) {
	const patch: Appearance = {};
	if (reset) {
		if (!Array.isArray(raw) || !raw.length || new Set(raw).size !== raw.length)
			return { ok: false as const, error: 'Select each field to reset once.' };
		for (const key of raw) {
			if (!isField(key)) return { ok: false as const, error: 'Select a valid field to reset.' };
			patch[fields[key]] = null;
		}
	} else {
		if (!isObject(raw) || !Object.keys(raw).length)
			return { ok: false as const, error: 'Add at least one appearance field.' };
		for (const [key, value] of Object.entries(raw)) {
			if (!isField(key) || typeof value !== 'string' || !value.trim())
				return {
					ok: false as const,
					error:
						'Supply a nonempty string for each appearance field. Use Reset Appearance to clear an override.',
				};
			const text = value.trim();
			if (key === 'textScale' && !['small', 'regular', 'large', 'xlarge'].includes(text))
				return { ok: false as const, error: 'Select a valid Text Scale.' };
			patch[fields[key]] = text;
		}
	}
	return { ok: true as const, value: patch };
}

export function hasAppearanceState(row: IDataObject) {
	const { visible, duration } = row;
	return (
		typeof visible === 'boolean' &&
		(duration === null ||
			(typeof duration === 'number' && Number.isSafeInteger(duration) && duration > 0)) &&
		Object.values(fields).every((key) => row[key] === null || typeof row[key] === 'string')
	);
}

export function matchesAppearance(row: IDataObject, patch: Appearance) {
	return Object.entries(patch).every(([key, value]) => row[key] === value);
}

export function verifiesAppearance(before: IDataObject, after: IDataObject, patch: Appearance) {
	const expected: IDataObject = { ...before, ...patch };
	return (
		hasAppearanceState(after) &&
		['visible', 'duration', ...Object.values(fields)].every((key) => after[key] === expected[key])
	);
}
