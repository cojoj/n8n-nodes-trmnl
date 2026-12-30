import type { IDataObject } from 'n8n-workflow';
import { isObject } from '../utils';
import { layouts, mashupChanges, mashupGrid } from './mashup';
import { parseUniqueJsonObject } from './payload';

export function mashupDefinition(raw: unknown) {
	const input = parseUniqueJsonObject(raw, 'Mashup Layout', 'Use whole decimal numbers.');
	if (!input.ok) return;
	const { layout, contents, text_scales, grid_config, ...extra } = input.value;
	if (Object.keys(extra).length || typeof layout !== 'string' || !layouts.includes(layout)) return;
	const parsed = mashupChanges({ contents, ...(text_scales === undefined ? {} : { text_scales }) });
	if (!parsed || !isObject(parsed.contents)) return;
	const scales = isObject(parsed.text_scales) ? parsed.text_scales : {};
	if (Object.values(scales).includes(null)) return;
	const keys = [...Object.keys(parsed.contents), ...Object.keys(scales)];
	// TRMNL accepts a scale for 1x1 but silently drops it from the plain item.
	if (layout === '1x1' && (text_scales !== undefined || keys.some((key) => key !== 'a'))) return;
	const grid = layout === '3x3' ? mashupGrid(grid_config, true) : null;
	if (layout === '3x3') {
		if (!grid || !keys.every((pos) => grid.some((cell) => cell.pos === pos))) return;
	} else if (grid_config != null) return;
	return {
		layout,
		contents: parsed.contents,
		scales,
		keys,
		grid,
		body: {
			layout,
			contents: parsed.contents,
			...(text_scales === undefined ? {} : { text_scales: scales }),
			...(grid ? { grid_config: grid } : {}),
		},
	};
}
type Definition = NonNullable<ReturnType<typeof mashupDefinition>>;

export function supportsLayout(available: IDataObject, definition: Definition) {
	const positions: unknown = available[definition.layout];
	if (!Array.isArray(positions)) return false;
	if (definition.grid) return positions.length === 0;
	const layout = definition.layout;
	const size = layout === '1x1' ? 1 : layout === '2x2' ? 4 : layout.includes('2') ? 3 : 2;
	if (positions.length !== size) return false;
	for (const [i, pos] of positions.entries()) if (pos !== 'abcd'[i]) return false;
	return definition.keys.every((key) => positions.includes(key));
}

function sameFields(actual: unknown, expected: IDataObject) {
	return (
		isObject(actual) &&
		Object.keys(actual).length === Object.keys(expected).length &&
		Object.keys(expected).every((key) => actual[key] === expected[key])
	);
}
export function createdLayout(saved: IDataObject, definition: Definition, layouts: IDataObject) {
	if (
		saved.layout !== definition.layout ||
		!sameFields(saved.contents, definition.contents) ||
		!sameFields(saved.text_scales, definition.scales)
	)
		return false;
	const cells = saved.grid_config;
	if (!definition.grid)
		return (
			cells === null &&
			JSON.stringify(saved.positions) === JSON.stringify(layouts[definition.layout])
		);
	return (
		Array.isArray(cells) &&
		cells.length === definition.grid.length &&
		definition.grid.every((cell) => cells.some((entry) => sameFields(entry, cell)))
	);
}
