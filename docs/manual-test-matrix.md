# Manual Test Matrix

Use this checklist for release candidates and integration changes. Record the
date and results in the release or pull request.

## Evidence Boundaries

Record automated checks, n8n execution, API state, portal state, device
behavior, and cleanup as different results. One result does not prove a
different result.

## Preconditions

1. Run the sequential quality gate:

   ```bash
   pnpm install --frozen-lockfile
   pnpm test
   pnpm lint
   pnpm format:check
   pnpm pack --dry-run
   pnpm exec n8n-node cloud-support
   ```

2. Install the candidate in a new supported n8n folder. Record the package,
   Node.js, and n8n versions. Create new action and Polling workflows. If n8n
   shows an unknown TRMNL node, the test fails.
3. Use disposable targets, unique markers, and temporary credentials. Keep all
   secrets and production identifiers out of evidence and the repository.
4. Expose only the Polling production webhook through trusted HTTPS.
5. Use documented, compatible Account API write targets. Save the values before
   the test in a secure location. Do not save these values in the repository.
   Create a checkpoint before MT-19, MT-21, MT-23, MT-24, MT-36, MT-37, MT-40 through MT-51, MT-54 through MT-65, MT-72 through MT-76 and MT-78 through MT-81. Restore each value
   before you continue. Use a different method to make sure that each restored
   value is correct.

## Private Plugin and Markup

<!-- prettier-ignore -->
| ID | Scenario | Required result |
| --- | --- | --- |
| MT-01 | Set Content with Replace and a unique marker | One paired successful item. The stored variables, Activity, and preview contain the marker. Do not claim device delivery. |
| MT-02 | Get Content after MT-01 | Returned content matches stored variables. The operation does not create a new render or device update. |
| MT-03 | Invalid JSON such as `{"title":}` | n8n blocks it or reports valid-JSON failure before an HTTP request. |
| MT-04 | Non-object JSON such as `[]` | Local object validation fails before an HTTP request. |
| MT-05 | With action v1.3, send merge variables at the selected Regular (5 KB) or TRMNL+ (10 KB) limit, then one byte above it. Use a disposable Webhook plugin. | Check the stored value at the limit. The wrapper is excluded. One byte over the limit fails locally. Verify that saved nodes through v1.2 still check the full request at 2 KB or 5 KB. |
| MT-06 | Replace, then Deep Merge, then Get Content | Updated nested values change. Untouched nested and top-level values do not change. |
| MT-07 | Replace, then two Stream updates with a limit | Stored arrays append and trim to the configured limit. Each update sends all stored top-level keys. |
| MT-08 | Safe 404 or API failure that occurs naturally, with and without On Error → Continue | Normal mode fails without success output. Continue mode exposes only redacted resource, operation, status, and optional Retry-After context. |
| MT-09 | Credential tests for a full Webhook URL, UUID, malformed value, and nonexistent UUID | The production URL and UUID pass read-only tests. Failures for malformed and nonexistent values hide the endpoint and identifier. |
| MT-10 | With a read-capable Account API key, test Markup Render with `Markup Source: Define Below` and `Variables Source: Input Data`, then `Markup Source: From Input Field`, then explicit JSON variables | Node v1.2 uses the input item by default. On v1.3, select Input Data to send the full item. The selected top-level field supplies the Liquid template. n8n does not evaluate its Liquid syntax. Each mode returns the correct `rendered` string and the complete response. A missing or non-string template field causes a local error. Node v1.3 requires the Account API credential. Retest a saved v1.2 node with Authentication set to Account API. An anonymous request on a legacy node must give a safe migration message on HTTP 401. The operation does not change hosted plugin state. The node sends the markup and variables to TRMNL. |
| MT-11 | Activity, preview, and physical device after the last clean Replace | n8n output, Activity, and preview correlate to one marker. The physical device shows the same marker only after its pull/check-in. |

TRMNL documents small payload and request-rate limits. Do not retry quickly.
Do not send requests to cause a 429 response.

## Polling Trigger

<!-- prettier-ignore -->
| ID | Scenario | Required result |
| --- | --- | --- |
| MT-12 | Active Polling workflow with its public production URL | TRMNL starts one execution. It receives HTTP 200 with the last node's first root JSON object and no n8n envelope. |
| MT-13 | Polling Header Auth with correct, incorrect, and missing values | Correct auth starts one execution and renders the expected variables. Incorrect and missing values return 401 without an execution. Workflow input contains no request headers. Remove the public exposure and temporary secret after the test. |

## Async Polling

### MT-25 · Real refresh and one-time callback

1. Record the current plugin list and playlist. Use a disposable Private Plugin
   on a Developer edition account. Save markup that shows `{{ message }}`.
