import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import {
	isCalendarDate,
	isLogCursor,
	isDeviceLogPage,
	isForecast,
	isPlaylistCoverage,
	isTimeline,
} from '../helpers/diagnostics';
import { buildTrmnlApiError, trmnlAccountApiRequest } from '../transport';
import { getNumericId, isObject } from '../utils';

function getBoundedInteger(
	this: IExecuteFunctions,
	itemIndex: number,
	name: string,
	label: string,
	defaultValue: number,
	max: number,
): number {
	const value = this.getNodeParameter(name, itemIndex, defaultValue);
	if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > max) {
		throw new NodeOperationError(this.getNode(), `${label} must be an integer from 1 to ${max}.`, {
			itemIndex,
		});
	}
	return value;
}

export async function getTimeline(
	this: IExecuteFunctions,
	itemIndex: number,
	resource: 'device' | 'pluginSetting',
): Promise<IDataObject> {
	const device = resource === 'device';
	const id = getNumericId(this, itemIndex, device ? 'deviceId' : 'pluginSettingId');
	const date = this.getNodeParameter('timelineDate', itemIndex, '');
	const qs: IDataObject = {};
	if (date !== '') {
		if (!isCalendarDate(date)) {
			throw new NodeOperationError(
				this.getNode(),
				'Timeline Date must be a valid date in YYYY-MM-DD format.',
				{ itemIndex },
			);
		}
		qs.date = date;
	}
	if (device) {
		const hours = this.getNodeParameter('timelineHours', itemIndex, 24);
		if (hours !== 3 && hours !== 12 && hours !== 24) {
			throw new NodeOperationError(this.getNode(), 'Timeline Hours must be 3, 12, or 24.', {
				itemIndex,
			});
		}
		qs.hours = hours;
		const source = this.getNodeParameter('timelineSource', itemIndex, '');
		if (source !== '') {
			const match =
				typeof source === 'string' && /^(PluginSetting|Mashup):([1-9]\d*)$/.exec(source);
			if (!match || !Number.isSafeInteger(Number(match[2]))) {
				throw new NodeOperationError(
					this.getNode(),
					'Timeline Source must be PluginSetting:ID or Mashup:ID with a positive numeric ID.',
					{ itemIndex },
				);
			}
			qs.source = source;
		}
	}
	return await readDiagnostic.call(this, itemIndex, resource, id, 'getTimeline', qs);
}

export async function getDeviceLogs(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const deviceId = getNumericId(this, itemIndex, 'deviceId');
	const qs: IDataObject = {
		limit: getBoundedInteger.call(this, itemIndex, 'deviceLogLimit', 'Log Limit', 20, 100),
	};
	const level = this.getNodeParameter('deviceLogLevel', itemIndex, 'all');
	const source = this.getNodeParameter('deviceLogSource', itemIndex, 'all');
	if (typeof level !== 'string' || !['all', 'debug', 'info', 'warn', 'error'].includes(level)) {
		throw new NodeOperationError(
			this.getNode(),
			'Log Level must be All, Debug, Info, Warn, or Error.',
			{ itemIndex },
		);
	}
	if (
		typeof source !== 'string' ||
		!['all', 'device', 'plugin', 'custom_plugin', 'private_plugin', 'mashup', 'support'].includes(
			source,
		)
	) {
		throw new NodeOperationError(this.getNode(), 'Select a supported Log Source.', { itemIndex });
	}
	if (level !== 'all') qs.level = level;
	if (source !== 'all') qs.source = source;
	const useCursor = this.getNodeParameter('useLogCursor', itemIndex, false);
	if (typeof useCursor !== 'boolean') {
		throw new NodeOperationError(this.getNode(), 'Use Log Cursor must be a boolean.', {
			itemIndex,
		});
	}
	if (useCursor) {
		const ts = this.getNodeParameter('beforeTs', itemIndex, '');
		const eventId = this.getNodeParameter('beforeEventId', itemIndex, '');
		if (!isLogCursor(ts, eventId)) {
			throw new NodeOperationError(
				this.getNode(),
				'Use the exact timestamp and event ID (UUID) from data.oldest_cursor to get the next page.',
				{ itemIndex },
			);
		}
		qs.before_ts = ts;
		qs.before_event_id = eventId;
	}
	return await readDiagnostic.call(this, itemIndex, 'device', deviceId, 'getLogs', qs);
}

const diagnostics = {
	getTimeline: { path: 'timeline', label: 'timeline', validate: isTimeline },
	getLogs: { path: 'logs', label: 'logs', validate: isDeviceLogPage },
	getForecast: { path: 'forecast', label: 'forecast', validate: isForecast },
	getPlaylistCoverage: {
		path: 'coverage',
		label: 'playlist coverage',
		validate: isPlaylistCoverage,
	},
};

async function readDiagnostic(
	this: IExecuteFunctions,
	itemIndex: number,
	resource: 'device' | 'pluginSetting',
	id: number,
	operation: keyof typeof diagnostics,
	qs: IDataObject = {},
): Promise<IDataObject> {
	const { path, label, validate } = diagnostics[operation];
	const device = resource === 'device';
	const target = device ? 'Device' : 'Plugin Setting';
	const context = { resource, operation, operationLabel: `getting ${target} ${label}` };
	const response = await trmnlAccountApiRequest.call(
		this,
		{
			method: 'GET',
			url: `/api/${device ? 'devices' : 'plugin_settings'}/${id}/${path}`,
			...(Object.keys(qs).length ? { qs } : {}),
		},
		{ ...context, itemIndex, target },
	);
	const invalid = (message: string) => buildTrmnlApiError(this, itemIndex, message, context);
	if (!isObject(response) || !isObject(response.data) || !validate(response.data, device)) {
		throw invalid(`TRMNL returned an invalid response while ${context.operationLabel}.`);
	}
	const { data } = response;
	if (operation === 'getTimeline' && data.date !== (qs.date ?? data.today)) {
		throw invalid(
			'TRMNL returned a different timeline date. Select today or a date within the available history.',
		);
	}
	if (operation === 'getLogs') {
		if (Array.isArray(data.logs) && typeof qs.limit === 'number' && data.logs.length > qs.limit) {
			throw invalid('TRMNL returned more log entries than the requested limit.');
		}
		if (typeof qs.before_event_id === 'string') {
			// A shifted timestamp can repeat the boundary event even when the last cursor advances.
			const previousId = qs.before_event_id.toLowerCase();
			const repeatsEvent = (entry: unknown) =>
				isObject(entry) &&
				typeof entry.event_id === 'string' &&
				entry.event_id.toLowerCase() === previousId;
			if (
				repeatsEvent(data.oldest_cursor) ||
				(Array.isArray(data.logs) && data.logs.some(repeatsEvent))
			) {
				throw invalid(
					'TRMNL repeated the previous log cursor event. Stop pagination and check the cursor and filters.',
				);
			}
		}
	}
	return response;
}

export async function getDeviceForecast(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const deviceId = getNumericId(this, itemIndex, 'deviceId');
	return await readDiagnostic.call(this, itemIndex, 'device', deviceId, 'getForecast', {
		hours: getBoundedInteger.call(this, itemIndex, 'forecastHours', 'Forecast Hours', 24, 48),
	});
}

export async function getDevicePlaylistCoverage(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	return await readDiagnostic.call(
		this,
		itemIndex,
		'device',
		getNumericId(this, itemIndex, 'deviceId'),
		'getPlaylistCoverage',
	);
}
