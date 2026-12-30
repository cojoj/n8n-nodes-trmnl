import type { ICredentialsDecrypted, IExecuteFunctions } from 'n8n-workflow';
import { mashupDetails } from '../helpers/mashup';
import { isDevicePlaylist } from '../helpers/playlist';
import { requestAccountData, type TrmnlApiRequestContext } from '../transport';
import { accepted } from '../utils';

type ReadContext = Pick<TrmnlApiRequestContext, 'resource' | 'operation' | 'target' | 'itemIndex'>;

export function readPlaylistForChange(
	ctx: IExecuteFunctions,
	deviceId: number,
	credential: ICredentialsDecrypted,
	context: ReadContext,
	phase: 'before' | 'after',
) {
	const check =
		context.resource === 'mashup'
			? { operationLabel: 'checking the device playlist', mashupPhase: phase }
			: {
					operationLabel: 'checking the device playlist ' + phase + ' the edit',
					playlistCheck: phase,
				};
	return requestAccountData(
		ctx,
		{
			method: 'GET',
			url: '/api/devices/' + deviceId + '/playlist_items',
			ignoreHttpStatusErrors: true,
		},
		{ ...context, ...check, write: false },
		(status, rows, body) =>
			status === 200 && accepted(body) && isDevicePlaylist(rows, deviceId) && rows.every(accepted)
				? rows
				: undefined,
		credential,
	);
}

export function readMashupForChange(
	ctx: IExecuteFunctions,
	id: number,
	credential: ICredentialsDecrypted,
	context: ReadContext,
	phase: 'before' | 'after',
) {
	const verification =
		context.operation === 'create' ? 'verifying the new mashup' : 'verifying the mashup change';
	return requestAccountData(
		ctx,
		{ method: 'GET', url: '/api/mashups/' + id, ignoreHttpStatusErrors: true },
		{
			...context,
			operationLabel: phase === 'before' ? 'checking the mashup' : verification,
			write: false,
			mashupPhase: phase,
		},
		(status, data, body) =>
			status === 200 && accepted(body) && accepted(data) ? mashupDetails(data, id) : undefined,
		credential,
	);
}
