import type { IDataObject } from 'n8n-workflow';

import { accepted, isObject } from '../utils';

export type DiscoveryResource = 'pluginCatalog' | 'recipe';

export const dateSorts = [
	{ name: 'Newest', value: 'newest' },
	{ name: 'Oldest', value: 'oldest' },
];
// TRMNL accepts unsupported sort combinations with HTTP 200 and ignores the order.
export const browseQuery = /^\s*$|^\s*#[^#\s]+\s*$/;
const apiDefault = { name: 'API Default', value: 'default' };
const trending = { name: 'Trending', value: 'trending' };
export const keywordSorts = [apiDefault, trending];
export const recipeSorts = [
	apiDefault,
	{ name: 'Most Forked', value: 'fork' },
	{ name: 'Most Installed', value: 'install' },
	...dateSorts,
	{ name: 'Popularity', value: 'popularity' },
	{ name: 'Recently Updated', value: 'recently_updated' },
	trending,
];

export function nonEmpty(value: unknown): value is string {
	return typeof value === 'string' && value.trim().length > 0;
}

type NamedRecord = IDataObject & { id: number; name: string };
type Check = (value: unknown) => boolean;
const isText: Check = (v) => typeof v === 'string';
const isBoolean: Check = (v) => typeof v === 'boolean';
const nullable =
	(check: Check): Check =>
	(v) =>
		v === null || check(v);
const list =
	(check: Check): Check =>
	(v) =>
		Array.isArray(v) && v.every(check);
const optionalText = nullable(isText);
const strings = list(isText);
const objects = list(isObject);

const commonFields = {
	description: optionalText,
	categories: nullable(strings),
	published_at: optionalText,
	preview_url: optionalText,
	source_revision: isText,
	requirements: strings,
	compatibility: isObject,
	install_choices: objects,
};

function validFormField(value: unknown): boolean {
	if (!isObject(value)) return false;
	for (const field of ['keyname', 'field_type', 'name'])
		if (value[field] !== undefined && !isText(value[field])) return false;
	for (const field of ['description', 'help_text', 'placeholder'])
		if (value[field] !== undefined && !optionalText(value[field])) return false;
	if (value.optional != null && !isBoolean(value.optional)) return false;
	return value.options == null || isText(value.options) || Array.isArray(value.options);
}

const pluginFields = {
	...commonFields,
	kind: (v: unknown) => v === 'official',
	keyname: nonEmpty,
	category: nullable(strings),
	plugin_type: (v: unknown) => v === 'native' || v === 'third_party',
	// The live catalog also returns null for plugins with no form.
	form_type: (v: unknown) => v === null || v === 'form_input' || v === 'oauth2',
	oauth: isBoolean,
	image_url: optionalText,
	refresh_every: nullable(Number.isSafeInteger),
	installable: isBoolean,
	form_fields: nullable(list(validFormField)),
};

const markupFields = {
	author: optionalText,
	strategy: optionalText,
	custom_fields: objects,
};

const recipeFields = {
	...commonFields,
	...markupFields,
	kind: (v: unknown) => v === 'recipe',
	author_github_account: optionalText,
	ai_tags: nullable(strings),
	ai_keywords: nullable(strings),
	stats: (v: unknown) =>
		isObject(v) &&
		(v.installs === undefined || Number.isSafeInteger(v.installs)) &&
		(v.forks === undefined || Number.isSafeInteger(v.forks)),
	screenshot_url: optionalText,
	install_method: (v: unknown) =>
		v === 'simple_install' || v === 'read_only_fork' || v === 'oauth_choice',
	share_oauth_config: isBoolean,
};

// The two ordinary search endpoints can omit kind. Use their distinct fields as well.
function hasPluginFields(value: IDataObject): boolean {
	return ['keyname', 'plugin_type', 'form_type', 'form_fields', 'installable', 'oauth'].some(
		(key) => value[key] !== undefined,
	);
}

function select(record: NamedRecord, fields: Record<string, Check>) {
	const result: NamedRecord = { id: record.id, name: record.name };
	for (const [key, valid] of Object.entries(fields)) {
		const value = record[key];
		if (value === undefined) continue;
		if (!valid(value)) return;
		result[key] = value;
	}
	return result;
}

function namedRecord(value: unknown): value is NamedRecord {
	return (
		accepted(value) &&
		typeof value.id === 'number' &&
		Number.isSafeInteger(value.id) &&
		value.id > 0 &&
		nonEmpty(value.name)
	);
}

export function catalogItem(
	resource: DiscoveryResource,
	value: unknown,
	expected?: number | string,
) {
	if (!namedRecord(value)) return;
	if (typeof expected === 'number' && value.id !== expected) return;
	if (typeof expected === 'string' && value.keyname !== expected) return;
	if (resource === 'pluginCatalog') {
		if (
			!nonEmpty(value.keyname) ||
			value.install_method !== undefined ||
			value.custom_fields !== undefined ||
			value.share_oauth_config !== undefined
		)
			return;
		return select(value, pluginFields);
	}
	if (hasPluginFields(value)) return;
	if (expected !== undefined && value.install_method === undefined) return;
	return select(value, recipeFields);
}

// Cursor searches return compact records in an envelope, unlike ordinary searches.
export function searchResults(
	resource: DiscoveryResource,
	data: unknown,
	qs: IDataObject,
): IDataObject[] | undefined {
	const paged = qs.page_size !== undefined;
	const page = paged && accepted(data) ? data : undefined;
	const rows = paged ? page?.items : data;
	const limit = qs.page_size ?? qs.limit;
	if (!Array.isArray(rows) || (typeof limit === 'number' && rows.length > limit)) return;
	const items: IDataObject[] = [];
	const ids = new Set<number>();
	for (const row of rows) {
		const item = catalogItem(resource, row);
		if (!item || ids.has(item.id)) return;
		ids.add(item.id);
		items.push(item);
	}
	if (!paged) return items;
	const cursor = page?.next_cursor;
	if (cursor !== null && (!nonEmpty(cursor) || cursor === qs.cursor)) return;
	return [{ items, next_cursor: cursor }];
}

// Other diagnostics can quote the submitted YAML. Only expose known static messages.
const fieldDiagnostics = new Set([
	'Custom Fields YAML syntax is invalid',
	'Custom Fields should be a valid YAML array',
	'Custom Fields should have all mandatory fields: keyname, field_type, name',
]);

export function fieldVerification(data: unknown) {
	if (!accepted(data) || typeof data.valid !== 'boolean') return;
	const errors: unknown = data.errors;
	if (!Array.isArray(errors) || !errors.every(nonEmpty) || (data.valid && errors.length)) return;
	return {
		valid: data.valid,
		errors: errors.map((message: string) =>
			fieldDiagnostics.has(message) ? message : 'Check the custom field definitions in TRMNL.',
		),
	};
}

export function recipeMarkup(data: unknown, id: number, sizes: string[]) {
	if (!namedRecord(data) || data.id !== id || hasPluginFields(data) || !isObject(data.markups))
		return;
	if (data.kind !== undefined && data.kind !== 'recipe') return;
	// TRMNL omits missing sizes, even when the only requested size is absent.
	for (const [size, source] of Object.entries(data.markups))
		if (!sizes.includes(size) || typeof source !== 'string') return;
	return select(data, { ...markupFields, markups: isObject });
}
