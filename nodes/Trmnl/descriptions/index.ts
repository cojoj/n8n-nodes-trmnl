import type { INodeProperties } from 'n8n-workflow';

import { accountProperties } from './account';
import { appProperties } from './app';
import { asyncPollingProperties } from './asyncPolling';
import { authorProperties } from './author';
import { deviceProperties } from './device';
import { discoveryProperties } from './discovery';
import { markupFields, markupOperation } from './markup';
import { mashupProperties } from './mashup';
import { playlistItemProperties } from './playlistItem';
import { pluginManagementProperties } from './pluginManagement';
import { pluginSettingProperties } from './pluginSetting';
import { privatePluginFields, privatePluginOperation } from './privatePlugin';
import { roomBookingProperties } from './roomBooking';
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
		{ name: 'Mashup', value: 'mashup' },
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
		{ name: 'Room Booking', value: 'roomBooking' },
		{ name: 'Saved Playlist', value: 'savedPlaylist' },
		{ name: 'User Theme', value: 'userTheme' },
	],
	default: 'privatePlugin',
};

export const trmnlProperties: INodeProperties[] = [
	resourceProperty,
	...accountProperties,
	...appProperties,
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
	...mashupProperties,
	...playlistItemProperties,
	...pluginSettingProperties,
	...pluginManagementProperties,
	...roomBookingProperties,
	...savedPlaylistProperties,
	...userThemeProperties,
	{
		displayName: 'Timeline Date',
		name: 'timelineDate',
		type: 'string',
		default: '',
		placeholder: 'YYYY-MM-DD',
		displayOptions: {
			show: { resource: ['device', 'mashup', 'pluginSetting'], operation: ['getTimeline'] },
		},
		description:
			'Calendar date in the account time zone. Leave empty for today. The operation fails if TRMNL returns a different day.',
	},
	{
		displayName:
			'Check data.available, data.query_failed and data.truncated before you use recorded events. Expected check-ins are predictions. Timelines can contain private data.',
		name: 'timelineNotice',
		type: 'notice',
		default: '',
		displayOptions: {
			show: { resource: ['device', 'mashup', 'pluginSetting'], operation: ['getTimeline'] },
		},
	},
	privatePluginOperation,
	markupOperation,
	...privatePluginFields,
	...markupFields,
];
