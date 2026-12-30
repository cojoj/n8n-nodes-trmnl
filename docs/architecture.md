# Architecture and Product Boundaries

`n8n-nodes-trmnl` uses n8n as an automation backend for TRMNL. It does not use
n8n as device firmware or as a replacement TRMNL server. A device gets rendered
content during its refresh or check-in cycle.

## Why the Node Is Programmatic

The integration needs explicit payload validation, item pairing, response
normalization, literal Liquid handling, synchronous Polling, and safe errors.
Descriptions, actions, routing, transport, and payload helpers are different
parts. Tests can examine each part independently.

## Credential Boundaries

The package uses different credentials:

- **TRMNL Private Plugin API** identifies one documented Private Plugin Webhook
  endpoint by full URL or Plugin Setting UUID.
- **TRMNL Account API** stores the bearer key for Account, App, Author, Markup Render, Device,
  Playlist Item, Saved Playlist, User Theme, Plugin Catalog, Recipe and Plugin Setting operations.
  Node v1.3 requires the key for Render. Earlier versions use it only if the user selects Account API.
- **TRMNL Polling Header Auth API** authenticates inbound requests to the TRMNL
  Trigger.

Do not use a credential for a different trust boundary. Private Plugin endpoints
accept only documented TRMNL URLs and UUID shorthand. Do not put secrets in
logs, fixtures, screenshots, or errors.

When the action fails, keep only the fixed resource and operation in
the parameters attached to its error. n8n can return a passed-in error
unchanged, including its original node. Construct a fresh error from the
message, item index and any safe transport metadata.
This affects the error object. n8n can still store the workflow and
execution inputs separately.

The transport extracts HTTP status and validated retry information.
`helpers/changeErrors.ts` uses that information and the request phase to
build guidance for file, profile, plugin, theme and device changes. Keep
the raw error and response body out of this helper. A failed verification
read cannot establish that the write failed.

Resolve Account API and Private Plugin credentials once for each item. Pass
the result to the HTTP helper. Without it, the helper evaluates credential
expressions against the first item in the batch.

Account Get Profile and Update Profile read `GET /api/me`. TRMNL can echo the API
key. Build a new record from validated scalar fields. Exclude the key,
unknown fields and raw response data. Require a fixed switch for names
and email addresses in Get Profile output.

Update Profile requires a fixed confirmation and a matching account ID.
Send selected fields only. Translate explicit clear options to null.
Verify the response and a second read against the original profile with
the same credential. Check the login email and unselected fields too.
Accept the requested time zone in Rails or IANA form. Return field names
without their values and keep personal data out of errors.

The Account API credential test sends one `GET /api/devices` request with
redirects disabled. It accepts a device list or an HTTP 403 with a recognized
message for missing `read` access. The entire error string must match.
A generic or ambiguous HTTP 403 fails. The test never attempts a
write. n8n's credential test context exposes only the `request` helper.
The execution paths use the modern HTTP helpers.

Action node v1.3 uses the Account API for Markup Render. Earlier nodes keep
their authentication selection. They must opt in to Account API authentication
to render on the current service. Never retry a rejected render anonymously.

For Set Content, v1.3 measures the incoming merge variables. Only TRMNL
can check the final size after Deep Merge or Stream. Older nodes retain their
full-request size checks. The plan selector stores `regular` or `plus`.
Numeric selections from older nodes identify the plan by the old byte limit.
A saved custom byte limit still measures the full request.

n8n can omit a default variable mode when it saves a workflow. It also
removes inactive parameters before execution. In v1.3, Automatic keeps the
saved JSON during loading. If the workflow has no saved JSON, Set Content
uses fields. For Render, v1 and v1.1 default JSON and v1.2 Input Data can
produce identical saved parameters. In this case, v1.3 stops before HTTP
and requires a source selection. Only an explicit Input Data selection
sends the full item on v1.3. Invalid JSON must stop the request.

Keep the legacy collection fields in the description. n8n drops undeclared
fields and inserts top-level defaults during workflow loading. A nested
merge strategy or stream limit takes precedence only over those fixed
defaults (Replace and 10). Compare the raw main controls with the defaults
before expression evaluation. A main control expression takes precedence
for every item, including items where the result equals the default.
Read only the selected option by its parameter path. Reading all of
`options` evaluates unused expressions, including references to deleted
nodes.

## Async Polling

