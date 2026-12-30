import type { INodeProperties } from 'n8n-workflow';

import { asyncPollingProperties } from './asyncPolling';
import { authorProperties } from './author';
import { deviceProperties } from './device';
import { discoveryProperties } from './discovery';
import { markupFields, markupOperation } from './markup';
import { playlistItemProperties } from './playlistItem';
import { pluginManagementProperties } from './pluginManagement';
import { pluginSettingProperties } from './pluginSetting';
import { privatePluginFields, privatePluginOperation } from './privatePlugin';
import { savedPlaylistProperties } from './savedPlaylist';
import { userThemeProperties } from './userTheme';

const resourceProperty: INodeProperties = {
	displayName: 'Resource',
	name: 'resource',
	type: 'options',
	noDataExpression: true,
	options: [
		{ name: 'Account', value: 'account' },
		{ name: 'App', value: 'app' },
		{ name: 'Async Polling', value: 'asyncPolling' },
		{ name: 'Author', value: 'author' },
		{
			name: 'Device',
			value: 'device',
		},
		{
			name: 'Markup',
			value: 'markup',
		},
		{ name: 'Platform', value: 'platform' },
		{
			name: 'Playlist Item',
			value: 'playlistItem',
		},
		{ name: 'Plugin Catalog', value: 'pluginCatalog' },
		{
			name: 'Plugin Setting',
			value: 'pluginSetting',
		},
		{
			name: 'Private Plugin',
			value: 'privatePlugin',
		},
		{ name: 'Recipe', value: 'recipe' },
		{ name: 'Saved Playlist', value: 'savedPlaylist' },
		{ name: 'User Theme', value: 'userTheme' },
	],
	default: 'privatePlugin',
};

export const trmnlProperties: INodeProperties[] = [
	resourceProperty,
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['account'] } },
		options: [
			{
				name: 'Get Profile',
				value: 'getProfile',
				description: 'Read the current account ID, locale, time zone and display settings',
				action: 'Get an account profile',
			},
		],
		default: 'getProfile',
	},
	{
		displayName: 'Include Personal Data',
		name: 'includeProfileDetails',
		type: 'boolean',
		default: false,
		noDataExpression: true,
		displayOptions: { show: { resource: ['account'], operation: ['getProfile'] } },
		description:
			'Whether to include the account name, personal names and email addresses. Protect saved executions.',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['app'] } },
		options: [
			{
				name: 'List',
				value: 'list',
				description: 'Read the app catalog and installation status for this account',
				action: 'List apps',
			},
			{
				name: 'List Installations',
				value: 'listInstallations',
				description: 'Get active app installations for this account',
				action: 'List app installations',
			},
		],
		default: 'list',
	},
	...asyncPollingProperties,
	...authorProperties,
	...deviceProperties,
	...discoveryProperties,
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['platform'] } },
		options: [
			{
				name: 'Get Framework',
				value: 'getFramework',
				description: 'Read the latest framework version and release dates',
				action: 'Get platform framework versions',
			},
			{
				name: 'Get Server IPs',
				value: 'getServerIps',
				description: 'Read the public IPv4 and IPv6 addresses used for plugin polling',
				action: 'Get platform polling addresses',
			},
		],
		default: 'getFramework',
	},
	...playlistItemProperties,
	...pluginSettingProperties,
	...pluginManagementProperties,
	...savedPlaylistProperties,
	...userThemeProperties,
	{
		displayName: 'Timeline Date',
		name: 'timelineDate',
		type: 'string',
		default: '',
		placeholder: 'YYYY-MM-DD',
		displayOptions: { show: { resource: ['device', 'pluginSetting'], operation: ['getTimeline'] } },
		description:
			'Calendar date in the account time zone. Leave empty for today. The operation fails if TRMNL returns a different day.',
	},
	{
		displayName:
			'Check data.available, data.query_failed and data.truncated before you use recorded events. Expected check-ins are predictions. Timelines can contain private data.',
		name: 'timelineNotice',
		type: 'notice',
		default: '',
		displayOptions: { show: { resource: ['device', 'pluginSetting'], operation: ['getTimeline'] } },
	},
	privatePluginOperation,
	markupOperation,
	...privatePluginFields,
	...markupFields,
];
