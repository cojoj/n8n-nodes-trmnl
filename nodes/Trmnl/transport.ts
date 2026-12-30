import type {
	ICredentialDataDecryptedObject,
	ICredentialsDecrypted,
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';

import { accepted, nodeForError } from './utils';

const TRMNL_ACCOUNT_API_BASE_URL = 'https://trmnl.com';
const NETWORK_ERROR_CODES = new Set([
	'ECONNABORTED',
	'ECONNREFUSED',
	'ECONNRESET',
	'ENETUNREACH',
	'ENOTFOUND',
	'ETIMEDOUT',
]);

type CredentialBoundary = 'accountApi' | 'privatePlugin' | 'public' | 'asyncCallback';

export type TrmnlApiRequestContext = {
	credentialBoundary: CredentialBoundary;
	itemIndex: number;
	operation: string;
	operationLabel: string;
	resource: string;
	target: string;
	write?: boolean;
	playlistCheck?: 'before' | 'after';
	pluginPhase?: 'before' | 'write' | 'after';
	profilePhase?: 'before' | 'write' | 'after';
	filePhase?: 'export' | 'before' | 'write' | 'after';
	themePhase?: 'before' | 'write' | 'after';
	devicePhase?: 'before' | 'write' | 'after';
};

export type TrmnlApiErrorContext = Pick<
	TrmnlApiRequestContext,
	'operation' | 'operationLabel' | 'resource'
> & {
	networkErrorCode?: string;
	retryAfter?: string;
	statusCode?: number;
};

type ErrorRecord = Record<string, unknown>;

function asRecord(value: unknown): ErrorRecord | undefined {
	return value && typeof value === 'object' ? (value as ErrorRecord) : undefined;
}

function getStatusCode(error: unknown): number | undefined {
	const errorObject = asRecord(error);
	const response = asRecord(errorObject?.response);
	const candidate =
		errorObject?.statusCode ??
		errorObject?.httpCode ??
		errorObject?.status ??
		response?.statusCode ??
		response?.status;
	const statusCode = Number(candidate);

	return Number.isInteger(statusCode) && statusCode >= 100 && statusCode <= 599
		? statusCode
		: undefined;
}

function getHeaderValue(headers: unknown, headerName: string): unknown {
	if (!headers || typeof headers !== 'object') {
		return undefined;
	}

	if ('get' in headers && typeof headers.get === 'function') {
		return headers.get(headerName);
	}

	const matchingHeader = Object.entries(headers as ErrorRecord).find(
		([name]) => name.toLowerCase() === headerName.toLowerCase(),
	);

	return matchingHeader?.[1];
}

function getRetryAfter(error: unknown): string | undefined {
	const errorObject = asRecord(error);
	const response = asRecord(errorObject?.response);
	const value =
		getHeaderValue(response?.headers, 'retry-after') ??
		getHeaderValue(errorObject?.headers, 'retry-after');
	const retryAfter = Array.isArray(value) ? value[0] : value;

	if (typeof retryAfter !== 'string' && typeof retryAfter !== 'number') {
		return undefined;
	}

	const normalized = String(retryAfter).trim();

	// Only reflect a delay or a canonical HTTP date in execution output.
	if (/^\d{1,15}$/.test(normalized)) return normalized;
	if (normalized.length !== 29) return undefined;
	const date = new Date(normalized);
	return date.toUTCString() === normalized ? normalized : undefined;
}

function getNetworkErrorCode(error: unknown): string | undefined {
	const code = asRecord(error)?.code;

	return typeof code === 'string' && NETWORK_ERROR_CODES.has(code) ? code : undefined;
}

function describeRetryAfter(retryAfter: string, action = 'Retry'): string {
	return /^\d+$/.test(retryAfter)
		? ` ${action} after ${retryAfter} seconds, as directed by the Retry-After header.`
		: ` ${action} at or after ${retryAfter}, as directed by the Retry-After header.`;
}

function getUnprocessableEntityMessage(context: TrmnlApiRequestContext, reason: unknown): string {
	if (context.operation === 'removeFeaturedImage')
		return 'There is no featured image to remove. Check the plugin and wait for any active render to finish.';
	if (
		context.resource === 'roomBooking' &&
		['createCollection', 'updateCollection'].includes(context.operation)
	)
		return 'Check the collection type, layout and full list of calendar IDs.';
	if (context.resource === 'roomBooking' && context.operation === 'updateCalendar')
		return 'TRMNL rejected the calendar changes. Check the calendar type and selected fields.';
	if (context.resource === 'roomBooking' && context.operation === 'createCalendar')
		return 'TRMNL rejected the iCal calendar. Check the name and feed URL.';
	if (context.resource === 'roomBooking' && context.operation === 'deleteCalendar')
		return 'Only iCal calendars can be deleted here. Check List Calendars.';
	if (context.resource === 'roomBooking' && context.operation === 'refetchCalendar')
		return 'TRMNL could not read the calendar source. Check Get Calendar before another refetch.';
	if (context.resource === 'roomBooking' && context.operation === 'listBookings')
		return 'Check the booking window. The end must be after the start.';
	if (context.resource === 'roomBooking' && context.operation === 'uploadColorLogo')
		return 'Check the image and color device eligibility. A color device or an existing color logo is required.';
	if (context.resource === 'roomBooking' && context.operation === 'uploadLogo')
		return 'Check the logo format and size. Use PNG, JPEG or SVG up to 2 MiB.';
	if (context.resource === 'roomBooking' && context.operation === 'updateSettings')
		return 'TRMNL rejected the settings. Check the IANA time zone name and selected changes.';
	if (context.resource === 'app' && context.operation === 'pushFleet')
		return 'TRMNL rejected the fleet push. Check the master device with Get Fleet.';
	if (context.resource === 'savedPlaylist') {
		if (context.operation === 'saveFromDevice')
			return 'Check the playlist name and the account limit of 50 saved playlists.';
		if (context.operation === 'createSwitch')
			return 'Check the switch days, dates and time. Make sure saved playlists are enabled in TRMNL.';
		if (context.operation === 'restoreToDevice')
			return 'A restore may still be running, or the playlist may contain too many items. Check List by Device.';
	}
	if (context.resource === 'pluginSetting') {
		switch (context.operation) {
			case 'enableDebugLogs':
				return 'TRMNL rejected debug logging. Use a private plugin.';
			case 'clearState':
				return 'TRMNL could not clear the state. Check that the selected plugin is a private plugin.';
			case 'startRefresh':
				return 'TRMNL rejected the plugin refresh. For a polling plugin, check that it has a polling URL.';
			case 'getRefresh':
				return 'TRMNL could not return this refresh result. Check the Plugin Setting and Refresh Job ID.';
			case 'startPreview':
				return 'TRMNL rejected the preview. Check the Device Model key and Preview Size.';
			case 'getPreview':
				return 'TRMNL could not render the preview. Use Get Details to check that the selected size has saved markup. Check the plugin data.';
			case 'restoreMarkupVersion':
				return 'TRMNL could not restore this version. Check the size and version ID. Read-only recipe installations cannot be changed.';
			case 'listMarkupVersions':
			case 'getMarkupVersion':
				return 'Check the markup size. All version IDs must belong to this Plugin Setting and size.';
		}
	}

	if (context.resource === 'pluginSetting' && context.operation === 'getData') {
		return 'TRMNL could not return data for this Plugin Setting. Get Data requires a native plugin. For a private plugin, use Get Merge Variables. For stored Webhook content, use Private Plugin → Get Content.';
	}

	if (context.resource === 'pluginSetting' && context.operation === 'updateData') {
		return 'TRMNL cannot modify data for this Plugin Setting. The setting may not support Account API data updates.';
	}

	if (
		context.resource === 'playlistItem' &&
		(context.operation === 'setAppearance' || context.operation === 'resetAppearance')
	) {
		if (typeof reason === 'string' && /^invalid color palette[.]?$/i.test(reason.trim()))
			return 'TRMNL rejected the palette for this playlist item (HTTP 422). A model can list palettes that the item cannot use. Check List by Device before editing again.';
		return 'TRMNL rejected the appearance. Check the palette, font, text scale and theme for this model.';
	}

	if (context.resource === 'playlistItem' && context.operation === 'reorder')
		return 'Check List by Device. Supply all current playlist item IDs in the required order.';

	if (context.resource === 'playlistItem' && context.operation === 'setVisibility') {
		return 'TRMNL rejected this Playlist Item visibility change. The item may no longer support visibility updates.';
	}

	if (context.resource === 'device' && context.operation === 'updateSleepMode') {
		return 'TRMNL rejected this Device sleep schedule. Check the enabled state and minute-of-day values.';
	}

	if (
		context.resource === 'pluginSetting' &&
		(context.operation === 'readMarkup' || context.operation === 'writeMarkup')
	) {
		return 'TRMNL could not process this markup operation. Confirm that the size is returned by Get Details and the Plugin Setting is editable by this account.';
	}

	if (context.resource === 'markup') {
		return 'TRMNL could not render the supplied Liquid markup and variables. Check the markup syntax and payload.';
	}

	if (context.resource === 'privatePlugin') {
		return 'TRMNL rejected the Private Plugin content payload. Check the merge variables, merge strategy, and size of the stored data after merging.';
	}

	return `TRMNL could not process the request while ${context.operationLabel}.`;
}

function writeGuidance(context: Pick<TrmnlApiRequestContext, 'resource' | 'operation'>): string {
	if (context.operation === 'generateFeaturedImage' || context.operation === 'removeFeaturedImage')
		return 'Check the featured image in TRMNL and wait for any active render before another request.';
	if (
		context.resource === 'roomBooking' &&
		['createCollection', 'updateCollection', 'deleteCollection'].includes(context.operation)
	)
		return 'TRMNL may have applied the change. Check List Collections before sending another request.';
	if (
		context.resource === 'roomBooking' &&
		['createCalendar', 'deleteCalendar', 'refetchCalendar', 'updateCalendar'].includes(
			context.operation,
		)
	)
		return 'TRMNL may have applied the change. Check List Calendars before sending another request.';
	if (context.resource === 'roomBooking')
		return 'TRMNL may have applied the change. Check Get Settings before retrying.';
	if (context.resource === 'app') {
		if (context.operation === 'pushFleet' || context.operation === 'pushFleetDevice')
			return 'A push may already be queued. Check Get Fleet and List Fleet Devices before requesting another push.';
		let check = 'List Installations';
		if (
			['updateFleetAlerts', 'updateFleetSettings', 'setFleetMaster', 'removeFleetMaster'].includes(
				context.operation,
			)
		)
			check = 'Get Fleet';
		if (context.operation === 'addFleetDevice' || context.operation === 'removeFleetDevice')
			check = 'List Fleet Devices';
		return 'TRMNL may have applied the change. Check ' + check + ' before retrying.';
	}
	if (context.resource === 'savedPlaylist') {
		if (context.operation === 'restoreToDevice')
			return 'The restore may already be queued. Wait up to two minutes and check Playlist Item List by Device.';
		const check =
			context.operation === 'createSwitch' || context.operation === 'deleteSwitch'
				? 'List Switches'
				: 'Saved Playlist List';
		return 'TRMNL may have applied the change. Check ' + check + ' before sending another request.';
	}
	if (context.operation === 'resetHealth') {
		return 'Check Get Health & Logs before sending another reset.';
	}
	if (context.operation === 'clearState') {
		return 'TRMNL may have cleared the state. A second request can delete new state.';
	}
	if (context.operation === 'enableDebugLogs') {
		return 'TRMNL may already be recording fetch requests and responses. Check the plugin before retrying.';
	}
	if (context.operation === 'startRefresh') {
		return 'TRMNL may already have started the fetch or render. Check Get Health & Logs before starting another refresh.';
	}
	if (context.operation === 'startPreview') {
		return 'The preview may already count against the hourly render allowance. Check before starting another job.';
	}
	if (context.operation === 'restoreMarkupVersion') {
		return 'TRMNL may have saved a new version. Check List Markup Versions before retrying.';
	}
	let check = 'Check the current state in TRMNL';
	if (context.resource === 'playlistItem') {
		if (context.operation === 'replaceSchedule' || context.operation === 'clearSchedule')
			check = 'Use Get Schedule';
		else check = 'Use List by Device';
	}
	return 'TRMNL may have applied the change. ' + check + ' before retrying.';
}

function playlistCheckGuidance(phase: 'before' | 'after'): string {
	return phase === 'before'
		? 'No edit was sent for this item. Leave Retry On Fail off.'
		: 'The edit may have been applied. Check List by Device before sending another request. Leave Retry On Fail off.';
}

function playlistReadAdvice(
	status: number | undefined,
	retryAfter: string | undefined,
	target: string,
): string {
	if (status === undefined) return ' Check network connectivity.';
	if (status === 401) return ' Check the TRMNL Account API credential.';
	if (target === 'user themes' && (status === 403 || status === 404))
		return ' Check account access to User Theme List.';
	if (status === 403) return ' Check read access to the device.';
	if (status === 404) return ' Check the device ID.';
	if (status === 429) {
		const wait = retryAfter
			? describeRetryAfter(retryAfter, 'Check the playlist')
			: ' Wait before checking the playlist again.';
		return ' TRMNL rate limit reached.' + wait;
	}
	if (status >= 500) return ' The TRMNL service failed. Check the playlist later.';
	return '';
}

const SAVE_NOT_SENT = ' No save request was sent for this item. Leave Retry On Fail off.';

function isPlaylistNameCheck(
	context: Pick<TrmnlApiRequestContext, 'resource' | 'operation' | 'write'>,
): boolean {
	return (
		context.resource === 'savedPlaylist' && context.operation === 'saveFromDevice' && !context.write
	);
}

function themeGuidance(phase: 'before' | 'write' | 'after', status?: number) {
	if (phase === 'before') return 'No theme write was sent for this item. Leave Retry On Fail off.';
	if (
		phase === 'write' &&
		status !== undefined &&
		[400, 401, 403, 404, 405, 409, 412, 413, 415, 422, 429].includes(status)
	)
		return 'TRMNL rejected the theme change. Leave Retry On Fail off.';
	return 'The change may have been applied. Check User Theme List and Get before another write. Leave Retry On Fail off.';
}

function deviceGuidance(
	context: Omit<TrmnlApiRequestContext, 'credentialBoundary'>,
	statusCode?: number,
) {
	if (context.devicePhase === 'before') return 'No device write was sent for this item.';
	// A rejected verification read says nothing about the previous write.
	// Keep ambiguous outcomes (including HTTP 408) separate from explicit refusals.
	if (
		context.devicePhase === 'write' &&
		statusCode !== undefined &&
		[400, 401, 403, 404, 405, 409, 412, 413, 415, 422, 429].includes(statusCode)
	)
		return context.operation === 'identify'
			? 'TRMNL rejected the identification request. Leave Retry On Fail off.'
			: 'TRMNL rejected the device update. Leave Retry On Fail off.';
	if (context.operation === 'identify')
		return 'Identification may already be queued. Leave Retry On Fail off.';
	return 'The change may have been applied. Check Device Get before another write. Leave Retry On Fail off.';
}

function fileGuidance(phase: NonNullable<TrmnlApiRequestContext['filePhase']>) {
	if (phase === 'export') return 'Check the Plugin Setting ID and read access.';
	if (phase === 'before') return 'No import was sent. Check the target and read access.';
	return 'The import may have been applied. Check Get Files before repeating it. Leave Retry On Fail off.';
}

function pluginGuidance({
	pluginPhase,
	operation,
}: Pick<TrmnlApiRequestContext, 'pluginPhase' | 'operation'>) {
	if (pluginPhase === 'before') return 'No plugin change was sent.';
	if (operation === 'removeTransform')
		return 'The transform may have been removed. Check the script in TRMNL before repeating it. Leave Retry On Fail off.';
	return operation === 'delete'
		? 'The plugin may have been deleted. Check Plugin Setting List and affected playlists before repeating it. Leave Retry On Fail off.'
		: 'The plugin change may have been applied. Check Plugin Setting List and Get Details before repeating it. Leave Retry On Fail off.';
}

function profileGuidance(phase: NonNullable<TrmnlApiRequestContext['profilePhase']>) {
	if (phase === 'before') return 'No profile update was sent.';
	return 'The profile may have changed. Check Get Profile before repeating it. Leave Retry On Fail off.';
}

function getApiErrorMessage(
	context: TrmnlApiRequestContext,
	statusCode: number | undefined,
	retryAfter: string | undefined,
	reason: unknown,
): string {
	if (context.credentialBoundary === 'asyncCallback') {
		switch (statusCode) {
			case 410:
				return 'TRMNL rejected the callback (HTTP 410). The version is stale or the request is no longer pending. Wait for the next refresh.';
			case 403:
				return 'TRMNL denied the callback (HTTP 403). Check Developer edition on the device that owns the plugin.';
			case 422:
				return 'TRMNL rejected the merge variables (HTTP 422). Check the object and its size (5 KB, or 10 KB for TRMNL+).';
			case 429:
				return 'TRMNL callback rate limit reached (HTTP 429). Wait for a later refresh.';
			default:
				return `TRMNL did not confirm the callback${statusCode ? ' (HTTP ' + statusCode + ')' : ''}. Do not retry this one-time URL.`;
		}
	}

	if (context.credentialBoundary === 'public' && context.resource !== 'markup') {
		const status = statusCode === undefined ? '' : ' (HTTP ' + statusCode + ')';
		let message = 'TRMNL could not read the public display catalog';
		if (context.resource === 'platform') message = 'TRMNL could not read public platform data';
		else if (context.target === 'firmware catalog')
			message = 'TRMNL could not read the public firmware catalog';
		else if (context.resource === 'pluginCatalog')
			message = 'TRMNL could not list plugin categories';
		return (
			message +
			status +
			'.' +
			(context.playlistCheck ? ' ' + playlistCheckGuidance(context.playlistCheck) : '') +
			(retryAfter ? describeRetryAfter(retryAfter, 'Check the catalog') : '')
		);
	}

	if (context.operation === 'verifyCustomFields') {
		if (statusCode === 403)
			return 'TRMNL denied recipe field verification (HTTP 403). Check Account API permissions.';
		if (statusCode === 400 || statusCode === 422)
			return 'TRMNL rejected the custom fields request. Supply the YAML list as text.';
	}

	if (context.filePhase) {
		const status = statusCode === undefined ? '' : ' (HTTP ' + statusCode + ')';
		const advice = retryAfter ? describeRetryAfter(retryAfter, 'Check the plugin') : '';
		return (
			'TRMNL request failed while ' +
			context.operationLabel +
			status +
			'. ' +
			fileGuidance(context.filePhase) +
			advice
		);
	}

	if (context.profilePhase) {
		const status = statusCode === undefined ? '' : ' (HTTP ' + statusCode + ')';
		let advice = '';
		if (statusCode === 401 || statusCode === 403)
			advice = ' Check profile access for this Account API key.';
		if (statusCode === 422) advice = ' Check the selected values in TRMNL.';
		if (retryAfter) advice = describeRetryAfter(retryAfter, 'Check the profile');
		return (
			'TRMNL request failed while ' +
			context.operationLabel +
			status +
			'.' +
			advice +
			' ' +
			profileGuidance(context.profilePhase)
		);
	}

	if (context.pluginPhase) {
		const status = statusCode === undefined ? '' : ' (HTTP ' + statusCode + ')';
		let advice = '';
		if (statusCode === 401 || statusCode === 403)
			advice =
				context.operation === 'delete'
					? ' Check read and delete access for this account and target.'
					: ' Check read and content access for this account and target.';
		if (statusCode === 422)
			advice =
				context.operation === 'removeTransform'
					? ' Check that the private plugin can be saved.'
					: ' Check the selected plugin and field values.';
		if (retryAfter) advice = describeRetryAfter(retryAfter, 'Check the plugin');
		return (
			'TRMNL request failed while ' +
			context.operationLabel +
			status +
			'.' +
			advice +
			' ' +
			pluginGuidance(context)
		);
	}

	if (context.themePhase) {
		const status = statusCode === undefined ? '' : ' (HTTP ' + statusCode + ')';
		let advice = '';
		if (statusCode === 401 || statusCode === 403)
			advice = ' Check Account API access to user themes.';
		if (statusCode === 404) advice = ' Check the theme ID.';
		if (statusCode === 422)
			advice =
				context.operation === 'import'
					? ' Check the share token and unique name.'
					: ' Check the theme name and settings.';
		if (retryAfter) advice = describeRetryAfter(retryAfter, 'Check the theme');
		return (
			'TRMNL request failed while ' +
			context.operationLabel +
			status +
			'.' +
			advice +
			' ' +
			themeGuidance(context.themePhase, statusCode)
		);
	}

	if (context.devicePhase) {
		const status = statusCode === undefined ? '' : ' (HTTP ' + statusCode + ')';
		let advice = '';
		if (statusCode === 403)
			advice = ' Check ' + (context.write ? 'devices' : 'read') + ' access to this device.';
		if (statusCode === 401) advice = ' Check the Account API credential.';
		if (statusCode === 404) advice = ' Check the device ID.';
		if (statusCode === 429 && retryAfter)
			advice = describeRetryAfter(retryAfter, 'Check the device');
		return (
			'TRMNL request failed while ' +
			context.operationLabel +
			status +
			'.' +
			advice +
			' ' +
			deviceGuidance(context, statusCode)
		);
	}

	if (context.playlistCheck) {
		const status = statusCode === undefined ? '' : ' (HTTP ' + statusCode + ')';
		return (
			'TRMNL request failed while ' +
			context.operationLabel +
			status +
			'. ' +
			playlistCheckGuidance(context.playlistCheck) +
			playlistReadAdvice(statusCode, retryAfter, context.target)
		);
	}

	if (isPlaylistNameCheck(context)) {
		const status = statusCode === undefined ? '' : ' (HTTP ' + statusCode + ')';
		if (statusCode === 403) {
			return (
				'TRMNL denied the playlist name check (HTTP 403). Grant read access for the check and content access for the save.' +
				SAVE_NOT_SENT
			);
		}
		if (statusCode === 401) {
			return (
				'TRMNL Account API authentication failed during the playlist name check. Check the Account API credential.' +
				SAVE_NOT_SENT
			);
		}
		if (statusCode === 429) {
			return (
				'TRMNL rate limit reached during the playlist name check.' +
				SAVE_NOT_SENT +
				(retryAfter ? describeRetryAfter(retryAfter) : ' Wait before trying again.')
			);
		}
		return 'The saved playlist name check failed' + status + '.' + SAVE_NOT_SENT;
	}

	if (statusCode === 401) {
		if (context.credentialBoundary === 'accountApi') {
			return `TRMNL Account API authentication failed while ${context.operationLabel}. Check the TRMNL Account API credential and developer access.`;
		}

		if (context.credentialBoundary === 'privatePlugin') {
			return `TRMNL Private Plugin access failed while ${context.operationLabel}. Check the saved Webhook URL or Plugin Setting UUID in the TRMNL Private Plugin API credential.`;
		}

		return 'TRMNL requires authentication to render markup. Set Authentication to Account API and select a TRMNL Account API credential.';
	}

	if (statusCode === 403 && context.credentialBoundary === 'accountApi') {
		if (context.resource === 'savedPlaylist' && context.operation === 'saveFromDevice') {
			return 'TRMNL denied the playlist save (HTTP 403). Check content access and permission to use this device.';
		}
		if (context.resource === 'savedPlaylist') {
			return `TRMNL denied access while ${context.operationLabel} (HTTP 403). Check the saved playlist permissions and device access for this Account API key.`;
		}
		if (
			(context.resource === 'pluginSetting' &&
				['getHealthAndLogs', 'getMergeVariables', 'getTimeline'].includes(context.operation)) ||
			(context.resource === 'device' &&
				['getTimeline', 'getLogs', 'getForecast', 'getPlaylistCoverage'].includes(
					context.operation,
				))
		) {
			return `TRMNL denied access while ${context.operationLabel} (HTTP 403). Use a scoped trmnl_ key with read access to this ${context.target}. Legacy user_ keys may not support this operation.`;
		}
		if (context.operation === 'startRefresh') {
			return 'TRMNL denied the refresh request (HTTP 403). Check the key permissions for this Plugin Setting.';
		}
		if (context.operation === 'startPreview') {
			return 'TRMNL denied the preview request (HTTP 403). Check the key permissions for this Plugin Setting.';
		}
		if (context.resource === 'playlistItem' && context.operation === 'removeFromDevice')
			return 'TRMNL denied playlist item removal (HTTP 403). Check delete access and device permissions.';
		if (context.resource === 'account' && context.operation === 'getProfile')
			return 'TRMNL denied access to the profile (HTTP 403). Check profile access for this Account API key.';
		if ((context.resource === 'app' || context.resource === 'roomBooking') && context.write) {
			const scope = ['uninstall', 'deleteCalendar', 'deleteCollection'].includes(context.operation)
				? 'delete'
				: 'apps';
			return `TRMNL denied the app change (HTTP 403). Check ${scope} access for this Account API key.`;
		}
		const capability = !context.write
			? 'read'
			: context.resource === 'device'
				? 'devices'
				: 'content';
		return `TRMNL denied access while ${context.operationLabel} (HTTP 403). Check that the Account API key has ${capability} access and permits the selected resource.`;
	}

	if (statusCode === 403 && context.credentialBoundary === 'privatePlugin') {
		return 'TRMNL denied Private Plugin access (HTTP 403). Check Developer edition and the Webhook strategy for this plugin.';
	}

	if (
		(statusCode === 400 || statusCode === 422) &&
		(context.resource === 'pluginCatalog' || context.resource === 'recipe')
	) {
		if (context.operation === 'search')
			return 'TRMNL rejected the search. Check the filters and page size. Use a cursor from the same account and search.';
		if (context.operation === 'getMarkup')
			return 'TRMNL rejected the markup request. Check the recipe ID and selected sizes.';
	}

	if (statusCode === 410 && context.operation === 'getRefresh') {
		return 'The refresh result was already read, expired or does not exist (HTTP 410). Check the previous output, Refresh Job ID and Plugin Setting.';
	}

	if (statusCode === 410 && context.operation === 'getPreview') {
		return 'The preview job expired or does not exist (HTTP 410). Check the Job ID or start a new preview.';
	}

	if (context.resource === 'roomBooking' && statusCode === 402)
		return 'TRMNL locked Room Booking changes (HTTP 402). Check Get Billing before retrying.';

	if (context.resource === 'app' && context.operation === 'uninstall' && statusCode === 502)
		return 'TRMNL did not confirm the uninstall (HTTP 502). Subscription cancellation may have failed. Check List Installations and billing before trying again.';

	if (statusCode === 404) {
		return `TRMNL could not find the requested ${context.target} while ${context.operationLabel}. Check the target without exposing its identifier.`;
	}

	if (statusCode === 422) {
		return getUnprocessableEntityMessage(context, reason);
	}

	if (statusCode === 429) {
		let retryGuidance = context.write
			? ' Review the write for safe repeat behavior before enabling n8n Retry On Fail.'
			: ' Use n8n Retry On Fail deliberately if repeating this read is appropriate.';
		if (context.operation === 'getRefresh') {
			retryGuidance = ' Leave Retry On Fail off. A completed result can only be read once.';
		}
		if (
			[
				'clearState',
				'enableDebugLogs',
				'resetHealth',
				'generateFeaturedImage',
				'removeFeaturedImage',
			].includes(context.operation)
		) {
			retryGuidance = ' Leave Retry On Fail off. Check the plugin before sending another request.';
		}

		if (
			(context.resource === 'app' ||
				context.resource === 'roomBooking' ||
				context.resource === 'savedPlaylist' ||
				(context.resource === 'playlistItem' &&
					[
						'move',
						'setDuration',
						'reorder',
						'addToDevice',
						'duplicate',
						'removeFromDevice',
						'setAppearance',
						'resetAppearance',
					].includes(context.operation))) &&
			context.write
		) {
			retryGuidance = ' Leave Retry On Fail off. ' + writeGuidance(context);
		}
		return `TRMNL rate limit reached while ${context.operationLabel}.${
			retryAfter ? describeRetryAfter(retryAfter) : ''
		} No automatic retry was attempted.${retryGuidance}`;
	}

	if (context.operation === 'getRefresh') {
		const status = statusCode === undefined ? '' : ' (HTTP ' + statusCode + ')';
		return `Could not read the refresh result${status}. TRMNL may have removed the completed result. Check the previous output before retrying.`;
	}

	if (context.write) {
		const failure =
			statusCode === undefined
				? `TRMNL network request failed while ${context.operationLabel}.`
				: `TRMNL did not confirm the write while ${context.operationLabel} (HTTP ${statusCode}).`;
		return `${failure} No automatic retry was attempted. ${writeGuidance(context)}`;
	}

	if (statusCode !== undefined && statusCode >= 500) {
		return `TRMNL service failed while ${context.operationLabel} (HTTP ${statusCode}). No automatic retry was attempted; try again later or configure n8n Retry On Fail deliberately.`;
	}

	if (statusCode !== undefined) {
		return `TRMNL API request failed while ${context.operationLabel} (HTTP ${statusCode}). Check the operation inputs and try again.`;
	}

	return `TRMNL network request failed while ${context.operationLabel}. No response was received; check connectivity before trying again.`;
}

function createTrmnlApiError(
	executeFunctions: IExecuteFunctions,
	error: unknown,
	context: TrmnlApiRequestContext,
): NodeApiError {
	const statusCode = getStatusCode(error);
	const retryAfter =
		statusCode === 429 && context.credentialBoundary !== 'asyncCallback'
			? getRetryAfter(error)
			: undefined;
	const networkErrorCode = statusCode === undefined ? getNetworkErrorCode(error) : undefined;
	const reason = statusCode === 422 ? asRecord(asRecord(error)?.body)?.error : undefined;
	const message = getApiErrorMessage(context, statusCode, retryAfter, reason);
	const safeContext: TrmnlApiErrorContext = {
		operation: context.operation,
		operationLabel: context.operationLabel,
		resource: context.resource,
		...(statusCode === undefined ? {} : { statusCode }),
		...(networkErrorCode === undefined ? {} : { networkErrorCode }),
		...(retryAfter === undefined ? {} : { retryAfter }),
	};

	return buildTrmnlApiError(executeFunctions, context.itemIndex, message, safeContext);
}

export function buildTrmnlApiError(
	executeFunctions: IExecuteFunctions,
	itemIndex: number,
	message: string,
	safeContext: TrmnlApiErrorContext,
): NodeApiError {
	const { statusCode } = safeContext;
	const errorResponse: JsonObject = {
		message,
		...(statusCode === undefined ? {} : { statusCode }),
	};
	const apiError = new NodeApiError(nodeForError(executeFunctions.getNode()), errorResponse, {
		httpCode: statusCode === undefined ? undefined : String(statusCode),
		itemIndex,
		message,
	});
	return Object.assign(apiError, {
		trmnlContext: safeContext,
		trmnlSanitized: true,
	});
}

async function requestWithErrorHandling(
	executeFunctions: IExecuteFunctions,
	request: () => Promise<unknown>,
	context: TrmnlApiRequestContext,
): Promise<unknown> {
	try {
		return await request();
	} catch (error) {
		// The HTTP helper can wrap upstream text in a NodeOperationError.
		// Local validation runs before this request boundary.
		throw createTrmnlApiError(executeFunctions, error, context);
	}
}

export function getTrmnlApiErrorContext(error: unknown): TrmnlApiErrorContext | undefined {
	if (!(error instanceof NodeApiError)) {
		return undefined;
	}

	return (error as NodeApiError & { trmnlContext?: TrmnlApiErrorContext }).trmnlContext;
}

export async function resolveAccountCredential(
	ctx: IExecuteFunctions,
	itemIndex: number,
): Promise<ICredentialsDecrypted> {
	// The HTTP helper uses item zero unless it receives the resolved credential.
	let data: ICredentialDataDecryptedObject;
	try {
		data = await ctx.getCredentials<ICredentialDataDecryptedObject>('trmnlAccountApi', itemIndex);
	} catch {
		throw new NodeOperationError(
			nodeForError(ctx.getNode()),
			'Could not resolve the TRMNL Account API credential for this item.',
			{ itemIndex },
		);
	}
	if (typeof data?.apiKey !== 'string' || !data.apiKey.trim()) {
		throw new NodeOperationError(
			nodeForError(ctx.getNode()),
			'The TRMNL Account API key is missing for this item.',
			{ itemIndex },
		);
	}
	return {
		id: 'resolved-per-item',
		name: 'Resolved TRMNL Account credential',
		type: 'trmnlAccountApi',
		data,
	};
}

export async function trmnlAccountApiRequest(
	this: IExecuteFunctions,
	options: IHttpRequestOptions,
	context: Omit<TrmnlApiRequestContext, 'credentialBoundary'>,
	isValidResponse?: (response: unknown) => boolean,
	resolved?: ICredentialsDecrypted,
): Promise<unknown> {
	const credentialsDecrypted =
		resolved ?? (await resolveAccountCredential(this, context.itemIndex));
	const response = await requestWithErrorHandling(
		this,
		async () =>
			await this.helpers.httpRequestWithAuthentication.call(
				this,
				'trmnlAccountApi',
				{
					...options,
					url: `${TRMNL_ACCOUNT_API_BASE_URL}${options.url}`,
					json: options.json ?? true,
				} as IHttpRequestOptions,
				{ credentialsDecrypted },
			),
		{ ...context, credentialBoundary: 'accountApi' },
	);
	if (isValidResponse && !isValidResponse(response)) {
		throw invalidApiResponse(this, context);
	}
	return response;
}

function invalidApiResponse(
	ctx: IExecuteFunctions,
	context: Omit<TrmnlApiRequestContext, 'credentialBoundary'>,
): NodeApiError {
	const { itemIndex, operation, operationLabel, resource } = context;
	let guidance = '';
	if (context.filePhase) guidance = ' ' + fileGuidance(context.filePhase);
	else if (context.pluginPhase) guidance = ' ' + pluginGuidance(context);
	else if (context.profilePhase) guidance = ' ' + profileGuidance(context.profilePhase);
	else if (context.themePhase) guidance = ' ' + themeGuidance(context.themePhase);
	else if (context.devicePhase) guidance = ' ' + deviceGuidance(context);
	else if (context.playlistCheck) guidance = ' ' + playlistCheckGuidance(context.playlistCheck);
	else if (isPlaylistNameCheck(context)) guidance = SAVE_NOT_SENT;
	else if (context.write) guidance = ' ' + writeGuidance(context);
	return buildTrmnlApiError(
		ctx,
		itemIndex,
		`TRMNL returned an invalid response while ${operationLabel}.${guidance}`,
		{ operation, operationLabel, resource },
	);
}

// Keep response headers and unvalidated fields out of workflow items.
export async function requestAccountData<T>(
	ctx: IExecuteFunctions,
	options: IHttpRequestOptions,
	context: Omit<TrmnlApiRequestContext, 'credentialBoundary'>,
	parse: (status: number, data: unknown, body: unknown) => T | undefined,
	resolved?: ICredentialsDecrypted,
): Promise<T> {
	const result = asRecord(
		await trmnlAccountApiRequest.call(
			ctx,
			{
				...options,
				disableFollowRedirect: true,
				returnFullResponse: true,
			},
			context,
			undefined,
			resolved,
		),
	);
	const status = result?.statusCode;
	if (typeof status !== 'number') throw invalidApiResponse(ctx, context);
	// For requests that handle HTTP statuses here, n8n must not replay a 401
	// during authentication or discard Retry-After when throwing a 429.
	if (options.ignoreHttpStatusErrors && (status < 200 || status >= 300)) {
		throw createTrmnlApiError(ctx, result, { ...context, credentialBoundary: 'accountApi' });
	}
	const data = parse(status, asRecord(result?.body)?.data, result?.body);
	if (data === undefined) throw invalidApiResponse(ctx, context);
	return data;
}

export async function trmnlPrivatePluginApiRequest(
	this: IExecuteFunctions,
	options: IHttpRequestOptions,
	context: Omit<TrmnlApiRequestContext, 'credentialBoundary'>,
	credentials: ICredentialDataDecryptedObject,
): Promise<unknown> {
	// The modern HTTP helper has no item-index argument. Supplying the credential
	// already resolved by the action prevents item expressions from falling back
	// to the first input item's Private Plugin endpoint during authentication.
	const credentialsDecrypted: ICredentialsDecrypted = {
		id: 'resolved-per-item',
		name: 'Resolved TRMNL Private Plugin credential',
		type: 'trmnlPrivatePluginApi',
		data: credentials,
	};

	return await requestWithErrorHandling(
		this,
		async () =>
			await this.helpers.httpRequestWithAuthentication.call(
				this,
				'trmnlPrivatePluginApi',
				options,
				{ credentialsDecrypted },
			),
		{ ...context, credentialBoundary: 'privatePlugin' },
	);
}

export async function trmnlPublicApiRequest(
	this: IExecuteFunctions,
	options: IHttpRequestOptions,
	context: Omit<TrmnlApiRequestContext, 'credentialBoundary'>,
): Promise<unknown> {
	return await requestWithErrorHandling(
		this,
		async () =>
			await this.helpers.httpRequest({
				...options,
				url: `${TRMNL_ACCOUNT_API_BASE_URL}${options.url}`,
			}),
		{
			...context,
			credentialBoundary: 'public',
		},
	);
}

export async function requestPublicCatalog<T>(
	ctx: IExecuteFunctions,
	url: '/api/models' | '/api/palettes' | '/api/categories',
	context: Omit<TrmnlApiRequestContext, 'credentialBoundary'>,
	parse: (rows: unknown[]) => T | undefined,
): Promise<T> {
	return requestPublicData(ctx, url, context, (rows) =>
		Array.isArray(rows) && rows.length ? parse(rows) : undefined,
	);
}

export async function requestPublicData<T>(
	ctx: IExecuteFunctions,
	url:
		| '/api/models'
		| '/api/palettes'
		| '/api/categories'
		| '/api/framework'
		| '/api/ips'
		| '/api/firmware'
		| `/api/firmware/${string}`,
	context: Omit<TrmnlApiRequestContext, 'credentialBoundary'>,
	parse: (data: unknown) => T | undefined,
): Promise<T> {
	const result = asRecord(
		await trmnlPublicApiRequest.call(
			ctx,
			{
				method: 'GET',
				url,
				json: true,
				disableFollowRedirect: true,
				returnFullResponse: true,
				ignoreHttpStatusErrors: true,
			},
			context,
		),
	);
	if (typeof result?.statusCode === 'number' && result.statusCode !== 200)
		throw createTrmnlApiError(ctx, result, { ...context, credentialBoundary: 'public' });
	if (result?.statusCode !== 200 || !accepted(result.body)) throw invalidApiResponse(ctx, context);
	const data = parse(result.body.data);
	if (data === undefined) throw invalidApiResponse(ctx, context);
	return data;
}

export async function sendAsyncCallbackRequest(
	this: IExecuteFunctions,
	url: string,
	variables: IDataObject,
	itemIndex: number,
): Promise<void> {
	const context: TrmnlApiRequestContext = {
		credentialBoundary: 'asyncCallback',
		itemIndex,
		resource: 'asyncPolling',
		operation: 'sendCallback',
		operationLabel: 'sending the Async Polling callback',
		target: 'Async Polling callback',
		write: true,
	};
	let response;
	try {
		response = await this.helpers.httpRequest({
			method: 'POST',
			url,
			headers: { 'Content-Type': 'application/json' },
			body: { merge_variables: variables },
			json: true,
			disableFollowRedirect: true,
			returnFullResponse: true,
		});
	} catch (error) {
		throw createTrmnlApiError(this, error, context);
	}
	if (response?.statusCode !== 200 || response.body?.status !== 'ok') {
		throw createTrmnlApiError(this, { statusCode: response?.statusCode }, context);
	}
}
