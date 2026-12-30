import type { IDataObject } from 'n8n-workflow';
import { accepted, isObject } from '../utils';
import { nonEmpty } from './discovery';
import { parseUniqueJsonObject } from './payload';

export const refreshIntervals = [5, 10, 15, 30, 60, 120, 240, 360, 480, 720, 1440];

export function formValues(raw: unknown) {
	const result = parseUniqueJsonObject(raw, 'Fields');
	if (!result.ok) return;
	if (Object.prototype.toString.call(result.value) !== '[object Object]') return;
	const fields: IDataObject = {};
	for (const [key, value] of Object.entries(result.value)) {
		if (
			!key.trim() ||
			key !== key.trim() ||
			['__proto__', 'constructor', 'prototype'].includes(key) ||
			typeof value !== 'string'
		)
			return;
		fields[key] = value;
	}
	return fields;
}

export function instanceChanges(raw: unknown) {
	if (!isObject(raw) || !Object.keys(raw).length) return;
	const body: IDataObject = {};
	for (const [key, value] of Object.entries(raw)) {
		switch (key) {
			case 'name':
				if (!nonEmpty(value)) return;
				body.name = value.trim();
				break;
			case 'description':
				if (typeof value !== 'string') return;
				body.description = value || null;
				break;
			case 'refresh_interval':
				if (typeof value !== 'number' || !refreshIntervals.includes(value)) return;
				body.refresh_interval = value;
				break;
			case 'health_notification_enabled':
			case 'stopped_notification_enabled':
				if (typeof value !== 'boolean') return;
				body[key] = value;
				break;
			default:
				return;
		}
	}
	return body;
}

export function positiveId(value: unknown): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

type Setting = IDataObject & { id: number; plugin_id: number; name: string };

export function setting(value: unknown): Setting | undefined {
	if (
		!accepted(value) ||
		!positiveId(value.id) ||
		!positiveId(value.plugin_id) ||
		!nonEmpty(value.name)
	)
		return;
	return { ...value, id: value.id, plugin_id: value.plugin_id, name: value.name };
}

export function allowedInterval(details: unknown, requested: number, saved: number) {
	if (!accepted(details)) return;
	if (details.refresh_interval !== undefined && details.refresh_interval !== saved) return;
	const options: unknown = details.refresh_interval_options;
	if (
		!Array.isArray(options) ||
		!options.every((v: unknown) => typeof v === 'number' && refreshIntervals.includes(v))
	)
		return;
	// The API can return the options in descending order.
	return refreshIntervals.find((value) => value >= requested && options.includes(value));
}

const managedKeys = [
	'name',
	'description',
	'refresh_interval',
	'health_notification_enabled',
	'stopped_notification_enabled',
];

export function matchesChanges(row: IDataObject, original: IDataObject, expected: IDataObject) {
	return managedKeys.every((key) => {
		const value = expected[key] === undefined ? original[key] : expected[key];
		if (key === 'description' && value === null) return row[key] === null || row[key] === '';
		return row[key] === value;
	});
}

export function fieldsResult(data: unknown) {
	if (!accepted(data) || data.success !== true) return;
	const warnings = data.warnings === undefined ? [] : data.warnings;
	if (!Array.isArray(warnings) || !warnings.every(nonEmpty)) return;
	// Warning text can contain form input. Only report the number of warnings.
	return { warningCount: warnings.length };
}
