import type { INodeProperties } from 'n8n-workflow';

import { asyncPollingProperties } from './asyncPolling';
import { deviceProperties } from './device';
import { markupFields, markupOperation } from './markup';
import { playlistItemProperties } from './playlistItem';
import { pluginSettingProperties } from './pluginSetting';
import { privatePluginFields, privatePluginOperation } from './privatePlugin';
import { savedPlaylistProperties } from './savedPlaylist';

const resourceProperty: INodeProperties = {
	displayName: 'Resource',
	name: 'resource',
	type: 'options',
	noDataExpression: true,
	options: [
		{ name: 'Async Polling', value: 'asyncPolling' },
		{
			name: 'Device',
			value: 'device',
		},
		{
			name: 'Markup',
			value: 'markup',
		},
		{
			name: 'Playlist Item',
			value: 'playlistItem',
		},
		{
			name: 'Plugin Setting',
			value: 'pluginSetting',
		},
		{
			name: 'Private Plugin',
			value: 'privatePlugin',
		},
		{ name: 'Saved Playlist', value: 'savedPlaylist' },
		{ name: 'User Theme', value: 'userTheme' },
	],
	default: 'privatePlugin',
};

export const trmnlProperties: INodeProperties[] = [
	resourceProperty,
	...asyncPollingProperties,
	...deviceProperties,
	...playlistItemProperties,
	...pluginSettingProperties,
	...savedPlaylistProperties,
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['userTheme'] } },
		options: [
			{
				name: 'List',
				value: 'list',
				description: 'List custom theme names and references for this account',
				action: 'List user themes',
			},
		],
		default: 'list',
	},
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
