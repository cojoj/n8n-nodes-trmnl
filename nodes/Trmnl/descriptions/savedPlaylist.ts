import type { INodeProperties } from 'n8n-workflow';

function show(...operation: string[]) {
	return { show: { resource: ['savedPlaylist'], operation } };
}

export const savedPlaylistProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['savedPlaylist'] } },
		options: [
			{
				name: 'Create Switch',
				value: 'createSwitch',
				description: 'Schedule a weekly or yearly playlist change',
				action: 'Create a saved playlist switch',
			},
			{
				name: 'Delete',
				value: 'delete',
				description: 'Delete a saved copy and its switches on all devices',
				action: 'Delete a saved playlist',
			},
			{
				name: 'Delete Switch',
				value: 'deleteSwitch',
				description: 'Remove a switch and keep the current playlist',
				action: 'Delete a saved playlist switch',
			},
			{
				name: 'List',
				value: 'list',
				description: 'List saved playlists in the account',
				action: 'List saved playlists',
			},
			{
				name: 'List Switches',
				value: 'listSwitches',
				description: 'List scheduled playlist changes for a device',
				action: 'List saved playlist switches',
			},
			{
				name: 'Restore to Device',
				value: 'restoreToDevice',
				description: 'Queue replacement of the current device playlist',
				action: 'Restore a saved playlist to a device',
			},
			{
				name: 'Save From Device',
				value: 'saveFromDevice',
				description: 'Save the current device playlist under a name',
				action: 'Save a playlist from a device',
			},
		],
		default: 'list',
	},
	{
		displayName: 'Device ID',
		name: 'deviceId',
		type: 'string',
		required: true,
		default: '',
		displayOptions: show(
			'createSwitch',
			'deleteSwitch',
			'listSwitches',
			'restoreToDevice',
			'saveFromDevice',
		),
		description: 'Positive numeric ID from Device List',
	},
	{
		displayName: 'Saved Playlist ID',
		name: 'savedPlaylistId',
		type: 'string',
		required: true,
		default: '',
		displayOptions: show('createSwitch', 'delete', 'restoreToDevice'),
		description: 'Positive numeric ID from Saved Playlist List or Save from Device',
	},
	{
		displayName: 'Switch ID',
		name: 'switchId',
		type: 'string',
		required: true,
		default: '',
		displayOptions: show('deleteSwitch'),
		description: 'Positive numeric switch ID from List Switches on this device',
	},
	{
		displayName: 'Playlist Name',
		name: 'playlistName',
		type: 'string',
		required: true,
		default: '',
		displayOptions: show('saveFromDevice'),
		description:
			'Use a unique name of up to 80 characters. An account can store 50 playlists. Grant read access for the name check and content access for the save.',
	},
	{
		displayName: 'Allow Overwrite',
		name: 'allowOverwrite',
		type: 'boolean',
		noDataExpression: true,
		default: false,
		displayOptions: show('saveFromDevice'),
		description:
			'Whether to replace an existing saved playlist with this name. This affects all devices that use the saved copy.',
	},
	{
		displayName: 'Frequency',
		name: 'switchFrequency',
		type: 'options',
		default: 'weekly',
		noDataExpression: true,
		options: [
			{ name: 'Weekly', value: 'weekly' },
			{ name: 'Yearly', value: 'yearly' },
		],
		displayOptions: show('createSwitch'),
	},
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
		displayOptions: { show: { ...show('createSwitch').show, switchFrequency: ['weekly'] } },
	},
	{
		displayName: 'Start Date',
		name: 'yearlyDate',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'YYYY-MM-DD',
		displayOptions: { show: { ...show('createSwitch').show, switchFrequency: ['yearly'] } },
		description:
			'TRMNL repeats the month and day each year. Weekly switches wait during this period.',
	},
	{
		displayName: 'Return Date',
		name: 'yearlyUntilDate',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'YYYY-MM-DD',
		displayOptions: { show: { ...show('createSwitch').show, switchFrequency: ['yearly'] } },
		description: 'The weekly playlist returns at the switch time on this month and day',
	},
	{
		displayName: 'Switch Time',
		name: 'atTime',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'HH:MM',
		displayOptions: show('createSwitch'),
		description:
			'24-hour time in the TRMNL account time zone. The first change occurs at the next scheduled time.',
	},
	{
		displayName:
			'A switch replaces the playlist at the scheduled time and can change playlist item IDs. TRMNL can save edits to the previous saved playlist.',
		name: 'switchNotice',
		type: 'notice',
		default: '',
		displayOptions: show('createSwitch'),
	},
	{
		displayName:
			'This replaces the playlist and can change playlist item IDs. Check List by Device before using item IDs again. TRMNL can save edits to the previous copy and uses the render allowance.',
		name: 'restoreNotice',
		type: 'notice',
		default: '',
		displayOptions: show('restoreToDevice'),
	},
	{
		displayName: 'Confirm Restore',
		name: 'confirmRestore',
		type: 'boolean',
		default: false,
		noDataExpression: true,
		displayOptions: show('restoreToDevice'),
		description: 'Whether to replace the current playlist on each target device',
	},
	{
		displayName: 'Confirm Delete',
		name: 'confirmDeletePlaylist',
		type: 'boolean',
		default: false,
		noDataExpression: true,
		displayOptions: show('delete'),
		description:
			'Whether to delete this saved playlist and all its switches across devices. The current device playlists stay in place.',
	},
	{
		displayName: 'Confirm Delete Switch',
		name: 'confirmDeleteSwitch',
		type: 'boolean',
		default: false,
		noDataExpression: true,
		displayOptions: show('deleteSwitch'),
		description:
			'Whether to remove this switch from the device. Its current playlist stays in place.',
	},
];
