import { createRequire } from 'node:module';
import { TrmnlPrivatePluginApi } from '../../dist/credentials/TrmnlPrivatePluginApi.credentials.js';
import { Trmnl } from '../../dist/nodes/Trmnl/Trmnl.node.js';

const { NodeHelpers } = createRequire(import.meta.url)('n8n-workflow');

// Mirror workflow loading and a save/reload cycle, including hidden fields and defaults.
export function reloadNode({ typeVersion, parameters }) {
	const description = new Trmnl().description;
	const node = { typeVersion, parameters };
	for (const defaults of [true, false, true]) {
		node.parameters = NodeHelpers.getNodeParameters(
			description.properties,
			node.parameters,
			defaults,
			false,
			node,
			description,
		);
	}
	return node;
}

export function createExecuteContext({
	parameters,
	parametersByItem,
	credentials = {
		trmnlPrivatePluginApi: { webhookUrlOrUuid: 'test-plugin-uuid' },
		trmnlAccountApi: { apiKey: 'user_test' },
	},
	credentialsByItem,
	inputItems = [{ json: {} }],
	typeVersion = 1,
	httpResponse = { accepted: true },
	httpError,
	continueOnFail = false,
}) {
	const requests = [];
	const node = {
		id: 'trmnl-test-node',
		name: 'TRMNL',
		type: 'n8n-nodes-trmnl.trmnl',
		typeVersion,
		position: [0, 0],
		parameters,
	};

	const request = async (authentication, options) => {
		requests.push({ authentication, options });

		if (httpError) {
			throw httpError;
		}

		return httpResponse;
	};
	const privatePluginCredential = new TrmnlPrivatePluginApi();

	return {
		context: {
			getInputData: () => inputItems,
			getNodeParameter: (name, itemIndex, fallback) => {
				const itemParameters = parametersByItem?.[itemIndex] ?? parameters;

				// n8n resolves a dotted path before evaluating its expressions.
				const value = name.split('.').reduce((current, key) => current?.[key], itemParameters);
				return value === undefined ? fallback : value;
			},
			getNode: () => node,
			getCredentials: async (credentialType, itemIndex) =>
				credentialsByItem?.[itemIndex]?.[credentialType] ?? credentials[credentialType],
			continueOnFail: () => continueOnFail,
			helpers: {
				httpRequestWithAuthentication: async (
					authentication,
					options,
					additionalCredentialOptions,
				) => {
					if (authentication !== 'trmnlPrivatePluginApi') {
						return await request(authentication, options);
					}

					const credentialData =
						additionalCredentialOptions?.credentialsDecrypted?.data ?? credentials[authentication];
					const authenticatedOptions = await privatePluginCredential.authenticate(
						credentialData,
						options,
					);

					return await request(authentication, authenticatedOptions);
				},
				httpRequest: async (options) => request(undefined, options),
			},
		},
		requests,
	};
}

export async function executeWith(options) {
	const { context, requests } = createExecuteContext(options);
	const result = await new Trmnl().execute.call(context);

	return { result, requests };
}
