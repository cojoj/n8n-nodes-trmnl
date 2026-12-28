import type { INodeProperties } from 'n8n-workflow';

const replaceOptions = { show: { resource: ['playlistItem'], operation: ['replaceSchedule'] } };
const fieldOptions = { show: { ...replaceOptions.show, scheduleMode: ['fields', 'datesOnly'] } };

export const playlistItemProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: {
			show: {
				resource: ['playlistItem'],
			},
		},
		options: [
			{
				name: 'Add to Device',
				value: 'addToDevice',
				description: 'Add an existing plugin setting to a device playlist',
				action: 'Add a playlist item to a device',
			},
			{
				name: 'Clear Schedule',
				value: 'clearSchedule',
				description: 'Remove time and date restrictions and turn off priority',
				action: 'Clear a playlist item schedule',
			},
			{
				name: 'Get Schedule',
				value: 'getSchedule',
				description: 'Read weekly times, date restrictions and priority for one playlist item',
				action: 'Get a playlist item schedule',
			},
			{
				name: 'List',
				value: 'list',
				description: 'List playlist items in the authenticated TRMNL account',
				action: 'List playlist items',
			},
			{
				name: 'List by Device',
				value: 'listByDevice',
				description: 'List the playlist items on one device',
				action: 'List playlist items by device',
			},
			{
				name: 'Move',
				value: 'move',
				description: 'Move one item to a new position on its device',
				action: 'Move a playlist item',
			},
			{
				name: 'Remove From Device',
				value: 'removeFromDevice',
				description: 'Remove one item from the device playlist',
				action: 'Remove a playlist item from a device',
			},
			{
				name: 'Reorder',
				value: 'reorder',
				description: 'Set the complete item order for a device',
				action: 'Reorder a device playlist',
			},
			{
				name: 'Replace Schedule',
				value: 'replaceSchedule',
				description: 'Replace the weekly windows and dates of a playlist item',
				action: 'Replace a playlist item schedule',
			},
			{
				name: 'Set Duration',
				value: 'setDuration',
				description: 'Set the display time in seconds or use the device refresh rate',
				action: 'Set playlist item duration',
			},
			{
				name: 'Set Visibility',
				value: 'setVisibility',
				description: 'Set whether a playlist item is eligible for future screen selection',
				action: 'Set playlist item visibility',
			},
			{
				name: 'Set Visibility in Bulk',
				value: 'setVisibilityInBulk',
				description: 'Show or hide several items on one device',
				action: 'Set playlist item visibility in bulk',
			},
		],
		default: 'list',
	},
	{
		displayName: 'Device ID',
		name: 'deviceId',
		type: 'string',
		default: '',
		required: true,
		displayOptions: {
			show: {
				resource: ['playlistItem'],
				operation: [
					'addToDevice',
					'listByDevice',
					'move',
					'removeFromDevice',
					'reorder',
					'setDuration',
					'setVisibilityInBulk',
				],
			},
		},
		description: 'Numeric ID returned by the Device List operation',
	},
	{
		displayName: 'Playlist Item ID',
		name: 'playlistItemId',
		type: 'string',
		required: true,
		default: '',
		placeholder: '123456',
		displayOptions: {
			show: {
				resource: ['playlistItem'],
				operation: [
					'clearSchedule',
					'getSchedule',
					'move',
					'removeFromDevice',
					'replaceSchedule',
					'setDuration',
					'setVisibility',
				],
			},
		},
		description: 'Positive numeric ID returned by the Playlist Item List operation',
	},
	{
		displayName: 'Playlist Item IDs',
		name: 'playlistItemIds',
		type: 'json',
		default: '[]',
		required: true,
		placeholder: '[123, 456]',
		description:
			'JSON array of unique numeric playlist item IDs on this device. Send one input item for each batch.',
		displayOptions: {
			show: { resource: ['playlistItem'], operation: ['reorder', 'setVisibilityInBulk'] },
		},
	},
	{
		displayName: 'Position',
		name: 'position',
		type: 'number',
		typeOptions: { minValue: 0 },
		default: 0,
		required: true,
		displayOptions: { show: { resource: ['playlistItem'], operation: ['move'] } },
		description: 'Zero-based position in List by Device. Use 0 for the first item.',
	},
	{
		displayName: 'Duration Mode',
		name: 'durationMode',
		type: 'options',
		noDataExpression: true,
		options: [
			{ name: 'Set Seconds', value: 'seconds' },
			{ name: 'Use Device Refresh Rate', value: 'device' },
		],
		default: 'seconds',
		displayOptions: { show: { resource: ['playlistItem'], operation: ['setDuration'] } },
	},
	{
		displayName: 'Duration (Seconds)',
		name: 'durationSeconds',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 900,
		required: true,
		displayOptions: {
			show: { resource: ['playlistItem'], operation: ['setDuration'], durationMode: ['seconds'] },
		},
		description: 'Seconds until the next check-in after the device shows this item',
	},
	{
		displayName: 'Plugin Setting ID',
		name: 'pluginSettingId',
		type: 'string',
		default: '',
		required: true,
		displayOptions: { show: { resource: ['playlistItem'], operation: ['addToDevice'] } },
		description: 'Numeric ID of an existing installation from Plugin Setting List',
	},
	{
		displayName:
			'Supply every item ID for this device exactly once, in the new order. Send one input item for the entire playlist.',
		name: 'reorderNotice',
		type: 'notice',
		default: '',
		displayOptions: { show: { resource: ['playlistItem'], operation: ['reorder'] } },
	},
	{
		displayName: 'Confirm Removal',
		name: 'confirmRemoveItem',
		type: 'boolean',
		noDataExpression: true,
		default: false,
		displayOptions: { show: { resource: ['playlistItem'], operation: ['removeFromDevice'] } },
		description:
			'Whether to remove one playlist item per input item. Back up the schedule and appearance first. A replacement can have a different item ID.',
	},
	{
		displayName:
			'This removes all time and date restrictions and turns off priority. The visibility setting does not change.',
		name: 'clearScheduleNotice',
		type: 'notice',
		default: '',
		displayOptions: { show: { resource: ['playlistItem'], operation: ['clearSchedule'] } },
	},
	{
		displayName:
			'Replace all weekly windows and dates in the account time zone. Use Clear Schedule to remove all restrictions.',
		name: 'replaceScheduleNotice',
		type: 'notice',
		default: '',
		displayOptions: replaceOptions,
	},
	{
		displayName: 'Schedule Source',
		name: 'scheduleMode',
		type: 'options',
		noDataExpression: true,
		default: 'fields',
		options: [
			{
				name: 'Weekly Windows',
				value: 'fields',
				description: 'Set weekly windows with optional date restrictions',
			},
			{
				name: 'Dates Only',
				value: 'datesOnly',
				description: 'Set date restrictions and remove all weekly windows',
			},
			{
				name: 'From Get Schedule',
				value: 'copy',
				description: 'Copy windows, dates and priority from the input item data field',
			},
			{ name: 'JSON', value: 'json' },
		],
		displayOptions: replaceOptions,
	},
	{
		displayName: 'Weekly Windows',
		name: 'weeklyWindows',
		type: 'fixedCollection',
		noDataExpression: true,
		typeOptions: { multipleValues: true },
		default: {},
		placeholder: 'Add Window',
		description:
			'Add at least one window. Use JSON for an expression that supplies the entire list.',
		displayOptions: { show: { ...replaceOptions.show, scheduleMode: ['fields'] } },
		options: [
			{
				name: 'windows',
				displayName: 'Window',
				values: [
					{
						displayName: 'Weekdays',
						name: 'weekDays',
						type: 'multiOptions',
						default: [],
						required: true,
						options: [
							{ name: 'Sunday', value: 0 },
							{ name: 'Monday', value: 1 },
							{ name: 'Tuesday', value: 2 },
							{ name: 'Wednesday', value: 3 },
							{ name: 'Thursday', value: 4 },
							{ name: 'Friday', value: 5 },
							{ name: 'Saturday', value: 6 },
						],
					},
					{
						displayName: 'Start Time',
						name: 'startTime',
						type: 'string',
						default: '',
						placeholder: '09:00',
						required: true,
						description: 'Local start time in HH:MM format',
					},
					{
						displayName: 'End Time',
						name: 'endTime',
						type: 'string',
						default: '',
						placeholder: '17:00',
						required: true,
						description: 'Local end time in HH:MM format',
					},
				],
			},
		],
	},
	{
		displayName: 'Start Date',
		name: 'startOn',
		type: 'string',
		default: '',
		placeholder: '2026-01-01',
		description: 'First date to include in YYYY-MM-DD format. Leave empty for no start date.',
		displayOptions: fieldOptions,
	},
	{
		displayName: 'End Date',
		name: 'endOn',
		type: 'string',
		default: '',
		placeholder: '2026-12-31',
		description: 'Last date to include in YYYY-MM-DD format. Leave empty for no end date.',
		displayOptions: fieldOptions,
	},
	{
		displayName: 'Repeat Yearly',
		name: 'repeatsYearly',
		type: 'boolean',
		default: false,
		description:
			'Whether to repeat the date range every year. Set both dates. A range can cross New Year.',
		displayOptions: fieldOptions,
	},
	{
		displayName: 'Priority',
		name: 'schedulePriority',
		type: 'options',
		default: 'keep',
		options: [
			{ name: 'Keep Current', value: 'keep' },
			{ name: 'Important', value: 'important' },
			{ name: 'Normal', value: 'normal' },
		],
		description: 'While an important item is active, only important items can appear',
		displayOptions: fieldOptions,
	},
	{
		displayName: 'Schedule JSON',
		name: 'scheduleJson',
		type: 'json',
		default: '',
		required: true,
		placeholder:
			'{"week_schedules":[{"week_days":[1,2,3,4,5],"start_time":"09:00","end_time":"17:00"}]}',
		description:
			'Schedule with week_schedules, optional date_range and optional important. Use From Get Schedule to copy an existing schedule.',
		displayOptions: { show: { ...replaceOptions.show, scheduleMode: ['json'] } },
	},
	{
		displayName: 'Visible',
		name: 'visible',
		type: 'boolean',
		required: true,
		default: true,
		displayOptions: {
			show: {
				resource: ['playlistItem'],
				operation: ['setVisibility', 'setVisibilityInBulk'],
			},
		},
		description: 'Whether the playlist item is eligible for future screen selection',
	},
	{
		displayName:
			'List preserves the playlist items returned by TRMNL. It does not assume pagination, ordering, grouping, filtering, or scheduling.',
		name: 'playlistItemListNotice',
		type: 'notice',
		default: '',
		displayOptions: {
			show: {
				resource: ['playlistItem'],
				operation: ['list'],
			},
		},
	},
	{
		displayName:
			'Set Visibility controls playlist eligibility for future screen selection. It does not push content, Force Refresh, or directly refresh physical hardware.',
		name: 'playlistItemVisibilityNotice',
		type: 'notice',
		default: '',
		displayOptions: {
			show: {
				resource: ['playlistItem'],
				operation: ['setVisibility', 'setVisibilityInBulk'],
			},
		},
	},
];