2. Switch an anonymous **TRMNL Trigger** to Async Polling. Verify that n8n
   requires the header credential. Connect the trigger to a three-second **Wait**
   and **Send Callback**. Use Header Auth and one unique synthetic `message`.
   Use the [setup instructions](../README.md#async-polling). Expose only the
   production webhook over HTTPS.
3. Verify that a missing header returns 401. With a correct header, verify
   that a versionless callback returns 400. Neither request starts a workflow.
4. Use a real plugin refresh. Verify one HTTP 202 before the wait ends, one
   execution with a versioned callback and no header, and one successful
   callback. Never save the URL as evidence or replay it.
5. Read the stored merge variables independently. Check the same marker in
   the rendered preview. Report physical-device observation separately.
6. Delete the disposable plugin. Compare the plugin list and playlist with the
   checkpoint. Stop the tunnel and remove temporary credentials and test data.

## Account API Reads

<!-- prettier-ignore -->
| ID | Scenario | Required result |
| --- | --- | --- |
| MT-14 | Test a read-capable Account API key without profile access, then run Device → List | The credential test succeeds. One item for each returned device. Hosted state does not change. |
| MT-15 | Device → Get with an ID from MT-14 | One device item with the specified ID. Hosted state does not change. |
| MT-16 | Plugin Setting → List, with and without a documented filter | The node keeps all returned fields. It sends the filter only when you supply a filter. Do not claim that the response is a complete inventory. |
| MT-17 | Plugin Setting → Get Details | The node keeps all detail fields and does not record production identifiers. Hosted state does not change. |
| MT-18 | Plugin Setting → Get Data by supported identifier | The node keeps data without a fixed schema. A 401, 404, or 422 error does not contain credentials. Do not change state to cause an error. |
| MT-20 | Plugin Setting → Read Markup | The literal content is the same as the editor content. Save a protected, complete backup outside the repository before MT-21. |
| MT-22 | Playlist Item → List | One item for each returned playlist item. The node keeps all fields. Hosted state does not change. |
| MT-26 | Plugin Setting → Get Health & Logs | Check the default request and an exact level with a limit of 1. Each input returns one item with health and log availability. If no logs match, the item still contains health. |
| MT-27 | Plugin Setting → Get Merge Variables on a private plugin | Check the strategy, variables, schema, and global variables. Get Data on the same setting returns HTTP 422 and points to Get Merge Variables. Do not save private output or use the preview to restore data. |
| MT-28 | Device → Get Timeline | Check today, a previous day, and a plugin source filter. Check the telemetry flags. The previous day has no predictions. Treat the check-in summary as current status. The rotation includes all sources. |
| MT-29 | Device → Get Logs | Request one entry. When more entries exist, use both cursor fields on the next read. Check that the page advances. Check a level and source filter. Check that invalid timestamps and event IDs fail before HTTP. Keep log content private. |
| MT-30 | Device → Get Forecast | Request one hour. Check that the response contains the steps array. Treat each step as a prediction. |
| MT-31 | Device → Get Playlist Coverage | Check the weekly gaps and period count. A schedule with no gaps still returns one item. |
| MT-32 | Plugin Setting → Get Timeline | Use a numeric setting ID. Check today and a previous day. The check-in summary is null and the rotation is empty. Keep the telemetry flags. |
| MT-33 | Device and Plugin Setting → Get Timeline outside the available history | Request tomorrow and an older date. For each successful read, compare the returned date with the requested day. If TRMNL substitutes another date, the node must return a safe error. Check Continue On Fail. |
| MT-34 | Device → Get Logs with a shifted cursor | Get one entry with `data.more` set to true. Use the exact cursor with a limit of 20 and check that the previous event is absent. Repeat with the same event ID and add one millisecond to the timestamp. If TRMNL returns the previous event anywhere on the page, the node must return a safe error. |
| MT-35 | Playlist Item → List by Device → Get Schedule | Compare the output IDs and schedules with independent API reads. Verify device ownership, order and item pairing. An empty list produces no items. |
| MT-38 | Plugin Setting → List Markup Versions and Get Markup Version | Check an empty history. On a disposable target with two saves, check the newest ID first. Compare literal content and the diff with the saved versions. Check an explicit comparison ID. |
| MT-39 | Plugin Setting → Start Preview and Get Preview | Select a size with saved markup and a valid model key. Start one job. Wait between checks and stop after a fixed number. Check the same job ID. Use Extract from File to read the PNG from binary field `data` on completion. Check that the preview JSON has no image data or Plugin Setting UUID. Record quota use separately from any device observations. |

## Refresh workflow regression checks

Use a local HTTP server with a synthetic credential and the n8n HTTP helper.
For **Start Refresh**, return HTTP 401, 307, 429 and 503 in separate tests.
For **Get Refresh**, return HTTP 410. Check that n8n sends one request per
item and does not follow redirects. Check that the 429 result keeps a numeric
`Retry-After` delay. No error can contain the response body or redirect URL.

## Plugin recovery regression checks

Use a local HTTP server with a synthetic credential. Check that the three
operations send a single POST without query parameters or a request body.
Test HTTP 401, 307, 429 and 503. Check that a missing confirmation, an
expression for the confirmation or **Retry On Fail** prevents a write.
Check that Reset Health cannot send `include_forks`. Try an ID expression
that returns the string `false` or `1e3`. Both must fail before HTTP.
Reject expired debug timestamps, contradictory error responses and
nonempty HTTP 204 bodies in the test transport.

## Playlist workflow regression checks

Use a test transport that records synthetic requests for these checks.

- Save and reload a **Weekly Windows** expression for the whole collection.
  If n8n drops the collection, the node must reject the input before HTTP,
  even with valid dates. Test individual expressions and **Dates Only**
  separately. Omit a time from the second window and reload. Check that
  the node rejects the input before HTTP.
- Supply duplicate names in **Schedule JSON**, including an escaped name
  in a nested object. Try `[301.00000000000000001]` for bulk visibility.
  Both inputs must fail before HTTP.
- Simulate HTTP 503 and a timeout for each playlist write. Check that the
  node sends one request and tells you to check TRMNL before you retry.
- Check **JSON** with an unresolved date or priority. Check arrays with
  missing entries in windows, weekdays and bulk IDs. No write can occur.
- Return duplicate IDs from **List by Device**. Check that the node emits
  no playlist entries. Return extra metadata from **Get Schedule** and
  check that **From Get Schedule** sends only writable fields.

## Saved workflows and credentials

- Load a v1 workflow with nested Deep Merge, then one with Stream and a
  saved stream limit. Save and reopen each. Check the outgoing request with
  a mock transport. A saved 50-byte cap must block a larger request.
- Change only the version of a saved v1 node to v1.3. Use a Set Content
  node and a Render node with JSON and no saved source selection. Save and
  reopen each node. Verify that only the saved variables reach the mock
  transport. Select Using JSON and check that you can edit the old data.
- Upgrade a Render node that has no saved variables or source selection
  to v1.3. Check that the node requests a source and sends no HTTP request.
  Select Input Data and verify that the mock transport receives the input
  item. Select Using JSON with `{}` and verify that it receives no variables.
- Combine Deep Merge with legacy Replace. Check that the request uses Deep
  Merge. Combine a stream limit of 2 with a legacy limit of 17. Check that
  the request uses 2. Use expressions in the main controls that return
  Replace and a stream limit of 10. Verify that a legacy Stream strategy
  cannot change Replace. For a Stream item, verify that the request uses 10.
- Use a reference to a deleted node in Legacy Merge Strategy with Deep
  Merge selected. Repeat with a reference in Legacy Stream Limit and a
  main Stream Limit of 2. Verify one correct request in each case. Restore
  the main default and verify that the active reference fails before HTTP.
- Upgrade a v1.2 node with each saved plan to v1.3. Check that 2048 selects
  Regular and 5120 selects TRMNL+. Save and reopen the node.
- Use two synthetic keys in a credential expression with a mock transport.
  Check that each item uses its own key for Render and for a write. Do not
  record the headers.
- Check that an explicit missing read capability returns a limited success
  message. A generic HTTP 403 or HTTP 401 must fail. An error that also
  reports an invalid or expired key must fail. Do not send a write.

## Account API Writes and Restoration

<!-- prettier-ignore -->
| ID | Scenario | Required result |
| --- | --- | --- |
| MT-19 | Plugin Setting → Update Data on a documented compatible write target | Save the complete data outside the repository. Send only the documented `merge_variables` schema of the target. The Update Data response is only an acknowledgment. The result is PASS only when a Get Data operation with a different method contains the marker. A response that only echoes the marker is a failure. Restore the backup. Use a different method to make sure that the restored data is correct. Do not use a Webhook Private Plugin. Do not identify this operation as Render, Force Refresh, or a device update. |
| MT-21 | Plugin Setting → Write Markup, then restore | The literal content and preview show the temporary marker. Write the complete backup. Use a different method to make sure that the source is correct and the preview has no marker. |
| MT-23 | Playlist Item → Set Visibility, then restore | The n8n output, a subsequent List operation, and the Playlist UI show the temporary value. They also show the restored value. Do not claim a content push. |
| MT-24 | Device → Update Sleep Mode, then restore | Use 15-minute values that the settings UI can show. The Account API accepts integer minutes. Portal selectors cannot reliably show other minute values. The request contains only documented sleep fields. Device Get and the settings UI show the temporary value and the restored value. Device behavior is an optional result. |
| MT-36 | Playlist Item → Replace Schedule and Clear Schedule | Back up the entire schedule. On an unrestricted test item, replace it with an all-day weekly window. Verify it with Get Schedule. Clear it and compare an independent read with the backup. Restore on failure. |
| MT-37 | Playlist Item → Set Visibility in Bulk | Back up the playlist. Check that the selected device owns every item. Verify the returned IDs and visibility with a new list request. Restore any changes and compare with the original list. |
| MT-40 | Plugin Setting → Restore Markup Version | Use a disposable plugin. Back up the current markup and record the saved IDs. Restore one earlier version. Check the new ID in the list and compare the current content with the selected version by a separate read. Restore the original content and verify it. Each restore adds history. Remove the disposable plugin and verify playlist cleanup. |
| MT-41 | Plugin Setting → Start Refresh with static data | Use a disposable plugin. Check that the result is queued and has no job ID. Do not send a Get Refresh request. Check that the playlist configuration did not change. |
| MT-42 | Plugin Setting → Start Refresh and Get Refresh with polling | Use a disposable plugin with a known JSON source. Start once. Check the returned job ID with a bounded wait loop. Verify the variables and schema on success. Check that logs are opt-in and exclude the polling URL. Read the completed job again. Check that the node handles HTTP 410 safely. Delete the test plugin and verify cleanup against the backup. |
| MT-43 | Plugin Setting → Enable Debug Logs | Use a disposable private plugin with a public test source. Check the 24-hour expiry. Refresh the plugin. Use Get Health & Logs with All and Debug. The activation entry can arrive later at level Info. Wait between reads and limit the number of checks. Do not repeat the write to check for a log entry. Keep log content private. |
| MT-44 | Plugin Setting → Reset Health | Use an unreachable test source on an isolated disposable plugin. Refresh once and verify a nonzero error count. Restore the source. Reset Health and check the zero count with an independent read. Refresh again to verify recovery. |
| MT-45 | Plugin Setting → Clear State | Use a disposable plugin with a saved test value in `trmnl.state`. Confirm the clear. Check that the test value is absent and that the plugin data and settings remain. Delete the test plugin and verify playlist cleanup against the backup. |
| MT-46 | Saved Playlist → Save From Device, List and Delete | Back up the device playlists, schedules, saved playlists and switches. Save under a unique name. Compare the ID and count with a separate read. Confirm that a duplicate name stops the write. Delete only the test copy after all checks. Verify cleanup against the backup. |
| MT-47 | Saved Playlist → Create Switch, List Switches and Delete Switch | Schedule weekly and yearly switches well in the future. Compare IDs, weekdays, dates and times with an independent read. Delete the test switches before either runs. Verify that every original switch remains. |
| MT-48 | Saved Playlist → Restore to Device | Use a device where replacement of playlist items is safe. Confirm a restore of its own saved copy. Verify that the result says queued. Check order, settings, appearance and schedules with independent reads for up to two minutes. Compare items by position and content reference. Record any item ID changes. Check the forecast and playlist coverage after the restore. A queued restore does not confirm a screen update. |
| MT-49 | Playlist Item → Add to Device | Back up all playlists, schedules, switches, saved copies and plugin settings. Create a disposable private plugin. Check for automatic placements first. Add the installation and verify the new item ID and device ID independently. Hide the test item. |
| MT-50 | Playlist Item → Move, Set Duration and Reorder | Move the test entry to position 0. Set a duration and reset it to the device rate. Reorder all IDs with the test entry at another position. Keep the relative order of the original items. Check each result with an independent read. |
| MT-51 | Playlist Item → Remove From Device | Confirm removal of the test entry only. Verify that the plugin installation remains. Delete the disposable plugin. Compare original IDs, order, appearance, duration, visibility, schedules, plugin settings, saved playlists and switches against the backup. |
| MT-52 | Device → List Models and List Palettes | Use no credential. Check every model's palette IDs against the public palette list. Filter the list with the model name of each test device and compare the IDs in order with the model's `palette_ids`. |
| MT-53 | User Theme → List | Use an Account API key with read access. Check that the output contains only id, name and theme_ref. An account with no custom themes returns no items. Use synthetic data for the nonempty case if necessary. |
| MT-54 | Playlist Item → Set Appearance | Follow MT-49 to back up both playlists and prepare a hidden disposable entry. Set a font, text scale and theme. Test a model palette separately. If TRMNL rejects it, confirm the error and check that all fields stayed unchanged. Check all fields, visibility, duration, schedule and playlist order with independent reads. |
| MT-55 | Playlist Item → Reset Appearance | On the disposable entry, reset two fields and verify that the others retain their overrides. Change one field. Reset all four and confirm null values. Follow MT-51 to remove the entry, delete the disposable plugin and verify cleanup against the backup. |
| MT-56 | Device → Set Refresh Interval | Back up both device configurations and playlists. Set a different supported interval in seconds with an expression. Read it independently. Restore and verify the original interval. |
| MT-57 | Device → Update Notifications | Change one alert. Verify both flags independently. Restore the original value and check both flags again. |
| MT-58 | Device → Rename | Set a temporary unique name. Verify the name and ID independently. Restore and verify the original name. |
| MT-59 | Device → Set Orientation | Check the supported codes for each device. Change orientation on a supported device, verify, restore and read again. Verify that a fixed device rejects the operation before a write. |
| MT-60 | Device → Identify | Confirm one request on a test device. Check the queue acknowledgment separately from the physical display. Compare both configurations and playlists with the backup. |
| MT-146 | Device → Set Auto Advance | Back up both devices and playlists. Check the writable fields. Use an expression to change this beta setting on a test device. Check Device Get separately, restore the original value and verify the backups. |
| MT-147 | Device → Set Sleep Screen | Follow MT-146 for the sleep screen flag. Verify that the sleep schedule stays unchanged. Restore the original flag. Verify both devices, playlists and schedules. |
| MT-148 | Device → Set Firmware Updates | Back up both devices and playlists. Use Device Get to check the current flag, channel, pin and writable fields. Verify that missing confirmation and automatic retries block the request. Confirm the current value on the test device. Check the returned flag and compare both devices and playlists to the backups. Do not change the channel or install firmware. |
| MT-61 | User Theme → Create | Back up the account theme list and complete details outside the repository. Create a disposable theme with a unique name and an advanced JSON mapping. Verify the ID, reference, name and settings independently. |
| MT-62 | User Theme → Get | Read the test theme with Include SCSS off and on. Compare settings and the optional stylesheet with an independent read. Check that a string expression for Include SCSS fails before HTTP. |
| MT-63 | User Theme → Update | Check that duplicate JSON keys and advanced YAML fail before HTTP. Rename the disposable theme. Check all settings. Replace the settings with one field, then clear them with an empty object. Check the ID, name, reference and settings after each write. |
| MT-64 | User Theme → Import | Import a test share link and a snippet under different names. Check each ID, reference, name and settings independently. Test an invalid token and check for a safe error with no new theme. With a synthetic link and Stop Workflow, verify that both stored error records omit the share field. Keep links out of evidence. |
| MT-65 | User Theme → Delete | Confirm deletion only for the disposable IDs. Check that the complete list and all original theme details match the backup. |

Send each write one time. If a step fails, stop the test. Restore the target
before you examine the failure or change code.

## Plugin Catalog and Recipe reads

Use a new n8n workflow. Keep live identifiers, cursors and Liquid out of
the test report. These checks do not install a plugin or change a playlist.

<!-- prettier-ignore -->
| ID | Operation | Expected result |
| --- | --- | --- |
| MT-66 | Plugin Catalog → List Categories | Run without a credential. Compare each category with the public categories endpoint. |
| MT-67 | Plugin Catalog → Search | Compare the default list with the account catalog. Filter by category. Read two pages with a page size of two. Check that the IDs do not repeat. A page with no matches has an empty list and a null cursor. |
| MT-68 | Plugin Catalog → Get | Use the ID and then the keyname of the same result. Compare both outputs and the form fields with a direct read. |
| MT-69 | Recipe → Search | Compare keyword results with a direct read without `sort_by`. Try Trending. Check that install counts decrease or stay equal for Most Installed with `#news`. Check fork counts for Most Forked with an empty query. Read two pages with the cursor expression. Check distinct IDs and date order across pages for Newest and Oldest. Check a page with no matches. Use expressions to verify that unsupported sorts for keywords and pages fail before HTTP. |
| MT-70 | Recipe → Get | Use an ID from Search. Compare the ID and installation method with a direct read. |
| MT-71 | Recipe → Get Markup | Compare all available sizes with a direct read. Select Full and Shared. Check that only the requested source is present and the Liquid is unchanged. Check Shared alone on a recipe without shared source. |

## Plugin installation and management

Back up all device playlists, schedules, saved playlists, switches and the
plugin setting list. Use unique names and disposable instances. Turn off
Retry On Fail. Use an independent API read to check each change.

<!-- prettier-ignore -->
| ID | Operation | Expected result |
| --- | --- | --- |
| MT-72 | Plugin Catalog → Install | Install a native plugin with test fields. Verify the new ID, name, catalog ID and field value. |
| MT-73 | Plugin Setting → Update | Rename the instance and set description, interval and notification flags. Compare the saved values with the output. |
| MT-74 | Plugin Setting → Update Fields | Change a text field. Verify it in the plugin details. Check that the output omits field values. |
| MT-75 | Plugin Setting → Copy | Check that the copy has a new ID and the same catalog ID and test field. |
| MT-76 | Recipe → Install | Use a simple recipe without OAuth. Check installation without placement, then with one selected device. Verify the new setting and playlist IDs. |

Delete only the disposable instances. Verify the original plugin settings,
playlist IDs, order, appearance, schedules, saved playlists and switches.

### MT-77 · Recipe → Verify Custom Fields

1. Use the Account API and the example list in the README. Check that the
   result has `valid: true` and an empty `errors` array.
2. Remove `name`. Check that the operation returns `valid: false` with
   a message about required fields on the regular output.
3. Use an expression to supply malformed YAML. Check that the syntax
   error omits the input. Verify that blank input fails before HTTP.
4. Confirm that verification requires no recipe ID and saves no settings.

## Plugin files and archives

Back up plugin settings, both device playlists if present, schedules,
saved playlists and switches. Use a disposable private plugin. Keep
exports out of test evidence. Check each confirmation before execution.

<!-- prettier-ignore -->
| ID | Operation | Expected result |
| --- | --- | --- |
| MT-78 | Get Files | Compare the settings and markup with a separate API read. |
| MT-79 | Import Files | Supply settings and two Liquid files. Verify a settings-only import preserves both sizes. |
| MT-80 | Download Archive | Confirm that the binary output is a ZIP in `data`. Compare its entries with Get Files. |
| MT-81 | Upload Archive | Change one size and confirm the change. Restore the previous ZIP. Verify the settings and each size through the API. |

Delete the disposable plugin. Check the original plugin settings,
playlists, order, appearance, schedules, saved playlists and switches.

## Public firmware

Use no credential. Compare the node output with separate public API reads.

<!-- prettier-ignore -->
| ID | Operation | Expected result |
| --- | --- | --- |
| MT-82 | Device → List Firmware | Compare each model, latest version and release list with `/api/firmware`. |
| MT-83 | Device → Get Firmware | Use the model from each list item. Check that the details match that model. Reject `flash` before HTTP. |
| MT-84 | Device → List Flash Firmware | Compare each keyname, build and optional debug URL with `/api/firmware/flash`. Do not fetch any binaries. |

## Public platform information

Use no credential. Verify that neither operation follows redirects.

<!-- prettier-ignore -->
| ID | Operation | Expected result |
| --- | --- | --- |
| MT-85 | Platform → Get Framework | Compare `latest` and each release date with `/api/framework`. |
| MT-86 | Platform → Get Server IPs | Compare both address lists with `/api/ips`. Do not send requests to those addresses. |

## Apps

Use the Account API. Compare the output with separate authenticated reads.

<!-- prettier-ignore -->
| ID | Operation | Expected result |
| --- | --- | --- |
| MT-87 | App → List | Compare the app keys and installation flags with `/api/apps`. |
| MT-88 | App → List Installations | Check each active installation against `/api/apps/installations`. An empty list returns no items. |
| MT-96 | App → Install | Back up the catalog, installations, devices and playlists. Use an uninstalled app without charges or device bindings. Check the returned key and UUID against List Installations. Install again and verify the same UUID. |
| MT-97 | App → Uninstall | Check the subscription warning. Target only the new disposable installation. Verify it has no subscription or associated resources before confirming removal. Verify the empty 204, the installation list, catalog and original device and playlist state. |
| MT-98 | App → Get Fleet | Compare the summary, master, settings and counts with a separate read. Confirm that only Include Alert Email adds the address field. |
| MT-99 | App → List Fleet Devices | Compare IDs and roles in API order. Check that an empty fleet returns zero items. If using a disposable installation, follow MT-96 and MT-97 and verify restoration. |
| MT-100 | App → Update Fleet Settings | Use MT-96 to prepare a disposable empty fleet and back up its settings. Replace inheritance, compare the selected fields with Get Fleet, then verify Playlist Only clears the list. Never push to a device. |
| MT-101 | App → Update Fleet Alerts | On that empty fleet, keep alerts off and change the threshold. Compare the selected and unchanged fields independently. Restore the settings, follow MT-97 and verify cleanup. |
| MT-102 | App → Add Fleet Device | Use an empty disposable fleet with no master or alerts after MT-96 backups. Add one unassigned test device and check the returned mirror against List Fleet Devices. Do not push. |
| MT-103 | App → Remove Fleet Device | Confirm removal of only that mirror. Check an empty member list and unchanged playlists and device settings. Clean up the disposable installation per MT-97. |
| MT-104 | App → Set Fleet Master | Follow MT-96 and MT-102. Promote only the disposable fleet's sole member. Verify the master ID, zero mirrors, no push and no alert address in the result. |
| MT-105 | App → Remove Fleet Master | Confirm removal on that installation. Verify a null master, empty member list and unchanged playlists. Clean up the disposable fleet and verify the backup as in MT-97. |
| MT-106 | App → Push Fleet Device | Use a disposable fleet and an owned device outside the fleet. Verify that TRMNL rejects it without a broadcast. Test a successful copy only with a disposable receiving device and a complete backup. |
| MT-107 | App → Push Fleet | Verify rejection without a master. With a disposable fleet containing a master and zero mirrors, check queue acknowledgment separately from display delivery. Clean up per MT-105. |

## Room Booking

Use a disposable Room Booking installation with no connected accounts,
subscription, calendars or devices. Back up apps, devices and playlists
first. Compare each result with an independent authenticated read. Uninstall
only the test installation and verify the original state afterwards.

<!-- prettier-ignore -->
| ID | Operation | Expected result |
| --- | --- | --- |
| MT-108 | Room Booking → Get Summary | Match the installation UUID, connected accounts, counts, devices and billing flags. Check that the billing URL is absent. |
| MT-109 | Room Booking → Get Billing | Match the prices, trial length and billable count. Check for a null subscription and no checkout or portal URL. |
| MT-110 | Room Booking → Get Settings | Match time zone, time format, booking window and all display, logo and booking flags. |
| MT-111 | Room Booking → List Calendars | Compare empty results and a disposable public iCal feed. Check the typed ID and sync flag. Omit feed URLs, links, tokens and raw errors. |
| MT-112 | Room Booking → List Collections | Compare membership and layout for a disposable group containing the test feed. Delete the group before deleting the calendar. |
| MT-113 | Room Booking → List Integrations | Compare with an independent read. An empty installation emits no items. Use fixtures to verify that emails and labels stay private. |
| MT-114 | Room Booking → Update Settings | Save the original settings. Change display preferences, window and time zone without opening public bookings. Compare all fields independently. Restore and verify before uninstalling. |
| MT-115 | Room Booking → Upload Logo | Start with no logos. Upload a test image from an n8n binary field. Verify the standard flag and unchanged display options. |
| MT-116 | Room Booking → Upload Color Logo | Verify the color flag or a 422 on an ineligible account. Check the standard flag separately. |
| MT-117 | Room Booking → Remove Color Logo | Remove only the test color logo and verify the standard flag stays set. |
| MT-118 | Room Booking → Remove Logo | Check the warning about both logos. Remove the test logos and verify both flags are false before uninstalling. |
| MT-119 | Room Booking → Get Calendar | Compare current and upcoming bookings on the public test feed. Check titles with the option off and on. |
| MT-120 | Room Booking → List Bookings | Compare confirmed and cancelled windows with independent reads. Verify item order, empty results and title privacy. Remove the test feed. |
| MT-121 | Room Booking → List Calendar Screens | Compare the empty result for an unassigned calendar. Check pending and rendered screens with synthetic fixtures. |
| MT-122 | Room Booking → List Collection Screens | Compare the empty result for an unassigned collection. Check the URL option with synthetic links only. |
| MT-123 | Room Booking → Create Calendar | Add a public test feed to the disposable installation. Match the ID, name and type independently and check for zero assigned screens. |
| MT-124 | Room Booking → Refetch Calendar | Refresh the test feed once. Check the typed ID, sync time and error flag with an independent read. |
| MT-125 | Room Booking → Delete Calendar | Delete only the test feed. Verify an empty calendar list and no billable resources before uninstalling. |
| MT-126 | Room Booking → Update Calendar | Save a disposable feed and all settings privately. Change selected fields and verify independently. Restore the original fields, verify, then remove the feed. Test provider overrides with fixtures. |
| MT-127 | Room Booking → Create Collection | Use two disposable iCal feeds and no assigned device. Compare the returned group with an independent read. |
| MT-128 | Room Booking → Update Collection | Change a display field while keeping membership. Replace both calendar IDs with one. Verify each change, restore the original settings and membership and compare again. |
| MT-129 | Room Booking → Delete Collection | Verify the test group is gone and both calendars remain. Remove both feeds and verify no billable resources before uninstalling. |
| MT-130 | Room Booking → Get Connect URL | Compare form details for all four account types with independent reads. Do not follow links or grant access. Check that the integration list stays empty. |
| MT-131 | Plugin Setting → Delete | Back up plugin settings and all playlists. Create a disposable private plugin. Check that a wrong expected name leaves the plugin intact. Delete it with its exact name and ID, then compare the settings and playlists with the backups. |
| MT-132 | Plugin Setting → Remove Transform | Use a disposable private plugin. Save and read a test script at `transform_js`. Confirm removal, read the null result independently and check that another attempt stops before deletion. Delete the test plugin and verify the backups. |
| MT-133 | Plugin Setting → Generate Featured Image | Back up the playlists and settings. Use a disposable private plugin with static test markup and no personal data. Confirm generation and check for `generating`. |
| MT-134 | Plugin Setting → Remove Featured Image | Wait for the disposable render. Confirm removal and verify a second attempt reports HTTP 422. Delete the test plugin and compare the backups. |
| MT-135 | Playlist Item → Duplicate | Back up all playlists, schedules and plugin settings. Duplicate a hidden disposable plugin on a test device. Compare the returned IDs and visibility with independent reads. Delete both test instances and check the backups. |
| MT-136 | Account → Update Profile | Back up the profile in memory. Confirm that a wrong expected ID blocks the write. Submit the existing title bar setting and check the complete profile independently. Keep the key and personal values out of results and logs. |
| MT-137 | Mashup → Get | Back up the plugins and playlists. Use a disposable mashup with one empty position. Compare the summary and version with an independent read. Check that the error message is absent. |
| MT-138 | Mashup → Get Timeline | Compare today and a past date with separate API reads. Remove the disposable playlist item and plugin. Check that the mashup is gone and the original settings and playlists match the backups. |
| MT-139 | Mashup → Update | Back up both playlists and plugin settings. On a disposable mashup, assign the second position and change the first text scale. Clear the scale with null. Check both positions and the version. Confirm that a stale version cannot change the mashup. |
| MT-140 | Mashup → Reset Health | Reset the disposable mashup. Check health, the retry count and the saved settings in a separate read. Remove the test item and plugin. Verify that Get returns 404 and the original playlists and settings match the backups. |
| MT-141 | Mashup → Create | Back up both playlists, settings and schedules. Use a disposable plugin. Check 1x1, 1Lx1R and 3x3 on a supported device. Compare the receipt and saved item. Verify the grid, scales and assignments separately. Remove each new item and the temporary plugin. Check retired mashup IDs and compare the backups. |
| MT-142 | Plugin Setting → Upload Image | Back up plugin settings and playlists. Use a disposable Webhook Image setting and a synthetic binary image. Leave device validation on. Check the receipt and optional times. Verify that the output omits image data and the server message. Delete the setting and compare both playlists and original settings with the backups. |
| MT-143 | Plugin Setting → Reset Credentials and Delete | Back up the settings and playlists. Use a disposable non-OAuth plugin with no other instances. Confirm that a wrong plugin ID blocks the reset. Use the correct ID and exact name. Check removal with a separate list read and compare all original IDs and playlists with the backups. |

Keep test calendars and collections off all screens. Use only a public
holiday feed, leave personal accounts disconnected and verify that the
billable count stays at zero before cleanup.

### MT-144 · Room Booking → Remove calendar and collection screens

1. Back up both device playlists, schedules, settings and app state. Use
   an isolated Room Booking installation, test calendar and test collection.
   Check billing and assignments before testing. Avoid activating paid screens.
2. Try each removal with confirmation off, then with Retry On Fail on.
   Expect no request. Try a Device ID of `url` in Device mode and expect
   the same refusal.
3. Confirm each removal with retries off for an already detached device
   and again for Browser Display. Expect success, the correct IDs and
   `was_assigned: false`. Check the lists and screens independently.
   On a dedicated preassigned test fixture, expect `was_assigned: true`
   and verify all other assignments remain. Check that no links appear.
4. Remove disposable resources. Recheck billing, installations, playlists
   and schedules against both backups.

## Author analytics

Use the Account API. Do not copy search text or account statistics into test logs.

<!-- prettier-ignore -->
| ID | Operation | Expected result |
| --- | --- | --- |
| MT-89 | Author → Get Analytics | Compare totals, plugins, health and daily counts with `/api/analytics`. Keep null percentages. |
| MT-90 | Author → List Search Insights | Compare each term and demand band with `/api/search_insights` in order. |
| MT-91 | Author → List Plugin Errors | Compare groups with `/api/analytics/errors`. Include hidden groups. Check that `message` requires Include Error Messages. |
| MT-92 | Author → Get Uninstall Feedback | Compare totals, reasons and comment metadata with `/api/analytics/uninstall_feedback`. Check that `detail` requires Include Comment Text. |
| MT-94 | Author → List Plugins | Compare IDs and statuses with `/api/my_plugins`. Only Include Integration Details can add the client ID and configured URLs. Never log the URLs or open them. |

### MT-145 · Author → Hide Plugin Error and Unhide Plugin Error

1. Back up the current error list. Use a disposable synthetic error key
   with a unique message. Never change alerts for real error groups.
2. Check both actions with confirmation off and with retries enabled.
   Expect no request. Pass the row as an input item, confirm Hide and
   check `hidden: true`. Confirm Unhide and check `hidden: false`.
3. Check that results and errors omit the message. The DELETE URL
   contains it. Protect request logs. Restore the synthetic group in
   cleanup and compare the error list with the backup.

## Account profile

### MT-93 · Account → Get Profile

1. Use the Account API. Compare the ID, locale, time zone and title bar
   setting with an independent profile read. Never log the raw response.
2. Verify that only **Include Personal Data** adds names and addresses.
3. Check that the key and `api_key` field are absent in both modes.
   Clear temporary executions after the check.

### MT-95 · Execution error parameters

1. Use synthetic values for literal fields and a malformed callback.
   Check that validation fails before any request and the error node
   contains only the fixed resource and operation as parameters.
2. Run Account → Get Profile and a read that returns a known API error.
   Check item pairing and status in continue mode. Inspect only the
   error object for synthetic markers, then clear temporary executions.

## Cleanup

- Restore or delete disposable TRMNL targets.
- Remove temporary n8n state and public exposure.
- Remove temporary secrets and backups.
- Use a different method to make sure that restored state is correct.
- Run the quality gate from a clean checkout.

Unexpected hosted behavior is only an observation. Do not make it a documented
contract until official documentation and a repeatable test support it.
