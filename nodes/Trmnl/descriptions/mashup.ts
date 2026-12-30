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
		],
		default: 'get',
	},
	{
		displayName: 'Mashup ID',
		name: 'mashupId',
		type: 'string',
		required: true,
		default: '',
		displayOptions: { show: { resource: ['mashup'], operation: ['get', 'getTimeline'] } },
		description: 'Numeric mashup ID from Playlist Item List by Device',
	},
];
