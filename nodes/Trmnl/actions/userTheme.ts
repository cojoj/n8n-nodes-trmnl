import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import {
	matchesThemeSettings,
	parseTheme,
	sameSettings,
	shareToken,
	themeSettings,
} from '../helpers/userTheme';
import { buildTrmnlApiError, requestAccountData, resolveAccountCredential } from '../transport';
import { isObject, nodeForError, requireNumericId } from '../utils';
import { readThemes } from './displayCatalog';

type Operation = 'get' | 'create' | 'import' | 'update' | 'delete';
const base = '/api/user_themes';

function readRequest(ctx: IExecuteFunctions, itemIndex: number, operation: Operation) {
	const node = ctx.getNode();
	const fail = (message: string) =>
		new NodeOperationError(nodeForError(node), message, { itemIndex });
	if (operation !== 'get' && node.retryOnFail)
		throw fail('Turn off Retry On Fail before changing user themes.');
	const param = (name: string, fallback: string | boolean = ''): unknown => {
		try {
			return ctx.getNodeParameter(name, itemIndex, fallback);
		} catch {
			throw fail('Could not evaluate the ' + name + ' parameter for this item.');
		}
	};
	const id =
		operation === 'create' || operation === 'import'
			? undefined
			: requireNumericId(ctx, itemIndex, 'Theme ID', param('themeId'));
	const body: IDataObject = {};
	if (operation === 'delete' && node.parameters.confirmDeleteTheme !== true)
		throw fail('Enable Confirm Deletion to permanently delete this user theme.');
	if (operation === 'create' || operation === 'import' || operation === 'update') {
		const name = param('themeName');
		if (typeof name !== 'string' || (operation !== 'update' && !name.trim()))
			throw fail('Supply a nonempty Theme Name.');
		if (name.trim()) body.name = name.trim();
		if (operation === 'import') {
			const token = shareToken(param('themeShare'));
			if (!token) throw fail('Supply a TRMNL theme share link or token.');
			body.token = token;
		}
		const replace = node.parameters.replaceThemeSettings;
		if (operation === 'update' && replace !== undefined && typeof replace !== 'boolean')
			throw fail('Set Replace Settings to a fixed boolean.');
		if (operation === 'create' || (operation === 'update' && replace === true)) {
			const settings = themeSettings(param('themeSettings', operation === 'create' ? '{}' : ''));
			if (!settings.ok) throw fail(settings.error);
			body.settings = settings.value;
		}
		if (!Object.keys(body).length) throw fail('Supply a Theme Name or enable Replace Settings.');
	}
	const includeScss = operation === 'get' && param('includeThemeScss', false);
	if (typeof includeScss !== 'boolean') throw fail('Include SCSS must be a boolean.');
	return { id, body, includeScss };
}

export async function userTheme(
	this: IExecuteFunctions,
	itemIndex: number,
	operation: Operation,
): Promise<IDataObject> {
	const { id, body, includeScss } = readRequest(this, itemIndex, operation);
	const credential = await resolveAccountCredential(this, itemIndex);
	const context = { resource: 'userTheme', target: 'user theme', operation, itemIndex };
	const verify = {
		...context,
		themePhase: 'after' as const,
		operationLabel: 'verifying the user theme',
	};
	const mismatch = () =>
		buildTrmnlApiError(
			this,
			itemIndex,
			'TRMNL did not confirm the change. Check User Theme List and Get before another write.',
			verify,
		);
	const read = (themeId: number, after = false) =>
		requestAccountData(
			this,
			{ method: 'GET', url: base + '/' + themeId, ignoreHttpStatusErrors: true },
			after
				? verify
				: {
						...context,
						themePhase: operation === 'update' ? 'before' : undefined,
						operationLabel: 'reading the user theme',
					},
			(status, data, envelope) => {
				const theme = parseTheme(status, data, envelope, includeScss);
				return theme?.id === themeId ? theme : undefined;
			},
			credential,
		);
	if (operation === 'get' && id !== undefined) return await read(id);

	const write = { ...context, write: true, themePhase: 'write' as const };
	if (operation === 'delete' && id !== undefined) {
		await requestAccountData(
			this,
			{ method: 'DELETE', url: base + '/' + id, ignoreHttpStatusErrors: true },
			{ ...write, operationLabel: 'deleting the user theme' },
			(status, _data, response) =>
				status === 204 && (response == null || response === '') ? true : undefined,
			credential,
		);
		const remaining = await readThemes(this, verify, credential);
		if (remaining.some((theme) => theme.id === id)) throw mismatch();
		return { success: true, operation, id };
	}

	const before = id === undefined ? undefined : await read(id);
	const ack = await requestAccountData(
		this,
		{
			method: operation === 'update' ? 'PATCH' : 'POST',
			url: operation === 'import' ? base + '/imports' : before ? base + '/' + before.id : base,
			body,
			ignoreHttpStatusErrors: true,
		},
		{
			...write,
			operationLabel:
				operation === 'update'
					? 'updating the user theme'
					: operation === 'import'
						? 'importing the user theme'
						: 'creating the user theme',
		},
		(status, data, envelope) => {
			const theme = parseTheme(status, data, envelope);
			if (!theme || theme.name !== (body.name ?? before?.name)) return;
			if (isObject(body.settings) && !matchesThemeSettings(body.settings, theme.settings)) return;
			if (
				before &&
				(theme.id !== before.id ||
					theme.theme_ref !== before.theme_ref ||
					(!body.settings && !sameSettings(before.settings, theme.settings)))
			)
				return;
			return theme;
		},
		credential,
	);
	const after = await read(ack.id, true);
	if (
		after.name !== ack.name ||
		after.theme_ref !== ack.theme_ref ||
		!sameSettings(after.settings, ack.settings)
	)
		throw mismatch();
	return {
		success: true,
		operation,
		id: after.id,
		name: after.name,
		theme_ref: after.theme_ref,
		settings: after.settings,
	};
}
