import type { INodeProperties } from 'n8n-workflow';

export const roomBookingProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['roomBooking'] } },
		options: [
			{
				name: 'Get Billing',
				value: 'getBilling',
				description: 'Read the subscription status, prices and billable calendar count',
				action: 'Get room booking billing',
			},
			{
				name: 'Get Settings',
				value: 'getSettings',
				description: 'Read display and public booking settings',
				action: 'Get room booking settings',
			},
			{
				name: 'Get Summary',
				value: 'getSummary',
				description: 'Read calendar counts, connected account counts and screen assignments',
				action: 'Get a room booking summary',
			},
			{
				name: 'List Calendars',
				value: 'listCalendars',
				description: 'List iCal feeds and selected Google and Microsoft calendars',
				action: 'List room booking calendars',
			},
			{
				name: 'List Collections',
				value: 'listCollections',
				description: 'List calendar groups, layouts and assigned devices',
				action: 'List room booking collections',
			},
			{
				name: 'List Integrations',
				value: 'listIntegrations',
				description: 'List connected accounts and workspaces without email addresses',
				action: 'List room booking integrations',
			},
		],
		default: 'getSummary',
	},
	{
		displayName: 'Installation ID',
		name: 'appInstallationId',
		type: 'string',
		required: true,
		default: '',
		displayOptions: { show: { resource: ['roomBooking'] } },
		description: 'Room Booking installation UUID from App List Installations',
	},
];
