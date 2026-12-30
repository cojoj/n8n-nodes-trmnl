import type { TrmnlApiRequestContext } from '../transport';

type Context = Omit<TrmnlApiRequestContext, 'credentialBoundary'>;

// A rejected verification read says nothing about the previous write.
// Keep ambiguous outcomes (including HTTP 408) separate from explicit refusals.
function rejected(phase: string | undefined, status?: number) {
	return (
		phase === 'write' &&
		status !== undefined &&
		[400, 401, 403, 404, 405, 409, 412, 413, 415, 422, 429].includes(status)
	);
}

export function describeRetryAfter(retryAfter: string, action = 'Retry'): string {
	return /^\d+$/.test(retryAfter)
		? ` ${action} after ${retryAfter} seconds, as directed by the Retry-After header.`
		: ` ${action} at or after ${retryAfter}, as directed by the Retry-After header.`;
}

function themeGuidance(phase: 'before' | 'write' | 'after', status?: number) {
	if (phase === 'before') return 'No theme write was sent for this item. Leave Retry On Fail off.';
	if (rejected(phase, status)) return 'TRMNL rejected the theme change. Leave Retry On Fail off.';
	return 'The change may have been applied. Check User Theme List and Get before another write. Leave Retry On Fail off.';
}

function deviceGuidance(context: Context, statusCode?: number) {
	if (context.devicePhase === 'before') return 'No device write was sent for this item.';
	if (rejected(context.devicePhase, statusCode))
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
	if (operation === 'resetCredentials')
		return 'The account credential and plugin setting may be gone. Check authorization and Plugin Setting List before continuing. Leave Retry On Fail off.';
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

// A verification failure can follow a successful write. Use the same guidance
// for missing or malformed responses as for HTTP errors without a known cause.
export function changeGuidance(context: Context, status?: number) {
	if (context.resource === 'author' && context.write) {
		if (rejected('write', status))
			return 'TRMNL rejected the visibility change. Check the Account API permissions and the error row.';
		return 'Visibility may have changed. Check List Plugin Errors before another request. Leave Retry On Fail off.';
	}
	if (context.screenPhase) {
		if (context.screenPhase === 'before') return 'No screen removal was sent for this item.';
		if (rejected(context.screenPhase, status))
			return 'TRMNL rejected the removal. Leave Retry On Fail off.';
		return 'The screen may already be detached. Check the assignment in Room Booking before repeating the request. Leave Retry On Fail off.';
	}
	if (context.mashupPhase) {
		if (context.mashupPhase === 'before') return 'No mashup change was sent.';
		if (context.operation === 'create')
			return rejected(context.mashupPhase, status)
				? 'TRMNL rejected the new playlist item. Leave Retry On Fail off.'
				: 'The new item may already be visible. Check Playlist Item List by Device before repeating it. Leave Retry On Fail off.';
		if (context.mashupPhase === 'write' && status === 409)
			return 'Version conflict. Check Mashup Get and review the current positions.';
		if (rejected(context.mashupPhase, status))
			return 'TRMNL rejected the mashup change. Leave Retry On Fail off.';
		return 'The change may have been applied. Check Mashup Get before repeating it. Leave Retry On Fail off.';
	}
	if (context.filePhase) return fileGuidance(context.filePhase);
	if (context.profilePhase) return profileGuidance(context.profilePhase);
	if (context.pluginPhase) return pluginGuidance(context);
	if (context.themePhase) return themeGuidance(context.themePhase, status);
	if (context.devicePhase) return deviceGuidance(context, status);
	return;
}

function advice(context: Context, status: number | undefined, retryAfter: string | undefined) {
	const denied = status === 401 || status === 403;
	if (context.resource === 'author' && context.write && retryAfter)
		return describeRetryAfter(retryAfter, 'Check the error list');
	if (context.screenPhase) {
		if (retryAfter) return describeRetryAfter(retryAfter, 'Check the assignment');
		if (denied) return ' Check read and apps access for this account.';
		return '';
	}
	if (context.mashupPhase) {
		if (retryAfter) return describeRetryAfter(retryAfter, 'Check the mashup');
		if (denied) return ' Check read and content access for this account and target.';
		if (status === 422) return ' Check the mashup settings.';
		return '';
	}
	if (context.profilePhase) {
		if (retryAfter) return describeRetryAfter(retryAfter, 'Check the profile');
		if (denied) return ' Check profile access for this Account API key.';
		if (status === 422) return ' Check the selected values in TRMNL.';
	} else if (context.pluginPhase) {
		if (retryAfter) return describeRetryAfter(retryAfter, 'Check the plugin');
		if (denied)
			return context.operation === 'delete' || context.operation === 'resetCredentials'
				? ' Check read and delete access for this account and target.'
				: ' Check read and content access for this account and target.';
		if (status === 422)
			return context.operation === 'removeTransform'
				? ' Check that the private plugin can be saved.'
				: ' Check the selected plugin and field values.';
	} else if (context.themePhase) {
		if (retryAfter) return describeRetryAfter(retryAfter, 'Check the theme');
		if (denied) return ' Check Account API access to user themes.';
		if (status === 404) return ' Check the theme ID.';
		if (status === 422)
			return context.operation === 'import'
				? ' Check the share token and unique name.'
				: ' Check the theme name and settings.';
	} else if (context.devicePhase) {
		if (retryAfter) return describeRetryAfter(retryAfter, 'Check the device');
		if (status === 403)
			return ' Check ' + (context.write ? 'devices' : 'read') + ' access to this device.';
		if (status === 401) return ' Check the Account API credential.';
		if (status === 404) return ' Check the device ID.';
	}
	return '';
}

export function changeFailure(
	context: Context,
	statusCode: number | undefined,
	retryAfter: string | undefined,
) {
	const guidance = changeGuidance(context, statusCode);
	if (!guidance) return;
	const status = statusCode === undefined ? '' : ' (HTTP ' + statusCode + ')';
	const prefix = 'TRMNL request failed while ' + context.operationLabel + status + '.';
	if (context.filePhase)
		return (
			prefix +
			' ' +
			guidance +
			(retryAfter ? describeRetryAfter(retryAfter, 'Check the plugin') : '')
		);
	return prefix + advice(context, statusCode, retryAfter) + ' ' + guidance;
}