The trigger defaults to synchronous Polling. Async Polling requires Header Auth
because the incoming request supplies the destination for workflow data.
The trigger keeps the saved Polling authentication setting when you change
strategies. It uses this setting only for synchronous Polling.
The trigger validates the decoded `callback` query parameter before n8n sends
HTTP 202. It exposes the URL once as `callbackUrl` and omits the header.
Restrict access to stored execution data.

Send Callback resolves each URL and payload once before it starts a batch.
It validates the URL again because an expression can change it. It checks
that each payload is a non-empty object after JSON serialization. An empty
replacement, an invalid item, or a duplicate URL stops the whole batch before
any write. The duplicate check compares numeric versions. It does not store
URLs across executions or prevent a workflow retry.
It accepts only `https://trmnl.com/api/async_callbacks/{id}?v={digits}`.
It preserves the exact version, disables redirects, and sends only the
`merge_variables` object in a single POST per item. It attaches no credential.
The action requires HTTP 200 and `status` equal to `ok`. It discards other
response data. Each URL works once. Do not retry a callback.

## Compatibility Contract

Names, operation values, parameters, defaults, versions, output shapes, and item
pairing are saved-workflow contracts. For a breaking or default change, add a
node version and regression tests for previous workflows.

The package has no runtime dependencies. It declares `n8n-workflow` as a peer
dependency and uses n8n strict mode. Automated checks test the package and tool
contracts. They do not prove live TRMNL behavior.

## Side-Effect Boundaries

You can set retries for repeatable reads and Markup Render. Do not set automatic
retries for write operations. If the software sends the same write more than
one time, hosted state can change more than one time.

Plugin Setting Start Refresh sends a single Account API request. TRMNL
can call the configured polling URL or queue a render of the existing
data. Only a pending fetch has a job ID. Get Refresh checks that job once.
A completed result can disappear after one read. Do not retry Get Refresh
automatically. Never fetch a polling URL from the API response. Keep logs opt-in and
omit the URL from diagnostic output. A plugin refresh does not request
a physical device check-in.

Plugin recovery uses fixed Account API POST routes. Reject **Retry On Fail**
before these writes. Handle HTTP status codes directly to prevent the n8n
authentication helper from repeating a POST after HTTP 401. Never send
`include_forks` on a health reset. Clear State requires a saved boolean
confirmation. An expression cannot authorize it. Return only the debug log
expiry or a success flag for the two HTTP 204 responses, plus the numeric
plugin reference when available.

Device management uses one Account API credential and one device ID per
input item. Use the same operation list for routing and the TypeScript
type. Keep the requested settings separate from the additional fields
that must remain unchanged.

Set Auto Advance, Set Sleep Screen, Set Refresh Interval,
Set Firmware Updates, Update Notifications, Rename and Set Orientation check
`management.writable_fields` and the applicable model
limits before sending a single PATCH. Check the returned device ID and
selected settings. Read the device again to detect ignored writes. Return
only the confirmed settings and operation metadata. Do not retry or send
a corrective write. Update Sleep Mode keeps its existing contract.
Require a current boolean for the selected screen setting. For Set Sleep
Screen, verify that the daily start, end and enabled state did not change.
Set Firmware Updates requires a fixed boolean and separate fixed confirmation.
Send only `ota_enabled`. Check the original firmware channel and pinned
version after the change. Never request a firmware installation.

If TRMNL returns invalid capability data, report a sanitized API error.
If valid capabilities exclude the request, report an operation error.
Both checks stop before the write. Distinguish an explicit rejection of
the write from a timeout or failed verification. A failed verification
read cannot tell you whether TRMNL applied the write.

Identify requires a saved confirmation and `management.actions.identify`.
Send a single identification request. HTTP 202 with `data.success` set to
true confirms only that TRMNL queued the request. No Device Display API
request is necessary.

Mashup Create checks the device layouts and the original playlist.
After one POST, verify a single insertion and the existing item order,
targets, durations and visibility. Read back the new layout, cells,
settings and scales. A 1x1 layout adds a plain item. Verify its plugin
setting in the playlist. Reject a scale override for this layout because
the API accepts the field but discards it.

Mashup Get checks the numeric mashup ID, position keys and settings
before returning a summary. Omit raw error text. Keep the opaque
version for later updates. Mashup Get Timeline uses the same date and
response checks as Plugin Setting Get Timeline. Do not send device
hours or source filters.

