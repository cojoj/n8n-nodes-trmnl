import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';

import { analytics, searchInsights } from '../helpers/author';
import { requestAccountData } from '../transport';
import { accepted } from '../utils';

export async function readAuthor(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: 'getAnalytics' | 'listSearchInsights',
): Promise<IDataObject[]> {
	const search = operation === 'listSearchInsights';
	return requestAccountData(
		ctx,
		{
			method: 'GET',
			url: search ? '/api/search_insights' : '/api/analytics',
			ignoreHttpStatusErrors: true,
		},
		{
			resource: 'author',
			operation,
			itemIndex,
			target: 'author',
			operationLabel: search ? 'listing search insights' : 'reading author analytics',
		},
		(status, data, body) => {
			if (status !== 200 || !accepted(body)) return;
			return search ? searchInsights(data) : analytics(data);
		},
	);
}
