# TRMNL API coverage

The node maps **133 of 182** REST operations. **49** remain open.

Use the [official reference](https://trmnl.com/api-docs.md) to look up an
operation ID. The tables count each HTTP method and path once. The action
column uses saved n8n resource and operation values. An action can support
a subset of the fields on a route. For example, bulk playlist updates
support visibility. See the [manual test matrix](manual-test-matrix.md)
for test scenarios.

Private Plugin webhooks, Polling and Async Polling use separate contracts.
They are outside this REST inventory.

## Check the tables

Run `pnpm test` to check the action names against the built node offline.
To check the method, path and operation ID against the current reference,
run these commands from the repository root after the build.

```bash
reference=$(mktemp)
curl --fail --silent --show-error https://trmnl.com/api-docs.md -o "$reference"
TRMNL_API_REFERENCE="$reference" node --test test/api-coverage.test.mjs
rm "$reference"
```

Add each new route once. Move a row to the mapped table when its action
ships. A mapping records the main action for the route. It excludes
supporting calls such as reads before and after a write.

## Open work

The outstanding table gives a prerequisite for each missing operation.

- **Access** — TRMNL returned HTTP 403 for these reads with the Account
  API. Check provider support before adding them.
- **Installation**, **Connection** and **Plugin configuration** — these
  flows need installation state, provider consent or configuration data
  from restricted reads. A blocked read does not establish a write result.
- **Playlist** — use isolated devices with content safe to display.
  Clearing or replacing a playlist can lose item IDs and schedules.
- **Hardware** — use a test device for setup, device credentials and
  ownership changes. Keep device keys out of workflow results.
- **OAuth** — migration needs an eligible first-party client.
- **Guest booking** — use a test room with a working public booking token.
- **Provider** — use a disposable connected account and writable calendar.
- **Billing** — the first screen assignment can start billing.
- **Development** — use a development plugin with a cleanup plan.
  The reference lists no delete operation for authored plugins.

## Outstanding operations

<!-- prettier-ignore -->
| Operation ID | Method and path | Prerequisite |
| --- | --- | --- |
| `getDisplay` | `GET /api/display` | Hardware |
| `getCurrentScreen` | `GET /api/display/current` | Hardware |
| `createDeviceLog` | `POST /api/log` | Hardware |
| `setupDevice` | `GET /api/setup` | Hardware |
| `migrateToOauth` | `POST /api/oauth/migrations` | OAuth |
| `listPublicBookingEvents` | `GET /api/book/{token}/events` | Guest booking |
| `createPublicBooking` | `POST /api/book/{token}/bookings` | Guest booking |
| `syncRoomBookingIntegration` | `POST /api/apps/room_booking/{installation_id}/integrations/{integration_type}/{id}/syncs` | Provider |
| `updateRoomBookingIntegration` | `PATCH /api/apps/room_booking/{installation_id}/integrations/{integration_type}/{id}` | Provider |
| `disconnectRoomBookingIntegration` | `DELETE /api/apps/room_booking/{installation_id}/integrations/{integration_type}/{id}` | Provider |
| `bindRoomBookingCalendarDevice` | `PUT /api/apps/room_booking/{installation_id}/calendars/{id}/devices/{device_id}` | Billing |
| `createRoomBooking` | `POST /api/apps/room_booking/{installation_id}/calendars/{id}/bookings` | Provider |
| `cancelRoomBooking` | `DELETE /api/apps/room_booking/{installation_id}/calendars/{id}/bookings/{booking_id}` | Provider |
| `endRoomBooking` | `PATCH /api/apps/room_booking/{installation_id}/calendars/{id}/bookings/{booking_id}/end` | Provider |
| `bindRoomBookingCollectionDevice` | `PUT /api/apps/room_booking/{installation_id}/collections/{id}/devices/{device_id}` | Billing |
| `prepareInstallation` | `POST /api/plugin_installations` | Installation |
| `getInstallation` | `GET /api/plugin_installations/{id}` | Access |
| `cancelInstallation` | `DELETE /api/plugin_installations/{id}` | Installation |
| `completeInstallation` | `POST /api/plugin_installations/{plugin_installation_id}/completion` | Installation |
| `getInstallationConfiguration` | `GET /api/plugin_installations/{plugin_installation_id}/configuration` | Access |
| `updateInstallationConfiguration` | `PATCH /api/plugin_installations/{plugin_installation_id}/configuration` | Installation |
| `evaluateInstallationConfiguration` | `POST /api/plugin_installations/{plugin_installation_id}/configuration/evaluation` | Installation |
| `getInstallationConfigurationChoices` | `POST /api/plugin_installations/{plugin_installation_id}/configuration/choices/{resolver_id}` | Installation |
| `getPluginSettingRemovalPreview` | `GET /api/plugin_settings/{plugin_setting_id}/removal_preview` | Access |
| `getCompanionCapabilities` | `GET /api/capabilities` | Access |
| `deleteDeviceAssociation` | `DELETE /api/devices/{device_id}/association` | Hardware |
| `getMashupOptions` | `GET /api/devices/{device_id}/mashups/options` | Access |
| `getPlaylistItemPreview` | `GET /api/playlists/items/{item_id}/preview` | Access |
| `startPluginSettingsConnection` | `POST /api/plugin_settings/{plugin_setting_id}/connections/{connection_id}/attempts` | Connection |
| `disconnectPluginSettingsConnection` | `DELETE /api/plugin_settings/{plugin_setting_id}/connections/{connection_id}` | Connection |
| `startPluginInstallationsConnection` | `POST /api/plugin_installations/{plugin_installation_id}/connections/{connection_id}/attempts` | Connection |
| `disconnectPluginInstallationsConnection` | `DELETE /api/plugin_installations/{plugin_installation_id}/connections/{connection_id}` | Connection |
| `getConnectionAttempt` | `GET /api/plugin_connection_attempts/{id}` | Access |
| `cancelConnectionAttempt` | `DELETE /api/plugin_connection_attempts/{id}` | Connection |
| `confirmConnectionAttempt` | `POST /api/plugin_connection_attempts/{id}/confirmation` | Connection |
| `claimDevice` | `POST /api/devices` | Hardware |
| `mirrorDevice` | `POST /api/devices/{device_id}/mirror` | Playlist |
| `stopMirroringDevice` | `DELETE /api/devices/{device_id}/mirror` | Playlist |
| `resyncDeviceMirror` | `POST /api/devices/{device_id}/mirror/resyncs` | Playlist |
| `copyDevicePlaylist` | `POST /api/devices/{device_id}/playlist_copies` | Playlist |
| `clearDevicePlaylist` | `DELETE /api/devices/{device_id}/playlist` | Playlist |
| `createMyPlugin` | `POST /api/my_plugins` | Development |
| `updateMyPlugin` | `PATCH /api/my_plugins/{id}` | Development |
| `startPhotoSelection` | `POST /api/plugin_settings/{plugin_setting_id}/configuration/photo_selection` | Plugin configuration |
| `completePhotoSelection` | `PATCH /api/plugin_settings/{plugin_setting_id}/configuration/photo_selection` | Plugin configuration |
| `evaluatePluginConfiguration` | `POST /api/plugin_settings/{plugin_setting_id}/configuration/evaluation` | Plugin configuration |
| `getPluginConfigurationChoices` | `POST /api/plugin_settings/{plugin_setting_id}/configuration/choices/{resolver_id}` | Plugin configuration |
| `getPluginConfiguration` | `GET /api/plugin_settings/{plugin_setting_id}/configuration` | Access |
| `updatePluginConfiguration` | `PATCH /api/plugin_settings/{plugin_setting_id}/configuration` | Plugin configuration |

## Mapped operations

<!-- prettier-ignore -->
| Operation ID | Method and path | n8n action |
| --- | --- | --- |
| `listFirmware` | `GET /api/firmware` | `device.listFirmware` |
| `showFirmware` | `GET /api/firmware/{id}` | `device.getFirmware` |
| `listCategories` | `GET /api/categories` | `pluginCatalog.listCategories` |
| `listFlashFirmwares` | `GET /api/firmware/flash` | `device.listFlashFirmware` |
| `showFramework` | `GET /api/framework` | `platform.getFramework` |
| `listServerIps` | `GET /api/ips` | `platform.getServerIps` |
| `listModels` | `GET /api/models` | `device.listModels` |
| `listPalettes` | `GET /api/palettes` | `device.listPalettes` |
| `getAuthorAnalytics` | `GET /api/analytics` | `author.getAnalytics` |
| `listAuthorPluginErrors` | `GET /api/analytics/errors` | `author.listPluginErrors` |
| `hideAuthorPluginError` | `POST /api/analytics/hidden_errors` | `author.hidePluginError` |
| `unhideAuthorPluginError` | `DELETE /api/analytics/hidden_errors` | `author.unhidePluginError` |
| `listUninstallFeedback` | `GET /api/analytics/uninstall_feedback` | `author.getUninstallFeedback` |
| `getFleet` | `GET /api/apps/fleet/{installation_id}` | `app.getFleet` |
| `listFleetDevices` | `GET /api/apps/fleet/{installation_id}/devices` | `app.listFleetDevices` |
| `addFleetDevice` | `POST /api/apps/fleet/{installation_id}/devices` | `app.addFleetDevice` |
| `removeFleetDevice` | `DELETE /api/apps/fleet/{installation_id}/devices/{device_id}` | `app.removeFleetDevice` |
| `pushFleetDevice` | `POST /api/apps/fleet/{installation_id}/devices/{device_id}/pushes` | `app.pushFleetDevice` |
| `pushFleet` | `POST /api/apps/fleet/{installation_id}/pushes` | `app.pushFleet` |
| `updateFleetSettings` | `PATCH /api/apps/fleet/{installation_id}/settings` | `app.updateFleetSettings` |
| `updateFleetAlerts` | `PATCH /api/apps/fleet/{installation_id}/alerts` | `app.updateFleetAlerts` |
| `setFleetMaster` | `PUT /api/apps/fleet/{installation_id}/master` | `app.setFleetMaster` |
| `removeFleetMaster` | `DELETE /api/apps/fleet/{installation_id}/master` | `app.removeFleetMaster` |
| `listApps` | `GET /api/apps` | `app.list` |
| `listAppInstallations` | `GET /api/apps/installations` | `app.listInstallations` |
| `installApp` | `POST /api/apps/installations` | `app.install` |
| `uninstallApp` | `DELETE /api/apps/installations/{id}` | `app.uninstall` |
| `listRoomBookingIntegrations` | `GET /api/apps/room_booking/{installation_id}/integrations` | `roomBooking.listIntegrations` |
| `getRoomBookingIntegrationConnectUrl` | `GET /api/apps/room_booking/{installation_id}/integrations/{integration_type}/connect_url` | `roomBooking.getConnectUrl` |
| `getRoomBooking` | `GET /api/apps/room_booking/{installation_id}` | `roomBooking.getSummary` |
| `getRoomBookingBilling` | `GET /api/apps/room_booking/{installation_id}/billing` | `roomBooking.getBilling` |
| `getRoomBookingSettings` | `GET /api/apps/room_booking/{installation_id}/settings` | `roomBooking.getSettings` |
| `updateRoomBookingSettings` | `PATCH /api/apps/room_booking/{installation_id}/settings` | `roomBooking.updateSettings` |
| `setRoomBookingCompanyLogo` | `PUT /api/apps/room_booking/{installation_id}/settings/company_logo` | `roomBooking.uploadLogo` |
| `removeRoomBookingCompanyLogo` | `DELETE /api/apps/room_booking/{installation_id}/settings/company_logo` | `roomBooking.removeLogo` |
| `setRoomBookingColorCompanyLogo` | `PUT /api/apps/room_booking/{installation_id}/settings/color_company_logo` | `roomBooking.uploadColorLogo` |
| `removeRoomBookingColorCompanyLogo` | `DELETE /api/apps/room_booking/{installation_id}/settings/color_company_logo` | `roomBooking.removeColorLogo` |
| `listRoomBookingCalendars` | `GET /api/apps/room_booking/{installation_id}/calendars` | `roomBooking.listCalendars` |
| `createRoomBookingCalendar` | `POST /api/apps/room_booking/{installation_id}/calendars` | `roomBooking.createCalendar` |
| `getRoomBookingCalendar` | `GET /api/apps/room_booking/{installation_id}/calendars/{id}` | `roomBooking.getCalendar` |
| `updateRoomBookingCalendar` | `PATCH /api/apps/room_booking/{installation_id}/calendars/{id}` | `roomBooking.updateCalendar` |
| `deleteRoomBookingCalendar` | `DELETE /api/apps/room_booking/{installation_id}/calendars/{id}` | `roomBooking.deleteCalendar` |
| `refetchRoomBookingCalendar` | `POST /api/apps/room_booking/{installation_id}/calendars/{id}/refetches` | `roomBooking.refetchCalendar` |
| `unbindRoomBookingCalendarDevice` | `DELETE /api/apps/room_booking/{installation_id}/calendars/{id}/devices/{device_id}` | `roomBooking.removeCalendarScreen` |
| `listRoomBookingCalendarScreens` | `GET /api/apps/room_booking/{installation_id}/calendars/{id}/screens` | `roomBooking.listCalendarScreens` |
| `listRoomBookings` | `GET /api/apps/room_booking/{installation_id}/calendars/{id}/bookings` | `roomBooking.listBookings` |
| `listRoomBookingCollections` | `GET /api/apps/room_booking/{installation_id}/collections` | `roomBooking.listCollections` |
| `createRoomBookingCollection` | `POST /api/apps/room_booking/{installation_id}/collections` | `roomBooking.createCollection` |
| `updateRoomBookingCollection` | `PATCH /api/apps/room_booking/{installation_id}/collections/{id}` | `roomBooking.updateCollection` |
| `deleteRoomBookingCollection` | `DELETE /api/apps/room_booking/{installation_id}/collections/{id}` | `roomBooking.deleteCollection` |
| `unbindRoomBookingCollectionDevice` | `DELETE /api/apps/room_booking/{installation_id}/collections/{id}/devices/{device_id}` | `roomBooking.removeCollectionScreen` |
| `listRoomBookingCollectionScreens` | `GET /api/apps/room_booking/{installation_id}/collections/{id}/screens` | `roomBooking.listCollectionScreens` |
| `listDevices` | `GET /api/devices` | `device.list` |
| `getDevicePlaylistCoverage` | `GET /api/devices/{device_id}/coverage` | `device.getPlaylistCoverage` |
| `getDeviceForecast` | `GET /api/devices/{device_id}/forecast` | `device.getForecast` |
| `identifyDevice` | `POST /api/devices/{device_id}/identification` | `device.identify` |
| `listDevicePlaylist` | `GET /api/devices/{device_id}/playlist_items` | `playlistItem.listByDevice` |
| `addDevicePlaylistItem` | `POST /api/devices/{device_id}/playlist_items` | `playlistItem.addToDevice` |
| `reorderDevicePlaylist` | `PUT /api/devices/{device_id}/playlist_items/order` | `playlistItem.reorder` |
| `restoreSavedPlaylist` | `POST /api/devices/{device_id}/saved_playlist_restores` | `savedPlaylist.restoreToDevice` |
| `listDeviceSavedPlaylistSwitches` | `GET /api/devices/{device_id}/saved_playlist_switches` | `savedPlaylist.listSwitches` |
| `createDeviceSavedPlaylistSwitch` | `POST /api/devices/{device_id}/saved_playlist_switches` | `savedPlaylist.createSwitch` |
| `deleteDeviceSavedPlaylistSwitch` | `DELETE /api/devices/{device_id}/saved_playlist_switches/{id}` | `savedPlaylist.deleteSwitch` |
| `saveDevicePlaylist` | `POST /api/devices/{device_id}/saved_playlists` | `savedPlaylist.saveFromDevice` |
| `getDevice` | `GET /api/devices/{id}` | `device.get` |
| `updateDevice` | `PATCH /api/devices/{id}` | `device.rename`, `device.setAutoAdvance`, `device.setFirmwareUpdates`, `device.setOrientation`, `device.setRefreshInterval`, `device.setSleepScreen`, `device.updateNotifications`, `device.updateSleepMode` |
| `getDeviceLogs` | `GET /api/devices/{device_id}/logs` | `device.getLogs` |
| `renderMarkup` | `POST /api/markup` | `markup.render` |
| `createDeviceMashup` | `POST /api/devices/{device_id}/mashups` | `mashup.create` |
| `getMashup` | `GET /api/mashups/{id}` | `mashup.get` |
| `updateMashup` | `PATCH /api/mashups/{id}` | `mashup.update` |
| `resetMashupHealth` | `POST /api/mashups/{id}/health_resets` | `mashup.resetHealth` |
| `getMe` | `GET /api/me` | `account.getProfile` |
| `updateMe` | `PATCH /api/me` | `account.updateProfile` |
| `listMyPlugins` | `GET /api/my_plugins` | `author.listPlugins` |
| `bulkUpdateDevicePlaylist` | `POST /api/devices/{device_id}/playlist_items/bulk` | `playlistItem.setVisibilityInBulk` |
| `getPlaylistItemSchedule` | `GET /api/playlists/items/{item_id}/schedule` | `playlistItem.getSchedule` |
| `replacePlaylistItemSchedule` | `PUT /api/playlists/items/{item_id}/schedule` | `playlistItem.clearSchedule`, `playlistItem.replaceSchedule` |
| `listPlaylistItems` | `GET /api/playlists/items` | `playlistItem.list` |
| `updatePlaylistItem` | `PATCH /api/playlists/items/{id}` | `playlistItem.move`, `playlistItem.resetAppearance`, `playlistItem.setAppearance`, `playlistItem.setDuration`, `playlistItem.setVisibility` |
| `deletePlaylistItem` | `DELETE /api/playlists/items/{id}` | `playlistItem.removeFromDevice` |
| `duplicatePlaylistItem` | `POST /api/playlists/items/{id}/duplicates` | `playlistItem.duplicate` |
| `downloadPluginSettingArchive` | `GET /api/plugin_settings/{id}/archive` | `pluginSetting.downloadArchive` |
| `uploadPluginSettingArchive` | `POST /api/plugin_settings/{id}/archive` | `pluginSetting.uploadArchive` |
| `verifyCustomFields` | `POST /api/plugin_settings/custom_fields/verifications` | `recipe.verifyCustomFields` |
| `getPluginSettingData` | `GET /api/plugin_settings/{id}/data` | `pluginSetting.getData` |
| `updatePluginSettingData` | `POST /api/plugin_settings/{id}/data` | `pluginSetting.updateData` |
| `setPluginSettingFeaturedImage` | `PUT /api/plugin_settings/{id}/featured_image` | `pluginSetting.generateFeaturedImage` |
| `removePluginSettingFeaturedImage` | `DELETE /api/plugin_settings/{id}/featured_image` | `pluginSetting.removeFeaturedImage` |
| `getPluginSettingFiles` | `GET /api/plugin_settings/{plugin_setting_id}/files` | `pluginSetting.getFiles` |
| `importPluginSettingFiles` | `PUT /api/plugin_settings/{plugin_setting_id}/files` | `pluginSetting.importFiles` |
| `uploadPluginSettingImage` | `POST /api/plugin_settings/{id}/image` | `pluginSetting.uploadImage` |
| `getPluginSettingLogs` | `GET /api/plugin_settings/{plugin_setting_id}/logs` | `pluginSetting.getHealthAndLogs` |
| `readMarkup` | `GET /api/plugin_settings/{plugin_setting_id}/markup/{size}` | `pluginSetting.readMarkup` |
| `writeMarkup` | `PUT /api/plugin_settings/{plugin_setting_id}/markup/{size}` | `pluginSetting.writeMarkup` |
| `listMarkupVersions` | `GET /api/plugin_settings/{plugin_setting_id}/markup/{size}/versions` | `pluginSetting.listMarkupVersions` |
| `readMarkupVersion` | `GET /api/plugin_settings/{plugin_setting_id}/markup/{size}/versions/{id}` | `pluginSetting.getMarkupVersion` |
| `restoreMarkupVersion` | `POST /api/plugin_settings/{plugin_setting_id}/markup/{size}/versions/{id}/restore` | `pluginSetting.restoreMarkupVersion` |
| `getMergeVariables` | `GET /api/plugin_settings/{plugin_setting_id}/merge_variables` | `pluginSetting.getMergeVariables` |
| `updatePluginSetting` | `PATCH /api/plugin_settings/{id}` | `pluginSetting.update` |
| `deletePluginSetting` | `DELETE /api/plugin_settings/{id}` | `pluginSetting.delete` |
| `copyPluginSetting` | `POST /api/plugin_settings/{id}/copies` | `pluginSetting.copy` |
| `clearPluginSettingState` | `POST /api/plugin_settings/{id}/state_clears` | `pluginSetting.clearState` |
| `resetPluginSettingCredentials` | `DELETE /api/plugin_settings/{id}/credentials` | `pluginSetting.resetCredentials` |
| `enablePluginSettingDebugLogs` | `POST /api/plugin_settings/{id}/debug_logs` | `pluginSetting.enableDebugLogs` |
| `resetPluginSettingHealth` | `POST /api/plugin_settings/{id}/health_resets` | `pluginSetting.resetHealth` |
| `removePluginSettingTransform` | `DELETE /api/plugin_settings/{id}/transform` | `pluginSetting.removeTransform` |
| `startRefresh` | `POST /api/plugin_settings/{plugin_setting_id}/refreshes` | `pluginSetting.startRefresh` |
| `getRefresh` | `GET /api/plugin_settings/{plugin_setting_id}/refreshes/{id}` | `pluginSetting.getRefresh` |
| `startPreview` | `POST /api/plugin_settings/{plugin_setting_id}/screenshots` | `pluginSetting.startPreview` |
| `getPreview` | `GET /api/plugin_settings/{plugin_setting_id}/screenshots/{id}` | `pluginSetting.getPreview` |
| `updatePluginSettingFields` | `PATCH /api/plugin_settings/{plugin_setting_id}/settings` | `pluginSetting.updateFields` |
| `listPluginSettings` | `GET /api/plugin_settings` | `pluginSetting.list` |
| `createPluginSetting` | `POST /api/plugin_settings` | `pluginCatalog.install` |
| `getPluginSettingDetails` | `GET /api/plugin_settings/{id}/details` | `pluginSetting.getDetails` |
| `listPlugins` | `GET /api/plugins` | `pluginCatalog.search` |
| `getPlugin` | `GET /api/plugins/{id}` | `pluginCatalog.get` |
| `searchRecipes` | `GET /api/recipes` | `recipe.search` |
| `getRecipe` | `GET /api/recipes/{id}` | `recipe.get` |
| `getRecipeMarkup` | `GET /api/recipes/{id}/markup` | `recipe.getMarkup` |
| `installRecipe` | `POST /api/recipes/{id}/installs` | `recipe.install` |
| `listSavedPlaylists` | `GET /api/saved_playlists` | `savedPlaylist.list` |
| `deleteSavedPlaylist` | `DELETE /api/saved_playlists/{id}` | `savedPlaylist.delete` |
| `getSearchInsights` | `GET /api/search_insights` | `author.listSearchInsights` |
| `getDeviceTimeline` | `GET /api/devices/{device_id}/timeline` | `device.getTimeline` |
| `getPluginSettingTimeline` | `GET /api/plugin_settings/{plugin_setting_id}/timeline` | `pluginSetting.getTimeline` |
| `getMashupTimeline` | `GET /api/mashups/{mashup_id}/timeline` | `mashup.getTimeline` |
| `listUserThemes` | `GET /api/user_themes` | `userTheme.list` |
| `createUserTheme` | `POST /api/user_themes` | `userTheme.create` |
| `getUserTheme` | `GET /api/user_themes/{id}` | `userTheme.get` |
| `updateUserTheme` | `PATCH /api/user_themes/{id}` | `userTheme.update` |
| `deleteUserTheme` | `DELETE /api/user_themes/{id}` | `userTheme.delete` |
| `importUserTheme` | `POST /api/user_themes/imports` | `userTheme.import` |
