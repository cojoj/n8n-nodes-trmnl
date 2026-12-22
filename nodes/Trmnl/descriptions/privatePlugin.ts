import type { INodeProperties } from 'n8n-workflow';

import { DEFAULT_STREAM_LIMIT, LEGACY_WEBHOOK_LIMITS, WEBHOOK_LIMITS } from '../helpers/payload';
import { savedJsonFields } from './savedJson';

function mergeVariablesModeProperty(
	version: 1 | 1.1 | 1.2 | 1.3,
	defaultValue: 'fields' | 'json' | 'auto',
): INodeProperties {
	return {
		displayName: 'Specify Merge Variables',
		name: 'mergeVariablesMode',
		type: 'options',
		noDataExpression: true,
		options: [
			...(defaultValue === 'auto'
				? [
						{
							name: 'Automatic',
							value: 'auto',
							description: 'Use saved JSON if present. Otherwise, use the fields below.',
						},
					]
				: []),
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
		default: defaultValue,
		displayOptions: {
			show: {
				resource: ['privatePlugin'],
				operation: ['setContent'],
				'@version': [version],
			},
		},
		description: 'How to define the merge variables sent to TRMNL',
	};
}

export const privatePluginOperation: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: {
		show: {
			resource: ['privatePlugin'],
		},
	},
	options: [
		{
			name: 'Get Content',
			value: 'getContent',
			description: 'Get the current merge variables for a private plugin',
			action: 'Get private plugin content',
		},
		{
			name: 'Set Content',
			value: 'setContent',
			description:
				'Send merge variables to a private plugin for display on the next device refresh',
			action: 'Set private plugin content',
		},
	],
	default: 'setContent',
};

export const privatePluginFields: INodeProperties[] = [
	mergeVariablesModeProperty(1, 'json'),
	mergeVariablesModeProperty(1.1, 'fields'),
	mergeVariablesModeProperty(1.2, 'fields'),
	mergeVariablesModeProperty(1.3, 'auto'),
	{
		displayName: 'Merge Variables',
		name: 'mergeVariableAssignments',
		type: 'assignmentCollection',
		default: { assignments: [] },
		typeOptions: {
			assignment: {
				defaultType: 'string',
			},
		},
		displayOptions: {
			show: {
				resource: ['privatePlugin'],
				operation: ['setContent'],
				mergeVariablesMode: ['fields', 'auto'],
			},
			hide: { mergeVariables: [{ _cnd: { exists: true } }] },
		},
		description:
			'Data to store for the Private Plugin. Each name becomes a top-level Liquid variable.',
	},
	{
		displayName: 'JSON',
		name: 'mergeVariables',
		type: 'json',
		required: true,
		default: '',
		typeOptions: {
			rows: 10,
		},
		displayOptions: {
			show: {
				resource: ['privatePlugin'],
				operation: ['setContent'],
			},
			hide: {
				mergeVariablesMode: ['fields', 'auto'],
			},
		},
		description:
			'Data to store for the Private Plugin. Each top-level key becomes a Liquid variable in the TRMNL markup editor.',
	},
	...savedJsonFields('privatePlugin'),
	{
		displayName: "TRMNL displays the new content on the device's next scheduled or manual refresh.",
		name: 'refreshBehaviorNotice',
		type: 'notice',
		default: '',
		displayOptions: {
			show: {
				resource: ['privatePlugin'],
				operation: ['setContent'],
			},
		},
	},
	{
		displayName: 'Merge Strategy',
		name: 'mergeStrategy',
		type: 'options',
		options: [
			{
				name: 'Deep Merge',
				value: 'deep_merge',
				description: 'Update nested values while preserving other stored values',
			},
			{
				name: 'Replace',
				value: 'replace',
				description: 'Replace all stored merge variables with this payload',
			},
			{
				name: 'Stream',
				value: 'stream',
				description:
					'Append values to top-level arrays and trim older entries; include every top-level key to retain',
			},
		],
		default: 'replace',
		displayOptions: {
			show: {
				resource: ['privatePlugin'],
				operation: ['setContent'],
			},
		},
		description: 'How to combine this payload with the merge variables already stored by TRMNL',
	},
	{
		displayName: 'Stream Limit',
		name: 'streamLimit',
		type: 'number',
		default: DEFAULT_STREAM_LIMIT,
		displayOptions: {
			show: {
				resource: ['privatePlugin'],
				operation: ['setContent'],
				mergeStrategy: ['stream'],
			},
		},
		typeOptions: {
			minValue: 1,
		},
		description:
			'Maximum number of values retained in each top-level array included in the Stream payload',
	},
	payloadOptions(
		[1, 1.1, 1.2],
		true,
		'This node version checks the full request against the legacy limits. Use node v1.3 for current limits.',
	),
	payloadOptions(
		[1.3],
		false,
		'Select the plan limit for the incoming merge variables. TRMNL checks the final stored data after Deep Merge or Stream.',
	),
];

function payloadOptions(versions: number[], legacy: boolean, description: string): INodeProperties {
	const { regular, plus } = legacy ? LEGACY_WEBHOOK_LIMITS : WEBHOOK_LIMITS;
	const regularValue = legacy ? regular : 'regular';
	const plusValue = legacy ? plus : 'plus';
	return {
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: {
			show: {
				resource: ['privatePlugin'],
				operation: ['setContent'],
				'@version': versions,
			},
		},
		// Collection children must be declared or n8n removes them on workflow load.
		options: [
			{
				displayName: 'Legacy Merge Strategy',
				name: 'mergeStrategy',
				type: 'options',
				default: 'replace',
				options: [
					{ name: 'Deep Merge', value: 'deep_merge' },
					{ name: 'Replace', value: 'replace' },
					{ name: 'Stream', value: 'stream' },
				],
				description:
					'Applies only when Merge Strategy is fixed at Replace. An expression takes precedence. Remove this option to use Replace.',
			},
			{
				displayName: 'Legacy Payload Limit Bytes',
				name: 'payloadLimitBytes',
				type: 'number',
				default: regular,
				typeOptions: { minValue: 1 },
				description:
					'Overrides Payload Limit and measures the full request. Remove this saved option to use the plan limit.',
			},
			{
				displayName: 'Legacy Stream Limit',
				name: 'streamLimit',
				type: 'number',
				default: DEFAULT_STREAM_LIMIT,
				typeOptions: { minValue: 1 },
				description:
					'Applies only when Stream Limit is fixed at its default. An expression takes precedence. Remove this option to use the default.',
			},
			{
				displayName: 'Payload Limit',
				name: 'payloadLimit',
				type: 'options',
				default: regularValue,
				options: [
					{
						name: `Regular (${regular / 1024} KB)`,
						value: regularValue,
					},
					{
						name: `TRMNL+ (${plus / 1024} KB)`,
						value: plusValue,
					},
				],
				description,
			},
		],
	};
}