Mashup Update and Reset Health use one resolved credential per item.
Check the target before the write. Update compares the input version
with Get and sends it in the PATCH to detect concurrent changes. Check
selected and unselected settings in the response and in a new read.
Reset Health checks the success flag and reads health and settings
again. Neither operation retries a failed write or verification.

Playlist Item edits use a fixed device ID and a single resolved Account API
credential for each input item. Move, Set Duration, Add to Device, Duplicate, Reorder,
Remove From Device, Set Appearance and Reset Appearance require read access
for checks before and after the write. Validate membership before item
writes and the complete ID set before Reorder. Compare the returned list
order by item ID. Never use `row_order`
as a position. These checks do not lock the playlist. Disable retries and
redirects. Only a saved boolean can authorize removal. Keep the existing
visibility and scheduling operations unchanged.

Duplicate requires a separate fixed confirmation. Verify one new item
and a different plugin setting or mashup ID of the same type. Check
that the other items keep their order, visibility and assignments. Read the new
visibility from the device playlist. Never assume a hidden source
creates a hidden copy. Keep nested plugin settings out of the result.

Plugin Catalog and Recipe discovery uses GET requests. List Categories uses the
public categories endpoint without credentials. Use the Account API for
the other five discovery operations. Keep catalog IDs and keynames separate from
installed Plugin Setting IDs. Only a single path segment can hold a keyname.
Never fetch a URL from a search result.

Recipe Verify Custom Fields sends one authenticated POST per item to
`/api/plugin_settings/custom_fields/verifications`. It validates YAML
without saving it. Preserve the source text and let TRMNL parse it. A
successful request can return `valid: false`. Return only the boolean and
safe validation messages. Remove the YAML from saved error nodes.

TRMNL can accept a sort value and ignore it. Only send Newest or Oldest
for cursor pages and for the plugin catalog. For recipe items, omit
`sort_by` for API Default. Allow Trending for keywords. Allow the other
rankings only for an empty query or a single category. Validate the
resolved query and sort order for each item before HTTP.

Check the resource, field types and requested identity before you return
discovery records. A recipe detail must include a known installation method.
Compact results can omit installation fields. A plugin can have a null
form type or a null list of form fields.

Ordinary searches return one item per match. A cursor request returns one
page per input. Keep the compact items and the cursor together. Reject a
missing or repeated cursor in a page response. A null cursor ends the
search. Omit input cursors from saved error nodes. Check the requested ID
or keyname on a detail read. Treat recipe markup as data. Return only the
requested sizes that TRMNL supplies. Do not evaluate Liquid or install a
recipe.

Author analytics preserve nullable health values and the order of the
daily growth series. Return search demand as the band that TRMNL supplies.
Do not treat query text as markup or as a URL. Keep error messages and
written feedback out of the default output. Only a fixed boolean can
enable each type of text. Return documented fields only. Keep the
third-party plugin list separate from installed settings and recipes.
Exclude client IDs and URLs by default. Never return client secrets.
Hide and Unhide use separate fixed confirmations. Select only the four
group fields from each input row. Keep the message exactly as supplied.
Send it in the POST body or DELETE query as required by TRMNL. Never
include it in results or errors. Require HTTP 200 and a matching
boolean `hidden` value.

App lists use the Account API. Keep the catalog key separate from
the installation UUID. Check every row before returning any items.
Return only documented fields. An empty installation list is valid.
Install can return an existing installation. Match its key and avoid
claims about creation. Uninstall requires an explicit fixed confirmation
and an installation UUID. Accept only an empty 204. Disable automatic
retries for both changes and check List Installations after uncertainty.

Keep catalog and installation actions in `actions/app.ts`. Fleet actions
live in `actions/fleet.ts` and use the same installation UUID validation. Check the ID
on the summary and project the master, alerts and member list onto
documented fields. Include the alert email only on explicit opt-in.
Preserve TRMNL order and reject duplicate device IDs before returning
any rows.

Validate device IDs separately from installation UUIDs. Check that the
added member is the requested device with role `mirror`. Removal requires
a fixed confirmation and an empty 204. Neither operation requests a push.

Use separate fixed switches to set and remove a master. Check the
returned installation and master IDs before returning a filtered
summary. Remove the master by installation UUID alone. Never resolve a
hidden device ID on that path.

Fleet pushes have separate fixed confirmations for one device and all
mirrors. Reject an invalid device ID before building the path. Require
HTTP 202. Accept an empty acknowledgment or a valid mirror count on a
broadcast. Never infer delivery or replay a push after an ambiguous
response.

