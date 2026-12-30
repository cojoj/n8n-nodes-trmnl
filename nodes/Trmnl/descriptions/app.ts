import type { INodeProperties } from 'n8n-workflow';

export const appProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['app'] } },
		options: [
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
				name: 'List Installations',
				value: 'listInstallations',
				description: 'Get active app installations for this account',
				action: 'List app installations',
			},
			{
				name: 'Uninstall',
				value: 'uninstall',
				description: 'Permanently remove an app installation and its associated data',
				action: 'Uninstall an app',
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
		displayOptions: { show: { resource: ['app'], operation: ['uninstall'] } },
		description: 'Installation UUID from List Installations',
	},
	{
		displayName: 'Confirm Uninstall',
		name: 'confirmUninstallApp',
		type: 'boolean',
		default: false,
		noDataExpression: true,
		displayOptions: { show: { resource: ['app'], operation: ['uninstall'] } },
		description:
			'Whether to permanently remove this installation and its calendars, fleet memberships and device bindings',
	},
];
