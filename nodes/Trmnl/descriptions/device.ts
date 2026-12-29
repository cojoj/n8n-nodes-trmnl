import type { INodeProperties } from 'n8n-workflow';

export const deviceProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: {
			show: {
				resource: ['device'],
			},
		},
		options: [
			{
				name: 'Get',
				value: 'get',
				description: 'Get a device from the authenticated TRMNL account',
				action: 'Get a device',
			},
			{
				name: 'Get Forecast',
				value: 'getForecast',
				description: 'Simulate upcoming device check-ins and wait times',
				action: 'Get a device forecast',
			},
			{
				name: 'Get Logs',
				value: 'getLogs',
				description: 'Read one page of device and rendering logs, newest first',
				action: 'Get device logs',
			},
			{
				name: 'Get Playlist Coverage',
				value: 'getPlaylistCoverage',
				description: 'Find gaps in the weekly playlist schedule',
				action: 'Get device playlist coverage',
			},
			{
				name: 'Get Timeline',
				value: 'getTimeline',
				description: 'Inspect recorded and expected check-ins for a device',
				action: 'Get a device timeline',
			},
			{
				name: 'List',
				value: 'list',
				description: 'List devices in the authenticated TRMNL account',
				action: 'List devices',
			},
			{
				name: 'List Models',
				value: 'listModels',
				description: 'List public display models and their supported palettes',
				action: 'List device models',
			},
			{
				name: 'List Palettes',
				value: 'listPalettes',
				description: 'List public palettes or filter them by model',
				action: 'List device palettes',
			},
			{
				name: 'Update Sleep Mode',
				value: 'updateSleepMode',
				description: 'Update the sleep schedule for a device',
				action: 'Update device sleep mode',
			},
		],
		default: 'list',
	},
	{
		displayName: 'Model Name',
		name: 'modelName',
		type: 'string',
		default: '',
		placeholder: 'v2',
		displayOptions: { show: { resource: ['device'], operation: ['listPalettes'] } },
		description:
			'Use name from List Models or model from Device Get. Leave empty for all palettes.',
	},
	{
		displayName: 'Device ID',
		name: 'deviceId',
		type: 'string',
		required: true,
		default: '',
		placeholder: '123456',
		displayOptions: {
			show: {
				resource: ['device'],
				operation: [
					'get',
					'getForecast',
					'getLogs',
					'getPlaylistCoverage',
					'getTimeline',
					'updateSleepMode',
				],
			},
		},
		description: 'Numeric ID returned by the Device List operation',
	},
	{
		displayName:
			'Treat data.check_in as the current device status. Use data.recorded for the selected day. Only today includes predictions.',
		name: 'deviceTimelineNotice',
		type: 'notice',
		default: '',
		displayOptions: { show: { resource: ['device'], operation: ['getTimeline'] } },
	},
	{
		displayName: 'Timeline Hours',
		name: 'timelineHours',
		type: 'options',
		options: [
			{ name: '3 Hours', value: 3 },
			{ name: '12 Hours', value: 12 },
			{ name: '24 Hours', value: 24 },
		],
		default: 24,
		displayOptions: { show: { resource: ['device'], operation: ['getTimeline'] } },
		description:
			'How far ahead to show the full rotation in data.strip. This setting applies only to today.',
	},
	{
		displayName: 'Timeline Source',
		name: 'timelineSource',
		type: 'string',
		default: '',
		placeholder: 'PluginSetting:123 or Mashup:456',
		displayOptions: { show: { resource: ['device'], operation: ['getTimeline'] } },
		description:
			'Optional filter for recorded and expected check-ins. Use PluginSetting:ID or Mashup:ID. The rotation in data.strip includes all sources.',
	},
	{
		displayName: 'Log Level',
		name: 'deviceLogLevel',
		type: 'options',
		default: 'all',
		options: [
			{ name: 'All', value: 'all' },
			{ name: 'Debug', value: 'debug' },
			{ name: 'Error', value: 'error' },
			{ name: 'Info', value: 'info' },
			{ name: 'Warn', value: 'warn' },
		],
		displayOptions: { show: { resource: ['device'], operation: ['getLogs'] } },
		description: 'Return all levels or only entries at the selected level',
	},
	{
		displayName: 'Log Source',
		name: 'deviceLogSource',
		type: 'options',
		default: 'all',
		options: [
			{ name: 'All', value: 'all' },
			{ name: 'Custom Plugin', value: 'custom_plugin' },
			{ name: 'Device', value: 'device' },
			{ name: 'Mashup', value: 'mashup' },
			{ name: 'Plugin', value: 'plugin' },
			{ name: 'Private Plugin', value: 'private_plugin' },
			{ name: 'Support', value: 'support' },
		],
		displayOptions: { show: { resource: ['device'], operation: ['getLogs'] } },
		description: 'Return all sources or only entries from the selected source',
	},
	{
		displayName: 'Log Limit',
		name: 'deviceLogLimit',
		type: 'number',
		default: 20,
		typeOptions: { minValue: 1, maxValue: 100, numberPrecision: 0 },
		displayOptions: { show: { resource: ['device'], operation: ['getLogs'] } },
		description: 'Maximum number of entries to return in one page',
	},
	{
		displayName: 'Use Log Cursor',
		name: 'useLogCursor',
		type: 'boolean',
		default: false,
		displayOptions: { show: { resource: ['device'], operation: ['getLogs'] } },
		description:
			'Whether to get the next page using data.oldest_cursor from the previous page. Use only when data.more is true.',
	},
	{
		displayName: 'Before Timestamp',
		name: 'beforeTs',
		type: 'string',
		default: '',
		required: true,
		displayOptions: {
			show: { resource: ['device'], operation: ['getLogs'], useLogCursor: [true] },
		},
		description: 'The exact data.oldest_cursor.ts value from the previous page',
	},
	{
		displayName: 'Before Event ID',
		name: 'beforeEventId',
		type: 'string',
		default: '',
		required: true,
		displayOptions: {
			show: { resource: ['device'], operation: ['getLogs'], useLogCursor: [true] },
		},
		description: 'The exact event UUID from data.oldest_cursor.event_id on the same page',
	},
	{
		displayName:
			'Logs can contain private information. Check execution history settings before you run this operation.',
		name: 'deviceLogsNotice',
		type: 'notice',
		default: '',
		displayOptions: { show: { resource: ['device'], operation: ['getLogs'] } },
	},
	{
		displayName: 'Forecast Hours',
		name: 'forecastHours',
		type: 'number',
		default: 24,
		typeOptions: { minValue: 1, maxValue: 48, numberPrecision: 0 },
		displayOptions: { show: { resource: ['device'], operation: ['getForecast'] } },
		description:
			'Number of hours to simulate. Forecasts do not change the playlist or cause device check-ins.',
	},
	{
		displayName:
			'Coverage shows weekly schedule gaps in the account time zone. Window values are minutes from midnight and include the end minute.',
		name: 'deviceCoverageNotice',
		type: 'notice',
		default: '',
		displayOptions: { show: { resource: ['device'], operation: ['getPlaylistCoverage'] } },
	},
	{
		displayName: 'Sleep Mode Enabled',
		name: 'sleepModeEnabled',
		type: 'boolean',
		required: true,
		default: false,
		displayOptions: {
			show: {
				resource: ['device'],
				operation: ['updateSleepMode'],
			},
		},
		description: 'Whether the device should use its configured sleep schedule',
	},
	{
		displayName: 'Sleep Start (Minute of Day)',
		name: 'sleepStartTime',
		type: 'number',
		required: true,
		default: 1320,
		typeOptions: {
			minValue: 0,
			maxValue: 1439,
		},
		displayOptions: {
			show: {
				resource: ['device'],
				operation: ['updateSleepMode'],
				sleepModeEnabled: [true],
			},
		},
		description: 'Local minute of day when sleep starts, from 0 (00:00) to 1439 (23:59)',
	},
	{
		displayName: 'Sleep End (Minute of Day)',
		name: 'sleepEndTime',
		type: 'number',
		required: true,
		default: 480,
		typeOptions: {
			minValue: 0,
			maxValue: 1439,
		},
		displayOptions: {
			show: {
				resource: ['device'],
				operation: ['updateSleepMode'],
				sleepModeEnabled: [true],
			},
		},
		description: 'Local minute of day when sleep ends, from 0 (00:00) to 1439 (23:59)',
	},
	{
		displayName:
			'Device operations read account metadata only. They do not push content or refresh hardware.',
		name: 'deviceReadOnlyNotice',
		type: 'notice',
		default: '',
		displayOptions: {
			show: {
				resource: ['device'],
				operation: ['get', 'list'],
			},
		},
	},
	{
		displayName:
			'Update Sleep Mode changes the device sleep schedule. It does not push content, Force Refresh, or prove a physical-device state change.',
		name: 'deviceSleepWriteNotice',
		type: 'notice',
		default: '',
		displayOptions: {
			show: {
				resource: ['device'],
				operation: ['updateSleepMode'],
			},
		},
	},
];
