import type { INodeProperties } from 'n8n-workflow';

import { browseQuery, dateSorts, keywordSorts, recipeSorts } from '../helpers/discovery';
import { recipeSizes } from '../helpers/markupSizes';

const catalog = ['pluginCatalog'];
const recipes = ['recipe'];
const search = { resource: [...catalog, ...recipes], operation: ['search'] };

const recipeItems = { resource: recipes, operation: ['search'], searchOutput: ['items'] };
const browse = { _cnd: { regex: browseQuery.source } };

export const discoveryProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: catalog } },
		options: [
			{
				name: 'Get',
				value: 'get',
				description: 'Read a plugin and its form fields',
				action: 'Get a catalog plugin',
			},
			{
				name: 'Install',
				value: 'install',
				description: 'Create a plugin setting using a catalog plugin',
				action: 'Install a catalog plugin',
			},
			{
				name: 'List Categories',
				value: 'listCategories',
				description: 'List public plugin categories without a credential',
				action: 'List plugin categories',
			},
			{
				name: 'Search',
				value: 'search',
				description: 'Find plugins available to this account',
				action: 'Search the plugin catalog',
			},
		],
		default: 'search',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: recipes } },
		options: [
			{
				name: 'Get',
				value: 'get',
				description: 'Read a published recipe and its installation requirements',
				action: 'Get a recipe',
			},
			{
				name: 'Get Markup',
				value: 'getMarkup',
				description: 'Read the Liquid source for selected recipe sizes',
				action: 'Get recipe markup',
			},
			{
				name: 'Install',
				value: 'install',
				description: 'Install a recipe with optional device placement',
				action: 'Install a recipe',
			},
			{
				name: 'Search',
				value: 'search',
				description: 'Find published community recipes',
				action: 'Search recipes',
			},
			{
				name: 'Verify Custom Fields',
				value: 'verifyCustomFields',
				description: 'Check the YAML for a recipe form without saving it',
				action: 'Verify recipe custom fields',
			},
		],
		default: 'search',
	},
	{
		displayName: 'Custom Fields (YAML)',
		name: 'recipeCustomFields',
		type: 'string',
		typeOptions: { rows: 8 },
		default: '',
		required: true,
		placeholder: '- keyname: greeting\n  field_type: string\n  name: Greeting',
		displayOptions: { show: { resource: recipes, operation: ['verifyCustomFields'] } },
		description:
			'Supply the YAML list under custom_fields. Omit the custom_fields key and any credentials.',
	},
	{
		displayName: 'Plugin ID or Keyname',
		name: 'catalogPluginId',
		type: 'string',
		required: true,
		default: '',
		displayOptions: { show: { resource: catalog, operation: ['get', 'install'] } },
		description:
			'Use the ID or keyname from Plugin Catalog Search. A Plugin Setting ID identifies an installed instance.',
	},
	{
		displayName: 'Recipe ID',
		name: 'recipeId',
		type: 'string',
		required: true,
		default: '',
		displayOptions: { show: { resource: recipes, operation: ['get', 'getMarkup', 'install'] } },
		description: 'Numeric ID from Recipe Search',
	},
	{
		displayName: 'Markup Sizes',
		name: 'recipeSizes',
		type: 'multiOptions',
		required: true,
		options: recipeSizes,
		default: [...recipeSizes.map((size) => size.value)],
		displayOptions: { show: { resource: recipes, operation: ['getMarkup'] } },
		description: 'Select one or more sizes. Only sizes available in the recipe appear in markups.',
	},
	{
		displayName: 'Query',
		name: 'searchQuery',
		type: 'string',
		default: '',
		placeholder: 'weather',
		displayOptions: { show: search },
		description:
			'Words to search for. For recipes, use a case-sensitive category such as #news. Leave empty to browse.',
	},
	{
		displayName: 'Category',
		name: 'pluginCategory',
		type: 'string',
		default: '',
		displayOptions: { show: { resource: catalog, operation: ['search'] } },
		description:
			'Use the exact case from List Categories, for example news. Leave empty for all categories.',
	},
	{
		displayName: 'Output',
		name: 'searchOutput',
		type: 'options',
		noDataExpression: true,
		default: 'items',
		displayOptions: { show: search },
		options: [
			{
				name: 'Items',
				value: 'items',
				description: 'Return one item per match with standard search fields',
			},
			{
				name: 'First Page',
				value: 'firstPage',
				description: 'Return one item with compact results and a cursor',
			},
			{
				name: 'Next Page',
				value: 'nextPage',
				description: 'Read one more page with the same account, query and filters',
			},
		],
	},
	{
		displayName: 'Sort By',
		name: 'catalogSort',
		type: 'options',
		options: dateSorts,
		default: 'newest',
		displayOptions: { show: { resource: catalog, operation: ['search'] } },
	},
	{
		displayName: 'Sort By',
		name: 'recipeSort',
		type: 'options',
		options: dateSorts,
		default: 'newest',
		displayOptions: {
			show: { resource: recipes, operation: ['search'], searchOutput: ['firstPage', 'nextPage'] },
		},
		description: 'Cursor pages support only Newest and Oldest',
	},
	{
		displayName: 'Sort By',
		name: 'recipeSort',
		type: 'options',
		options: recipeSorts,
		default: 'default',
		displayOptions: { show: { ...recipeItems, searchQuery: [browse] } },
		description:
			'Use any order to browse or filter by #category. If a query expression returns keywords, select API Default or Trending.',
	},
	{
		displayName: 'Sort By',
		name: 'recipeSort',
		type: 'options',
		options: keywordSorts,
		default: 'default',
		// n8n shows the control above for expressions. Validate the resolved query per item.
		displayOptions: {
			show: recipeItems,
			hide: { searchQuery: [browse, { _cnd: { startsWith: '=' } }] },
		},
		description:
			'Use the API keyword order or Trending. For Newest or Oldest, select a cursor page.',
	},
	{
		displayName: 'Limit',
		name: 'recipeLimit',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 25 },
		default: 10,
		displayOptions: { show: { resource: recipes, operation: ['search'], searchOutput: ['items'] } },
		description: 'Max number of results to return',
	},
	{
		displayName: 'Page Size',
		name: 'discoveryPageSize',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 100 },
		default: 25,
		displayOptions: { show: { ...search, searchOutput: ['firstPage', 'nextPage'] } },
		description: 'Maximum number of summaries to return in one page',
	},
	{
		displayName: 'Cursor',
		name: 'discoveryCursor',
		type: 'string',
		default: '',
		required: true,
		displayOptions: { show: { ...search, searchOutput: ['nextPage'] } },
		description: 'Use next_cursor from the previous page. Stop when next_cursor is null.',
	},
];
