import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import {
	browseQuery,
	catalogItem,
	dateSorts,
	type DiscoveryResource,
	fieldVerification,
	nonEmpty,
	keywordSorts,
	recipeMarkup,
	recipeSorts,
	searchResults,
} from '../helpers/discovery';
import { recipeSizes } from '../helpers/markupSizes';
import { requestAccountData, requestPublicCatalog } from '../transport';
import { accepted, nodeForError, requireNumericId } from '../utils';

const allSizes = recipeSizes.map((size) => size.value);

export async function discovery(
	ctx: IExecuteFunctions,
	itemIndex: number,
	resource: DiscoveryResource,
	operation: string,
): Promise<IDataObject[]> {
	const plugin = resource === 'pluginCatalog';
	const target = plugin ? 'catalog plugin' : 'recipe';
	const context = { resource, operation, itemIndex, target };
	const fail = (message: string) =>
		new NodeOperationError(nodeForError(ctx.getNode()), message, { itemIndex });
	const param = (name: string, fallback: string | number | string[] = ''): unknown => {
		try {
			return ctx.getNodeParameter(name, itemIndex, fallback);
		} catch {
			throw fail('Could not evaluate the ' + name + ' parameter for this item.');
		}
	};
	const text = (key: string, label: string) => {
		const value = param(key);
		if (typeof value !== 'string') throw fail(label + ' must be a string.');
		return value.trim();
	};
	const count = (name: string, label: string, initial: number, max: number) => {
		const value = param(name, initial);
		if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > max)
			throw fail(label + ' must be an integer from 1 to ' + max + '.');
		return value;
	};
	if (plugin && operation === 'listCategories') {
		return await requestPublicCatalog(
			ctx,
			'/api/categories',
			{ ...context, operationLabel: 'listing plugin categories' },
			(rows) => {
				if (!rows.every(nonEmpty) || new Set(rows).size !== rows.length) return;
				return rows.map((category) => ({ category }));
			},
		);
	}

	if (!plugin && operation === 'verifyCustomFields') {
		const yaml = param('recipeCustomFields');
		if (!nonEmpty(yaml)) throw fail('Supply the custom fields as a YAML list.');
		const result = await requestAccountData(
			ctx,
			{
				method: 'POST',
				url: '/api/plugin_settings/custom_fields/verifications',
				ignoreHttpStatusErrors: true,
				body: { custom_fields: yaml },
			},
			{ ...context, operationLabel: 'verifying recipe custom fields' },
			(status, data, body) =>
				status === 200 && accepted(body) ? fieldVerification(data) : undefined,
		);
		return [result];
	}

	const base = plugin ? '/api/plugins' : '/api/recipes';
	const get = (
		url: string,
		operationLabel: string,
		parse: (data: unknown) => IDataObject[] | undefined,
		qs?: IDataObject,
	) =>
		requestAccountData(
			ctx,
			{ method: 'GET', url, ignoreHttpStatusErrors: true, ...(qs ? { qs } : {}) },
			{ ...context, operationLabel },
			(status, data, body) => (status === 200 && accepted(body) ? parse(data) : undefined),
		);

	if (operation === 'search') {
		const qs: IDataObject = {};
		const query = text('searchQuery', 'Query');
		if (query) qs.query = query;
		if (plugin) {
			const category = text('pluginCategory', 'Category');
			if (category) qs.category = category;
		}
		const output = param('searchOutput', 'items');
		const dateOnly = plugin || output !== 'items';
		const sort = param(plugin ? 'catalogSort' : 'recipeSort', dateOnly ? 'newest' : 'default');
		const keywords = !browseQuery.test(query);
		const allowed = dateOnly ? dateSorts : keywords ? keywordSorts : recipeSorts;
		if (typeof sort !== 'string' || !allowed.some((entry) => entry.value === sort)) {
			if (dateOnly) throw fail('Select Newest or Oldest for the plugin catalog or a cursor page.');
			if (keywords)
				throw fail(
					'For recipe keywords, select API Default or Trending. Use a cursor page for Newest or Oldest.',
				);
			throw fail('Select a supported recipe sort order.');
		}
		if (sort !== 'default') qs.sort_by = sort;
		if (output === 'items') {
			if (!plugin) qs.limit = count('recipeLimit', 'Limit', 10, 25);
		} else if (output === 'firstPage' || output === 'nextPage') {
			qs.page_size = count('discoveryPageSize', 'Page Size', 25, 100);
			if (output === 'nextPage') {
				const cursor = param('discoveryCursor');
				if (!nonEmpty(cursor))
					throw fail('Supply next_cursor from the previous page. Stop when it is null.');
				qs.cursor = cursor;
			}
		} else throw fail('Select a supported search output.');
		return await get(
			base,
			plugin ? 'searching the plugin catalog' : 'searching recipes',
			(data) => searchResults(resource, data, qs),
			qs,
		);
	}

	if (!plugin && operation === 'getMarkup') {
		const id = requireNumericId(ctx, itemIndex, 'Recipe ID', param('recipeId'));
		const sizes = param('recipeSizes', allSizes);
		if (
			!Array.isArray(sizes) ||
			!sizes.length ||
			sizes.includes(undefined) ||
			new Set(sizes).size !== sizes.length ||
			!sizes.every(
				(size: unknown): size is string => typeof size === 'string' && allSizes.includes(size),
			)
		)
			throw fail('Select one or more distinct recipe markup sizes.');
		return await get(
			base + '/' + id + '/markup',
			'reading recipe markup',
			(data) => {
				const result = recipeMarkup(data, id, sizes);
				return result ? [result] : undefined;
			},
			{ sizes: sizes.join(',') },
		);
	}

	if (operation === 'get') {
		const targetId = plugin
			? catalogSelector(ctx, itemIndex, param('catalogPluginId'))
			: requireNumericId(ctx, itemIndex, 'Recipe ID', param('recipeId'));
		return await get(base + '/' + targetId, 'reading a ' + target, (data) => {
			const result = catalogItem(resource, data, targetId);
			return result ? [result] : undefined;
		});
	}
	throw fail('Select a supported discovery operation.');
}

export function catalogSelector(ctx: IExecuteFunctions, itemIndex: number, raw: unknown) {
	const key = typeof raw === 'string' ? raw.trim() : '';
	// A keyname occupies one fixed path segment. Numeric inputs always use ID validation.
	return /^[a-zA-Z0-9_-]+$/.test(key) && /[a-zA-Z_]/.test(key)
		? key
		: requireNumericId(ctx, itemIndex, 'Plugin ID (or supply a keyname)', raw);
}
