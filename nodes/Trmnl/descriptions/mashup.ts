import type { INodeProperties } from 'n8n-workflow';
export const mashupProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['mashup'] } },
		options: [
			{
				name: 'Get',
				value: 'get',
				description: 'Read the layout, positions, settings and health of a mashup',
				action: 'Get a mashup',
			},
			{
				name: 'Get Timeline',
				value: 'getTimeline',
				description: 'Read recorded and expected check-ins across devices for one day',
				action: 'Get a mashup timeline',
			},
			{
				name: 'Reset Health',
				value: 'resetHealth',
				description: 'Reset mashup health and resume renders',
				action: 'Reset mashup health',
			},
			{
				name: 'Update',
				value: 'update',
				description: 'Change plugin settings, text scales or notification flags by version',
				action: 'Update a mashup',
			},
		],
		default: 'get',
	},
	{
		displayName: 'Mashup ID',
		name: 'mashupId',
		type: 'string',
		required: true,
		default: '',
		displayOptions: {
			show: { resource: ['mashup'], operation: ['get', 'getTimeline', 'resetHealth', 'update'] },
		},
		description: 'Numeric mashup ID from Playlist Item List by Device',
	},
	{
		displayName: 'Mashup Version',
		name: 'mashupVersion',
		type: 'string',
		required: true,
		default: '',
		displayOptions: { show: { resource: ['mashup'], operation: ['update'] } },
		description: 'Exact version from Mashup Get. A stale version stops the update.',
	},
	{
		displayName: 'Mashup Changes',
		name: 'mashupChanges',
		type: 'json',
		required: true,
		default: '{}',
		displayOptions: { show: { resource: ['mashup'], operation: ['update'] } },
		description:
			'Selected contents, text_scales or notification flags. Supply setting IDs by position. Use null to clear a text scale.',
	},
	{
		displayName: 'Confirm Mashup Update',
		name: 'confirmMashupUpdate',
		type: 'boolean',
		default: false,
		noDataExpression: true,
		displayOptions: { show: { resource: ['mashup'], operation: ['update'] } },
		description:
			'Whether to update each selected mashup. This can affect multiple screens and email alerts.',
	},
	{
		displayName: 'Confirm Mashup Reset',
		name: 'confirmMashupReset',
		type: 'boolean',
		default: false,
		noDataExpression: true,
		displayOptions: { show: { resource: ['mashup'], operation: ['resetHealth'] } },
		description: 'Whether to reset health and resume scheduled renders for each mashup',
	},
];
