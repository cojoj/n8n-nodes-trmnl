import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';

import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';
import { createExecuteContext } from './helpers/execute-node.mjs';

const { NodeApiError, NodeOperationError } = createRequire(import.meta.url)('n8n-workflow');
const marker = 'synthetic-private-value';

function setup(resource, operation, options = {}) {
	const parameters = {
		resource,
		operation,
		pluginFiles: marker,
		callbackUrl: marker,
		callbackVariables: { nested: marker },
		mergeVariables: marker,
		pluginSettingData: marker,
		unrecognizedOption: marker,
	};
	return createExecuteContext({ parameters, ...options });
}

function checkError(context, Type, itemIndex = 0) {
	const original = structuredClone(context.getNode());
	return assert.rejects(new Trmnl().execute.call(context), (error) => {
		assert.ok(error instanceof Type);
		assert.equal(error.context.itemIndex, itemIndex);
		assert.equal(error.node.id, original.id);
		if (Type === NodeApiError) {
			assert.equal(error.httpCode, '429');
			assert.equal(error.trmnlContext.statusCode, 429);
			assert.equal(error.trmnlContext.operation, 'getProfile');
		}
		const { resource, operation } = original.parameters;
		assert.deepEqual(error.node.parameters, { resource, operation });
		assert.equal(JSON.stringify({ ...error }).includes(marker), false);
		assert.deepEqual(context.getNode(), original);
		return true;
	});
}

describe('TRMNL execution error parameters', () => {
	it('drops stale fields on invalid operations in every saved node version', async () => {
		for (const typeVersion of [1, 1.1, 1.2, 1.3]) {
			const { context, requests } = setup('author', 'removed', { typeVersion });
			await checkError(context, NodeOperationError);
			assert.deepEqual(requests, []);
		}
	});

	it('drops the URL and values on callback preflight failure', async () => {
		const { context, requests } = setup('asyncPolling', 'sendCallback');
		await checkError(context, NodeOperationError);
		assert.deepEqual(requests, []);
	});

	it('keeps safe API context without carrying literal parameters into a failure', async () => {
		const { context } = setup('account', 'getProfile', {
			httpError: { statusCode: 429, message: marker },
		});
		await checkError(context, NodeApiError);
	});

	it('does not retain an n8n error carrying the original node on a later item', async () => {
		const { context } = setup('device', 'list', {
			inputItems: [{ json: {} }, { json: {} }],
			httpResponse: { data: [] },
		});
		const read = context.getNodeParameter;
		context.getNodeParameter = (name, index, fallback) => {
			if (index === 1) throw new NodeOperationError(context.getNode(), 'Invalid option');
			return read(name, index, fallback);
		};
		await checkError(context, NodeOperationError, 1);
	});

	it('does not echo an expression from a malformed selector in either error mode', async () => {
		for (const continueOnFail of [false, true]) {
			const { context } = setup('device', '=' + marker, { continueOnFail });
			const run = new Trmnl().execute.call(context);
			if (continueOnFail) {
				const [[result]] = await run;
				assert.match(result.json.error, /Unsupported TRMNL/);
				assert.equal(JSON.stringify(result).includes(marker), false);
			} else {
				await assert.rejects(run, (error) => {
					assert.deepEqual(error.node.parameters, { resource: 'device' });
					assert.equal(error.message.includes(marker), false);
					return true;
				});
			}
		}
	});

	it('handles errors reading the very first resource without retaining the original node', async () => {
		const { context } = setup('device', 'list');
		context.getNodeParameter = () => {
			throw new NodeApiError(
				context.getNode(),
				{ message: 'Bad option', detail: marker },
				{ httpCode: '400' },
			);
		};
		await assert.rejects(new Trmnl().execute.call(context), (error) => {
			assert.ok(error instanceof NodeApiError);
			assert.equal(error.httpCode, '400');
			assert.equal(error.context.itemIndex, 0);
			assert.deepEqual(error.node.parameters, { resource: 'device', operation: 'list' });
			assert.equal(JSON.stringify({ ...error }).includes(marker), false);
			return true;
		});
	});
});
