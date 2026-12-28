import type { IDataObject, IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { previewSizes } from '../helpers/markupSizes';
import { decodePreviewPng } from '../helpers/previewPng';
import { requestAccountData } from '../transport';
import { isObject } from '../utils';
import { pluginParameter, pluginTarget } from './pluginSetting';

function isKey(value: unknown): value is string {
	return typeof value === 'string' && /^[a-zA-Z0-9_-]+$/.test(value);
}

export async function startPreview(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const { path, reference } = pluginTarget(this, itemIndex);
	const size = pluginParameter(this, itemIndex, 'previewSize', 'markup_full');
	if (typeof size !== 'string' || !previewSizes.some((option) => option.value === size)) {
		throw new NodeOperationError(this.getNode(), 'Select a supported Preview Size.', { itemIndex });
	}
	const raw = pluginParameter(this, itemIndex, 'deviceModel');
	const model = typeof raw === 'string' ? raw.trim() : raw;
	if (model !== '' && !isKey(model)) {
		throw new NodeOperationError(
			this.getNode(),
			'Enter a Device Model key or leave the field empty.',
			{ itemIndex },
		);
	}
	const jobId = await requestAccountData(
		this,
		{
			method: 'POST',
			url: `${path}/screenshots`,
			body: { size, ...(model && { device_model: model }) },
		},
		{
			itemIndex,
			operation: 'startPreview',
			operationLabel: 'starting a preview',
			resource: 'pluginSetting',
			target: 'Plugin Setting',
			write: true,
		},
		(status, data) =>
			status === 202 && isObject(data) && data.status === 'pending' && isKey(data.job_id)
				? data.job_id
				: undefined,
	);
	return { ...reference, data: { job_id: jobId, status: 'pending' } };
}

export async function getPreview(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<INodeExecutionData> {
	const { path, reference } = pluginTarget(this, itemIndex);
	const jobId = pluginParameter(this, itemIndex, 'jobId');
	if (!isKey(jobId)) {
		throw new NodeOperationError(this.getNode(), 'Use the Job ID from Start Preview.', {
			itemIndex,
		});
	}
	const image = await requestAccountData(
		this,
		{ method: 'GET', url: `${path}/screenshots/${encodeURIComponent(jobId)}` },
		{
			itemIndex,
			operation: 'getPreview',
			operationLabel: 'checking a preview',
			resource: 'pluginSetting',
			target: 'Plugin Setting preview',
		},
		(status, data) => {
			if (!isObject(data) || data.job_id !== jobId) return;
			if (status === 202 && data.status === 'pending') return null;
			if (status === 200 && data.status === 'complete')
				return decodePreviewPng(data.preview_base64);
			return undefined;
		},
	);
	if (image === null) return { json: { ...reference, data: { job_id: jobId, status: 'pending' } } };
	try {
		const data = await this.helpers.prepareBinaryData(image, 'trmnl-preview.png', 'image/png');
		return {
			json: { ...reference, data: { job_id: jobId, status: 'complete' } },
			binary: { data },
		};
	} catch {
		throw new NodeOperationError(this.getNode(), 'Could not store the preview PNG in n8n.', {
			itemIndex,
		});
	}
}
