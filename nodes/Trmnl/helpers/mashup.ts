import type { IDataObject } from 'n8n-workflow';
import { count, isObject } from '../utils';
import { isTimestamp } from './diagnostics';
import { nonEmpty } from './discovery';

export const layouts = ['1x1', '1Tx1B', '1Lx1R', '1Tx2B', '2Tx1B', '1Lx2R', '2Lx1R', '2x2', '3x3'];
export const scales = ['small', 'regular', 'large', 'xlarge'];

export function mashupDetails(data: IDataObject, id: number): IDataObject | undefined {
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
	const cells: IDataObject[] = [];
	if (layout === '3x3') {
		if (!Array.isArray(grid_config) || grid_config.length !== keys.size) return;
		const remaining = new Set(keys);
		const occupied = new Set<number>();
		for (const cell of grid_config) {
			if (!isObject(cell)) return;
			const { pos, col, row, cs, rs } = cell;
			if (
				typeof pos !== 'string' ||
				!remaining.delete(pos) ||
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
			cells.push({ pos, col, row, cs, rs });
		}
	} else if (grid_config !== null) return;
	return {
		id,
		layout,
		version,
		positions,
		contents,
		text_scales,
		grid_config: grid_config === null ? null : cells,
		state,
		error_retry_count,
		health_notification_enabled,
		stopped_notification_enabled,
		created_at,
		updated_at,
	};
}
