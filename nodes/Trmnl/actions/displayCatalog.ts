import type { ICredentialsDecrypted, IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import type { Appearance } from '../helpers/appearance';
import {
	requestAccountData,
	requestPublicCatalog,
	type TrmnlApiRequestContext,
} from '../transport';
import { accepted } from '../utils';

type Context = Omit<TrmnlApiRequestContext, 'credentialBoundary'>;
type Model = IDataObject & { name: string; palette_ids: string[] };

function named(value: unknown): value is string {
	return typeof value === 'string' && value.trim().length > 0;
}

function readModels(ctx: IExecuteFunctions, context: Context) {
	return requestPublicCatalog(ctx, '/api/models', context, (rows) => {
		const models: Model[] = [];
		const names = new Set<string>();
		for (const row of rows) {
			if (!accepted(row) || !named(row.name) || names.has(row.name)) return;
			const ids: unknown = row.palette_ids === undefined ? [] : row.palette_ids;
			if (!Array.isArray(ids) || !ids.every(named) || new Set(ids).size !== ids.length) return;
			names.add(row.name);
			models.push({ ...row, name: row.name, palette_ids: ids });
		}
		return models;
	});
}

async function modelPalettes(ctx: IExecuteFunctions, context: Context, model: string) {
	const models = await readModels(ctx, {
		...context,
		target: 'model catalog',
		operationLabel: 'looking up the display model',
	});
	const match = models.find((entry) => entry.name === model);
	if (!match)
		throw new NodeOperationError(
			ctx.getNode(),
			'Unknown model. Use the name from Device List Models.',
			{ itemIndex: context.itemIndex },
		);
	return match.palette_ids;
}

export async function listDisplayCatalog(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: 'listModels' | 'listPalettes',
): Promise<IDataObject[]> {
	const context = {
		resource: 'device',
		operation,
		itemIndex,
		target: 'display catalog',
		operationLabel: 'listing device models',
	};
	if (operation === 'listModels') return await readModels(ctx, context);
	let model: unknown;
	try {
		model = ctx.getNodeParameter('modelName', itemIndex, '');
	} catch {
		throw new NodeOperationError(ctx.getNode(), 'Could not evaluate Model Name.', { itemIndex });
	}
	if (typeof model !== 'string')
		throw new NodeOperationError(ctx.getNode(), 'Model Name must be a string.', { itemIndex });
	const ids = model.trim() ? await modelPalettes(ctx, context, model.trim()) : undefined;
	if (ids?.length === 0) return [];
	return await requestPublicCatalog(
		ctx,
		'/api/palettes',
		{ ...context, operationLabel: 'listing palettes' },
		(rows) => {
			const palettes = new Map<string, IDataObject>();
			for (const row of rows) {
				if (!accepted(row) || !named(row.id) || !named(row.name) || palettes.has(row.id)) return;
				palettes.set(row.id, row);
			}
			if (!ids) return [...palettes.values()];
			const ordered: IDataObject[] = [];
			for (const id of ids) {
				const palette = palettes.get(id);
				if (!palette) return;
				ordered.push(palette);
			}
			return ordered;
		},
	);
}

export function readThemes(
	ctx: IExecuteFunctions,
	context: Context,
	credential?: ICredentialsDecrypted,
) {
	return requestAccountData(
		ctx,
		{ method: 'GET', url: '/api/user_themes', ignoreHttpStatusErrors: true },
		context,
		(status, data, body) => {
			if (status !== 200 || !accepted(body) || !Array.isArray(data)) return;
			const themes = [];
			const ids = new Set<number>();
			const refs = new Set<string>();
			for (const row of data) {
				if (
					!accepted(row) ||
					typeof row.id !== 'number' ||
					!Number.isSafeInteger(row.id) ||
					row.id <= 0 ||
					!named(row.name) ||
					!named(row.theme_ref) ||
					ids.has(row.id) ||
					refs.has(row.theme_ref)
				)
					return;
				ids.add(row.id);
				refs.add(row.theme_ref);
				themes.push({ id: row.id, name: row.name, theme_ref: row.theme_ref });
			}
			return themes;
		},
		credential,
	);
}

export async function listUserThemes(ctx: IExecuteFunctions, itemIndex: number) {
	return await readThemes(ctx, {
		resource: 'userTheme',
		operation: 'list',
		itemIndex,
		target: 'user themes',
		operationLabel: 'listing user themes',
	});
}

export async function checkAppearance(
	ctx: IExecuteFunctions,
	context: Context,
	credential: ICredentialsDecrypted,
	deviceId: number,
	patch: Appearance,
) {
	const { itemIndex } = context;
	const read = { ...context, write: false, playlistCheck: 'before' as const };
	if (patch.palette_id) {
		const model = await requestAccountData(
			ctx,
			{ method: 'GET', url: '/api/devices/' + deviceId, ignoreHttpStatusErrors: true },
			{ ...read, target: 'device', operationLabel: 'checking the device model' },
			(status, data, body) =>
				status === 200 &&
				accepted(body) &&
				accepted(data) &&
				data.id === deviceId &&
				named(data.model)
					? data.model
					: undefined,
			credential,
		);
		const ids = await modelPalettes(ctx, read, model);
		if (!ids.includes(patch.palette_id))
			throw new NodeOperationError(
				ctx.getNode(),
				'The palette is unavailable for this model. Check Device List Palettes.',
				{ itemIndex },
			);
	}
	if (patch.theme && !['none', 'dark', 'black-and-yellow', 'white-and-red'].includes(patch.theme)) {
		const themes = await readThemes(
			ctx,
			{ ...read, target: 'user themes', operationLabel: 'checking the user theme' },
			credential,
		);
		if (!themes.some((theme) => theme.theme_ref === patch.theme))
			throw new NodeOperationError(
				ctx.getNode(),
				'Unknown theme. Use a built-in theme or theme_ref from User Theme List.',
				{ itemIndex },
			);
	}
}
