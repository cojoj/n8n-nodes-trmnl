import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';

import { isCalendarDate } from '../helpers/diagnostics';
import { nonEmpty } from '../helpers/discovery';
import { requestPublicData } from '../transport';
import { accepted } from '../utils';

function framework(data: unknown): IDataObject | undefined {
	if (!accepted(data) || !nonEmpty(data.latest) || !Array.isArray(data.versions)) return;
	const versions = [];
	const seen = new Set<string>();
	for (const row of data.versions) {
		if (
			!accepted(row) ||
			!nonEmpty(row.version) ||
			seen.has(row.version) ||
			!isCalendarDate(row.released_at)
		)
			return;
		seen.add(row.version);
		versions.push({ version: row.version, released_at: row.released_at });
	}
	if (!seen.has(data.latest)) return;
	return { latest: data.latest, versions };
}

function addresses(values: unknown, ipv6: boolean): values is string[] {
	if (!Array.isArray(values)) return false;
	const seen = new Set<string>();
	for (const value of values) {
		if (typeof value !== 'string') return false;
		// The URL parser checks IPv6 syntax. Exclude hostnames, ports and paths first.
		if (ipv6 ? !/^[a-fA-F0-9:.]+$/.test(value) : !/^\d{1,3}(?:\.\d{1,3}){3}$/.test(value))
			return false;
		try {
			const key = new URL(ipv6 ? 'https://[' + value + ']' : 'https://' + value).hostname;
			if ((!ipv6 && key !== value) || seen.has(key)) return false;
			seen.add(key);
		} catch {
			return false;
		}
	}
	return true;
}

function serverIps(data: unknown): IDataObject | undefined {
	if (!accepted(data) || !addresses(data.ipv4, false) || !addresses(data.ipv6, true)) return;
	if (!data.ipv4.length && !data.ipv6.length) return;
	return { ipv4: data.ipv4, ipv6: data.ipv6 };
}

export async function getPlatform(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: 'getFramework' | 'getServerIps',
): Promise<IDataObject> {
	const versions = operation === 'getFramework';
	return requestPublicData(
		ctx,
		versions ? '/api/framework' : '/api/ips',
		{
			resource: 'platform',
			operation,
			itemIndex,
			target: 'platform',
			operationLabel: versions ? 'reading framework versions' : 'reading server IP addresses',
		},
		versions ? framework : serverIps,
	);
}
