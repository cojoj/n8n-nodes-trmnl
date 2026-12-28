import type { IDataObject, IExecuteFunctions, IHttpRequestOptions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { isCalendarDate } from '../helpers/diagnostics';
import { isTime, isWeek } from '../helpers/playlist';
import {
	accepted,
	matchesSwitch,
	playlistSwitch,
	sameName,
	savedCopy,
	uniqueRows,
} from '../helpers/savedPlaylist';
import { buildTrmnlApiError, requestAccountData, resolveAccountCredential } from '../transport';
import { requireNumericId } from '../utils';

function copies(status: number, value: unknown, body: unknown) {
	if (status !== 200 || !accepted(body)) return;
	return uniqueRows(value, savedCopy);
}

export async function savedPlaylist(
	this: IExecuteFunctions,
	itemIndex: number,
	operation: string,
): Promise<IDataObject[]> {
	const node = this.getNode();
	const fail = (message: string) => new NodeOperationError(node, message, { itemIndex });
	const param = (name: string, fallback = ''): unknown => {
		try {
			return this.getNodeParameter(name, itemIndex, fallback);
		} catch {
			throw fail(`Could not evaluate the ${name} parameter for this item.`);
		}
	};
	const id = (name: string, label: string) => requireNumericId(this, itemIndex, label, param(name));
	const context = (operationLabel: string, write = false) => ({
		itemIndex,
		resource: 'savedPlaylist',
		operation,
		target: 'device, saved playlist or switch',
		operationLabel,
		write,
	});
	const list: IHttpRequestOptions = {
		method: 'GET',
		url: '/api/saved_playlists',
		ignoreHttpStatusErrors: true,
	};
	if (operation === 'list') {
		return await requestAccountData(this, list, context('listing saved playlists'), copies);
	}

	const deviceId = () => id('deviceId', 'Device ID');
	const playlistId = () => id('savedPlaylistId', 'Saved Playlist ID');
	const device = (target: number) => '/api/devices/' + target;
	if (operation === 'listSwitches') {
		const target = deviceId();
		return await requestAccountData(
			this,
			{
				method: 'GET',
				url: device(target) + '/saved_playlist_switches',
				ignoreHttpStatusErrors: true,
			},
			context('listing saved playlist switches'),
			(status, value, body) =>
				status === 200 && accepted(body)
					? uniqueRows(value, (row) => playlistSwitch(row, target))
					: undefined,
		);
	}

	if (node.retryOnFail)
		throw fail('Turn off Retry On Fail before changing saved playlists or switches.');
	const confirm = (key: string, label: string) => {
		if (node.parameters[key] !== true)
			throw fail('Enable ' + label + ' before running this operation.');
	};
	if (operation === 'saveFromDevice') {
		const target = deviceId();
		const raw = param('playlistName');
		if (typeof raw !== 'string' || !raw.trim() || Array.from(raw.trim()).length > 80) {
			throw fail('Enter a Playlist Name of 1 to 80 characters.');
		}
		const name = raw.trim();
		// Reuse the same account for the name check and the write. TRMNL has
		// no atomic create-only endpoint, so concurrent saves can still race.
		const credential = await resolveAccountCredential(this, itemIndex);
		const existingIds = new Set<number>();
		if (node.parameters.allowOverwrite !== true) {
			const existing = await requestAccountData(
				this,
				list,
				context('checking the saved playlist name'),
				copies,
				credential,
			);
			for (const row of existing) {
				if (sameName(row.name, name)) {
					throw fail(
						'A saved playlist already has this name. Choose a different name or enable Allow Overwrite.',
					);
				}
				existingIds.add(row.id);
			}
		}
		const saveContext = context('saving a device playlist', true);
		const saved = await requestAccountData(
			this,
			{
				method: 'POST',
				url: device(target) + '/saved_playlists',
				body: { name },
				ignoreHttpStatusErrors: true,
			},
			saveContext,
			(status, value, body) => {
				if (status !== 200 || !accepted(body)) return;
				const result = savedCopy(value);
				// Only the duplicate check tolerates spelling variants.
				return result?.name === name ? result : undefined;
			},
			credential,
		);
		if (existingIds.has(saved.id)) {
			throw buildTrmnlApiError(
				this,
				itemIndex,
				'TRMNL returned an existing saved playlist ID. A saved copy may have been overwritten. Check Saved Playlist List before sending another request.',
				saveContext,
			);
		}
		return [saved];
	}
	if (operation === 'restoreToDevice') {
		confirm('confirmRestore', 'Confirm Restore');
		const target = deviceId();
		const saved_playlist_id = playlistId();
		const result = await requestAccountData(
			this,
			{
				method: 'POST',
				url: device(target) + '/saved_playlist_restores',
				body: { saved_playlist_id },
				ignoreHttpStatusErrors: true,
			},
			context('restoring a saved playlist', true),
			(status, value, body) =>
				status === 202 &&
				accepted(body) &&
				accepted(value) &&
				(value.device_id === undefined || value.device_id === target) &&
				(value.saved_playlist_id === undefined || value.saved_playlist_id === saved_playlist_id) &&
				value.queued === true
					? { device_id: target, saved_playlist_id, queued: true }
					: undefined,
		);
		return [result];
	}
	if (operation === 'createSwitch') {
		const target = deviceId();
		const at_time = param('atTime');
		if (!isTime(at_time)) throw fail('Use HH:MM in the TRMNL account time zone for Switch Time.');
		const body: IDataObject = { saved_playlist_id: playlistId(), at_time };
		const frequency = param('switchFrequency', 'weekly');
		if (frequency === 'weekly') {
			const days = param('weekDays');
			if (!isWeek(days))
				throw fail('Select one or more distinct weekdays from Sunday (0) to Saturday (6).');
			body.week_days = days;
		} else if (frequency === 'yearly') {
			const start = param('yearlyDate');
			const end = param('yearlyUntilDate');
			if (!isCalendarDate(start) || !isCalendarDate(end) || start.slice(5) === end.slice(5)) {
				throw fail(
					'Use valid YYYY-MM-DD dates with different month and day combinations for Start Date and Return Date.',
				);
			}
			body.yearly_date = start;
			body.yearly_until_date = end;
		} else {
			throw fail('Select Weekly or Yearly for Frequency.');
		}
		const result = await requestAccountData(
			this,
			{
				method: 'POST',
				url: device(target) + '/saved_playlist_switches',
				body,
				ignoreHttpStatusErrors: true,
			},
			context('creating a saved playlist switch', true),
			(status, value, envelope) => {
				if (status !== 200 || !accepted(envelope)) return;
				const row = playlistSwitch(value, target);
				return row && matchesSwitch(row, body) ? row : undefined;
			},
		);
		return [result];
	}
	if (operation === 'delete' || operation === 'deleteSwitch') {
		const isSwitch = operation === 'deleteSwitch';
		if (isSwitch) confirm('confirmDeleteSwitch', 'Confirm Delete Switch');
		else confirm('confirmDeletePlaylist', 'Confirm Delete');
		const target = isSwitch ? deviceId() : undefined;
		const key = isSwitch ? id('switchId', 'Switch ID') : playlistId();
		const url = target
			? device(target) + '/saved_playlist_switches/' + key
			: '/api/saved_playlists/' + key;
		const result = await requestAccountData(
			this,
			{ method: 'DELETE', url, ignoreHttpStatusErrors: true },
			context(isSwitch ? 'deleting a saved playlist switch' : 'deleting a saved playlist', true),
			(status, _value, body) =>
				status === 204 && (body == null || body === '')
					? { id: key, ...(target ? { device_id: target } : {}), deleted: true }
					: undefined,
		);
		return [result];
	}
	throw fail('Select a supported Saved Playlist operation.');
}
