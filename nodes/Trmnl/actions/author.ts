import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';

import {
	analytics,
	authorPlugins,
	pluginErrors,
	searchInsights,
	uninstallFeedback,
} from '../helpers/author';
import { requestAccountData } from '../transport';
import { accepted } from '../utils';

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