Fleet settings replace the inheritance list. Only a fixed Playlist Only
selection may send an empty list. Alert changes preserve omitted fields
and distinguish an unchanged recipient from an explicit null for the
account owner. Check the returned fleet ID and requested changes before
acknowledging the write. Omit recipient addresses from write results.

Keep calendar and collection target validation in `actions/bookingTarget.ts`.
Keep logo and settings inputs in `descriptions/bookingSettings.ts`.
Room Booking uses the shared installation UUID validator. Keep paths fixed
under `/api/apps/room_booking/{id}` and match the summary ID to the request.
Select output fields at every level to exclude payment URLs, subscription
IDs and unexpected nested data. Preserve nulls for unset preferences.
For Get Connect URL, match the TRMNL form and integration page to the
requested installation and provider. Never submit the form or follow links.
Validate the entire list before emitting items. Scope integration IDs by
type and keep calendar IDs prefixed by provider. Expose a sync error flag
to avoid storing messages that can contain private feed URLs.
Match the calendar ID before returning bookings. Preserve timestamp
precision and offsets. Check each event and omit titles at every level
unless the user enables the fixed title option.
Keep pending room screens as null. Select screen fields explicitly. Include
the signed HTTPS URL only with fixed consent and never fetch it in the node.
Screen removals use the same credential for both list checks and one DELETE.
Match a unique calendar or collection. Check device membership by numeric
ID and browser removal by explicit null in `url_display_url`. Keep that
field out of results. An empty 204 alone cannot establish the final state.
Room Booking settings updates require a fixed confirmation. Reject empty
patches and automatic retries. Preserve false values and send null only
for explicit resets. Compare the returned settings with every sent field.
Use the n8n binary helpers for logo uploads. Check size before loading the
file and compare it with the buffer length. Check the image signature
without rendering the image. Send only the base64 bytes. Validate the
selected attachment flag on upload and require an empty 204 on removal.
Calendar writes require operation-specific confirmation. Pass a feed URL
only in the create body. Check the returned calendar name on creation,
match the typed ID on refetch and limit deletion to iCal targets.
Select calendar changes by provider. Validate all changes before sending
one PATCH. The response has effective names and time zones. It cannot
confirm the source of a value after clearing an override.
Collection updates replace membership only when Calendar IDs is supplied.
Reject empty and duplicate input sets. Match the complete returned set
independently of order and verify each other requested field.

Platform reads use fixed public paths. Return one item per input.
Check framework release dates and match the latest version to the list.
Validate each IP address in its own family. Do not connect to returned
addresses or use them as a substitute for Polling Header Auth.

Firmware reads use the public API without credentials. Keep the stable
model and web flasher keyname separate. Reserve the `flash` path for the
flasher catalog. Check the requested model on a detail read. Treat build
URLs as data. Never follow them.

List Models and List Palettes use the public catalogs without credentials.
Keep the order of the model's palette IDs when filtering. If the model
has no palette IDs, return an empty list and reject palette selections
for that model. Before a palette write, read the selected device with its
account credential. Use its model name to check the public model catalog.
Check custom theme references against the same account. User Theme List
returns only IDs, names and theme references.

User Theme Get returns settings. Require a boolean for Include SCSS.
Check the types of known settings in the response. Preserve new fields.
Reject duplicate JSON keys in Create and Update before the first request.
Import extracts the token from a TRMNL share link or accepts a token.
Send it only in the request body to the fixed Account API import route.
Remove the share field from the node copy attached to an error. n8n can
retain literal values in the workflow and execution stack. Resolve one credential
per item. Block retries and redirects on theme writes. Require a saved
boolean to delete a theme or replace all settings. Read the current theme
before Update. A rename must preserve settings. Compare the write response
with the requested fields and a separate read. TRMNL can remove a blank
font. Accept only JSON objects for advanced settings so the node can
compare the requested mapping with the saved one. For Delete, require HTTP 204
and check that the ID is absent from the account list.

Set Appearance accepts a nonempty selection of fields. Reset Appearance
sends null only for explicitly selected fields. Before and after the edit,
require all four appearance fields and a boolean visibility value. The
duration must be null or a positive integer in seconds. Compare the
selected fields with the write response and read the playlist again.
Verify all four appearance fields, duration and visibility on the target
and the ordered item IDs on the device. Send no automatic correction if
verification fails.

