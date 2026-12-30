import type { INodeProperties } from 'n8n-workflow';

export const authorProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['author'] } },
		options: [
			{
				name: 'Get Analytics',
				value: 'getAnalytics',
				description:
					'Read install growth, totals and health for your published plugins and recipes',
				action: 'Get author analytics',
			},
			{
				name: 'List Search Insights',
				value: 'listSearchInsights',
				description: 'Read searches with no matching plugin or recipe and their demand bands',
				action: 'List author search insights',
			},
		],
		default: 'getAnalytics',
	},
];
