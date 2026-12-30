import type { INodeProperties } from 'n8n-workflow';

const alerts = { resource: ['app'], operation: ['updateFleetAlerts'] };
const settings = { resource: ['app'], operation: ['updateFleetSettings'] };

export const fleetSettingsProperties: INodeProperties[] = [
	{
		displayName: 'Playlist Only',
		name: 'fleetPlaylistOnly',
		type: 'boolean',
		noDataExpression: true,
		default: false,
		displayOptions: { show: settings },
		description: 'Whether to clear all inherited settings so future pushes copy only the playlist',
	},
	{
		displayName: 'Inherited Settings',
		name: 'fleetInheritedSettings',
		type: 'multiOptions',
		options: [
			{ name: 'Orientation', value: 'orientation' },
			{ name: 'Palette', value: 'palette' },
			{ name: 'Refresh Interval', value: 'refresh_interval' },
			{ name: 'Sleep', value: 'sleep' },
		],
		default: [],
		required: true,
		displayOptions: { show: { ...settings, fleetPlaylistOnly: [false] } },
		description: 'Replace the settings that mirrors inherit on future pushes',
	},
	{
		displayName: 'Alert Changes',
		name: 'fleetAlertChanges',
		type: 'collection',
		default: {},
		placeholder: 'Add Change',
		displayOptions: { show: alerts },
		options: [
			{
				displayName: 'Enabled',
				name: 'enabled',
				type: 'boolean',
				default: false,
				description: 'Whether TRMNL should send a digest when a fleet member is overdue',
			},
			{
				displayName: 'Threshold',
				name: 'threshold',
				type: 'options',
				default: 60,
				options: [
					{ name: '30 Minutes', value: 30 },
					{ name: '1 Hour', value: 60 },
					{ name: '4 Hours', value: 240 },
				],
			},
		],
	},
	{
		displayName: 'Alert Recipient',
		name: 'fleetAlertRecipient',
		type: 'options',
		noDataExpression: true,
		default: 'keep',
		displayOptions: { show: alerts },
		options: [
			{ name: 'Keep Current', value: 'keep' },
			{ name: 'Account Owner', value: 'owner' },
			{ name: 'Custom Address', value: 'custom' },
		],
	},
	{
		displayName: 'Alert Email',
		name: 'fleetAlertEmail',
		type: 'string',
		default: '',
		required: true,
		displayOptions: { show: { ...alerts, fleetAlertRecipient: ['custom'] } },
		description: 'Address that will receive fleet digests when alerts are enabled',
	},
];
