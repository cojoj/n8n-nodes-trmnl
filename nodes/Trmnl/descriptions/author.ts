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
				name: 'Get Uninstall Feedback',
				value: 'getUninstallFeedback',
				description: 'Read uninstall totals, reasons and recent feedback for your plugins',
				action: 'Get author uninstall feedback',
			},
			{
				name: 'Hide Plugin Error',
				value: 'hidePluginError',
				description: 'Hide matching errors from the dashboard and email reports',
				action: 'Hide an author plugin error',
			},
			{
				name: 'List Plugin Errors',
				value: 'listPluginErrors',
				description: 'Read recent errors for published plugins, including hidden errors',
				action: 'List author plugin errors',
			},
			{
				name: 'List Plugins',
				value: 'listPlugins',
				description: 'List third-party plugins you develop or publish',
				action: 'List author plugins',
			},
			{
				name: 'List Search Insights',
				value: 'listSearchInsights',
				description: 'Read searches with no matching plugin or recipe and their demand bands',
				action: 'List author search insights',
			},
			{
				name: 'Unhide Plugin Error',
				value: 'unhidePluginError',
				description: 'Show matching errors on the dashboard and in email reports again',
				action: 'Unhide an author plugin error',
			},
		],
		default: 'getAnalytics',
	},
	{
		displayName: 'Plugin Error Row',
		name: 'authorErrorRow',
		type: 'json',
		required: true,
		default: '={{ $json }}',
		displayOptions: {
			show: { resource: ['author'], operation: ['hidePluginError', 'unhidePluginError'] },
		},
		description:
			'One item from List Plugin Errors with Include Error Messages enabled. Filter the items first. TRMNL groups similar messages even when numbers or URLs differ.',
	},
	{
		displayName: 'Confirm Hide Plugin Error',
		name: 'confirmHidePluginError',
		type: 'boolean',
		noDataExpression: true,
		default: false,
		displayOptions: { show: { resource: ['author'], operation: ['hidePluginError'] } },
		description:
			'Whether to hide the matching group for each input item from the dashboard and email reports',
	},
	{
		displayName: 'Confirm Unhide Plugin Error',
		name: 'confirmUnhidePluginError',
		type: 'boolean',
		noDataExpression: true,
		default: false,
		displayOptions: { show: { resource: ['author'], operation: ['unhidePluginError'] } },
		description:
			'Whether to show the matching group again. TRMNL requires the message in the request URL. It can appear in request logs.',
	},
	{
		displayName: 'Include Integration Details',
		name: 'includeAuthorIntegration',
		type: 'boolean',
		noDataExpression: true,
		default: false,
		displayOptions: { show: { resource: ['author'], operation: ['listPlugins'] } },
		description:
			'Whether to include the client ID and configured URLs. These URLs can contain credentials. Protect saved executions.',
	},
	{
		displayName: 'Include Error Messages',
		name: 'includeAuthorMessages',
		type: 'boolean',
		default: false,
		noDataExpression: true,
		displayOptions: { show: { resource: ['author'], operation: ['listPluginErrors'] } },
		description:
			'Whether to include the original error text. Messages can contain private data. Protect saved executions.',
	},
	{
		displayName: 'Include Comment Text',
		name: 'includeFeedbackText',
		type: 'boolean',
		default: false,
		noDataExpression: true,
		displayOptions: { show: { resource: ['author'], operation: ['getUninstallFeedback'] } },
		description:
			'Whether to include written feedback from installers. Comments can contain personal data. Protect saved executions.',
	},
];