Saved Playlist uses the Account API. Resolve the credential once per item
so the name check and the save use the same account. The API has no atomic
create-only operation. The default name check needs read access. Retain the
IDs for that input item and report a possible overwrite if the save returns
one of them. The write needs content access. Require a saved boolean for
overwrite, restore and each type of deletion. Block automatic retries on
writes. A successful restore response only acknowledges a queued job. Verify
the device playlist separately. A saved copy can change when a device
switches away from it.

Plugin Catalog Install, Recipe Install and Plugin Setting Update, Update
Fields, Copy and Delete share a single Account API credential per input. Block
retries and redirects. Validate the source before the write. Use the
catalog ID from Get to create a plugin. Check the recipe installation
method and require fixed switches for device placement and OAuth sharing.
Only send the device ID when selected. Verify one insertion and check
the original playlist order and plugin assignments. Reject an empty
string from a Fields expression before sending a request.

Use numeric setting IDs for plugin management operations. Check new
IDs against the original list. Compare the write response with a separate
list read for Install, Copy and Update. Check the unselected settings
against the original values. Accept an exact refresh interval even if it is
absent from `refresh_interval_options`. If TRMNL raises the requested value,
require a change from the original interval and verify the nearest option
in Get Details. Update Fields returns an acknowledgment with a warning
count. Some fields are secret. Do not include form values or raw warnings
in the result or in errors. Do not replay a failed verification.

For Plugin Setting Delete, require a fixed confirmation and an exact name
match for the selected ID. Accept only an empty HTTP 204 response. Read
the list again with the same credential. Check that the selected ID is
absent and all other original IDs are present. This check covers the
settings visible to that credential. It cannot lock a plugin during a
concurrent edit.

Reset Credentials and Delete adds a separate fixed confirmation and a
match on the plugin ID. Send a single DELETE to the setting's
`credentials` endpoint. Use the same ID checks as Delete after the
empty 204 response. The list can confirm setting removal. It cannot
confirm provider access for other settings. Never return credentials.

Remove Transform uses the numeric setting ID and one Account API credential
for both markup reads and the deletion. Require a fixed confirmation and
block retries. Require a string at `transform_js` before the write, an
empty HTTP 204 and an explicit null at the same size after the write.
Keep the script and shared markup out of results and errors.

Featured image changes use separate fixed confirmations, a numeric
setting ID and one request without a body. Accept only HTTP 202 with
`generating` for generation and an empty HTTP 204 for removal. A job
can already be in progress. Do not promise completion or a new job.

Upload Image uses a numeric setting ID and one Account API request.
Require saved confirmation and disable retries. Check the input size
before and after reading the binary field. Identify PNG, JPEG and WebP
from their bytes. TRMNL decodes the image and checks the device limits.
Send only the base64 data. Omit the response message and image bytes
from the receipt. An acknowledgment confirms acceptance only.

Plugin Setting file transfers use the Account API. Require a saved
confirmation for each direction. Exports can contain private polling
data. Keep source text out of import results and saved errors. Read ZIPs
in memory. Check entry names, local and central headers, size limits,
checksums and UTF-8. Accept stored and deflated entries, including
TRMNL's ZIP64 size fields. Do not extract files to disk.

Use the shared binary input reader for archives, images and logos.
Check the size limit before loading a stored file. Check the returned
byte count against the expected size before parsing or sending the file.
Keep format checks and size limits specific to the operation.

Before import, verify account ownership, upload permission and the
total size of the new and retained files.
Disable redirects and reject Retry On Fail. Send one write and read
the files again with the same credential. Check the returned settings
YAML against the input and the response. Check all Liquid files,
including omitted sizes. A successful response does not prove that a
device rendered the result.

These surfaces are not part of the 1.0 contract:

- Device Display API operations and routes that can advance playlist state
- Force Refresh
- Image upload
- Other plugin lifecycle operations
- Arbitrary Plugin Setting or Device writes
- Undocumented playlist mutations

Before you add one of these surfaces, TRMNL must document its stable contract.
Live acceptance must also make sure that the contract is correct. This is a
product and security decision.

## Evidence Model

Automated checks, n8n execution, API state, portal state, device behavior, and
cleanup are different claims. Use the
[manual test matrix](manual-test-matrix.md) for live checks and checks that
change hosted state.

## Release Model

Only a stable GitHub Release starts publication. The tag supplies the npm
version. Trusted Publishing supplies provenance. Refer to
[Releasing](releasing.md) for instructions.
