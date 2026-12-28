import type {
	IAuthenticateGeneric,
	ICredentialTestFunction,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class TrmnlAccountApi implements ICredentialType {
	name = 'trmnlAccountApi';

	displayName = 'TRMNL Account API';

	icon = {
		light: 'file:../nodes/Trmnl/trmnl.svg',
		dark: 'file:../nodes/Trmnl/trmnl.dark.svg',
	} as const;

	documentationUrl = 'https://docs.trmnl.com/go/private-api/account';

	properties: INodeProperties[] = [
		{
			displayName:
				'Grant read for queries and Markup Render, content for plugin and playlist changes, or devices for sleep controls. Save From Device needs read and content by default. Playlist edits also need read access. Remove From Device needs delete access. The test only lists devices.',
			name: 'accountApiNotice',
			type: 'notice',
			default: '',
		},
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: {
				password: true,
			},
			default: '',
			required: true,
			placeholder: 'trmnl_xxxxxx',
			description:
				'Use a scoped trmnl_ key from account settings. Legacy user_ keys work on supported endpoints. A developer license is required. Markup Render requires read access. Do not enter a Private Plugin UUID here.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestFunction = async function (credential) {
		const key = credential.data?.apiKey;
		if (typeof key !== 'string' || !key.trim()) {
			return { status: 'Error', message: 'Enter a TRMNL Account API key.' };
		}
		try {
			// eslint-disable-next-line @n8n/community-nodes/no-deprecated-workflow-functions -- ICredentialTestFunctions exposes request only. The declarative test cannot distinguish a missing scope from other 403 responses.
			const response = await this.helpers.request({
				method: 'GET',
				uri: 'https://trmnl.com/api/devices',
				headers: { Authorization: `Bearer ${key}` },
				followRedirect: false,
				resolveWithFullResponse: true,
				simple: false,
				json: true,
			});
			if (response.statusCode === 200 && Array.isArray(response.body?.data)) {
				return { status: 'OK', message: 'TRMNL accepted the key for device reads.' };
			}

			// A scoped key can be valid for writes only. A generic 403 proves nothing.
			const error = response.body?.error;
			if (
				response.statusCode === 403 &&
				typeof error === 'string' &&
				/^(?:missing (?:scope|capability|permission): read|this (?:api )?key (?:requires|is missing) the read (?:scope|capability|permission))\.?$/i.test(
					error.trim(),
				)
			) {
				return {
					status: 'OK',
					message: 'TRMNL reported missing read access. Write permissions were not tested.',
				};
			}
			if (response.statusCode === 401) {
				return { status: 'Error', message: 'TRMNL rejected the Account API key.' };
			}
		} catch {
			return { status: 'Error', message: 'Could not reach TRMNL to test this key.' };
		}
		return {
			status: 'Error',
			message: 'TRMNL did not confirm access. Check the key and its permissions.',
		};
	};
}
