import type { IDataObject } from 'n8n-workflow';
import { accepted, count } from '../utils';
import { isTimestamp } from './diagnostics';
import { nonEmpty } from './discovery';

function id(value: unknown): value is number {
	return count(value) && value > 0;
}

export function screenUrl(value: unknown): value is string {
	if (typeof value !== 'string' || !/^https:\/\/[^/]/.test(value) || /[\s\\]/.test(value))
		return false;
	try {
		const url = new URL(value);
		return Boolean(url.hostname) && !url.username && !url.password;
	} catch {
		return false;
	}
}

function parseScreen(data: unknown, include: boolean) {
	if (!accepted(data)) return;
	const { filename, playlist_item_id, plugin_setting_id, mashup_id, rendered_at, image_url } = data;
	if (
		!nonEmpty(filename) ||
		!id(playlist_item_id) ||
		(plugin_setting_id !== null && !id(plugin_setting_id)) ||
		(mashup_id !== null && !id(mashup_id)) ||
		(rendered_at !== null && !isTimestamp(rendered_at)) ||
		(include && !screenUrl(image_url))
	)
		return;
	return {
		filename,
		playlist_item_id,
		plugin_setting_id,
		mashup_id,
		rendered_at,
		...(include ? { image_url } : {}),
	};
}

export function bookingScreens(data: unknown, include: boolean) {
	if (!Array.isArray(data)) return;
	const seen = new Set<number>();
	const rows: IDataObject[] = [];
	for (const item of data) {
		if (!accepted(item)) return;
		const { device_id, device_name } = item;
		if (!id(device_id) || !nonEmpty(device_name) || seen.has(device_id)) return;
		const screen = item.screen === null ? null : parseScreen(item.screen, include);
		if (screen === undefined) return;
		rows.push({ device_id, device_name, screen });
		seen.add(device_id);
	}
	return rows;
}
