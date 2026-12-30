import type { INodeProperties } from 'n8n-workflow';

import { fleetSettingsProperties } from './fleetSettings';

export const appProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['app'] } },
		options: [
			{
				name: 'Add Fleet Device',
				value: 'addFleetDevice',
				description: 'Add a device as a mirror without starting a push',
				action: 'Add a fleet device',
			},
			{
				name: 'Get Fleet',
				value: 'getFleet',
				description: 'Get the master device, mirror counts, inherited settings and alerts',
				action: 'Get a fleet',
			},
			{
				name: 'Install',
				value: 'install',
				description: 'Install an app or return its existing installation',
				action: 'Install an app',
			},
			{
				name: 'List',
				value: 'list',
				description: 'Read the app catalog and installation status for this account',
				action: 'List apps',
			},
			{
				name: 'List Fleet Devices',
				value: 'listFleetDevices',
				description: 'Get one item per fleet device in TRMNL order',
				action: 'List fleet devices',
			},
			{
				name: 'List Installations',
				value: 'listInstallations',
				description: 'Get active app installations for this account',
				action: 'List app installations',
			},
			{
				name: 'Push Fleet',
				value: 'pushFleet',
				description: 'Queue the master playlist and inherited settings for every mirror',
				action: 'Push to all fleet mirrors',
			},
			{
				name: 'Push Fleet Device',
				value: 'pushFleetDevice',
				description: 'Queue the master playlist and inherited settings for a single mirror',
				action: 'Push to a fleet device',
			},
			{
				name: 'Remove Fleet Device',
				value: 'removeFleetDevice',
				description: 'Remove a device from a fleet and leave its last pushed playlist in place',
				action: 'Remove a fleet device',
			},
			{
				name: 'Remove Fleet Master',
				value: 'removeFleetMaster',
				description: 'Remove the current master and keep the mirrors in the fleet',
				action: 'Remove a fleet master',
			},
			{
				name: 'Set Fleet Master',
				value: 'setFleetMaster',
				description: 'Select the device that provides the fleet playlist and settings',
				action: 'Set a fleet master',
			},
			{
				name: 'Uninstall',
				value: 'uninstall',
				description:
					'Remove an app installation and its data, including any associated subscription',
				action: 'Uninstall an app',
			},
			{
				name: 'Update Fleet Alerts',
				value: 'updateFleetAlerts',
				description: 'Change selected overdue alert settings',
				action: 'Update fleet alerts',
			},
			{
				name: 'Update Fleet Settings',
				value: 'updateFleetSettings',
				description: 'Replace the settings mirrors inherit on the next push',
				action: 'Update fleet settings',
			},
		],
		default: 'list',
	},
	{
		displayName: 'App Key',
		name: 'appKey',
		type: 'string',
		default: '',
		required: true,
		displayOptions: { show: { resource: ['app'], operation: ['install'] } },
		description:
			'Use app_key from List. Installing an existing app returns its current installation.',
	},
	{
		displayName: 'Installation ID',
		name: 'appInstallationId',
		type: 'string',
		default: '',
		required: true,
		displayOptions: {
			show: {
				resource: ['app'],
				operation: [
					'uninstall',
					'addFleetDevice',
					'removeFleetDevice',
					'setFleetMaster',
					'removeFleetMaster',
					'getFleet',
					'pushFleet',
					'pushFleetDevice',
					'listFleetDevices',
					'updateFleetAlerts',
					'updateFleetSettings',
				],
			},
		},
		description: 'Installation UUID from List Installations',
	},
	{
		displayName: 'Device ID',
		name: 'fleetDeviceId',
		type: 'string',
		required: true,
		default: '',
		displayOptions: {
			show: {
				resource: ['app'],
				operation: ['addFleetDevice', 'removeFleetDevice', 'setFleetMaster', 'pushFleetDevice'],
			},
		},
		description:
			'Numeric device ID from Device List or List Fleet Devices. A device can belong to only one fleet.',
	},
	{
		displayName: 'Confirm Removal',
		name: 'confirmFleetRemoval',
		type: 'boolean',
		noDataExpression: true,
		default: false,
		displayOptions: { show: { resource: ['app'], operation: ['removeFleetDevice'] } },
		description:
			'Whether to remove this device from the fleet. Its last pushed playlist stays on the device.',
	},
	{
		displayName: 'Confirm Master Change',
		name: 'confirmSetFleetMaster',
		type: 'boolean',
		noDataExpression: true,
		default: false,
		displayOptions: { show: { resource: ['app'], operation: ['setFleetMaster'] } },
		description: 'Whether to make this device the master. The previous master leaves the fleet.',
	},
	{
		displayName: 'Confirm Master Removal',
		name: 'confirmRemoveFleetMaster',
		type: 'boolean',
		noDataExpression: true,
		default: false,
		displayOptions: { show: { resource: ['app'], operation: ['removeFleetMaster'] } },
		description: 'Whether to remove the current master. Pushes stop until a new master is set.',
	},
	{
		displayName: 'Confirm Fleet Push',
		name: 'confirmFleetPush',
		type: 'boolean',
		noDataExpression: true,
		default: false,
		displayOptions: { show: { resource: ['app'], operation: ['pushFleet'] } },
		description:
			'Whether to replace the playlist and inherited settings on every mirror. One push is queued per input item.',
	},
	{
		displayName: 'Confirm Device Push',
		name: 'confirmFleetDevicePush',
		type: 'boolean',
		noDataExpression: true,
		default: false,
		displayOptions: { show: { resource: ['app'], operation: ['pushFleetDevice'] } },
		description:
			'Whether to replace the selected mirror’s playlist and inherited settings. One push is queued per input item.',
	},
	...fleetSettingsProperties,
	{
		displayName: 'Include Alert Email',
		name: 'includeFleetEmail',
		type: 'boolean',
		default: false,
		noDataExpression: true,
		displayOptions: { show: { resource: ['app'], operation: ['getFleet'] } },
		description: 'Whether to include the alert email address in execution data',
	},
	{
		displayName:
			'Uninstalling an app can cancel its subscription and permanently remove calendars, fleet memberships and device bindings. Check the installation and billing status for every input item first.',
		name: 'uninstallAppNotice',
		type: 'notice',
		default: '',
		displayOptions: { show: { resource: ['app'], operation: ['uninstall'] } },
	},
	{
		displayName: 'Confirm Uninstall',
		name: 'confirmUninstallApp',
		type: 'boolean',
		default: false,
		noDataExpression: true,
		displayOptions: { show: { resource: ['app'], operation: ['uninstall'] } },
		description:
			'Whether to permanently remove this installation and its data and cancel any associated subscription',
	},
];
