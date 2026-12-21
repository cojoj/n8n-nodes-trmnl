import type { INodeProperties } from 'n8n-workflow';

const displayOptions = { show: { resource: ['asyncPolling'] } };

export const asyncPollingProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions,
		options: [
			{
				name: 'Send Callback',
				value: 'sendCallback',
				description: 'Replace the merge variables for one pending Async Polling request',
				action: 'Send an async polling callback',
			},
		],
		default: 'sendCallback',
	},
	{
		displayName: 'Callback URL',
		name: 'callbackUrl',
		type: 'string',
		default: '={{ $json.callbackUrl }}',
		required: true,
		displayOptions,
		description:
			'Map the complete callbackUrl from the TRMNL Trigger for this execution. Each URL works once for up to 15 minutes. Keep Retry On Fail off.',
	},
	{
		displayName: 'Merge Variables',
		name: 'callbackVariables',
		type: 'json',
		default: '',
		required: true,
		displayOptions,
		description:
			'Non-empty JSON object that replaces all merge variables. Aggregate the display data into one item per callback URL.',
	},
];
