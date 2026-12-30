import type { INodeProperties } from 'n8n-workflow';

import { bookingSettingsProperties } from './bookingSettings';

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
				name: 'Get Calendar',
				value: 'getCalendar',
				description: 'Read the calendar and its current and upcoming bookings',
				action: 'Get a room booking calendar',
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
				name: 'List Bookings',
				value: 'listBookings',
				description: 'Read confirmed or cancelled bookings in a time window',
				action: 'List room bookings',
			},
			{
				name: 'List Calendar Screens',
				value: 'listCalendarScreens',
				description: 'Read the screens assigned to a room calendar',
				action: 'List room booking calendar screens',
			},
			{
				name: 'List Calendars',
				value: 'listCalendars',
				description: 'List iCal feeds and selected Google and Microsoft calendars',
				action: 'List room booking calendars',
			},
			{
				name: 'List Collection Screens',
				value: 'listCollectionScreens',
				description: 'Read the screens assigned to a calendar collection',
				action: 'List room booking collection screens',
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
			{
				name: 'Remove Color Logo',
				value: 'removeColorLogo',
				description: 'Remove the logo override for color screens',
				action: 'Remove the color room booking logo',
			},
			{
				name: 'Remove Logo',
				value: 'removeLogo',
				description: 'Remove both the standard and color logos',
				action: 'Remove the room booking logo',
			},
			{
				name: 'Update Settings',
				value: 'updateSettings',
				description: 'Change selected display and booking preferences',
				action: 'Update room booking settings',
			},
			{
				name: 'Upload Color Logo',
				value: 'uploadColorLogo',
				description: 'Set the logo override for color screens',
				action: 'Upload the color room booking logo',
			},
			{
				name: 'Upload Logo',
				value: 'uploadLogo',
				description: 'Set the standard company logo for room screens',
				action: 'Upload the room booking logo',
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
	{
		displayName: 'Calendar ID',
		name: 'bookingCalendarId',
		type: 'string',
		required: true,
		default: '',
		displayOptions: {
			show: {
				resource: ['roomBooking'],
				operation: ['getCalendar', 'listBookings', 'listCalendarScreens'],
			},
		},
		description: 'Typed ID from List Calendars, for example ical:12',
	},
	{
		displayName: 'Collection ID',
		name: 'bookingCollectionId',
		type: 'string',
		required: true,
		default: '',
		displayOptions: { show: { resource: ['roomBooking'], operation: ['listCollectionScreens'] } },
		description: 'Numeric ID from List Collections',
	},
	{
		displayName: 'Include Screen URL',
		name: 'includeBookingScreenUrl',
		type: 'boolean',
		default: false,
		noDataExpression: true,
		displayOptions: {
			show: {
				resource: ['roomBooking'],
				operation: ['listCalendarScreens', 'listCollectionScreens'],
			},
		},
		description:
			'Whether to include the signed image URL in execution data. Anyone with the URL can view the screen until it expires.',
	},
	{
		displayName: 'Booking Window',
		name: 'bookingWindow',
		type: 'collection',
		default: {},
		placeholder: 'Add Filter',
		displayOptions: { show: { resource: ['roomBooking'], operation: ['listBookings'] } },
		options: [
			{
				displayName: 'From',
				name: 'from',
				type: 'dateTime',
				default: '',
				description: 'Window start. Defaults to the current time if omitted.',
			},
			{
				displayName: 'Status',
				name: 'status',
				type: 'options',
				default: 'confirmed',
				options: [
					{ name: 'Cancelled', value: 'cancelled' },
					{ name: 'Confirmed', value: 'confirmed' },
				],
			},
			{
				displayName: 'To',
				name: 'to',
				type: 'dateTime',
				default: '',
				description: 'Window end. Defaults to seven days after the start if omitted.',
			},
		],
	},
	{
		displayName: 'Include Booking Titles',
		name: 'includeBookingTitles',
		type: 'boolean',
		default: false,
		noDataExpression: true,
		displayOptions: {
			show: { resource: ['roomBooking'], operation: ['getCalendar', 'listBookings'] },
		},
		description: 'Whether to include potentially private event titles in execution data',
	},
	...bookingSettingsProperties,
];
