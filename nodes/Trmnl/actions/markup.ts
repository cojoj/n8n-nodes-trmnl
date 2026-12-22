import type { IDataObject, IExecuteFunctions, IHttpRequestOptions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { assignmentsToJsonObject, hasSavedJson, parseJsonObject } from '../helpers/payload';
import { trmnlAccountApiRequest, trmnlPublicApiRequest } from '../transport';
import { normalizeResponse, unwrapValidationResult } from '../utils';

export async function renderMarkup(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const typeVersion = this.getNode().typeVersion;
	const markupSource =
		typeVersion >= 1.2
			? (this.getNodeParameter('markupSource', itemIndex, 'defineBelow') as string)
			: 'defineBelow';
	const markup = (() => {
		if (markupSource !== 'inputField') {
			return this.getNodeParameter('markup', itemIndex) as string;
		}

		const fieldName = String(this.getNodeParameter('markupInputField', itemIndex)).trim();
		const input = this.getInputData()[itemIndex].json;
		if (!fieldName || !Object.prototype.hasOwnProperty.call(input, fieldName)) {
			throw new NodeOperationError(this.getNode(), 'The selected Markup input field is missing.', {
				itemIndex,
			});
		}

		const value = input[fieldName];
		if (typeof value !== 'string') {
			throw new NodeOperationError(
				this.getNode(),
				'The selected Markup input field must contain a string.',
				{ itemIndex },
			);
		}

		return value;
	})();
	const defaultMode = typeVersion >= 1.3 ? 'auto' : typeVersion >= 1.2 ? 'input' : 'json';
	const variablesMode = this.getNodeParameter('variablesMode', itemIndex, defaultMode);
	// A saved v1 JSON default and a v1.2 Input Data default can look identical.
	// Only an explicit Input Data selection may send the full item on v1.3.
	if (variablesMode === 'auto' && !hasSavedJson(this.getNode().parameters.variables)) {
		throw new NodeOperationError(
			this.getNode(),
			'Select a Variables Source. Choose Using JSON or Using Fields Below, or select Input Data to send the full input item to TRMNL.',
			{ itemIndex },
		);
	}
	const variables = unwrapValidationResult(
		variablesMode === 'input'
			? { ok: true, value: { ...this.getInputData()[itemIndex].json } }
			: variablesMode === 'fields'
				? assignmentsToJsonObject(
						this.getNodeParameter('variableAssignments', itemIndex, { assignments: [] }),
						'Variables',
					)
				: parseJsonObject(this.getNodeParameter('variables', itemIndex), 'Variables'),
		this,
		itemIndex,
	);
	const useAccount =
		typeVersion >= 1.3 ||
		this.getNodeParameter('markupAuthentication', itemIndex, 'none') === 'accountApi';
	const request = useAccount ? trmnlAccountApiRequest : trmnlPublicApiRequest;
	const response = await request.call(
		this,
		{
			method: 'POST',
			url: '/api/markup',
			headers: {
				'Content-Type': 'application/json',
			},
			body: {
				markup,
				variables,
			},
			json: true,
		} as IHttpRequestOptions,
		{
			itemIndex,
			operation: 'render',
			operationLabel: 'rendering Liquid markup',
			resource: 'markup',
			target: 'Markup Render endpoint',
		},
	);
	const normalizedResponse = normalizeResponse(response);

	return {
		operation: 'render',
		success: true,
		variables,
		...(Object.prototype.hasOwnProperty.call(normalizedResponse, 'data')
			? { rendered: normalizedResponse.data }
			: {}),
		response: normalizedResponse,
	};
}
