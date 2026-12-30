import type { IDataObject, IExecuteFunctions, IHttpRequestOptions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { catalogItem, nonEmpty } from '../helpers/discovery';
import { hasSavedJson } from '../helpers/payload';
import { isDevicePlaylist, verifiesInsertion } from '../helpers/playlist';
import {
	allowedInterval,
	fieldsResult,
	formValues,
	instanceChanges,
	matchesChanges,
	positiveId,
	setting,
} from '../helpers/pluginManagement';
import { buildTrmnlApiError, requestAccountData, resolveAccountCredential } from '../transport';
import { accepted, nodeForError, requireNumericId } from '../utils';
import { catalogSelector } from './discovery';

type Resource = 'pluginCatalog' | 'recipe' | 'pluginSetting';
type Operation = 'install' | 'copy' | 'delete' | 'resetCredentials' | 'update' | 'updateFields';
const base = '/api/plugin_settings';

function inputs(
	ctx: IExecuteFunctions,
	itemIndex: number,
	resource: Resource,
	operation: Operation,
) {
	const node = ctx.getNode();
	const fail = (message: string) =>
		new NodeOperationError(nodeForError(node), message, { itemIndex });
	if (node.retryOnFail) throw fail('Turn off Retry On Fail before changing plugin settings.');
	const param = (name: string, fallback = ''): unknown => {
		try {
			return ctx.getNodeParameter(name, itemIndex, fallback);
		} catch {
			throw fail('Could not evaluate the ' + name + ' parameter for this item.');
		}
	};
	const flag = (name: string) => {
		const raw = node.parameters[name];
		if (raw !== undefined && typeof raw !== 'boolean')
			throw fail('Use a fixed switch for device placement and OAuth inheritance.');
		return raw === true;
	};
	const fields = (required: boolean) => {
		const raw = param('pluginFields');
		if (!required && raw === '' && !hasSavedJson(node.parameters.pluginFields)) return {};
		const values = formValues(raw);
		if (!values || (required && !Object.keys(values).length))
			throw fail('Supply Fields as a JSON object with distinct field keynames and string values.');
		return values;
	};
	if (resource === 'pluginCatalog') {
		const source = catalogSelector(ctx, itemIndex, param('catalogPluginId'));
		const name = param('pluginSettingName');
		if (!nonEmpty(name)) throw fail('Supply a Plugin Setting Name.');
		const values = fields(false);
		const body: IDataObject = { name: name.trim() };
		if (Object.keys(values).length) body.fields = values;
		return { source, body };
	}
	if (resource === 'recipe') {
		const source = requireNumericId(ctx, itemIndex, 'Recipe ID', param('recipeId'));
		const body: IDataObject = {};
		if (flag('addRecipeToDevice'))
			body.device_id = requireNumericId(ctx, itemIndex, 'Device ID', param('recipeDeviceId'));
		if (flag('inheritRecipeOAuth')) body.inherit_oauth = true;
		return { source, body };
	}
	const source = requireNumericId(ctx, itemIndex, 'Plugin Setting ID', param('pluginSettingId'));
	if (operation === 'delete' || operation === 'resetCredentials') {
		const reset = operation === 'resetCredentials';
		if (reset && node.parameters.confirmCredentialReset !== true)
			throw fail(
				'Confirm credential removal and permanent deletion of the selected plugin setting.',
			);
		if (!reset && node.parameters.confirmPluginDeletion !== true)
			throw fail(
				'Enable Confirm Plugin Deletion after checking the plugin and its device placements.',
			);
		const name = param('expectedPluginName');
		if (!nonEmpty(name)) throw fail('Supply the exact name from Plugin Setting List.');
		const body: IDataObject = { name };
		if (reset)
			body.plugin_id = requireNumericId(
				ctx,
				itemIndex,
				'Expected Plugin ID',
				param('expectedPluginId'),
			);
		return { source, body };
	}
	if (operation === 'update') {
		const body = instanceChanges(param('pluginChanges'));
		if (!body)
			throw fail(
				'Select one or more valid settings to update. Supply a nonempty name and a supported refresh interval when selected.',
			);
		return { source, body };
	}
	const body: IDataObject = operation === 'updateFields' ? { fields: fields(true) } : {};
	return { source, body };
}

export async function managePlugin(
	ctx: IExecuteFunctions,
	itemIndex: number,
	resource: Resource,
	operation: Operation,
): Promise<IDataObject> {
	const { source, body } = inputs(ctx, itemIndex, resource, operation);
	const credential = await resolveAccountCredential(ctx, itemIndex);
	const context = { resource, operation, itemIndex, target: 'Plugin Setting' };
	const fail = (message: string) =>
		new NodeOperationError(nodeForError(ctx.getNode()), message, { itemIndex });
	const mismatch = () =>
		buildTrmnlApiError(
			ctx,
			itemIndex,
			operation === 'resetCredentials'
				? 'Could not verify the reset. The account credential and setting may be gone. Check authorization and Plugin Setting List before continuing.'
				: 'Could not verify the plugin change. Check Plugin Setting List and the device playlist before repeating it.',
			{ ...context, operationLabel: 'verifying a plugin change' },
		);
	const call = <T>(
		options: IHttpRequestOptions,
		phase: 'before' | 'write' | 'after',
		parse: (data: unknown) => T | undefined,
	) =>
		requestAccountData(
			ctx,
			{ ...options, ignoreHttpStatusErrors: true },
			{
				...context,
				pluginPhase: phase,
				write: phase === 'write',
				operationLabel:
					phase === 'before'
						? 'checking plugin settings'
						: phase === 'after'
							? 'verifying a plugin change'
							: 'changing plugin settings',
			},
			(status, data, envelope) => (status === 200 && accepted(envelope) ? parse(data) : undefined),
			credential,
		);

	const list = (phase: 'before' | 'after') =>
		call({ method: 'GET', url: base }, phase, (data) => {
			if (!Array.isArray(data)) return;
			const items = new Map<number, IDataObject>();
			for (const row of data) {
				if (!accepted(row) || !positiveId(row.id) || items.has(row.id)) return;
				items.set(row.id, row);
			}
			return items;
		});
	const playlist = (id: number, phase: 'before' | 'after') =>
		call({ method: 'GET', url: '/api/devices/' + id + '/playlist_items' }, phase, (data) =>
			isDevicePlaylist(data, id) ? data : undefined,
		);
	const before = await list('before');
	const original = typeof source === 'number' ? setting(before.get(source)) : undefined;
	if (resource === 'pluginSetting' && !original)
		throw fail('Select a Plugin Setting ID from this account.');
	const path = base + '/' + source;
	if (operation === 'delete' || operation === 'resetCredentials') {
		const reset = operation === 'resetCredentials';
		if (!original || original.name !== body.name)
			throw fail(
				'The Plugin Setting ID and expected name do not match. Check Plugin Setting List.',
			);
		if (reset && original.plugin_id !== body.plugin_id)
			throw fail(
				'The Expected Plugin ID does not match this setting. Check plugin_id in Plugin Setting List.',
			);
		await requestAccountData(
			ctx,
			{ method: 'DELETE', url: reset ? path + '/credentials' : path, ignoreHttpStatusErrors: true },
			{
				...context,
				pluginPhase: 'write',
				write: true,
				operationLabel: reset
					? 'removing the plugin credential and setting'
					: 'deleting a plugin setting',
			},
			(status, _data, envelope) =>
				status === 204 && (envelope == null || envelope === '') ? true : undefined,
			credential,
		);
		const remaining = await list('after');
		if (
			remaining.has(original.id) ||
			[...before.keys()].some((id) => id !== original.id && !remaining.has(id))
		)
			throw mismatch();
		return { operation, success: true, id: original.id };
	}
	if (operation === 'updateFields') {
		const result = await call(
			{ method: 'PATCH', url: path + '/settings', body },
			'write',
			fieldsResult,
		);
		return { operation, success: true, id: source, ...result };
	}

	let request: IHttpRequestOptions;
	let pluginId = original?.plugin_id;
	let installMethod: string | undefined;
	let originalPlaylist: IDataObject[] | undefined;
	if (resource === 'pluginCatalog') {
		const plugin = await call({ method: 'GET', url: '/api/plugins/' + source }, 'before', (data) =>
			catalogItem(resource, data, source),
		);
		if (plugin.installable !== true)
			throw fail(
				'Select an installable plugin. Some plugins require authorization in the TRMNL portal.',
			);
		pluginId = plugin.id;
		body.plugin_id = plugin.id;
		request = { method: 'POST', url: base, body };
	} else if (resource === 'recipe') {
		const recipe = await call({ method: 'GET', url: '/api/recipes/' + source }, 'before', (data) =>
			catalogItem(resource, data, source),
		);
		if (typeof recipe.install_method !== 'string')
			throw fail('Check the installation method in Recipe Get.');
		installMethod = recipe.install_method;
		if (
			body.inherit_oauth &&
			(installMethod !== 'oauth_choice' || recipe.share_oauth_config !== true)
		)
			throw fail('This recipe does not offer a shared OAuth connection. Turn off Inherit OAuth.');
		if (installMethod === 'oauth_choice') body.inherit_oauth = body.inherit_oauth === true;
		if (positiveId(body.device_id)) originalPlaylist = await playlist(body.device_id, 'before');
		request = { method: 'POST', url: '/api/recipes/' + source + '/installs', body };
	} else if (operation === 'copy') {
		request = { method: 'POST', url: path + '/copies' };
	} else {
		request = { method: 'PATCH', url: path, body };
	}
	const ack = await call(request, 'write', (data) => {
		if (resource === 'recipe') {
			if (!accepted(data) || data.install_method !== installMethod) return;
			return setting(data.plugin_setting);
		}
		return setting(data);
	});
	if (
		(operation === 'update' ? ack.id !== source : before.has(ack.id)) ||
		(resource !== 'recipe' && ack.plugin_id !== pluginId) ||
		(resource === 'pluginCatalog' && ack.name !== body.name)
	)
		throw mismatch();

	const saved = setting((await list('after')).get(ack.id));
	if (!saved || saved.plugin_id !== ack.plugin_id || saved.name !== ack.name) throw mismatch();
	const output: IDataObject = {
		operation,
		success: true,
		id: saved.id,
		plugin_id: saved.plugin_id,
		name: saved.name,
	};
	if (operation === 'update') {
		if (!original) throw mismatch();
		const expected = { ...body };
		const requested = body.refresh_interval;
		const effective = saved.refresh_interval;
		if (typeof requested === 'number' && effective !== requested) {
			// The API accepts some intervals absent from the options. An unchanged
			// value cannot distinguish a plan adjustment from an ignored write.
			if (
				typeof effective !== 'number' ||
				effective <= requested ||
				effective === original.refresh_interval ||
				ack.refresh_interval !== effective
			)
				throw mismatch();
			expected.refresh_interval = await call(
				{ method: 'GET', url: path + '/details' },
				'after',
				(data) => allowedInterval(data, requested, effective),
			);
			output.requested_refresh_interval = requested;
		}
		if (!matchesChanges(ack, original, expected) || !matchesChanges(saved, original, expected))
			throw mismatch();
		for (const key of Object.keys(body)) {
			if (saved[key] !== ack[key]) throw mismatch();
			output[key] = saved[key];
		}
	}
	if (resource === 'recipe') {
		output.install_method = installMethod;
		if (positiveId(body.device_id)) {
			const rows = await playlist(body.device_id, 'after');
			const placements = rows.filter((row) => row.plugin_setting_id === saved.id);
			if (
				!originalPlaylist ||
				placements.length !== 1 ||
				!verifiesInsertion(originalPlaylist, rows, placements[0].id)
			)
				throw mismatch();
			output.device_id = body.device_id;
			output.playlist_item_id = placements[0].id;
		}
	}
	return output;
}
