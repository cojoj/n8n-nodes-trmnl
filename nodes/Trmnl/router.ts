import type { IDataObject, IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { getProfile, updateProfile } from './actions/account';
import { changeAppInstallation, listApps } from './actions/app';
import { changeFeaturedImage } from './actions/featuredImage';
import { uploadImage } from './actions/uploadImage';
import { changeBookingLogo } from './actions/bookingLogo';
import { readBookingEvents } from './actions/bookingEvents';
import { changeBookingCalendar } from './actions/bookingCalendar';
import { changeBookingCollection } from './actions/bookingCollection';
import { listBookingScreens, removeBookingScreen } from './actions/bookingScreens';
import { sendAsyncCallback, type AsyncCallback } from './actions/asyncPolling';
import { changeAuthorError, readAuthor } from './actions/author';
import { getDevice, listDevices, updateDeviceSleepMode } from './actions/device';
import { manageDevice } from './actions/deviceManagement';
import {
	getDeviceForecast,
	getDeviceLogs,
	getDevicePlaylistCoverage,
	getTimeline,
} from './actions/diagnostics';
import { discovery } from './actions/discovery';
import { listDisplayCatalog, listUserThemes } from './actions/displayCatalog';
import {
	changeFleetMaster,
	changeFleetMembership,
	pushFleet,
	readFleet,
	updateFleet,
} from './actions/fleet';
import { readFirmware } from './actions/firmware';
import { getPlatform } from './actions/platform';
import { editPlaylist } from './actions/playlistEdit';
import { transferPluginFiles } from './actions/pluginFiles';
import { readMashup } from './actions/mashup';
import { changeMashup } from './actions/mashupChanges';
import { createMashup } from './actions/mashupCreate';
import { managePlugin } from './actions/pluginManagement';
import { removeTransform } from './actions/pluginTransform';
import { renderMarkup } from './actions/markup';
import { markupVersions } from './actions/markupVersions';
import {
	getPlaylistItemSchedule,
	listPlaylistItemsByDevice,
	listPlaylistItems,
	setPlaylistItemVisibility,
	setPlaylistVisibilityInBulk,
	writePlaylistItemSchedule,
} from './actions/playlistItem';
import {
	getPluginSettingData,
	getPluginSettingDetails,
	getPluginSettingHealthAndLogs,
	getPluginSettingMergeVariables,
	listPluginSettings,
	readPluginSettingMarkup,
	updatePluginSettingData,
	writePluginSettingMarkup,
} from './actions/pluginSetting';
import { getPreview, startPreview } from './actions/preview';
import { getPrivatePluginContent, setPrivatePluginContent } from './actions/privatePlugin';
import { recoverPlugin } from './actions/recovery';
import { getRefresh, startRefresh } from './actions/refresh';
import { savedPlaylist } from './actions/savedPlaylist';
import {
	getBookingConnectUrl,
	readRoomBooking,
	updateBookingSettings,
} from './actions/roomBooking';
import { userTheme } from './actions/userTheme';

export async function routeTrmnlOperation(
	this: IExecuteFunctions,
	itemIndex: number,
	callback?: AsyncCallback,
): Promise<INodeExecutionData[]> {
	const resource = this.getNodeParameter('resource', itemIndex) as string;
	const operation = this.getNodeParameter('operation', itemIndex) as string;

	if (resource === 'pluginSetting' && operation === 'getPreview') {
		return [await getPreview.call(this, itemIndex)];
	}
	if (
		resource === 'pluginSetting' &&
		(operation === 'downloadArchive' ||
			operation === 'getFiles' ||
			operation === 'importFiles' ||
			operation === 'uploadArchive')
	)
		return [await transferPluginFiles(this, itemIndex, operation)];
	const results = await routeJsonOperation.call(this, itemIndex, resource, operation, callback);
	return results.map((json) => ({ json }));
}

async function routeJsonOperation(
	this: IExecuteFunctions,
	itemIndex: number,
	resource: string,
	operation: string,
	callback?: AsyncCallback,
): Promise<IDataObject[]> {
	if (
		resource === 'author' &&
		(operation === 'getAnalytics' ||
			operation === 'listSearchInsights' ||
			operation === 'getUninstallFeedback' ||
			operation === 'listPlugins' ||
			operation === 'listPluginErrors')
	)
		return readAuthor(this, itemIndex, operation);
	if (
		resource === 'author' &&
		(operation === 'hidePluginError' || operation === 'unhidePluginError')
	)
		return [await changeAuthorError(this, itemIndex, operation)];
	if (
		resource === 'roomBooking' &&
		(operation === 'getSummary' ||
			operation === 'getBilling' ||
			operation === 'getSettings' ||
			operation === 'listCalendars' ||
			operation === 'listCollections' ||
			operation === 'listIntegrations')
	)
		return readRoomBooking(this, itemIndex, operation);
	if (resource === 'roomBooking' && operation === 'getConnectUrl')
		return [await getBookingConnectUrl(this, itemIndex)];
	if (resource === 'roomBooking' && (operation === 'getCalendar' || operation === 'listBookings'))
		return readBookingEvents(this, itemIndex, operation);
	if (
		resource === 'roomBooking' &&
		(operation === 'createCalendar' ||
			operation === 'updateCalendar' ||
			operation === 'deleteCalendar' ||
			operation === 'refetchCalendar')
	)
		return [await changeBookingCalendar(this, itemIndex, operation)];
	if (
		resource === 'roomBooking' &&
		(operation === 'createCollection' ||
			operation === 'updateCollection' ||
			operation === 'deleteCollection')
	)
		return [await changeBookingCollection(this, itemIndex, operation)];
	if (
		resource === 'roomBooking' &&
		(operation === 'listCalendarScreens' || operation === 'listCollectionScreens')
	)
		return listBookingScreens(this, itemIndex, operation);
	if (
		resource === 'roomBooking' &&
		(operation === 'removeCalendarScreen' || operation === 'removeCollectionScreen')
	)
		return [await removeBookingScreen(this, itemIndex, operation)];
	if (resource === 'roomBooking' && operation === 'updateSettings')
		return [await updateBookingSettings(this, itemIndex)];
	if (
		resource === 'roomBooking' &&
		(operation === 'uploadLogo' ||
			operation === 'uploadColorLogo' ||
			operation === 'removeLogo' ||
			operation === 'removeColorLogo')
	)
		return [await changeBookingLogo(this, itemIndex, operation)];
	if (resource === 'mashup' && (operation === 'get' || operation === 'getTimeline'))
		return [await readMashup(this, itemIndex, operation)];
	if (resource === 'mashup' && operation === 'create') return [await createMashup(this, itemIndex)];
	if (resource === 'mashup' && (operation === 'update' || operation === 'resetHealth'))
		return [await changeMashup(this, itemIndex, operation)];
	if (resource === 'account' && operation === 'getProfile')
		return [await getProfile(this, itemIndex)];
	if (resource === 'account' && operation === 'updateProfile')
		return [await updateProfile(this, itemIndex)];
	if (resource === 'app' && (operation === 'list' || operation === 'listInstallations'))
		return listApps(this, itemIndex, operation);
	if (resource === 'app' && (operation === 'addFleetDevice' || operation === 'removeFleetDevice'))
		return [await changeFleetMembership(this, itemIndex, operation)];
	if (resource === 'app' && (operation === 'setFleetMaster' || operation === 'removeFleetMaster'))
		return [await changeFleetMaster(this, itemIndex, operation)];
	if (resource === 'app' && (operation === 'pushFleet' || operation === 'pushFleetDevice'))
		return [await pushFleet(this, itemIndex, operation)];
	if (resource === 'app' && (operation === 'getFleet' || operation === 'listFleetDevices'))
		return readFleet(this, itemIndex, operation);
	if (
		resource === 'app' &&
		(operation === 'updateFleetSettings' || operation === 'updateFleetAlerts')
	)
		return [await updateFleet(this, itemIndex, operation)];
	if (resource === 'app' && (operation === 'install' || operation === 'uninstall'))
		return [await changeAppInstallation(this, itemIndex, operation)];
	if (resource === 'asyncPolling' && operation === 'sendCallback' && callback) {
		return [await sendAsyncCallback.call(this, itemIndex, callback)];
	}

	if (
		resource === 'device' &&
		(operation === 'listFirmware' ||
			operation === 'getFirmware' ||
			operation === 'listFlashFirmware')
	)
		return readFirmware(this, itemIndex, operation);
	if (resource === 'platform' && (operation === 'getFramework' || operation === 'getServerIps'))
		return [await getPlatform(this, itemIndex, operation)];
	if (resource === 'device' && (operation === 'listModels' || operation === 'listPalettes'))
		return await listDisplayCatalog(this, itemIndex, operation);

	if (
		((resource === 'pluginCatalog' || resource === 'recipe') && operation === 'install') ||
		(resource === 'pluginSetting' &&
			(operation === 'copy' ||
				operation === 'delete' ||
				operation === 'resetCredentials' ||
				operation === 'update' ||
				operation === 'updateFields'))
	)
		return [await managePlugin(this, itemIndex, resource, operation)];

	if (resource === 'pluginSetting' && operation === 'removeTransform')
		return [await removeTransform(this, itemIndex)];

	if (
		resource === 'pluginSetting' &&
		(operation === 'generateFeaturedImage' || operation === 'removeFeaturedImage')
	)
		return [await changeFeaturedImage(this, itemIndex, operation)];
	if (resource === 'pluginSetting' && operation === 'uploadImage')
		return [await uploadImage(this, itemIndex)];

	if (resource === 'pluginCatalog' || resource === 'recipe')
		return await discovery(this, itemIndex, resource, operation);

	if (resource === 'userTheme' && operation === 'list')
		return await listUserThemes(this, itemIndex);
	if (
		resource === 'userTheme' &&
		(operation === 'create' ||
			operation === 'get' ||
			operation === 'update' ||
			operation === 'import' ||
			operation === 'delete')
	)
		return [await userTheme.call(this, itemIndex, operation)];

	if (resource === 'device' && operation === 'list') {
		return await listDevices.call(this, itemIndex);
	}

	if (resource === 'device' && operation === 'get') {
		return [await getDevice.call(this, itemIndex)];
	}

	if ((resource === 'device' || resource === 'pluginSetting') && operation === 'getTimeline') {
		return [await getTimeline.call(this, itemIndex, resource)];
	}

	if (resource === 'device' && operation === 'getLogs') {
		return [await getDeviceLogs.call(this, itemIndex)];
	}

	if (resource === 'device' && operation === 'getForecast') {
		return [await getDeviceForecast.call(this, itemIndex)];
	}

	if (resource === 'device' && operation === 'getPlaylistCoverage') {
		return [await getDevicePlaylistCoverage.call(this, itemIndex)];
	}

	if (
		resource === 'device' &&
		(operation === 'setAutoAdvance' ||
			operation === 'setFirmwareUpdates' ||
			operation === 'setSleepScreen' ||
			operation === 'setRefreshInterval' ||
			operation === 'updateNotifications' ||
			operation === 'rename' ||
			operation === 'setOrientation' ||
			operation === 'identify')
	) {
		return [await manageDevice.call(this, itemIndex, operation)];
	}

	if (resource === 'device' && operation === 'updateSleepMode') {
		return [await updateDeviceSleepMode.call(this, itemIndex)];
	}

	if (resource === 'savedPlaylist') {
		return await savedPlaylist.call(this, itemIndex, operation);
	}

	if (
		resource === 'playlistItem' &&
		(operation === 'move' ||
			operation === 'setAppearance' ||
			operation === 'resetAppearance' ||
			operation === 'setDuration' ||
			operation === 'addToDevice' ||
			operation === 'duplicate' ||
			operation === 'removeFromDevice' ||
			operation === 'reorder')
	) {
		return [await editPlaylist.call(this, itemIndex, operation)];
	}

	if (resource === 'playlistItem' && operation === 'list') {
		return await listPlaylistItems.call(this, itemIndex);
	}

	if (resource === 'playlistItem' && operation === 'listByDevice') {
		return await listPlaylistItemsByDevice.call(this, itemIndex);
	}

	if (resource === 'playlistItem' && operation === 'getSchedule') {
		return [await getPlaylistItemSchedule.call(this, itemIndex)];
	}

	if (
		resource === 'playlistItem' &&
		(operation === 'replaceSchedule' || operation === 'clearSchedule')
	) {
		return [await writePlaylistItemSchedule.call(this, itemIndex, operation)];
	}

	if (resource === 'playlistItem' && operation === 'setVisibilityInBulk') {
		return [await setPlaylistVisibilityInBulk.call(this, itemIndex)];
	}

	if (resource === 'playlistItem' && operation === 'setVisibility') {
		return [await setPlaylistItemVisibility.call(this, itemIndex)];
	}

	if (resource === 'pluginSetting' && operation === 'list') {
		return await listPluginSettings.call(this, itemIndex);
	}

	if (resource === 'pluginSetting' && operation === 'getDetails') {
		return [await getPluginSettingDetails.call(this, itemIndex)];
	}

	if (resource === 'pluginSetting' && operation === 'getData') {
		return [await getPluginSettingData.call(this, itemIndex)];
	}

	if (resource === 'pluginSetting' && operation === 'getHealthAndLogs') {
		return [await getPluginSettingHealthAndLogs.call(this, itemIndex)];
	}

	if (resource === 'pluginSetting' && operation === 'getMergeVariables') {
		return [await getPluginSettingMergeVariables.call(this, itemIndex)];
	}

	if (resource === 'pluginSetting' && operation === 'updateData') {
		return [await updatePluginSettingData.call(this, itemIndex)];
	}

	if (
		resource === 'pluginSetting' &&
		(operation === 'clearState' || operation === 'enableDebugLogs' || operation === 'resetHealth')
	) {
		return [await recoverPlugin.call(this, itemIndex, operation)];
	}

	if (resource === 'pluginSetting' && operation === 'startRefresh') {
		return [await startRefresh.call(this, itemIndex)];
	}

	if (resource === 'pluginSetting' && operation === 'getRefresh') {
		return [await getRefresh.call(this, itemIndex)];
	}

	if (resource === 'pluginSetting' && operation === 'startPreview') {
		return [await startPreview.call(this, itemIndex)];
	}

	if (
		resource === 'pluginSetting' &&
		(operation === 'listMarkupVersions' ||
			operation === 'getMarkupVersion' ||
			operation === 'restoreMarkupVersion')
	) {
		return [await markupVersions.call(this, itemIndex, operation)];
	}

	if (resource === 'pluginSetting' && operation === 'readMarkup') {
		return [await readPluginSettingMarkup.call(this, itemIndex)];
	}

	if (resource === 'pluginSetting' && operation === 'writeMarkup') {
		return [await writePluginSettingMarkup.call(this, itemIndex)];
	}

	if (resource === 'privatePlugin' && operation === 'setContent') {
		return [await setPrivatePluginContent.call(this, itemIndex)];
	}

	if (resource === 'privatePlugin' && operation === 'getContent') {
		return [await getPrivatePluginContent.call(this, itemIndex)];
	}

	if (resource === 'markup' && operation === 'render') {
		return [await renderMarkup.call(this, itemIndex)];
	}

	throw new NodeOperationError(
		this.getNode(),
		'Unsupported TRMNL operation. Select a valid resource and operation.',
		{ itemIndex },
	);
}
