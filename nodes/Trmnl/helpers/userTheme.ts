import type { IDataObject } from 'n8n-workflow';

import { accepted, isObject } from '../utils';
import { parseUniqueJsonObject } from './payload';

export function shareToken(raw: unknown) {
	if (typeof raw !== 'string') return;
	const value = raw.trim();
	const token = value.startsWith('https://trmnl.com/t/')
		? value.slice('https://trmnl.com/t/'.length)
		: value;
	return /^[A-Za-z0-9_~-][A-Za-z0-9._~-]*={0,2}$/.test(token) ? token : undefined;
}

function jsonValue(value: unknown): boolean {
	if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
	if (typeof value === 'number') return Number.isFinite(value);
	if (Array.isArray(value)) return !value.includes(undefined) && value.every(jsonValue);
	if (
		!isObject(value) ||
		(Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)
	)
		return false;
	return Object.entries(value).every(
		([key, v]) => !['__proto__', 'constructor', 'prototype'].includes(key) && jsonValue(v),
	);
}

function stringMap(value: unknown): boolean {
	return isObject(value) && Object.values(value).every((entry) => typeof entry === 'string');
}

function validField(key: string, value: unknown, reading: boolean): boolean {
	switch (key) {
		case 'font':
			return value === null || typeof value === 'string';
		case 'screen_scale':
			return typeof value === 'string';
		case 'chip':
			return value === 'outlined' || value === 'filled';
		case 'advanced':
			return isObject(value);
		case 'surfaces':
		case 'typography':
		case 'title_bar':
			return stringMap(value);
		case 'remap':
			return (
				isObject(value) &&
				(value.grays === undefined || typeof value.grays === 'string') &&
				(value.colors === undefined || stringMap(value.colors))
			);
		case 'layout':
			return (
				isObject(value) &&
				['whitespace', 'corners', 'title_bar_height', 'progress'].every(
					(field) => value[field] === undefined || typeof value[field] === 'string',
				)
			);
		case 'spacing':
			return (
				isObject(value) &&
				['title_bar_padding', 'item_padding'].every(
					(field) => value[field] === undefined || typeof value[field] === 'string',
				)
			);
		case 'item':
			return (
				isObject(value) &&
				['fill', 'border', 'ink'].every(
					(field) => value[field] === undefined || typeof value[field] === 'string',
				)
			);
		// Preserve new response fields. TRMNL validates the current framework vocabulary.
		default:
			return reading;
	}
}

function validSettings(value: unknown, reading: boolean): value is IDataObject {
	return (
		isObject(value) &&
		jsonValue(value) &&
		Object.entries(value).every(([key, v]) => validField(key, v, reading))
	);
}

export function themeSettings(raw: unknown) {
	const invalid = {
		ok: false as const,
		error: 'Supply a JSON object with valid user theme settings.',
	};
	try {
		const parsed = parseUniqueJsonObject(raw, 'Settings');
		if (!parsed.ok) return parsed;
		if (typeof parsed.value.advanced === 'string')
			return {
				ok: false as const,
				error: 'Supply advanced settings as a JSON object. YAML text cannot be verified.',
			};
		return validSettings(parsed.value, false) ? parsed : invalid;
	} catch {
		return invalid;
	}
}

export function sameSettings(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	if (Array.isArray(a))
		return Array.isArray(b) && a.length === b.length && a.every((v, i) => sameSettings(v, b[i]));
	return (
		isObject(a) &&
		isObject(b) &&
		Object.keys(a).length === Object.keys(b).length &&
		Object.entries(a).every(
			([k, v]) => Object.prototype.hasOwnProperty.call(b, k) && sameSettings(v, b[k]),
		)
	);
}

// The service drops blank font selections.
export function matchesThemeSettings(expected: IDataObject, actual: IDataObject) {
	const normalized = { ...expected };
	if (normalized.font === null || normalized.font === '') delete normalized.font;
	return sameSettings(normalized, actual);
}

export function parseTheme(status: number, data: unknown, body: unknown, includeScss = false) {
	if (status !== 200 || !accepted(body) || !accepted(data)) return;
	const { id, name, theme_ref, settings, scss } = data;
	if (
		typeof id !== 'number' ||
		!Number.isSafeInteger(id) ||
		id <= 0 ||
		typeof name !== 'string' ||
		!name.trim() ||
		typeof theme_ref !== 'string' ||
		!theme_ref.trim() ||
		!validSettings(settings, true)
	)
		return;
	if (includeScss && typeof scss !== 'string') return;
	const extra: IDataObject = {};
	if (includeScss) extra.scss = scss;
	for (const field of ['created_at', 'updated_at']) {
		if (typeof data[field] === 'string') extra[field] = data[field];
	}
	return { id, name, theme_ref, settings, ...extra };
}
