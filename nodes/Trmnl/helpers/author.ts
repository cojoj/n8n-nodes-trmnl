import type { IDataObject } from 'n8n-workflow';

import { accepted, count } from '../utils';
import { isCalendarDate, isTimestamp } from './diagnostics';
import { nonEmpty } from './discovery';

const states = ['healthy', 'degraded', 'erroring'];

export function analytics(data: unknown): IDataObject[] | undefined {
	if (
		!accepted(data) ||
		!accepted(data.stats) ||
		!accepted(data.health) ||
		!Array.isArray(data.plugins) ||
		!Array.isArray(data.growth)
	)
		return;
	const { plugins: total, connections, pageviews } = data.stats;
	if (!count(total) || !count(connections) || !count(pageviews)) return;
	const health: IDataObject = {};
	for (const state of states) {
		const part = data.health[state];
		if (!accepted(part)) return;
		const percent = part.percent;
		if (
			percent !== null &&
			(typeof percent !== 'number' || !Number.isFinite(percent) || percent < 0 || percent > 100)
		)
			return;
		health[state] = { percent };
	}
	const plugins = [];
	for (const row of data.plugins) {
		if (
			!accepted(row) ||
			!nonEmpty(row.name) ||
			!count(row.installs) ||
			!count(row.forks) ||
			(row.state !== null && (typeof row.state !== 'string' || !states.includes(row.state)))
		)
			return;
		plugins.push({ name: row.name, installs: row.installs, forks: row.forks, state: row.state });
	}
	const growth: Array<[string, number]> = [];
	const dates = new Set<string>();
	for (const pair of data.growth) {
		if (
			!Array.isArray(pair) ||
			pair.length !== 2 ||
			!isCalendarDate(pair[0]) ||
			!count(pair[1]) ||
			dates.has(pair[0])
		)
			return;
		dates.add(pair[0]);
		growth.push([pair[0], pair[1]]);
	}
	return [{ plugins, stats: { plugins: total, connections, pageviews }, health, growth }];
}

export function searchInsights(data: unknown): IDataObject[] | undefined {
	if (!Array.isArray(data)) return;
	const items = [];
	for (const row of data) {
		if (
			!accepted(row) ||
			!nonEmpty(row.query) ||
			typeof row.demand !== 'string' ||
			!['5+', '10+', '15+', '20+'].includes(row.demand)
		)
			return;
		items.push({ query: row.query, demand: row.demand });
	}
	return items;
}

function nullableText(value: unknown): value is string | null {
	return value === null || typeof value === 'string';
}

function errorKey(row: IDataObject) {
	const { kind, subject_id, owner, message } = row;
	if (
		(kind !== 'recipe' && kind !== 'third_party') ||
		!count(subject_id) ||
		subject_id === 0 ||
		typeof owner !== 'string' ||
		!['author', 'upstream', 'installer_connection', 'installer_setup'].includes(owner) ||
		typeof message !== 'string'
	)
		return;
	return { kind, subject_id, owner, message };
}

export function authorErrorKey(input: unknown) {
	let row: unknown = input;
	if (typeof input === 'string') {
		try {
			row = JSON.parse(input);
		} catch {
			return;
		}
	}
	if (!accepted(row)) return;
	const key = errorKey(row);
	// A lone surrogate cannot make the round trip through a URL query unchanged.
	if (
		!key ||
		!key.message.trim() ||
		key.message.includes('\0') ||
		/\p{Surrogate}/u.test(key.message)
	)
		return;
	return key;
}

export function pluginErrors(data: unknown, includeMessage: boolean): IDataObject[] | undefined {
	if (!Array.isArray(data)) return;
	const items = [];
	for (const row of data) {
		if (!accepted(row)) return;
		const {
			kind,
			subject_id,
			plugin_name,
			owner,
			message,
			count: occurrences,
			last_seen,
			hidden,
		} = row;
		if (
			!errorKey(row) ||
			!nullableText(plugin_name) ||
			!count(occurrences) ||
			!isTimestamp(last_seen) ||
			typeof hidden !== 'boolean'
		)
			return;
		items.push({
			kind,
			subject_id,
			plugin_name,
			owner,
			count: occurrences,
			last_seen,
			hidden,
			...(includeMessage ? { message } : {}),
		});
	}
	return items;
}

export function uninstallFeedback(data: unknown, includeText: boolean): IDataObject[] | undefined {
	if (!accepted(data)) return;
	const { total, window_days, typical_days_installed } = data;
	if (
		!count(total) ||
		!count(window_days) ||
		!window_days ||
		(typical_days_installed !== null && !count(typical_days_installed)) ||
		!Array.isArray(data.reason_breakdown) ||
		!Array.isArray(data.recent_comments)
	)
		return;
	const reasons: Array<[string, number]> = [];
	for (const pair of data.reason_breakdown) {
		if (!Array.isArray(pair) || pair.length !== 2 || !nonEmpty(pair[0]) || !count(pair[1])) return;
		reasons.push([pair[0], pair[1]]);
	}
	const comments = [];
	for (const comment of data.recent_comments) {
		if (!accepted(comment)) return;
		const { detail, created_at, kind_label, reason_label, plugin_name } = comment;
		if (
			!isTimestamp(created_at) ||
			typeof detail !== 'string' ||
			!nonEmpty(plugin_name) ||
			!nullableText(kind_label) ||
			!nullableText(reason_label)
		)
			return;
		comments.push({
			created_at,
			plugin_name,
			kind_label,
			reason_label,
			...(includeText ? { detail } : {}),
		});
	}
	return [
		{
			total,
			window_days,
			typical_days_installed,
			reason_breakdown: reasons,
			recent_comments: comments,
		},
	];
}

const integrationUrls = [
	'installation_url',
	'plugin_management_url',
	'plugin_markup_url',
	'installation_success_webhook_url',
	'uninstallation_webhook_url',
	'knowledge_base_url',
];

export function authorPlugins(
	data: unknown,
	includeIntegration: boolean,
): IDataObject[] | undefined {
	if (!Array.isArray(data)) return;
	const items: IDataObject[] = [];
	const ids = new Set<number>();
	for (const row of data) {
		if (!accepted(row)) return;
		const {
			id,
			name,
			keyname,
			plugin_type,
			status,
			category,
			description,
			refresh_every,
			no_screen_padding,
			created_at,
			updated_at,
		} = row;
		if (
			!count(id) ||
			!id ||
			ids.has(id) ||
			!nonEmpty(name) ||
			!nonEmpty(keyname) ||
			plugin_type !== 'third_party' ||
			typeof status !== 'string' ||
			!['development', 'in_review', 'published'].includes(status) ||
			!Array.isArray(category) ||
			!category.every(nonEmpty) ||
			!nullableText(description) ||
			!count(refresh_every) ||
			typeof no_screen_padding !== 'boolean' ||
			!isTimestamp(created_at) ||
			!isTimestamp(updated_at)
		)
			return;
		ids.add(id);
		const item: IDataObject = {
			id,
			name,
			keyname,
			plugin_type,
			status,
			category,
			description,
			refresh_every,
			no_screen_padding,
			created_at,
			updated_at,
		};
		if (includeIntegration) {
			if (!nonEmpty(row.client_id)) return;
			item.client_id = row.client_id;
			for (const field of integrationUrls) {
				const value = row[field];
				if (!nullableText(value)) return;
				item[field] = value;
			}
		}
		items.push(item);
	}
	return items;
}
