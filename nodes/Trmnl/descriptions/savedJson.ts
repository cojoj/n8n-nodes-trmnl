import type { INodeProperties } from 'n8n-workflow';

// n8n omits default modes on save and removes inactive fields on load.
// Retain the old JSON only in automatic mode, until the user selects a source.
export function savedJsonFields(resource: 'privatePlugin' | 'markup'): INodeProperties[] {
	const webhook = resource === 'privatePlugin';
	const name = webhook ? 'mergeVariables' : 'variables';
	const show = {
		resource: [resource],
		operation: [webhook ? 'setContent' : 'render'],
		'@version': [1.3],
		[webhook ? 'mergeVariablesMode' : 'variablesMode']: ['auto'],
	};
	return [
		{
			displayName: 'Saved JSON',
			name,
			type: 'hidden',
			default: '',
			displayOptions: { show },
		},
		{
			displayName: 'This node uses saved JSON. Select Using JSON to view or edit it.',
			name: name + 'SavedNotice',
			type: 'notice',
			default: '',
			displayOptions: { show: { ...show, [name]: [{ _cnd: { exists: true } }] } },
		},
	];
}
