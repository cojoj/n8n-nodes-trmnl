import type { IDataObject } from 'n8n-workflow';
import { count, isObject } from '../utils';
import { isTimestamp } from './diagnostics';
import { nonEmpty } from './discovery';
import { parseUniqueJsonObject } from './payload';

export const layouts = ['1x1', '1Tx1B', '1Lx1R', '1Tx2B', '2Tx1B', '1Lx2R', '2Lx1R', '2x2', '3x3'];
export const scales = ['small', 'regular', 'large', 'xlarge'];

export function mashupDetails(
	data: IDataObject,
	id: number,
): (IDataObject & { positions: string[] }) | undefined {
	const {
		positions,
		layout,
		grid_config,
		version,
		contents,
		text_scales,
		state,
		error_retry_count,
		health_notification_enabled,
		stopped_notification_enabled,
		created_at,
		updated_at,
	} = data;
	if (
		data.id !== id ||
		typeof layout !== 'string' ||
		!layouts.includes(layout) ||
		!nonEmpty(version) ||
		!Array.isArray(positions) ||
		!positions.length ||
		positions.length > 9 ||
		!isObject(contents) ||
		!isObject(text_scales) ||
		!isTimestamp(created_at) ||
		!isTimestamp(updated_at) ||
		typeof state !== 'string' ||
		!['healthy', 'degraded', 'erroring'].includes(state) ||
		!count(error_retry_count) ||
		typeof health_notification_enabled !== 'boolean' ||
		typeof stopped_notification_enabled !== 'boolean'
	)
		return;
	const keys = new Set<string>();
	for (const pos of positions) {
		if (typeof pos !== 'string' || !/^[a-i]$/.test(pos) || keys.has(pos)) return;
		keys.add(pos);
	}
	for (const [pos, target] of Object.entries(contents)) {
		if (!keys.has(pos) || !count(target) || target === 0) return;
	}
	for (const [pos, scale] of Object.entries(text_scales)) {
		if (!keys.has(pos) || typeof scale !== 'string' || !scales.includes(scale)) return;
	}
	const cells = layout === '3x3' ? mashupGrid(grid_config) : null;
	if (layout === '3x3') {
		if (
			!cells ||
			cells.length !== keys.size ||
			cells.some((cell) => typeof cell.pos !== 'string' || !keys.has(cell.pos))
		)
			return;
	} else if (grid_config !== null) return;
	return {
		id,
		layout,
		version,
		positions: [...keys],
		contents,
		text_scales,
		grid_config: cells,
		state,
		error_retry_count,
		health_notification_enabled,
		stopped_notification_enabled,
		created_at,
		updated_at,
	};
}

export function mashupChanges(raw: unknown): IDataObject | undefined {
	const result = parseUniqueJsonObject(
		raw,
		'Mashup Changes',
		'Use whole decimal plugin setting IDs.',
	);
	if (!result.ok || !Object.keys(result.value).length) return;
	const out: IDataObject = {};
	for (const [key, value] of Object.entries(result.value)) {
		if (key === 'health_notification_enabled' || key === 'stopped_notification_enabled') {
			if (typeof value !== 'boolean') return;
			out[key] = value;
			continue;
		}
		if (
			(key !== 'contents' && key !== 'text_scales') ||
			!isObject(value) ||
			!Object.keys(value).length
		)
			return;
		const assignments: IDataObject = {};
		for (const [position, item] of Object.entries(value)) {
			if (!/^[a-i]$/.test(position)) return;
			if (key === 'contents') {
				if (!count(item) || item === 0) return;
			} else if (item !== null && (typeof item !== 'string' || !scales.includes(item))) return;
			assignments[position] = item;
		}
		out[key] = assignments;
	}
	return out;
}

export function verifiesMashup(before: IDataObject, changes: IDataObject, saved: IDataObject) {
	if (
		before.layout !== saved.layout ||
		JSON.stringify(before.positions) !== JSON.stringify(saved.positions) ||
		JSON.stringify(before.grid_config) !== JSON.stringify(saved.grid_config)
	)
		return false;
	for (const key of ['health_notification_enabled', 'stopped_notification_enabled']) {
		if (saved[key] !== (changes[key] ?? before[key])) return false;
	}
	for (const key of ['contents', 'text_scales']) {
		const current = before[key];
		const actual = saved[key];
		if (!isObject(current) || !isObject(actual)) return false;
		const expected = { ...current };
		const patch = changes[key];
		if (isObject(patch)) {
			for (const [pos, target] of Object.entries(patch)) {
				if (target === null) delete expected[pos];
				else expected[pos] = target;
			}
		}
		if (
			Object.keys(expected).length !== Object.keys(actual).length ||
			Object.keys(expected).some((pos) => actual[pos] !== expected[pos])
		)
			return false;
	}
	return true;
}

export function mashupGrid(grid_config: unknown, strict = false) {
	const cells: IDataObject[] = [];

	if (!Array.isArray(grid_config) || !grid_config.length || grid_config.length > 9) return;
	const seen = new Set<string>();
	const occupied = new Set<number>();
	for (const cell of grid_config) {
		if (!isObject(cell)) return;
		const { pos, col, row, cs, rs } = cell;
		if (
			typeof pos !== 'string' ||
			!/^[a-i]$/.test(pos) ||
			seen.has(pos) ||
			(strict && Object.keys(cell).length !== 5) ||
			!count(col) ||
			!count(row) ||
			!count(cs) ||
			!count(rs) ||
			!col ||
			!row ||
			!cs ||
			!rs ||
			col + cs > 4 ||
			row + rs > 4
		)
			return;
		for (let x = col; x < col + cs; x++) {
			for (let y = row; y < row + rs; y++) {
				const index = 3 * (y - 1) + x;
				if (occupied.has(index)) return;
				occupied.add(index);
			}
		}
		seen.add(pos);
		cells.push({ pos, col, row, cs, rs });
	}
	return cells;
}
