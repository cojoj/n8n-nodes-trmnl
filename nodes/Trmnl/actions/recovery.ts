import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { isTimestamp } from '../helpers/diagnostics';
import { requestAccountData } from '../transport';
import { isObject } from '../utils';
import { pluginTarget } from './pluginSetting';

const recoveryOperations = {
	clearState: { endpoint: 'state_clears', label: 'clearing plugin state' },
	enableDebugLogs: { endpoint: 'debug_logs', label: 'enabling plugin debug logs' },
	resetHealth: { endpoint: 'health_resets', label: 'resetting plugin health' },
};

// TRMNL also uses opaque Webhook keys. Do not mistake serialized expression
// values or non-decimal numbers for keys on these writes.
function isRecoveryId(id: string): boolean {
	if (/^\d+$/.test(id)) return true;
	return Number.isNaN(Number(id)) && !/^(?:true|false|null|undefined|nan|-?infinity)$/i.test(id);
}

function reportsFailure(value: IDataObject): boolean {
	return (value.success !== undefined && value.success !== true) || value.error != null;
}

function parseDebugExpiry(status: number, data: unknown, body: unknown): IDataObject | undefined {
	if (
		status !== 200 ||
		!isObject(body) ||
		reportsFailure(body) ||
		!isObject(data) ||
		reportsFailure(data)
	)
		return;
	const expiry = data.debug_logs_until;
	if (isTimestamp(expiry) && Date.parse(expiry) > Date.now()) {
		return { debug_logs_until: expiry };
	}
	return undefined;
}

function parseAcknowledgement(
	status: number,
	_data: unknown,
	body: unknown,
): IDataObject | undefined {
	if (status === 204 && (body == null || body === '')) return { success: true };
	return undefined;
}

export async function recoverPlugin(
	this: IExecuteFunctions,
	itemIndex: number,
	operation: keyof typeof recoveryOperations,
): Promise<IDataObject> {
	const node = this.getNode();
	if (node.retryOnFail) {
		throw new NodeOperationError(node, 'Turn off Retry On Fail before running this operation.', {
			itemIndex,
		});
	}
	// Only the saved switch can authorize deletion, never an input expression.
	if (operation === 'clearState' && node.parameters.confirmClearState !== true) {
		throw new NodeOperationError(
			node,
			'Enable Confirm Clear State to permanently clear trmnl.state.',
			{ itemIndex },
		);
	}

	const { path, reference } = pluginTarget(this, itemIndex, isRecoveryId);
	const { endpoint, label } = recoveryOperations[operation];
	// Never send include_forks. A health reset must only affect this installation.
	const data = await requestAccountData<IDataObject>(
		this,
		{ method: 'POST', url: `${path}/${endpoint}`, ignoreHttpStatusErrors: true },
		{
			itemIndex,
			operation,
			operationLabel: label,
			resource: 'pluginSetting',
			target: 'Plugin Setting',
			write: true,
		},
		operation === 'enableDebugLogs' ? parseDebugExpiry : parseAcknowledgement,
	);
	return { ...reference, data };
}
