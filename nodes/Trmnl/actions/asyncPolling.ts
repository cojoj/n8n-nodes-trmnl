import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { isAsyncCallbackUrl } from '../helpers/asyncPolling';
import { getJsonSizeBytes, parseJsonObject } from '../helpers/payload';
import { sendAsyncCallbackRequest } from '../transport';
import { unwrapValidationResult } from '../utils';

export type AsyncCallback = { url: string; variables: IDataObject };

// Resolve expressions once. A second evaluation could send a different URL from the one checked.
export function prepareAsyncCallbacks(this: IExecuteFunctions, count: number): AsyncCallback[] {
	const seen = new Set<string>();
	const callbacks: AsyncCallback[] = [];
	for (let itemIndex = 0; itemIndex < count; itemIndex++) {
		let url: unknown;
		let input: unknown;
		try {
			url = this.getNodeParameter('callbackUrl', itemIndex);
			input = this.getNodeParameter('callbackVariables', itemIndex, '');
		} catch {
			throw new NodeOperationError(
				this.getNode(),
				'Check the Callback URL and Merge Variables expressions.',
				{ itemIndex },
			);
		}

		if (!isAsyncCallbackUrl(url)) {
			throw new NodeOperationError(
				this.getNode(),
				'Use the complete versioned callback URL from a real TRMNL refresh.',
				{ itemIndex },
			);
		}

		// Compare numeric versions without changing the URL sent to TRMNL.
		const key = url.replace(/\?v=0+(?=\d)/, '?v=');
		if (seen.has(key)) {
			throw new NodeOperationError(
				this.getNode(),
				'Multiple items use the same one-time callback URL. Aggregate them into one item per refresh. No callbacks were sent.',
				{ itemIndex },
			);
		}
		seen.add(key);

		// Snapshot expression results before validation. JSON can omit undefined fields
		// or replace objects such as dates with scalars.
		let serialized: string | undefined;
		try {
			serialized = typeof input === 'string' ? input : JSON.stringify(input);
		} catch {
			throw new NodeOperationError(this.getNode(), 'Merge Variables must be JSON serializable.', {
				itemIndex,
			});
		}
		const variables = unwrapValidationResult(
			parseJsonObject(serialized, 'Merge Variables'),
			this,
			itemIndex,
		);
		if (Object.keys(variables).length === 0) {
			throw new NodeOperationError(
				this.getNode(),
				'Merge Variables must contain at least one field.',
				{ itemIndex },
			);
		}
		if (getJsonSizeBytes(variables) > 10 * 1024) {
			throw new NodeOperationError(
				this.getNode(),
				'Merge Variables exceed the TRMNL+ maximum of 10 KB.',
				{ itemIndex },
			);
		}
		callbacks.push({ url, variables });
	}
	return callbacks;
}

export async function sendAsyncCallback(
	this: IExecuteFunctions,
	itemIndex: number,
	callback: AsyncCallback,
): Promise<IDataObject> {
	await sendAsyncCallbackRequest.call(this, callback.url, callback.variables, itemIndex);
	return { status: 'ok' };
}
