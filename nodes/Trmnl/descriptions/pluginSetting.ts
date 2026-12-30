import type { INodeProperties } from 'n8n-workflow';

import { previewSizes, versionSizes } from '../helpers/markupSizes';

export const pluginSettingProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: {
			show: {
				resource: ['pluginSetting'],
			},
		},
		options: [
			{
				name: 'Clear State',
				value: 'clearState',
				description: 'Permanently clear the state a private plugin keeps between renders',
				action: 'Clear plugin setting state',
			},
			{
				name: 'Copy',
				value: 'copy',
				description: 'Create a new instance with the same settings and markup',
				action: 'Copy a plugin setting',
			},
			{
				name: 'Delete',
				value: 'delete',
				description: 'Permanently remove a plugin setting from the account and its playlists',
				action: 'Delete a plugin setting',
			},
			{
				name: 'Download Archive',
				value: 'downloadArchive',
				description: 'Download settings and Liquid files as a binary ZIP',
				action: 'Download a plugin setting archive',
			},
			{
				name: 'Enable Debug Logs',
				value: 'enableDebugLogs',
				description: 'Record private plugin fetch requests and responses for 24 hours',
				action: 'Enable plugin setting debug logs',
			},
			{
				name: 'Generate Featured Image',
				value: 'generateFeaturedImage',
				description: 'Request a fresh render for the recipe listing',
				action: 'Generate a plugin setting featured image',
			},
			{
				name: 'Get Data',
				value: 'getData',
				description:
					'Get current data for a native plugin. For private plugins, use Get Merge Variables.',
				action: 'Get plugin setting data',
			},
			{
				name: 'Get Details',
				value: 'getDetails',
				description: 'Get plugin setting details and available markup sizes',
				action: 'Get plugin setting details',
			},
			{
				name: 'Get Files',
				value: 'getFiles',
				description: 'Read settings and Liquid files as text by filename',
				action: 'Get plugin setting files',
			},
			{
				name: 'Get Health & Logs',
				value: 'getHealthAndLogs',
				description: 'Get the refresh status and recent logs for a plugin setting',
				action: 'Get plugin setting health and logs',
			},
			{
				name: 'Get Markup Version',
				value: 'getMarkupVersion',
				description: 'Read saved content and its unified diff',
				action: 'Get a plugin setting markup version',
			},
			{
				name: 'Get Merge Variables',
				value: 'getMergeVariables',
				description: 'Inspect the variables and types available to the Liquid template',
				action: 'Get plugin setting merge variables',
			},
			{
				name: 'Get Preview',
				value: 'getPreview',
				description: 'Check a preview job once and return the PNG when ready',
				action: 'Get a plugin setting preview',
			},
			{
				name: 'Get Refresh',
				value: 'getRefresh',
				description: 'Check a polling job once and return the fetch result when ready',
				action: 'Get a plugin setting refresh result',
			},
			{
				name: 'Get Timeline',
				value: 'getTimeline',
				description: 'Inspect check-ins for this plugin setting across devices',
				action: 'Get a plugin setting timeline',
			},
			{
				name: 'Import Files',
				value: 'importFiles',
				description: 'Import settings and Liquid files from a JSON object',
				action: 'Import plugin setting files',
			},
			{
				name: 'List',
				value: 'list',
				description: 'List plugin settings returned by the authenticated TRMNL account',
				action: 'List plugin settings',
			},
			{
				name: 'List Markup Versions',
				value: 'listMarkupVersions',
				description: 'Get up to 30 saved versions for one size, newest first',
				action: 'List plugin setting markup versions',
			},
			{
				name: 'Read Markup',
				value: 'readMarkup',
				description: 'Read the saved Liquid markup for a Plugin Setting size',
				action: 'Read plugin setting markup',
			},
			{
				name: 'Remove Featured Image',
				value: 'removeFeaturedImage',
				description: 'Remove the featured image so the recipe listing shows a screenshot',
				action: 'Remove a plugin setting featured image',
			},
			{
				name: 'Remove Transform',
				value: 'removeTransform',
				description:
					'Remove the private plugin’s JavaScript transform so renders use the original data',
				action: 'Remove a plugin setting transform',
			},
			{
				name: 'Reset Credentials and Delete',
				value: 'resetCredentials',
				description:
					'Forget the account OAuth credential for this plugin and permanently delete the selected setting',
				action: 'Reset credentials and delete a plugin setting',
			},
			{
				name: 'Reset Health',
				value: 'resetHealth',
				description: 'Clear the error count and resume scheduled renders for this plugin setting',
				action: 'Reset plugin setting health',
			},
			{
				name: 'Restore Markup Version',
				value: 'restoreMarkupVersion',
				description: 'Save the selected version as the current markup',
				action: 'Restore a plugin setting markup version',
			},
			{
				name: 'Start Preview',
				value: 'startPreview',
				description: 'Request a reduced image of the saved layout',
				action: 'Start a plugin setting preview',
			},
			{
				name: 'Start Refresh',
				value: 'startRefresh',
				description: 'Ask TRMNL to fetch polling data or render the current data',
				action: 'Start a plugin setting refresh',
			},
			{
				name: 'Update',
				value: 'update',
				description: 'Change the name, description, refresh interval or email notifications',
				action: 'Update a plugin setting',
			},
			{
				name: 'Update Data',
				value: 'updateData',
				description: 'Submit Account API data to a supported Plugin Setting',
				action: 'Update plugin setting data',
			},
			{
				name: 'Update Fields',
				value: 'updateFields',
				description: 'Set plugin form fields by keyname',
				action: 'Update plugin setting fields',
			},
			{
				name: 'Upload Archive',
				value: 'uploadArchive',
				description: 'Import settings and Liquid files from a TRMNL ZIP',
				action: 'Upload a plugin setting archive',
			},
			{
				name: 'Upload Image',
				value: 'uploadImage',
				description: 'Send a PNG, JPEG or WebP to the Webhook Image plugin',
				action: 'Upload an image to a plugin setting',
			},
			{
				name: 'Write Markup',
				value: 'writeMarkup',
				description: 'Save Liquid markup for a Plugin Setting size',
				action: 'Write plugin setting markup',
			},
		],
		default: 'list',
	},
	{
		displayName: 'Plugin ID',
		name: 'pluginId',
		type: 'string',
		default: '',
		placeholder: '123 or calendars',
		displayOptions: {
			show: {
				resource: ['pluginSetting'],
				operation: ['list'],
			},
		},
		description:
			'Optional plugin ID to filter by, or "calendars" for the documented calendar filter',
	},
	{
		displayName: 'Plugin Setting UUID',
		name: 'pluginSettingUuid',
		type: 'string',
		required: true,
		default: '',
		placeholder: '00000000-0000-4000-8000-000000000000',
		displayOptions: {
			show: {
				resource: ['pluginSetting'],
				operation: ['getDetails', 'readMarkup', 'writeMarkup'],
			},
		},
		description: 'Plugin Setting UUID, which can be supplied with an n8n expression',
	},
	{
		displayName: 'Plugin Setting ID or UUID',
		name: 'pluginSettingId',
		type: 'string',
		required: true,
		default: '',
		placeholder: '123 or 00000000-0000-4000-8000-000000000000',
		displayOptions: {
			show: {
				resource: ['pluginSetting'],
				operation: [
					'clearState',
					'enableDebugLogs',
					'getData',
					'getHealthAndLogs',
					'getMarkupVersion',
					'getMergeVariables',
					'getPreview',
					'getRefresh',
					'listMarkupVersions',
					'resetHealth',
					'restoreMarkupVersion',
					'startPreview',
					'startRefresh',
					'updateData',
				],
			},
		},
		description:
			'Use a numeric ID when possible. Version, recovery, refresh and preview operations omit UUIDs from the output because they can authorize Webhook writes.',
	},
	{
		displayName: 'Plugin Setting ID',
		name: 'pluginSettingId',
		type: 'string',
		default: '',
		required: true,
		placeholder: '123',
		displayOptions: {
			show: {
				resource: ['pluginSetting'],
				operation: [
					'getTimeline',
					'copy',
					'delete',
					'generateFeaturedImage',
					'removeFeaturedImage',
					'removeTransform',
					'resetCredentials',
					'update',
					'updateFields',
					'downloadArchive',
					'getFiles',
					'importFiles',
					'uploadArchive',
					'uploadImage',
				],
			},
		},
		description: 'Numeric ID returned by Plugin Setting List',
	},
	{
		displayName: 'Input Binary Field',
		name: 'imageBinaryProperty',
		type: 'string',
		required: true,
		default: 'data',
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['uploadImage'] } },
		description:
			'Name of the binary field with the PNG, JPEG or WebP image. Check device limits before upload.',
	},
	{
		displayName: 'Confirm Image Upload',
		name: 'confirmUploadImage',
		type: 'boolean',
		default: false,
		noDataExpression: true,
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['uploadImage'] } },
		description:
			'Whether to send each input image to the selected Webhook Image plugin. The image can appear on multiple devices.',
	},
	{
		displayName:
			'Check the render and screenshot for private data. The marketplace can display these images. Wait for any active render to finish before changing the image.',
		name: 'featuredImageNotice',
		type: 'notice',
		default: '',
		displayOptions: {
			show: {
				resource: ['pluginSetting'],
				operation: ['generateFeaturedImage', 'removeFeaturedImage'],
			},
		},
	},
	{
		displayName: 'Confirm Generate Featured Image',
		name: 'confirmGenerateFeaturedImage',
		type: 'boolean',
		noDataExpression: true,
		default: false,
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['generateFeaturedImage'] } },
		description:
			'Whether to request a new featured image for each input item. Check that the render contains no private data before you show it on the marketplace.',
	},
	{
		displayName: 'Confirm Remove Featured Image',
		name: 'confirmRemoveFeaturedImage',
		type: 'boolean',
		noDataExpression: true,
		default: false,
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['removeFeaturedImage'] } },
		description:
			'Whether to remove each featured image. The marketplace can show a screenshot instead.',
	},
	{
		displayName: 'Confirm Remove Transform',
		name: 'confirmRemoveTransform',
		type: 'boolean',
		noDataExpression: true,
		default: false,
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['removeTransform'] } },
		description:
			'Whether to delete the transform script for each input item. Back up the script first. Renders will use the original data.',
	},
	{
		displayName: 'Expected Plugin Name',
		name: 'expectedPluginName',
		type: 'string',
		default: '',
		required: true,
		displayOptions: {
			show: { resource: ['pluginSetting'], operation: ['delete', 'resetCredentials'] },
		},
		description: 'Exact name from Plugin Setting List, including case and spaces',
	},
	{
		displayName: 'Expected Plugin ID',
		name: 'expectedPluginId',
		type: 'string',
		required: true,
		default: '',
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['resetCredentials'] } },
		description:
			'Numeric plugin_id from Plugin Setting List. This identifies the plugin that can lose its account credential.',
	},
	{
		displayName:
			'This removes the account OAuth credential for this plugin and permanently deletes the selected setting. Other settings can lose access. Check all affected playlists and back up your data first.',
		name: 'credentialResetNotice',
		type: 'notice',
		default: '',
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['resetCredentials'] } },
	},
	{
		displayName: 'Confirm Credential Reset and Deletion',
		name: 'confirmCredentialReset',
		type: 'boolean',
		default: false,
		noDataExpression: true,
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['resetCredentials'] } },
		description:
			'Whether to remove the plugin credential and delete the matching setting for each input item',
	},
	{
		displayName:
			'Back up the plugin and all affected playlists first. Deleting a plugin setting permanently removes the instance and can affect multiple devices.',
		name: 'pluginDeletionNotice',
		type: 'notice',
		default: '',
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['delete'] } },
	},
	{
		displayName: 'Confirm Plugin Deletion',
		name: 'confirmPluginDeletion',
		type: 'boolean',
		default: false,
		noDataExpression: true,
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['delete'] } },
		description: 'Whether to permanently delete the matching plugin instance for each input item',
	},
	{
		displayName: 'Confirm Export',
		name: 'confirmPluginExport',
		type: 'boolean',
		default: false,
		noDataExpression: true,
		displayOptions: {
			show: { resource: ['pluginSetting'], operation: ['downloadArchive', 'getFiles'] },
		},
		description:
			'Whether to export files that can contain polling credentials and private data. Protect saved executions and backups.',
	},
	{
		displayName: 'Files (JSON)',
		name: 'pluginFiles',
		type: 'string',
		typeOptions: { password: true },
		default: '',
		required: true,
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['importFiles'] } },
		description:
			'Use the files object from Get Files or supply a JSON object with settings.yml and optional Liquid files. n8n saves literal inputs in the workflow.',
	},
	{
		displayName: 'Input Binary Field',
		name: 'archiveBinaryProperty',
		type: 'string',
		default: 'data',
		required: true,
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['uploadArchive'] } },
		description: 'Name of the input binary field that contains the TRMNL ZIP',
	},
	{
		displayName: 'Confirm Import',
		name: 'confirmPluginImport',
		type: 'boolean',
		default: false,
		noDataExpression: true,
		displayOptions: {
			show: { resource: ['pluginSetting'], operation: ['uploadArchive', 'importFiles'] },
		},
		description:
			'Whether to overwrite plugin settings and supplied markup for each input item. Back up the target first. Use trusted files and turn off Retry On Fail.',
	},
	{
		displayName:
			'TRMNL will record fetch requests and responses for 24 hours. They can contain credentials and private data. Limit access to logs and saved executions. Leave Retry On Fail off.',
		name: 'enableDebugLogsNotice',
		type: 'notice',
		default: '',
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['enableDebugLogs'] } },
	},
	{
		displayName:
			'This clears the error count and resumes scheduled renders for this installation only. Fix the cause first. Leave Retry On Fail off.',
		name: 'resetHealthNotice',
		type: 'notice',
		default: '',
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['resetHealth'] } },
	},
	{
		displayName:
			'This permanently deletes trmnl.state for each selected private plugin. Data and settings stay in place. Leave Retry On Fail off.',
		name: 'clearStateNotice',
		type: 'notice',
		default: '',
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['clearState'] } },
	},
	{
		displayName: 'Confirm Clear State',
		name: 'confirmClearState',
		type: 'boolean',
		default: false,
		noDataExpression: true,
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['clearState'] } },
		description: 'Whether to permanently clear the state for every input item',
	},
	{
		displayName: 'Markup Size',
		name: 'versionSize',
		type: 'options',
		options: versionSizes,
		default: 'markup_full',
		required: true,
		displayOptions: {
			show: {
				resource: ['pluginSetting'],
				operation: ['listMarkupVersions', 'getMarkupVersion', 'restoreMarkupVersion'],
			},
		},
		description: 'Each size has a separate version history',
	},
	{
		displayName: 'Version ID',
		name: 'versionId',
		type: 'string',
		required: true,
		default: '',
		displayOptions: {
			show: {
				resource: ['pluginSetting'],
				operation: ['getMarkupVersion', 'restoreMarkupVersion'],
			},
		},
		description: 'Positive integer from List Markup Versions for this Plugin Setting and size',
	},
	{
		displayName: 'Compare to Version ID',
		name: 'compareTo',
		type: 'string',
		default: '',
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['getMarkupVersion'] } },
		description: 'Leave empty to compare with the previous version',
	},
	{
		displayName:
			'Restore replaces the current content for this size and saves a new version. Back up the current content first. Each retry can create another version.',
		name: 'restoreMarkupVersionNotice',
		type: 'notice',
		default: '',
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['restoreMarkupVersion'] } },
	},
	{
		displayName: 'Preview Size',
		name: 'previewSize',
		type: 'options',
		options: previewSizes,
		default: 'markup_full',
		required: true,
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['startPreview'] } },
	},
	{
		displayName: 'Device Model',
		name: 'deviceModel',
		type: 'string',
		default: '',
		placeholder: 'v2',
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['startPreview'] } },
		description: 'Model key such as v2 for TRMNL X. Leave empty for the standard preview.',
	},
	{
		displayName:
			'Each preview uses the shared hourly render allowance. Use Get Preview with the returned job ID to check the result.',
		name: 'startPreviewNotice',
		type: 'notice',
		default: '',
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['startPreview'] } },
	},
	{
		displayName: 'Job ID',
		name: 'jobId',
		type: 'string',
		default: '',
		required: true,
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['getPreview'] } },
		description:
			'Use data.job_id from Start Preview. If data.status is pending, wait before checking again. The completed PNG is in binary.data.',
	},
	{
		displayName:
			'Start once per item. A polling plugin fetches its configured URL. Check a pending job with Get Refresh. A queued render has no job ID. This uses the shared render allowance and does not wake the device.',
		name: 'startRefreshNotice',
		type: 'notice',
		default: '',
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['startRefresh'] } },
	},
	{
		displayName: 'Refresh Job ID',
		name: 'refreshJobId',
		type: 'string',
		default: '',
		required: true,
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['getRefresh'] } },
		description:
			'Use data.job_id from a pending Start Refresh result. Check again only while pending. Save the first complete result. TRMNL can return HTTP 410 on the next read.',
	},
	{
		displayName: 'Include Logs',
		name: 'includeRefreshLogs',
		type: 'boolean',
		default: false,
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['getRefresh'] } },
		description:
			'Whether to return fetch log messages. Logs and variables can contain private data.',
	},
	{
		displayName:
			'When data.status is complete, check data.success, data.warning and the expected fields in data.variables. A successful job can contain an error from the source.',
		name: 'getRefreshNotice',
		type: 'notice',
		default: '',
		displayOptions: { show: { resource: ['pluginSetting'], operation: ['getRefresh'] } },
	},
	{
		displayName: 'Log Level',
		name: 'logLevel',
		type: 'options',
		options: [
			{ name: 'All', value: 'all' },
			{ name: 'Debug', value: 'debug' },
			{ name: 'Error', value: 'error' },
			{ name: 'Info', value: 'info' },
			{ name: 'Warn', value: 'warn' },
		],
		default: 'all',
		displayOptions: {
			show: {
				resource: ['pluginSetting'],
				operation: ['getHealthAndLogs'],
			},
		},
		description: 'Return all log levels or only entries at the selected level',
	},
	{
		displayName: 'Log Limit',
		name: 'logLimit',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 50, numberPrecision: 0 },
		default: 20,
		displayOptions: {
			show: {
				resource: ['pluginSetting'],
				operation: ['getHealthAndLogs'],
			},
		},
		description: 'Maximum number of recent log entries to return',
	},
	{
		displayName:
			'This read-only operation can return private log messages. Check data.logs_status if data.logs is empty.',
		name: 'pluginSettingLogsNotice',
		type: 'notice',
		default: '',
		displayOptions: {
			show: { resource: ['pluginSetting'], operation: ['getHealthAndLogs'] },
		},
	},
	{
		displayName:
			'This read-only preview can contain private data. TRMNL returns a count and two samples for lists with more than three entries. Do not use this output as a backup.',
		name: 'pluginSettingVariablesNotice',
		type: 'notice',
		default: '',
		displayOptions: {
			show: { resource: ['pluginSetting'], operation: ['getMergeVariables'] },
		},
	},
	{
		displayName: 'Specify Merge Variables',
		name: 'pluginSettingDataMode',
		type: 'options',
		noDataExpression: true,
		options: [
			{
				name: 'Using Fields Below',
				value: 'fields',
				description: 'Add merge variables one by one',
			},
			{
				name: 'Using JSON',
				value: 'json',
				description: 'Provide all merge variables as one JSON object',
			},
		],
		default: 'json',
		displayOptions: {
			show: {
				resource: ['pluginSetting'],
				operation: ['updateData'],
			},
		},
		description: 'How to define the merge variables stored for this Plugin Setting',
	},
	{
		displayName: 'Merge Variables',
		name: 'pluginSettingDataAssignments',
		type: 'assignmentCollection',
		default: { assignments: [] },
		typeOptions: {
			assignment: {
				defaultType: 'string',
			},
		},
		displayOptions: {
			show: {
				resource: ['pluginSetting'],
				operation: ['updateData'],
				pluginSettingDataMode: ['fields'],
			},
		},
		description: 'Server-side Plugin Setting data. Values support n8n expressions.',
	},
	{
		displayName: 'JSON',
		name: 'pluginSettingData',
		type: 'json',
		required: true,
		default: '{\n  "status": "ready"\n}',
		typeOptions: {
			rows: 8,
		},
		displayOptions: {
			show: {
				resource: ['pluginSetting'],
				operation: ['updateData'],
			},
			hide: {
				pluginSettingDataMode: ['fields'],
			},
		},
		description:
			'Target-specific merge variables. Calendar writes from TRMNL Companion use an events array. n8n expressions are supported here.',
	},
	{
		displayName: 'Markup Size',
		name: 'markupSize',
		type: 'string',
		required: true,
		default: 'markup_full',
		placeholder: 'markup_full',
		displayOptions: {
			show: {
				resource: ['pluginSetting'],
				operation: ['readMarkup', 'writeMarkup'],
			},
		},
		description:
			'Markup size returned by Get Details when available, or another size supported by TRMNL. n8n expressions are supported.',
	},
	{
		displayName: 'Liquid Markup',
		name: 'pluginSettingMarkup',
		type: 'string',
		noDataExpression: true,
		typeOptions: {
			rows: 12,
		},
		required: true,
		default: '<div class="layout">{{ message }}</div>',
		displayOptions: {
			show: {
				resource: ['pluginSetting'],
				operation: ['writeMarkup'],
			},
		},
		description:
			'Liquid markup saved to TRMNL unchanged. This field intentionally does not evaluate n8n expressions.',
	},
	{
		displayName:
			'List, Get Details, Get Data, and Read Markup are read-only. List reflects only the records returned by TRMNL and is not documented as a complete inventory.',
		name: 'pluginSettingReadOnlyNotice',
		type: 'notice',
		default: '',
		displayOptions: {
			show: {
				resource: ['pluginSetting'],
				operation: ['list', 'getDetails', 'getData', 'readMarkup'],
			},
		},
	},
	{
		displayName:
			'Update Data works only for Plugin Settings and merge-variable schemas supported by TRMNL. A successful response acknowledges the request; verify persistence with Get Data. Calendar writes require the Companion/iPhone App provider and an events array. For a Webhook Private Plugin, use Private Plugin → Set/Get Content instead. This does not Force Refresh or prove delivery to a physical device.',
		name: 'pluginSettingDataWriteNotice',
		type: 'notice',
		default: '',
		displayOptions: {
			show: {
				resource: ['pluginSetting'],
				operation: ['updateData'],
			},
		},
	},
	{
		displayName:
			'Write Markup changes the template used on future TRMNL renders. Saving markup does not Force Refresh or prove a physical-device update.',
		name: 'pluginSettingMarkupWriteNotice',
		type: 'notice',
		default: '',
		displayOptions: {
			show: {
				resource: ['pluginSetting'],
				operation: ['writeMarkup'],
			},
		},
	},
];
