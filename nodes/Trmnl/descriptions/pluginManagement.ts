import type { INodeProperties } from 'n8n-workflow';
import { refreshIntervals } from '../helpers/pluginManagement';

const recipeInstall = { resource: ['recipe'], operation: ['install'] };
const fields = {
	displayName: 'Fields (JSON)',
	name: 'pluginFields',
	default: '',
	type: 'string',
	typeOptions: { password: true },
	description:
		'Use a JSON object with plugin field keynames and string values. Use an expression for sensitive values. n8n saves literal inputs in the workflow.',
} as const;

export const pluginManagementProperties: INodeProperties[] = [
	{
		displayName: 'Plugin Setting Name',
		name: 'pluginSettingName',
		type: 'string',
		required: true,
		default: '',
		displayOptions: { show: { resource: ['pluginCatalog'], operation: ['install'] } },
		description: 'Name for the new instance',
	},
	{
		...fields,
		default: '{}',
		displayOptions: { show: { resource: ['pluginCatalog'], operation: ['install'] } },
	},
	{
		...fields,
		required: true,
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['updateFields'] } },
	},
	{
		displayName: 'Add to Device',
		name: 'addRecipeToDevice',
		type: 'boolean',
		default: false,
		noDataExpression: true,
		displayOptions: { show: recipeInstall },
		description: 'Whether to add the new instance to a device playlist during installation',
	},
	{
		displayName: 'Device ID',
		name: 'recipeDeviceId',
		type: 'string',
		default: '',
		required: true,
		displayOptions: { show: { ...recipeInstall, addRecipeToDevice: [true] } },
		description: 'Numeric ID from Device List',
	},
	{
		displayName: 'Inherit OAuth',
		name: 'inheritRecipeOAuth',
		type: 'boolean',
		default: false,
		noDataExpression: true,
		displayOptions: { show: recipeInstall },
		description:
			"Whether to use the recipe author's shared OAuth connection. Only available when Recipe Get reports oauth_choice and allows sharing.",
	},
	{
		displayName: 'Settings to Update',
		name: 'pluginChanges',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['update'] } },
		options: [
			{
				displayName: 'Description',
				name: 'description',
				type: 'string',
				default: '',
				description: 'Leave empty to clear the description',
			},
			{
				displayName: 'Health Notifications',
				name: 'health_notification_enabled',
				type: 'boolean',
				default: false,
				description: 'Whether to email the owner when the plugin starts failing',
			},
			{ displayName: 'Name', name: 'name', type: 'string', default: '' },
			{
				displayName: 'Refresh Interval',
				name: 'refresh_interval',
				type: 'options',
				default: 60,
				options: refreshIntervals.map((value) => ({ name: value + ' Minutes', value })),
				description:
					'Minutes between renders. TRMNL can increase this interval to meet plan limits.',
			},
			{
				displayName: 'Stopped Notifications',
				name: 'stopped_notification_enabled',
				type: 'boolean',
				default: false,
				description: 'Whether to email the owner when the plugin stops refreshing',
			},
		],
	},
	{
		displayName:
			'Each input creates a new instance. Turn off Retry On Fail. Check Plugin Setting List before repeating an installation or copy.',
		name: 'pluginCreationNotice',
		type: 'notice',
		default: '',
		displayOptions: {
			show: {
				resource: ['pluginSetting', 'pluginCatalog', 'recipe'],
				operation: ['install', 'copy'],
			},
		},
	},
];
