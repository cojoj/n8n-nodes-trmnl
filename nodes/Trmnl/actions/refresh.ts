import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { requestAccountData } from '../transport';
import { isObject } from '../utils';
import { isPluginKey, pluginParameter, pluginTarget } from './pluginSetting';

function parseAccepted(status: number, value: unknown): IDataObject | undefined {
	if (status !== 202 || !isObject(value)) return;
	const { success, variables, schema, warning, job_id } = value;
	if (success != null || variables != null || schema != null || warning != null) return;
	// A render of existing data has no job to poll.
	if (value.status === 'queued' && job_id == null) return { status: 'queued' };
	if (value.status === 'pending' && isPluginKey(job_id)) return { status: 'pending', job_id };
	return undefined;
}

export async function startRefresh(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const { path, reference } = pluginTarget(this, itemIndex);
	const data = await requestAccountData<IDataObject>(
		this,
		{ ignoreHttpStatusErrors: true, method: 'POST', url: `${path}/refreshes` },
		{
			itemIndex,
			operation: 'startRefresh',
			operationLabel: 'starting a plugin refresh',
			resource: 'pluginSetting',
			target: 'Plugin Setting',
			write: true,
		},
		parseAccepted,
	);
	return { ...reference, data };
}

function diagnosticMessage(message: string): string {
	// Fetch logs can include the polling URL, including escaped or encoded URLs.
	const text = message.replace(/https?(?::(?:\\?\/){2}|%3a%2f%2f)[^\s<>"]*/gi, '[URL omitted]');
	if (
		/\b(?:authorization|cookie|api[-_]?key|token|password)\b["']?\s*[:=]|\bbearer\s+/i.test(text)
	) {
		return '[Sensitive message omitted]';
	}
	return text;
}

function isCollection(value: unknown): boolean {
	return isObject(value) || Array.isArray(value);
}

function parseRefresh(
	status: number,
	value: unknown,
	jobId: string,
	includeLogs: boolean,
): IDataObject | undefined {
	if (!isObject(value) || value.job_id !== jobId) return;
	if (status === 202) return parseAccepted(status, value);
	const { success, variables, schema, warning, logs } = value;
	if (
		status !== 200 ||
		value.status !== 'complete' ||
		typeof success !== 'boolean' ||
		((success || variables != null) && !isCollection(variables)) ||
		(schema != null && !isCollection(schema)) ||
		(warning != null && typeof warning !== 'string')
	)
		return;

	// A finished job can report a failed fetch or stale variables. Keep that
	// distinction visible without copying the polling URL or response envelope.
	const data: IDataObject = { job_id: jobId, status: 'complete', success };
	if (variables !== undefined) data.variables = variables;
	if (schema !== undefined) data.schema = schema;
	if (typeof warning === 'string') data.warning = diagnosticMessage(warning);
	if (includeLogs) {
		if (logs != null && !Array.isArray(logs)) return;
		data.logs = (logs ?? []).map((entry) => {
			if (typeof entry === 'string') return diagnosticMessage(entry);
			if (isObject(entry) && typeof entry.message === 'string')
				return diagnosticMessage(entry.message);
			return '[Unrecognized log entry]';
		});
	}
	return data;
}

export async function getRefresh(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const { path, reference } = pluginTarget(this, itemIndex);
	const jobId = pluginParameter(this, itemIndex, 'refreshJobId');
	if (!isPluginKey(jobId)) {
		throw new NodeOperationError(
			this.getNode(),
			'Use the Refresh Job ID from a pending Start Refresh result. A queued render has no job ID.',
			{ itemIndex },
		);
	}
	const includeLogs = pluginParameter(this, itemIndex, 'includeRefreshLogs', false);
	if (typeof includeLogs !== 'boolean') {
		throw new NodeOperationError(this.getNode(), 'Include Logs must resolve to a boolean.', {
			itemIndex,
		});
	}
	const data = await requestAccountData(
		this,
		{
			ignoreHttpStatusErrors: true,
			method: 'GET',
			url: `${path}/refreshes/${encodeURIComponent(jobId)}`,
		},
		{
			itemIndex,
			operation: 'getRefresh',
			operationLabel: 'checking a plugin refresh',
			resource: 'pluginSetting',
			target: 'Plugin Setting refresh',
		},
		(status, value) => parseRefresh(status, value, jobId, includeLogs),
	);
	return { ...reference, data };
}
