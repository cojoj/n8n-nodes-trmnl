import type { INodeProperties } from 'n8n-workflow';

const resource = ['userTheme'];
export const userThemeProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource } },
		options: [
			{
				name: 'Create',
				value: 'create',
				description: 'Save a new custom theme',
				action: 'Create a user theme',
			},
			{
				name: 'Delete',
				value: 'delete',
				description: 'Permanently remove a custom theme',
				action: 'Delete a user theme',
			},
			{
				name: 'Get',
				value: 'get',
				description: 'Read the settings and optional SCSS for a theme',
				action: 'Get a user theme',
			},
			{
				name: 'Import',
				value: 'import',
				description: 'Save a copy of a shared theme',
				action: 'Import a user theme',
			},
			{
				name: 'List',
				value: 'list',
				description: 'List custom theme names and references for this account',
				action: 'List user themes',
			},
			{
				name: 'Update',
				value: 'update',
				description: 'Rename a theme or replace its settings',
				action: 'Update a user theme',
			},
		],
		default: 'list',
	},
	{
		displayName: 'Theme ID',
		name: 'themeId',
		type: 'string',
		required: true,
		default: '',
		displayOptions: { show: { resource, operation: ['get', 'update', 'delete'] } },
		description:
			'Numeric ID from User Theme List. Use the ID here and the theme_ref for playlist appearance.',
	},
	{
		displayName: 'Include SCSS',
		name: 'includeThemeScss',
		type: 'boolean',
		default: false,
		displayOptions: { show: { resource, operation: ['get'] } },
		description: 'Whether to include the exported stylesheet in execution data',
	},
	{
		displayName: 'Theme Name',
		name: 'themeName',
		type: 'string',
		required: true,
		default: '',
		displayOptions: { show: { resource, operation: ['create', 'import'] } },
		description: 'A unique name for the new theme in this account',
	},
	{
		displayName: 'Theme Name',
		name: 'themeName',
		type: 'string',
		default: '',
		displayOptions: { show: { resource, operation: ['update'] } },
		description: 'Leave empty to keep the current name',
	},
	{
		displayName: 'Replace Settings',
		name: 'replaceThemeSettings',
		type: 'boolean',
		default: false,
		noDataExpression: true,
		displayOptions: { show: { resource, operation: ['update'] } },
		description:
			'Whether to replace all settings. Omitted keys return to the framework defaults. Send {} to clear all settings.',
	},
	{
		displayName: 'Settings',
		name: 'themeSettings',
		type: 'json',
		default: '{}',
		displayOptions: { show: { resource, operation: ['create'] } },
		description: 'JSON object with theme settings. Use {} for the framework defaults.',
	},
	{
		displayName: 'Settings',
		name: 'themeSettings',
		type: 'json',
		default: '',
		required: true,
		displayOptions: { show: { resource, operation: ['update'], replaceThemeSettings: [true] } },
		description:
			'Complete settings object. Start with settings from Get. An empty object clears all settings.',
	},
	{
		displayName: 'Share Link or Token',
		name: 'themeShare',
		type: 'string',
		default: '',
		required: true,
		typeOptions: { password: true },
		displayOptions: { show: { resource, operation: ['import'] } },
		description:
			'TRMNL theme share link or token. Masking does not encrypt a value saved in a workflow.',
	},
	{
		displayName: 'Confirm Deletion',
		name: 'confirmDeleteTheme',
		type: 'boolean',
		default: false,
		noDataExpression: true,
		displayOptions: { show: { resource, operation: ['delete'] } },
		description:
			'Whether to permanently delete the theme for each input item. Check playlist references first.',
	},
];
