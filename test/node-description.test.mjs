import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';

import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';

const { NodeHelpers } = createRequire(import.meta.url)('n8n-workflow');

describe('TRMNL node description', () => {
	it('provides icons and a human-facing resource subtitle', () => {
		const { icon, subtitle, version } = new Trmnl().description;

		assert.deepEqual(icon, {
			light: 'file:trmnl.svg',
			dark: 'file:trmnl.dark.svg',
		});
		for (const label of [
			'Account',
			'App',
			'Author',
			'Device',
			'Markup',
			'Platform',
			'Playlist Item',
			'Plugin Catalog',
			'Plugin Setting',
			'Recipe',
			'Room Booking',
			'Private Plugin',
			'Saved Playlist',
		]) {
			assert.match(subtitle, new RegExp(`\\b${label}\\b`));
		}
		assert.doesNotMatch(subtitle, /operation.*resource|resource.*operation/);
		assert.deepEqual(version, [1, 1.1, 1.2, 1.3]);
	});

	it('requires Account API credentials for Device, Playlist Item, and Plugin Setting operations', () => {
		const { credentials, properties } = new Trmnl().description;
		const accountCredential = credentials?.find(
			(credential) => credential.name === 'trmnlAccountApi',
		);

		assert.ok(accountCredential);
		assert.equal(accountCredential.required, true);
		assert.deepEqual(accountCredential.displayOptions, {
			show: {
				resource: [
					'account',
					'app',
					'author',
					'device',
					'markup',
					'mashup',
					'playlistItem',
					'pluginCatalog',
					'pluginSetting',
					'recipe',
					'roomBooking',
					'savedPlaylist',
					'userTheme',
				],
			},
			hide: {
				markupAuthentication: ['none'],
				operation: [
					'listModels',
					'listPalettes',
					'listCategories',
					'listFirmware',
					'getFirmware',
					'listFlashFirmware',
				],
			},
		});

		const resource = properties.find((property) => property.name === 'resource');
		assert.ok(resource && 'options' in resource && resource.options);
		assert.ok(resource.options.some((option) => option.value === 'device'));

		const operation = properties.find(
			(property) =>
				property.name === 'operation' &&
				property.displayOptions?.show?.resource?.includes('device'),
		);
		assert.ok(operation && 'options' in operation && operation.options);
		assert.deepEqual(
			operation.options.map((option) => option.value),
			[
				'get',
				'getFirmware',
				'getForecast',
				'getLogs',
				'getPlaylistCoverage',
				'getTimeline',
				'identify',
				'list',
				'listFirmware',
				'listFlashFirmware',
				'listModels',
				'listPalettes',
				'rename',
				'setAutoAdvance',
				'setFirmwareUpdates',
				'setOrientation',
				'setRefreshInterval',
				'setSleepScreen',
				'updateNotifications',
				'updateSleepMode',
			],
		);

		assert.ok(resource.options.some((option) => option.value === 'playlistItem'));
		const playlistItemOperation = properties.find(
			(property) =>
				property.name === 'operation' &&
				property.displayOptions?.show?.resource?.includes('playlistItem'),
		);
		assert.ok(
			playlistItemOperation && 'options' in playlistItemOperation && playlistItemOperation.options,
		);
		assert.deepEqual(
			playlistItemOperation.options.map((option) => option.value),
			[
				'addToDevice',
				'clearSchedule',
				'duplicate',
				'getSchedule',
				'list',
				'listByDevice',
				'move',
				'removeFromDevice',
				'reorder',
				'replaceSchedule',
				'resetAppearance',
				'setAppearance',
				'setDuration',
				'setVisibility',
				'setVisibilityInBulk',
			],
		);

		assert.ok(resource.options.some((option) => option.value === 'pluginSetting'));
		const pluginSettingOperation = properties.find(
			(property) =>
				property.name === 'operation' &&
				property.displayOptions?.show?.resource?.includes('pluginSetting'),
		);
		assert.ok(
			pluginSettingOperation &&
				'options' in pluginSettingOperation &&
				pluginSettingOperation.options,
		);
		assert.deepEqual(
			pluginSettingOperation.options.map((option) => option.value),
			[
				'clearState',
				'copy',
				'delete',
				'downloadArchive',
				'enableDebugLogs',
				'generateFeaturedImage',
				'getData',
				'getDetails',
				'getFiles',
				'getHealthAndLogs',
				'getMarkupVersion',
				'getMergeVariables',
				'getPreview',
				'getRefresh',
				'getTimeline',
				'importFiles',
				'list',
				'listMarkupVersions',
				'readMarkup',
				'removeFeaturedImage',
				'removeTransform',
				'resetCredentials',
				'resetHealth',
				'restoreMarkupVersion',
				'startPreview',
				'startRefresh',
				'update',
				'updateData',
				'updateFields',
				'uploadArchive',
				'uploadImage',
				'writeMarkup',
			],
		);
	});

	it('uses expression-friendly Playlist Item visibility controls with clear side-effect scope', () => {
		const { properties } = new Trmnl().description;
		const playlistItemId = properties.find((property) => property.name === 'playlistItemId');
		const visible = properties.find((property) => property.name === 'visible');
		const notice = properties.find((property) => property.name === 'playlistItemVisibilityNotice');

		assert.ok(playlistItemId);
		assert.equal(playlistItemId.type, 'string');
		assert.equal(playlistItemId.required, true);
		assert.equal(playlistItemId.noDataExpression, undefined);
		assert.deepEqual(playlistItemId.displayOptions?.show?.operation, [
			'clearSchedule',
			'duplicate',
			'getSchedule',
			'move',
			'removeFromDevice',
			'replaceSchedule',
			'resetAppearance',
			'setAppearance',
			'setDuration',
			'setVisibility',
		]);
		assert.ok(visible);
		assert.equal(visible.type, 'boolean');
		assert.equal(visible.required, true);
		assert.equal(visible.default, true);
		assert.ok(notice);
		assert.match(notice.displayName, /future screen selection/);
		assert.match(notice.displayName, /does not push content/);
	});

	it('exposes only validated minute-of-day Device sleep controls', () => {
		const { properties } = new Trmnl().description;
		const deviceId = properties.find((property) => property.name === 'deviceId');
		const enabled = properties.find((property) => property.name === 'sleepModeEnabled');
		const start = properties.find((property) => property.name === 'sleepStartTime');
		const end = properties.find((property) => property.name === 'sleepEndTime');
		const notice = properties.find((property) => property.name === 'deviceSleepWriteNotice');

		assert.ok(deviceId);
		assert.deepEqual(deviceId.displayOptions?.show?.operation, [
			'get',
			'getForecast',
			'getLogs',
			'getPlaylistCoverage',
			'getTimeline',
			'identify',
			'rename',
			'setAutoAdvance',
			'setFirmwareUpdates',
			'setOrientation',
			'setRefreshInterval',
			'setSleepScreen',
			'updateNotifications',
			'updateSleepMode',
		]);
		assert.ok(enabled);
		assert.equal(enabled.type, 'boolean');
		assert.equal(enabled.default, false);
		for (const property of [start, end]) {
			assert.ok(property);
			assert.equal(property.type, 'number');
			assert.equal(property.typeOptions?.minValue, 0);
			assert.equal(property.typeOptions?.maxValue, 1439);
			assert.deepEqual(property.displayOptions?.show?.sleepModeEnabled, [true]);
		}
		assert.equal(
			properties.some((property) => property.name === 'percentCharged'),
			false,
		);
		assert.equal(
			properties.some((property) => property.name === 'percent_charged'),
			false,
		);
		assert.ok(notice);
		assert.match(notice.displayName, /does not push content/);
		assert.match(notice.displayName, /Force Refresh/);
	});

	it('keeps Plugin Setting identifiers expression-friendly without a dynamic selector', () => {
		const { properties } = new Trmnl().description;
		const pluginId = properties.find((property) => property.name === 'pluginId');
		const pluginSettingUuid = properties.find((property) => property.name === 'pluginSettingUuid');
		const pluginSettingId = properties.find(
			(property) =>
				property.name === 'pluginSettingId' &&
				property.displayOptions?.show?.resource?.includes('pluginSetting'),
		);

		assert.ok(pluginId);
		assert.equal(pluginId.type, 'string');
		assert.equal(pluginId.required, undefined);
		assert.deepEqual(pluginId.displayOptions?.show?.operation, ['list']);
		assert.ok(pluginSettingUuid);
		assert.equal(pluginSettingUuid.type, 'string');
		assert.equal(pluginSettingUuid.required, true);
		assert.deepEqual(pluginSettingUuid.displayOptions?.show?.operation, [
			'getDetails',
			'readMarkup',
			'writeMarkup',
		]);
		assert.ok(pluginSettingId);
		assert.equal(pluginSettingId.type, 'string');
		assert.equal(pluginSettingId.required, true);
		assert.deepEqual(pluginSettingId.displayOptions?.show?.operation, [
			'clearState',
			'enableDebugLogs',
			'getData',
			'getHealthAndLogs',
			'getMarkupVersion',
			'getMergeVariables',
			'getPreview',
			'getRefresh',
			'listMarkupVersions',
			'resetHealth',
			'restoreMarkupVersion',
			'startPreview',
			'startRefresh',
			'updateData',
		]);
		assert.ok(properties.every((property) => property.type !== 'resourceLocator'));
	});

	it('shows the documented filters only for Get Health & Logs', () => {
		const { properties } = new Trmnl().description;
		const level = properties.find((property) => property.name === 'logLevel');
		const limit = properties.find((property) => property.name === 'logLimit');
		for (const field of [level, limit]) {
			assert.deepEqual(field.displayOptions.show, {
				resource: ['pluginSetting'],
				operation: ['getHealthAndLogs'],
			});
		}
		assert.equal(level.default, 'all');
		assert.deepEqual(
			level.options.map((option) => option.value),
			['all', 'debug', 'error', 'info', 'warn'],
		);
		assert.equal(limit.default, 20);
		assert.equal(limit.typeOptions.minValue, 1);
		assert.equal(limit.typeOptions.maxValue, 50);
	});

	it('keeps markup sizes open, expression-friendly, and safe by default', () => {
		const { properties } = new Trmnl().description;
		const markupSize = properties.find((property) => property.name === 'markupSize');

		assert.ok(markupSize);
		assert.equal(markupSize.type, 'string');
		assert.equal(markupSize.default, 'markup_full');
		assert.equal(markupSize.noDataExpression, undefined);
		assert.deepEqual(markupSize.displayOptions?.show?.operation, ['readMarkup', 'writeMarkup']);
		assert.match(markupSize.description ?? '', /returned by Get Details when available/);
	});

	it('offers native fields and JSON modes for Plugin Setting data updates', () => {
		const { properties } = new Trmnl().description;
		const mode = properties.find((property) => property.name === 'pluginSettingDataMode');
		const assignments = properties.find(
			(property) => property.name === 'pluginSettingDataAssignments',
		);
		const json = properties.find((property) => property.name === 'pluginSettingData');

		assert.ok(mode && 'options' in mode && mode.options);
		assert.equal(mode.default, 'json');
		assert.deepEqual(
			mode.options.map((option) => option.value),
			['fields', 'json'],
		);
		assert.deepEqual(mode.displayOptions?.show?.operation, ['updateData']);
		assert.ok(assignments);
		assert.equal(assignments.type, 'assignmentCollection');
		assert.deepEqual(assignments.displayOptions?.show?.pluginSettingDataMode, ['fields']);
		assert.ok(json);
		assert.equal(json.type, 'json');
		assert.deepEqual(json.displayOptions?.hide?.pluginSettingDataMode, ['fields']);

		const updateOperation = new Trmnl().description.properties
			.find(
				(property) =>
					property.name === 'operation' &&
					property.displayOptions?.show?.resource?.includes('pluginSetting'),
			)
			?.options?.find((option) => option.value === 'updateData');
		assert.match(updateOperation?.description ?? '', /supported Plugin Setting/);
		assert.match(json.description ?? '', /Calendar writes from TRMNL Companion/);
	});

	it('keeps saved Plugin Setting Liquid markup literal and explains write semantics', () => {
		const { properties } = new Trmnl().description;
		const markup = properties.find((property) => property.name === 'pluginSettingMarkup');
		const dataNotice = properties.find(
			(property) => property.name === 'pluginSettingDataWriteNotice',
		);
		const markupNotice = properties.find(
			(property) => property.name === 'pluginSettingMarkupWriteNotice',
		);

		assert.ok(markup);
		assert.equal(markup.displayName, 'Liquid Markup');
		assert.equal(markup.noDataExpression, true);
		assert.match(markup.description ?? '', /saved to TRMNL unchanged/);
		assert.ok(dataNotice);
		assert.match(dataNotice.displayName, /Plugin Settings and merge-variable schemas supported/);
		assert.match(dataNotice.displayName, /successful response acknowledges the request/);
		assert.match(dataNotice.displayName, /verify persistence with Get Data/);
		assert.match(dataNotice.displayName, /Companion\/iPhone App provider/);
		assert.match(dataNotice.displayName, /events array/);
		assert.match(dataNotice.displayName, /Webhook Private Plugin/);
		assert.match(dataNotice.displayName, /Private Plugin → Set\/Get Content/);
		assert.match(dataNotice.displayName, /does not Force Refresh/);
		assert.ok(markupNotice);
		assert.match(markupNotice.displayName, /future TRMNL renders/);
		assert.match(markupNotice.displayName, /does not Force Refresh/);
	});

	it('shows Stream Limit only for the stream merge strategy', () => {
		const { properties } = new Trmnl().description;
		const mergeStrategy = properties.find((property) => property.name === 'mergeStrategy');
		assert.ok(mergeStrategy && 'options' in mergeStrategy && mergeStrategy.options);
		const streamStrategy = mergeStrategy.options.find((option) => option.value === 'stream');
		assert.ok(streamStrategy);
		assert.match(streamStrategy.description ?? '', /include every top-level key to retain/);

		const streamLimit = properties.find((property) => property.name === 'streamLimit');
		assert.ok(streamLimit);
		assert.deepEqual(streamLimit.displayOptions, {
			show: {
				resource: ['privatePlugin'],
				operation: ['setContent'],
				mergeStrategy: ['stream'],
			},
		});
	});

	it('offers the current webhook limits for v1.3 and keeps the original choices on saved nodes', () => {
		const { properties } = new Trmnl().description;
		const choices = properties.filter(
			(property) =>
				property.name === 'options' &&
				property.displayOptions.show.resource.includes('privatePlugin'),
		);
		assert.equal(choices.length, 2);
		for (const [index, versions, regular, plus] of [
			[0, [1, 1.1, 1.2], 2048, 5120],
			[1, [1.3], 5120, 10240],
		]) {
			const group = choices[index];
			assert.deepEqual(group.displayOptions.show['@version'], versions);
			const limit = group.options.find((o) => o.name === 'payloadLimit');
			assert.equal(limit.type, 'options');
			assert.equal(limit.default, index === 0 ? regular : 'regular');
			assert.deepEqual(limit.options, [
				{ name: `Regular (${regular / 1024} KB)`, value: index === 0 ? regular : 'regular' },
				{ name: `TRMNL+ (${plus / 1024} KB)`, value: index === 0 ? plus : 'plus' },
			]);
		}
	});

	it('offers native fields and JSON merge variable modes', () => {
		const { properties, version } = new Trmnl().description;
		const modes = properties.filter((property) => property.name === 'mergeVariablesMode');
		assert.deepEqual(version, [1, 1.1, 1.2, 1.3]);
		assert.equal(modes.length, 4);
		assert.deepEqual(
			modes.map((mode) => ({
				default: mode.default,
				version: mode.displayOptions?.show?.['@version'],
			})),
			[
				{ default: 'json', version: [1] },
				{ default: 'fields', version: [1.1] },
				{ default: 'fields', version: [1.2] },
				{ default: 'auto', version: [1.3] },
			],
		);
		for (const mode of modes) {
			assert.ok('options' in mode && mode.options);
			assert.deepEqual(
				mode.options.map((option) => option.value),
				mode.default === 'auto' ? ['auto', 'fields', 'json'] : ['fields', 'json'],
			);
		}

		const assignments = properties.find((property) => property.name === 'mergeVariableAssignments');
		assert.ok(assignments);
		assert.equal(assignments.type, 'assignmentCollection');
		assert.deepEqual(assignments.displayOptions?.show?.mergeVariablesMode, ['fields', 'auto']);

		const json = properties.find((property) => property.name === 'mergeVariables');
		assert.ok(json);
		assert.deepEqual(json.displayOptions?.hide?.mergeVariablesMode, ['fields', 'auto']);
		assert.equal(json.default, '');
		assert.equal(json.placeholder, undefined);
	});

	it('shows a saved JSON notice only when Automatic uses a saved value', () => {
		const description = new Trmnl().description;
		for (const [resource, field, mode] of [
			['privatePlugin', 'mergeVariables', 'mergeVariablesMode'],
			['markup', 'variables', 'variablesMode'],
		]) {
			for (const [params, visible] of [
				[{}, false],
				[{ [field]: '{"name":"old"}' }, true],
				[{ [field]: '={{ $json.variables }}' }, true],
				[{ [field]: '{"name":"old"}', [mode]: 'json' }, false],
			]) {
				const node = { typeVersion: 1.3, parameters: { resource, ...params } };
				const values = NodeHelpers.getNodeParameters(
					description.properties,
					node.parameters,
					true,
					false,
					node,
					description,
				);
				assert.equal(Object.hasOwn(values, field + 'SavedNotice'), visible);
				assert.equal(
					Object.hasOwn(values, 'markupSourceRequiredNotice'),
					resource === 'markup' && !params[field] && !params[mode],
				);
				if (visible) {
					assert.equal(values.mergeVariableAssignments, undefined);
					const edited = NodeHelpers.getNodeParameters(
						description.properties,
						{ ...values, [mode]: 'json' },
						true,
						false,
						node,
						description,
					);
					assert.equal(edited[field], params[field]);
				}
			}
		}
	});

	it('requires the Account API for v1.3 Render and only on explicit selection in older nodes', () => {
		const description = new Trmnl().description;
		function visibleCredentials(typeVersion, parameters) {
			const node = { typeVersion, parameters };
			const values = NodeHelpers.getNodeParameters(
				description.properties,
				parameters,
				true,
				false,
				node,
				description,
			);
			return description.credentials
				.filter((credential) => NodeHelpers.displayParameter(values, credential, node, description))
				.map((credential) => credential.name);
		}
		const render = { resource: 'markup', operation: 'render' };
		for (const version of [1, 1.1, 1.2]) {
			assert.deepEqual(visibleCredentials(version, render), []);
			assert.deepEqual(
				visibleCredentials(version, { ...render, markupAuthentication: 'accountApi' }),
				['trmnlAccountApi'],
			);
		}
		assert.deepEqual(visibleCredentials(1.3, render), ['trmnlAccountApi']);
		assert.deepEqual(
			visibleCredentials(1.3, { resource: 'privatePlugin', operation: 'getContent' }),
			['trmnlPrivatePluginApi'],
		);
	});

	it('keeps Liquid markup literal and preserves each version’s variable sources', () => {
		const { properties } = new Trmnl().description;
		const markup = properties.find((property) => property.name === 'markup');
		const markupSource = properties.find((property) => property.name === 'markupSource');
		const markupInputField = properties.find((property) => property.name === 'markupInputField');
		const notice = properties.find((property) => property.name === 'markupRenderNotice');
		assert.ok(markup);
		assert.equal(markup.displayName, 'Liquid Markup');
		assert.equal(markup.noDataExpression, true);
		assert.deepEqual(markup.displayOptions?.hide?.markupSource, ['inputField']);
		assert.match(markup.description ?? '', /sent to TRMNL unchanged/);
		assert.ok(markupSource && 'options' in markupSource && markupSource.options);
		assert.equal(markupSource.default, 'defineBelow');
		assert.deepEqual(markupSource.displayOptions?.show?.['@version'], [1.2, 1.3]);
		assert.deepEqual(
			markupSource.options.map((option) => option.value),
			['defineBelow', 'inputField'],
		);
		assert.ok(markupInputField);
		assert.equal(markupInputField.default, 'markup');
		assert.equal(markupInputField.noDataExpression, true);
		assert.deepEqual(markupInputField.displayOptions?.show?.markupSource, ['inputField']);
		assert.deepEqual(markupInputField.displayOptions?.show?.['@version'], [1.2, 1.3]);
		assert.ok(notice);
		assert.match(notice.displayName, /Account API key with read access/);
		assert.match(notice.displayName, /does not save markup/);
		assert.match(notice.displayName, /refresh a device/);

		const variablesModes = properties.filter((property) => property.name === 'variablesMode');
		assert.deepEqual(
			variablesModes.map((mode) => ({
				displayName: mode.displayName,
				default: mode.default,
				version: mode.displayOptions?.show?.['@version'],
				options: 'options' in mode ? mode.options?.map((option) => option.value) : undefined,
			})),
			[
				{
					displayName: 'Variables Source',
					default: 'json',
					version: [1, 1.1],
					options: ['fields', 'json'],
				},
				{
					displayName: 'Variables Source',
					default: 'input',
					version: [1.2],
					options: ['input', 'fields', 'json'],
				},
				{
					displayName: 'Variables Source',
					default: 'auto',
					version: [1.3],
					options: ['auto', 'input', 'fields', 'json'],
				},
			],
		);

		const assignments = properties.find((property) => property.name === 'variableAssignments');
		assert.ok(assignments);
		assert.equal(assignments.type, 'assignmentCollection');
		assert.deepEqual(assignments.displayOptions?.show?.variablesMode, ['fields']);

		const variables = properties.find((property) => property.name === 'variables');
		assert.ok(variables);
		assert.deepEqual(variables.displayOptions?.hide?.variablesMode, ['fields', 'input', 'auto']);
		assert.match(variables.description ?? '', /n8n expressions are supported here/);
	});
});
