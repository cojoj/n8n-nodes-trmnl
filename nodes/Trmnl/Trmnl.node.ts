import type {
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { prepareAsyncCallbacks, type AsyncCallback } from './actions/asyncPolling';
import { trmnlProperties } from './descriptions';
import { routeTrmnlOperation } from './router';
import { buildTrmnlApiError, getTrmnlApiErrorContext } from './transport';
import { nodeForError } from './utils';

export class Trmnl implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'TRMNL',
		name: 'trmnl',
		icon: { light: 'file:trmnl.svg', dark: 'file:trmnl.dark.svg' },
		group: ['output'],
		version: [1, 1.1, 1.2, 1.3],
		subtitle:
			'={{ ({ account: "Account", app: "App", asyncPolling: "Async Polling", author: "Author", device: "Device", markup: "Markup", mashup: "Mashup", platform: "Platform", playlistItem: "Playlist Item", pluginCatalog: "Plugin Catalog", pluginSetting: "Plugin Setting", privatePlugin: "Private Plugin", recipe: "Recipe", roomBooking: "Room Booking", savedPlaylist: "Saved Playlist", userTheme: "User Theme" })[$parameter["resource"]] || "TRMNL" }}',
		description: 'Send workflow data to TRMNL and manage account resources',
		defaults: {
			name: 'TRMNL',
		},
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [
			{
				name: 'trmnlAccountApi',
				required: true,
				displayOptions: {
					show: {
						resource: [
							'account',
							'app',
							'author',
							'device',
							'markup',
							'mashup',
							'playlistItem',
							'pluginCatalog',
							'pluginSetting',
							'recipe',
							'roomBooking',
							'savedPlaylist',
							'userTheme',
						],
					},
					hide: {
						markupAuthentication: ['none'],
						operation: [
							'listModels',
							'listPalettes',
							'listCategories',
							'listFirmware',
							'getFirmware',
							'listFlashFirmware',
						],
					},
				},
			},
			{
				name: 'trmnlPrivatePluginApi',
				required: true,
				displayOptions: {
					show: {
						resource: ['privatePlugin'],
					},
				},
			},
		],
		properties: trmnlProperties,
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		let callbacks: AsyncCallback[] | undefined;
		// Resource is a fixed selector. Resolve item parameters inside the error boundary.
		if (items.length && this.getNode().parameters?.resource === 'asyncPolling') {
			try {
				callbacks = prepareAsyncCallbacks.call(this, items.length);
			} catch (error) {
				const message =
					error instanceof NodeOperationError
						? error.message
						: 'Could not validate the callback batch. Check the merge variables.';
				if (!this.continueOnFail()) {
					const itemIndex =
						error instanceof NodeOperationError ? error.context.itemIndex : undefined;
					throw new NodeOperationError(nodeForError(this.getNode()), message, {
						itemIndex: typeof itemIndex === 'number' ? itemIndex : undefined,
					});
				}

				// Batch validation failed before any write, including for otherwise valid items.
				return [
					items.map((_, item) => ({
						json: { error: message, resource: 'asyncPolling', operation: 'sendCallback' },
						pairedItem: { item },
					})),
				];
			}
		}

		for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
			try {
				const responseData = await routeTrmnlOperation.call(
					this,
					itemIndex,
					callbacks?.[itemIndex],
				);

				returnData.push(
					...responseData.map((data) => ({
						...data,
						pairedItem: { item: itemIndex },
					})),
				);
			} catch (error) {
				const apiContext = getTrmnlApiErrorContext(error);
				const message = error instanceof Error ? error.message : 'Unknown error';
				if (this.continueOnFail()) {
					returnData.push({
						json: {
							error: message,
							...(apiContext === undefined
								? {}
								: {
										operation: apiContext.operation,
										resource: apiContext.resource,
										...(apiContext.statusCode === undefined
											? {}
											: { statusCode: apiContext.statusCode }),
										...(apiContext.networkErrorCode === undefined
											? {}
											: { networkErrorCode: apiContext.networkErrorCode }),
										...(apiContext.retryAfter === undefined
											? {}
											: { retryAfter: apiContext.retryAfter }),
									}),
						},
						pairedItem: { item: itemIndex },
					});
					continue;
				}

				// n8n returns the original error when passed an instance of the same class.
				// Rebuild from the safe transport context to preserve retry metadata.
				if (apiContext) throw buildTrmnlApiError(this, itemIndex, message, apiContext);

				const node = nodeForError(this.getNode());
				if (error instanceof NodeApiError) {
					throw new NodeApiError(
						node,
						{ message },
						{
							message,
							httpCode: error.httpCode ?? undefined,
							itemIndex,
						},
					);
				}

				throw new NodeOperationError(node, message, {
					itemIndex,
					description:
						error instanceof NodeOperationError ? (error.description ?? undefined) : undefined,
				});
			}
		}

		return [returnData];
	}
}
