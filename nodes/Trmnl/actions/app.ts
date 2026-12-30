import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';

import { isTimestamp } from '../helpers/diagnostics';
import { nonEmpty } from '../helpers/discovery';
import { requestAccountData } from '../transport';
import { accepted } from '../utils';

type Operation = 'list' | 'listInstallations';
const installationId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function appRows(data: unknown, installations: boolean) {
	if (!Array.isArray(data)) return;
	const items: IDataObject[] = [];
	const seen = new Set<string>();
	for (const row of data) {
		if (!accepted(row) || !nonEmpty(row.app_key) || !nonEmpty(row.name)) return;
		const { app_key, name, id, summary, created_at, installed, tagline } = row;
		if (installations) {
			if (
				!nonEmpty(id) ||
				!installationId.test(id) ||
				seen.has(id.toLowerCase()) ||
				!isTimestamp(created_at) ||
				(summary !== null && typeof summary !== 'string')
			)
				return;
			seen.add(id.toLowerCase());
			items.push({ id, app_key, name, summary, created_at });
		} else {
			if (seen.has(app_key) || typeof installed !== 'boolean' || typeof tagline !== 'string')
				return;
			seen.add(app_key);
			items.push({ app_key, name, tagline, installed });
		}
	}
	return items;
}

export async function listApps(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: Operation,
): Promise<IDataObject[]> {
	const installations = operation === 'listInstallations';
	return requestAccountData(
		ctx,
		{
			method: 'GET',
			url: installations ? '/api/apps/installations' : '/api/apps',
			ignoreHttpStatusErrors: true,
		},
		{
			resource: 'app',
			operation,
			itemIndex,
			target: 'app',
			operationLabel: installations ? 'listing app installations' : 'listing available apps',
		},
		(status, data, body) =>
			status === 200 && accepted(body) ? appRows(data, installations) : undefined,
	);
}
