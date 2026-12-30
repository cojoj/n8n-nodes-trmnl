import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import {
	analytics,
	authorErrorKey,
	authorPlugins,
	pluginErrors,
	searchInsights,
	uninstallFeedback,
} from '../helpers/author';
import { requestAccountData } from '../transport';
import { accepted, nodeForError } from '../utils';

type Operation =
	| 'getAnalytics'
	| 'listSearchInsights'
	| 'listPlugins'
	| 'listPluginErrors'
	| 'getUninstallFeedback';

export async function readAuthor(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: Operation,
): Promise<IDataObject[]> {
	const read = (
		url: string,
		operationLabel: string,
		parse: (data: unknown) => IDataObject[] | undefined,
	) =>
		requestAccountData(
			ctx,
			{ method: 'GET', url, ignoreHttpStatusErrors: true },
			{ resource: 'author', operation, itemIndex, target: 'author', operationLabel },
			(status, data, body) => (status === 200 && accepted(body) ? parse(data) : undefined),
		);
	const parameters = ctx.getNode().parameters;
	switch (operation) {
		case 'getAnalytics':
			return read('/api/analytics', 'reading author analytics', analytics);
		case 'listPlugins':
			return read('/api/my_plugins', 'listing authored plugins', (data) =>
				authorPlugins(data, parameters.includeAuthorIntegration === true),
			);
		case 'listSearchInsights':
			return read('/api/search_insights', 'listing search insights', searchInsights);
		case 'listPluginErrors':
			return read('/api/analytics/errors', 'listing plugin errors', (data) =>
				pluginErrors(data, parameters.includeAuthorMessages === true),
			);
		case 'getUninstallFeedback':
			return read('/api/analytics/uninstall_feedback', 'reading uninstall feedback', (data) =>
				uninstallFeedback(data, parameters.includeFeedbackText === true),
			);
	}
}

export async function changeAuthorError(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: 'hidePluginError' | 'unhidePluginError',
): Promise<IDataObject> {
	const node = ctx.getNode();
	const fail = (message: string) =>
		new NodeOperationError(nodeForError(node), message, { itemIndex });
	const hidden = operation === 'hidePluginError';
	const confirm = hidden ? 'confirmHidePluginError' : 'confirmUnhidePluginError';
	if (node.retryOnFail) throw fail('Turn off Retry On Fail before changing error visibility.');
	if (node.parameters[confirm] !== true)
		throw fail('Confirm the selected error visibility change first.');
	let input: unknown;
	try {
		input = ctx.getNodeParameter('authorErrorRow', itemIndex, '');
	} catch {
		throw fail('Could not evaluate the plugin error row.');
	}
	const key = authorErrorKey(input);
	if (!key) throw fail('Use one row from List Plugin Errors with Include Error Messages enabled.');
	const { kind, subject_id, owner } = key;
	return requestAccountData(
		ctx,
		{
			url: '/api/analytics/hidden_errors',
			ignoreHttpStatusErrors: true,
			...(hidden ? { method: 'POST', body: key } : { method: 'DELETE', qs: key }),
		},
		{
			resource: 'author',
			operation,
			itemIndex,
			target: 'plugin error',
			write: true,
			operationLabel: hidden ? 'hiding a plugin error' : 'showing a plugin error again',
		},
		(status, data, body) => {
			if (status !== 200 || !accepted(body) || !accepted(data) || data.hidden !== hidden) return;
			return { success: true, operation, kind, subject_id, owner, hidden };
		},
	);
}
