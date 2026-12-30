import type { IDataObject } from 'n8n-workflow';

import { accepted } from '../utils';
import { isCalendarDate } from './diagnostics';
import { nonEmpty } from './discovery';

function count(value: unknown): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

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
