<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/cojoj/n8n-nodes-trmnl/main/nodes/Trmnl/trmnl.dark.svg">
    <img src="https://raw.githubusercontent.com/cojoj/n8n-nodes-trmnl/main/nodes/Trmnl/trmnl.svg" width="88" height="88" alt="TRMNL glyph">
  </picture>
</p>

<h1 align="center">n8n-nodes-trmnl</h1>

<p align="center">
  Connect n8n workflows to TRMNL Private Plugins and Account API resources.
</p>

<p align="center">
  <a href="https://github.com/cojoj/n8n-nodes-trmnl/actions/workflows/ci.yml"><img src="https://github.com/cojoj/n8n-nodes-trmnl/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
  <a href="https://github.com/cojoj/n8n-nodes-trmnl/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-171717" alt="MIT license"></a>
</p>

This n8n community package sends workflow data to TRMNL. It also supplies
Polling responses and manages the Account API resources in the table below. A
TRMNL device gets new content during a refresh or check-in. It does not get a
push at that time.

## Install

On a self-hosted n8n instance, open **Settings → Community Nodes**. Select
**Install**. Type this package name:

```text
n8n-nodes-trmnl
```

The n8n [community node installation guide](https://docs.n8n.io/integrations/community-nodes/installation/)
gives instance requirements and other installation methods. After the
installation, search for **TRMNL** or **TRMNL Trigger** in the node picker.

## Nodes and Operations

See the [API coverage table](https://github.com/cojoj/n8n-nodes-trmnl/blob/main/docs/api-coverage.md)
for the REST routes, saved action names and remaining gaps.

<!-- prettier-ignore -->
| Node | Resource | Operations |
| --- | --- | --- |
| TRMNL | Private Plugin | Set Content, Get Content |
| TRMNL | Account | Get Profile, Update Profile |
| TRMNL | App | Add Fleet Device, Get Fleet, Install, List, List Fleet Devices, List Installations, Push Fleet, Push Fleet Device, Remove Fleet Device, Remove Fleet Master, Set Fleet Master, Uninstall, Update Fleet Alerts, Update Fleet Settings |
| TRMNL | Author | Get Analytics, Get Uninstall Feedback, List Plugin Errors, Hide Plugin Error, Unhide Plugin Error, List Plugins, List Search Insights |
| TRMNL | Markup | Render |
| TRMNL | Mashup | Create, Get, Get Timeline, Reset Health, Update |
| TRMNL | Platform | Get Framework, Get Server IPs |
| TRMNL | Device | List, Get, Get Timeline, Get Logs, Get Forecast, Get Playlist Coverage, List Models, List Palettes, List Firmware, Get Firmware, List Flash Firmware, Update Sleep Mode, Set Refresh Interval, Set Auto Advance, Set Firmware Updates, Set Sleep Screen, Update Notifications, Rename, Set Orientation, Identify |
| TRMNL | Playlist Item | List, List by Device, Get Schedule, Replace Schedule, Clear Schedule, Set Visibility, Set Visibility in Bulk, Move, Set Duration, Add to Device, Duplicate, Reorder, Remove From Device, Set Appearance, Reset Appearance |
| TRMNL | User Theme | List, Get, Create, Import, Update, Delete |
| TRMNL | Saved Playlist | List, Save From Device, Restore to Device, Delete, List Switches, Create Switch, Delete Switch |
| TRMNL | Plugin Catalog | List Categories, Search, Get, Install |
| TRMNL | Recipe | Search, Get, Get Markup, Install, Verify Custom Fields |
| TRMNL | Room Booking | Get Summary, Get Billing, Get Settings, Get Calendar, Get Connect URL, List Bookings, List Calendars, List Calendar Screens, List Collections, List Collection Screens, Remove Calendar Screen, Remove Collection Screen, List Integrations, Update Settings, Upload Logo, Upload Color Logo, Remove Logo, Remove Color Logo, Create Calendar, Refetch Calendar, Update Calendar, Delete Calendar, Create Collection, Update Collection, Delete Collection |
| TRMNL | Plugin Setting | List, Get Details, Update, Update Fields, Copy, Delete, Reset Credentials and Delete, Get Files, Import Files, Download Archive, Upload Archive, Upload Image, Get Health & Logs, Get Merge Variables, Get Timeline, Get Data, Update Data, Read Markup, Write Markup, Remove Transform, Generate Featured Image, Remove Featured Image, List Markup Versions, Get Markup Version, Restore Markup Version, Start Preview, Get Preview, Start Refresh, Get Refresh, Enable Debug Logs, Reset Health, Clear State |
| TRMNL Trigger | Polling | GET or POST, with optional Header Auth |
| TRMNL Trigger | Async Polling | GET or POST with Header Auth, immediate HTTP 202 |
| TRMNL | Async Polling | Send Callback |

Action operations do not have automatic retries. Use **Retry On Fail** only for
temporary read errors or Markup Render. Before you use it for a write operation,
examine the possible side effects. Leave it off for **Start Refresh** and
**Get Refresh**.

## Credentials

- **TRMNL Private Plugin API** stores a saved Private Plugin Webhook URL or its
  Plugin Setting UUID. Use it for Private Plugin Set/Get Content.
- **TRMNL Account API** stores an [Account API key](https://docs.trmnl.com/go/private-api/account).
  A developer license is required. Use this key for Account, App, Author, Markup Render, Device,
  Playlist Item, Saved Playlist, User Theme, Plugin Catalog, Recipe, Room Booking, and
  compatible Plugin Setting operations. Platform and firmware lookups,
  List Models, List Palettes and List Categories are public. Use Private Plugin
  Set/Get Content for a Webhook Private Plugin. Do not use Account API Update/Get Data for it.
- **TRMNL Polling Header Auth API** stores the custom header name and value used
  to authenticate incoming Polling requests. Configure the same pair in TRMNL.

Each credential has a different trust boundary. Do not use a credential for a
different trust boundary. Use Polling without authentication only when you
intentionally make it public.

### Account API permissions

Use a scoped `trmnl_` key. Legacy `user_` keys still work on the endpoints
that TRMNL permits. Give the key access to the selected device or plugin.

| Operation                                                                            | Required capability  |
| ------------------------------------------------------------------------------------ | -------------------- |
| Device → List Models and List Palettes                                               | None                 |
| Device → List Firmware, Get Firmware and List Flash Firmware                         | None                 |
| Plugin Catalog → List Categories                                                     | None                 |
| Platform → Get Framework and Get Server IPs                                          | None                 |
| Account → Get Profile, Update Profile                                                | `profile`            |
| App → Install, fleet membership, settings, alerts and pushes                         | `apps`               |
| App → Uninstall                                                                      | `delete`             |
| Room Booking → Update Settings and logo changes                                      | `apps`               |
| Room Booking → Create Calendar, Refetch Calendar, Update Calendar                    | `apps`               |
| Room Booking → Create Collection, Update Collection                                  | `apps`               |
| Room Booking → Remove Calendar Screen, Remove Collection Screen                      | `read`, `apps`       |
| Room Booking → Delete Calendar, Delete Collection                                    | `delete`             |
| Device list, other reads, and Markup Render                                          | `read`               |
| Plugin Catalog and Recipe → Install, Plugin Setting → Update, Update Fields and Copy | `read` and `content` |
| Plugin Setting → Delete, Reset Credentials and Delete                                | `read` and `delete`  |
| Plugin Setting → Remove Transform                                                    | `read` and `content` |
| Plugin Setting → Generate Featured Image and Remove Featured Image                   | `content`            |
| Plugin Setting → Upload Image                                                        | `content`            |
| Plugin Setting → Import Files and Upload Archive                                     | `read` and `content` |
| Save From Device with the default overwrite protection                               | `read` and `content` |
| Playlist Item → Move, Set Duration, Add to Device, Duplicate and Reorder             | `read` and `content` |
| Playlist Item → Set Appearance and Reset Appearance                                  | `read` and `content` |
| Playlist Item → Remove From Device                                                   | `read` and `delete`  |
| Other playlist writes, Update Data, Write Markup, and Restore Markup Version         | `content`            |
| Device settings and Identify, except Update Sleep Mode                               | `read` and `devices` |
| Update Sleep Mode                                                                    | `devices`            |

The credential test lists devices without requesting your profile. When
TRMNL returns a recognized message that only reports missing `read` access,
the test accepts the key and reports that it could not verify writes.
Other HTTP 403 responses fail the test. Check the key's permissions and resource restrictions.

If the key is an expression, n8n evaluates it separately for each input item.

### Device ID compatibility

**Device → Get** and **Device → Update Sleep Mode** now reject arrays before
they send a request. This includes saved workflows that previously passed
a one-element array. Use a positive integer or a string of digits.
If an expression returns a list, select the intended device ID explicitly.

For **Update Sleep Mode**, set each sleep time to an integer from 0 to 1439
or a string of decimal digits in that range. Earlier versions could
convert a blank string, `null` or `false` to midnight. Use `0` for midnight.
When you disable sleep mode, the node ignores both times.

## Manage the account profile

Use **Account → Get Profile** with the **TRMNL Account API**. It returns
the account ID, locale, time zone, UTC offset and title bar setting.
Use `time_zone_iana` when you schedule a workflow for the account.

Enable **Include Personal Data** only if you need names, email addresses
or the account name. Protect saved executions. TRMNL can return the API
key in the profile response. The node omits that field in both modes.
The credential test still uses the device list.

Use **Account → Update Profile** with the numeric ID from **Get Profile**.
Back up the profile first. Enter **Expected Account ID** and select only
the fields to change in **Profile Changes**. Use **Clear Account Name**
or **Clear Notification Email** to remove a value. A blank string fails
validation. Use an IANA or Rails name for the time zone.

Check the recipient of low battery alerts. The title bar setting applies
to every screen. Enable **Confirm Profile Update** and leave **Retry On Fail**
off. The node checks the account, sends one update per item and verifies
the saved values. It returns the account ID and field names without
personal values. If verification fails, check **Get Profile** before
another update. Protect workflow inputs and saved execution data.

## Manage app installations

Use the **TRMNL Account API**. Leave **Retry On Fail** off for changes.

- **App → List** returns one item per available app. Use `app_key` to
  identify the app and `installed` to check its status on your account.
- **App → List Installations** returns one item per active installation.
  The `id` is the installation UUID. The `summary` can be null. If you have
  no installations, the operation returns no items.
- **App → Install** takes the app key and returns the installation.
  If the app is already installed, TRMNL returns its existing installation.
  Never assume a returned installation is safe to remove.
- **App → Uninstall** takes an installation UUID. Check the target with
  **List Installations** before enabling **Confirm Uninstall**. This
  can cancel a subscription and permanently removes related calendars,
  fleet memberships and device bindings for each input item. Check
  billing before you proceed. A successful response includes `success`,
  `operation` and `id`.

If a write is interrupted, check **List Installations** before trying again.

### Inspect a fleet

Use **App → List Installations** and select the installation with
`app_key` equal to `fleet`. Pass its `id` to either read.

- **Get Fleet** returns the master, mirror counts, last push time,
  inherited settings and alert configuration. The master can be null.
  Turn on **Include Alert Email** only when the workflow needs that
  address. Protect saved executions that include it.
- **List Fleet Devices** returns one item per member, with the master
  first when present. An empty fleet produces no items. A reset device
  can have a null name or check-in state.

### Change fleet membership

Use a Fleet installation UUID and a numeric device ID. Leave **Retry On
Fail** off. Check **List Fleet Devices** after an interrupted request.

- **Add Fleet Device** joins a device as a mirror and returns the
  member record. A device can belong to one fleet. Joining does not
  request a push. Future pushes can replace its playlist and settings.
- **Remove Fleet Device** requires **Confirm Removal**. The device keeps
  the last pushed playlist. Removing it does not restore an earlier
  playlist. The result includes the installation `id` and `device_id`.

### Change the fleet master

Use **Set Fleet Master** with an installation UUID and the numeric
device ID. Enable **Confirm Master Change** only after checking **Get
Fleet**. The selected mirror becomes the source for future pushes and
the previous master leaves the fleet. The result is a fleet summary
without the alert email.

**Remove Fleet Master** requires its own **Confirm Master Removal**
switch. The installation UUID identifies the fleet. This removes its
current master and keeps the mirrors. The fleet cannot push again
until a new master is set. Leave **Retry On Fail** off for both operations.
Check **Get Fleet** after an interrupted request.

### Queue a fleet push

A push replaces the mirror's playlist and the settings selected for
inheritance. Check **Get Fleet** and **List Fleet Devices** first. Leave
**Retry On Fail** off. Each input item requests a separate push.

- **Push Fleet Device** takes the installation UUID and numeric ID of
  one mirror. Enable **Confirm Device Push**.
- **Push Fleet** targets every mirror in the installation. It has a
  separate **Confirm Fleet Push** switch.

An HTTP 202 returns `queued: true`, the operation, the installation
`id` and, for one mirror, `device_id`. Check `last_pushed_at` and
`in_sync` with **List Fleet Devices** before sending another request.
TRMNL limits pushes per hour. A queued request does not confirm delivery
to a display.

### Change fleet settings

Use the same Fleet installation ID. Leave **Retry On Fail** off. Check
**Get Fleet** after an interrupted request before making another change.

- **Update Fleet Settings** replaces the list of settings mirrors
  inherit on future pushes. Select orientation, palette, refresh
  interval or sleep settings. To clear the list, enable **Playlist
  Only**. This operation does not start a push.
- **Update Fleet Alerts** changes only selected fields. Set the overdue
  threshold to 30 minutes, one hour or four hours. Keep the current
  recipient, select the account owner or enter a custom address. When
  alerts are enabled TRMNL can send a digest to the selected recipient.

Both operations check the returned fleet and report `success`,
`operation` and `id`. Protect workflows containing a literal address.

## Inspect Room Booking

Use the **TRMNL Account API** with `read`. Find the `room_booking` entry in
**App → List Installations** and pass its `id` to **Installation ID**.

- **Get Summary** returns counts of connected accounts, calendars, collections
  and sync errors, plus assigned device IDs and subscription status.
- **Get Billing** returns prices per calendar, the billable count, trial
  length, grace period and subscription details. Manage payments in TRMNL.
  The node omits payment links and subscription IDs.
- **Get Settings** returns booking and display preferences. A null
  `time_format` means TRMNL chooses the format using the time zone.
- **List Calendars** returns iCal feeds and selected Google and Microsoft
  calendars. Use `id` (for example `ical:12`) and `has_sync_error` to
  identify calendars that need attention.
- **List Collections** returns calendar groups with their `resource_ids`,
  display layout and assigned devices.
- **List Integrations** returns connected providers, counts and sync times.
  Identify an integration by both `integration_type` and `id`.

Lists return one item per entry and no items for an empty list. The node
omits feed URLs, booking tokens, display links, account labels, email
fields and raw sync errors. Calendar and collection names are included.

### Find the integration page

Use **Get Connect URL** with a Google or Microsoft user or workspace.
Open `integrations_url` in a browser signed in to TRMNL. The account
owner starts the connection there and grants access with the provider.
The `url` and `method` fields describe a protected form. The node only
reads the form details. It does not submit the form or connect an account.

### Check a room calendar

Use the installation UUID and the full **Calendar ID** from **List Calendars**.

- **Get Calendar** returns the last synced calendar, its current booking
  (null for an idle room) and upcoming bookings. Check `last_synced_at`
  before using these results.
- **List Bookings** returns one item per confirmed booking in the next
  seven days by default. Select **Cancelled** for cancelled bookings.
  Supply **From** and **To** with time zones to select another window.
  An empty result produces no items.

Both operations omit meeting titles by default. Enable **Include Booking
Titles** only if you can store them in n8n execution data.

### Manage calendars

Each action requires a separate confirmation. Keep **Retry On Fail** off.
After an interrupted request, check **List Calendars** before retrying.

- **Create Calendar** adds one read-only iCal feed per item. Supply a
  name and a trusted HTTPS, HTTP or webcal URL. TRMNL reads the feed.
  Keep private URLs out of shared workflows and execution data. Showing
  calendars on screens can incur charges.
- **Refetch Calendar** requests a new sync for the selected calendar.
  Use the full calendar ID. TRMNL limits requests per calendar per hour.
  Check `last_synced_at` and `has_sync_error` in the returned calendar.
- **Update Calendar** changes only selected fields. For iCal, set the
  name, source feed, capacity or time zone. **Clear Capacity** and
  **Use Installation Time Zone** remove overrides. For Google or Microsoft,
  **Name** sets a display override and **Use Provider Name** clears it.
  All calendar types support the QR code and company logo settings.
  Check each target before enabling **Confirm Calendar Update**.
  Keep the original feed URL separately because output omits it.
- **Delete Calendar** removes an iCal calendar from TRMNL and every
  assigned device. It leaves the source feed intact. Manage Google and
  Microsoft selections in TRMNL.

### Manage calendar collections

Use **Create Collection** to group calendars. Under **Collection Fields**,
add **Name** and **Calendar IDs**. Enter the complete IDs from **List
Calendars**, separated by commas, for example `ical:12, google:3`.

Use the numeric ID from **List Collections** for changes and deletions.

- **Update Collection** changes only selected fields. **Calendar IDs**
  replaces the entire membership. Omit it to keep all members. Changing
  membership on a screen can change billing. Check **Get Billing**.
- **Delete Collection** removes the group from all devices. The calendars
  remain installed.

Each action requires confirmation. Leave **Retry On Fail** off. Check
**List Collections** after an interrupted request before repeating it.

### Check room screens

Use **List Calendar Screens** with a full calendar ID or **List Collection
Screens** with a numeric collection ID. Each assigned device produces one
item. A null `screen` means the first render is pending. An unassigned
calendar or collection produces no items.

**Include Screen URL** adds the signed image link to each rendered
screen. Anyone with the link can see the screen until the URL expires
(normally after 15 minutes). Leave this option off to keep the link
out of execution data.

### Stop showing a room screen

Use **Remove Calendar Screen** or **Remove Collection Screen** with
the corresponding ID. Choose **Device** and enter its numeric ID to
remove that screen from one playlist. Choose **Browser Display** to
disable the browser link instead. The calendar or collection stays installed.

Confirm the removal and turn off **Retry On Fail**. Each input item
checks the assignment, sends one removal request even if already detached,
and verifies the result. Output includes `id`, `device_id` (a number or
`url`) and `was_assigned` observed before removal. Browser links stay
private. If verification fails, check Room Booking before trying again.

### Change Room Booking preferences

Use **Update Settings** with `apps` access. Select only the changes you
want. **Automatic** clears the time format override. **Follow Owner**
clears the installation time zone. **Specify** sets an IANA name for
calendars without a time zone.

Check each input before enabling **Confirm Settings Change**. These options
can allow public bookings, change public links or show upcoming meetings.
Leave **Retry On Fail** off. Use **Get Settings** after an interrupted
request and **Get Billing** if TRMNL reports a billing lock.

### Change Room Booking logos

Back up the original files first. Each operation has its own confirmation.
Use `apps` access, leave **Retry On Fail** off and check both attachment
flags with **Get Settings** after a change.

- **Upload Logo** takes a trusted PNG, JPEG or SVG of up to 2 MiB from
  **Input Binary Field** (default `data`). Use **Update Settings** to turn
  on **Show Company Logo**.
- **Upload Color Logo** uses the same input. It overrides the standard
  logo on color screens. TRMNL requires a color device or an existing
  color logo.
- **Remove Color Logo** keeps the standard logo.
- **Remove Logo** permanently removes **both** logos.

## Check plugin analytics and demand

Use **Author** with the **TRMNL Account API**.

- **Get Analytics** returns one item with `plugins`, `stats`, `health` and
  `growth`. Each growth entry contains a date and the installation count
  to that date. A health percentage can be null when there are no live
  installations. Keep null values separate from zero.
- **List Search Insights** returns one item per search term that found no
  plugin or recipe for at least five users in the last 30 days. TRMNL puts
  the most frequent terms first. The `demand` field gives a range such as
  `5+`. It does not give an exact count.
- **List Plugin Errors** returns one item per current error group from the
  last week. Use `owner` to find who can act on the error. Check `hidden`
  before sending a notification. Enable **Include Error Messages** to
  return `message`.
- **Get Uninstall Feedback** returns totals, reasons and recent comment
  metadata in one item. Enable **Include Comment Text** to return
  `detail` in each entry of `recent_comments`.
- **List Plugins** returns one item per third-party plugin you author.
  The list includes development, review and published plugins. It excludes
  recipes. An empty list returns no items. **Include Integration Details**
  adds the client ID and configured URLs. These URLs can contain private
  values. The node does not connect to them.

The three options are off by default. TRMNL sends the original data to
the node. The node omits those fields unless you enable the matching
option. Protect execution data. Treat search terms, plugin names, messages
and comments as input from other users.

### Change error visibility

1. Use **List Plugin Errors** with **Include Error Messages** enabled.
   Filter the output to the groups you want to change.
2. Select **Hide Plugin Error** to exclude matching errors from the
   dashboard and email reports. Use **Unhide Plugin Error** to restore
   them. TRMNL can group messages that differ in numbers or URLs.
3. Keep **Plugin Error Row** set to the input item. The node sends
   `kind`, `subject_id`, `owner` and `message`. Unhide sends the message
   in the request URL. Protect request logs and execution data.
4. Confirm the change and turn off **Retry On Fail**. Each input item
   sends one request. The result includes `hidden` and omits the message.
   Check **List Plugin Errors** after an interrupted request. Hidden
   groups remain in that list while the errors are current.

## Check the TRMNL platform

These public operations require no credential. Each returns one item.

- **Platform → Get Framework** returns `latest` and a `versions` list.
  Each entry has a `version` and a `released_at` date. Use this list to
  check the framework version for your plugin markup.
- **Platform → Get Server IPs** returns the `ipv4` and `ipv6` address lists
  for TRMNL polling. Use them to review the allowlist for your webhook.
  Keep Header Auth enabled. The node does not change firewall rules.

## Find plugins and recipes

Use **Plugin Catalog → List Categories** without a credential. It returns
one item per category. To find plugins in a category, set **Category** in
**Plugin Catalog → Search** to `{{ $json.category }}`. Leave **Query** empty
to browse or enter keywords. **Plugin Catalog → Get** accepts the `id` or
`keyname` from Search and returns the plugin details and available form
fields. A Plugin Setting ID identifies an installed instance.

Category filters are case-sensitive. Use the spelling from **List Categories**.
For example, enter `news` for plugins and `#news` for recipes.

Use **Recipe → Search** to find published recipes. Enter keywords or
`#category` in **Query**. For example, try `#news`. **Recipe → Get** takes
the recipe `id` and returns details such as `install_method` and `custom_fields`.

### Search output

**Items** returns one item per match. A search with no matches returns no
items. Recipe Search defaults to 10 results. Set **Limit** from 1 to 25.

| Search                                                    | Sort By                                                                                            |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Plugin Catalog, any output                                | Newest (default) or Oldest                                                                         |
| Recipe, Items with keywords                               | API Default or Trending                                                                            |
| Recipe, Items with an empty query or a single `#category` | API Default, Newest, Oldest, Most Installed, Most Forked, Popularity, Recently Updated or Trending |
| Recipe, First Page or Next Page                           | Newest (default) or Oldest                                                                         |

**API Default** lets TRMNL set the order. For example, to find the most
installed news recipes, select **Items**, enter `#news` and select
**Most Installed**. To find the newest matches for `weather`, select **First Page**
and **Newest**. If an expression supplies the query, the node checks the
sort order for each input before it sends the request.

For larger searches, use **First Page**. Set **Page Size** from 1 to 100
(default 25). Each page returns one item with a list of summaries in `items`
and a `next_cursor`. Use **Split Out** on `items` to process each summary.
Use **Get** for full details.

To read another page, first check that `next_cursor` is not null. Select
**Next Page** and set **Cursor** to `{{ $json.next_cursor }}`. Keep the same
account, query, filters, sort order and page size. Stop when `next_cursor`
is null. Each execution reads one page per input.

### Read recipe markup

Connect **Recipe → Search** in **Items** mode to **Recipe → Get Markup**.
Set **Recipe ID** to `{{ $json.id }}`. By default the node requests Full,
Half Horizontal, Half Vertical, Quadrant and Shared. Select fewer sizes
to reduce the output. The `markups` object contains only available sizes.
For example, read `{{ $json.markups.markup_full }}` for Full or
`{{ $json.markups.markup_shared }}` for Shared. If none of the selected
sizes exist, `markups` is empty.

Search and Get do not install plugins or change playlists. Get Markup
returns literal Liquid. Review community source before you use it.
Protect n8n execution data that contains account results, cursors or source.

### Verify recipe custom fields

Use **Recipe → Verify Custom Fields** with the **TRMNL Account API** to
check a recipe form before you publish it. In **Custom Fields (YAML)**,
enter the list under `custom_fields`. Omit the parent key. For example, use
this list for a greeting field.

```yaml
- keyname: greeting
  field_type: string
  name: Greeting
```

TRMNL checks the list without saving it. You do not need a recipe ID.
Send only field definitions. Keep credentials and personal data out of
the YAML. n8n saves literal inputs in the workflow.

Use `{{ $json.valid }}` in an **If** node. Invalid YAML returns
`valid: false` and an `errors` array. The node replaces unknown messages
with a generic diagnostic to protect input data. Request failures use
the n8n error path. Check for duplicate keynames and unsupported field
types separately. TRMNL can accept both.

## Install and manage plugins

Use the **TRMNL Account API** with read and content access. Leave **Retry
On Fail** off. Each input to **Install** or **Copy** creates a new instance.
Filter search results to the intended item first. If a write times out or
verification fails, check **Plugin Setting → List** and the device playlist
before you repeat it.

### Install from the catalog

1. Use **Plugin Catalog → Get** to check `installable` and `form_fields`.
   Some plugins require authorization in the TRMNL portal.
2. Select **Plugin Catalog → Install**. Set **Plugin ID or Keyname** to
   `{{ $json.id }}` and supply a name for the instance.
3. Optionally enter **Fields (JSON)**. Use keynames from the form and string
   values. For example, use `{"phrases":"Hello"}` for Custom Text.
   If you use an expression, return `{}` to omit the fields. An empty
   string from an expression stops the installation.

The output `id` identifies the new plugin setting. Use this ID for the
operations below. The output `plugin_id` identifies the catalog entry.

### Install a recipe

Use **Recipe → Get** to review the installation method. Select **Recipe →
Install** and supply the recipe ID. A simple installation displays the
author's output. A fork can need additional fields. To use the author's
shared OAuth connection, explicitly enable **Inherit OAuth**. This option
requires `oauth_choice` and permission to share the connection.

By default, the node sends no device ID. To add the recipe to a playlist,
enable **Add to Device** and supply a numeric device ID. The node checks
that the playlist has one new entry and that the original entries keep
their order and plugin assignments. It returns the new `playlist_item_id`
and `device_id`.

### Change a plugin setting

Supply a numeric **Plugin Setting ID** from List or a previous installation.

- **Update** changes only selected settings. An empty description clears it.
  The node verifies that the other settings stay the same. If TRMNL
  increases the refresh interval, the node checks Get Details for the
  nearest allowed interval. The output then includes the saved interval
  and `requested_refresh_interval` in minutes. If the interval stays at its
  old value despite a different request, verification fails. Check the
  saved settings before you repeat the update.
- **Update Fields** changes the plugin form. Supply a nonempty JSON object
  with string values. Check Get Details for available fields. The response
  confirms that TRMNL accepted the request. A positive `warningCount` can
  mean that the current settings hide a field. Check the form in TRMNL.
- **Copy** creates a new instance with the source settings and markup.
  Use the returned `id` to change the copy.
- **Delete** permanently removes one plugin setting per input item. This
  can affect playlists on multiple devices. Back up the plugin and all
  affected playlists. Check the ID and copy the exact name from **List**
  to **Expected Plugin Name**. Enable **Confirm Plugin Deletion** and
  leave **Retry On Fail** off. The node checks the ID and name before
  deletion and verifies the remaining IDs with a second list read. If
  verification fails, check **List** and the playlists before you retry.
- **Reset Credentials and Delete** removes the account's OAuth credential
  for this plugin and permanently deletes the selected setting. Other
  settings for the same plugin can lose access. The setting is deleted
  even if the plugin has no OAuth credential. Back up the settings and
  playlists first. Use **List** to check all three values.
  - Set **Plugin Setting ID** to `id`.
  - Set **Expected Plugin ID** to `plugin_id`.
  - Set **Expected Plugin Name** to the exact setting `name`.

  Enable **Confirm Credential Reset and Deletion** only after you check
  every input item. Leave **Retry On Fail** off. The node checks that the
  target disappeared and all other original IDs visible to this key
  remain. Check provider access separately. If verification fails, check
  authorization and the affected playlists before continuing.

The node masks **Fields (JSON)** and omits the values and warning text from
its output. n8n saves literal inputs in the workflow. Use expressions for
sensitive inputs and protect workflow and execution data.

## Back up and restore plugin files

Use **Plugin Setting** with the **TRMNL Account API** and a numeric
**Plugin Setting ID**. The backup contains the settings and available
Liquid files. Back up playlist placement and runtime data separately.

**Protect the backup.** Your `settings.yml` can contain polling headers,
request bodies, and private URLs. Enable **Confirm Export** only when
you trust the destination. Restrict access to n8n executions and stored
files. Never commit a private export to a public repository.

| Operation        | Input or output                                                                  |
| ---------------- | -------------------------------------------------------------------------------- |
| Get Files        | Returns `id` and a `files` object with UTF-8 text by filename.                   |
| Download Archive | Returns `id` and the TRMNL ZIP in the binary field `data`.                       |
| Import Files     | Set **Files (JSON)** to `{{ $json.files }}` from Get Files or supply a file map. |
| Upload Archive   | Supply the exported ZIP in **Input Binary Field** (default `data`).              |

Use a flat file map or an original TRMNL ZIP. Include `settings.yml`.
Optional files are `full.liquid`, `half_horizontal.liquid`,
`half_vertical.liquid`, `quadrant.liquid`, and `shared.liquid`.
The node limits the ZIP and the total file content to 10 MiB each.
The ZIP size must match the input binary metadata. If it differs,
get a fresh copy before you import the archive.
It rejects folders, encrypted files, and unsupported ZIP layouts.

Before an import, save a separate backup of the target. Review the
settings, polling destination and markup. Use only a trusted source.
Prefer expressions for private input because n8n saves literal inputs
in the workflow. Select a private plugin you own, enable **Confirm Import**
and leave **Retry On Fail** off. Each input item updates one target.

The target must allow uploads. The combined size of new and retained
files must stay within 10 MiB. The node checks the saved settings against
both the input and the import response. It accepts changes to CRLF line
endings and the opening YAML document marker. Other changes in formatting
can cause a verification error. Omitted Liquid files must keep their
previous content. A successful import returns `id`, `operation`, `success` and
`fileNames`. If verification fails or the request times out, check
**Get Files** before you repeat the import.

## Manage a device

Use **Device → List** to find the device ID. Give the Account API key
`read` and `devices` access to that device. Leave **Retry On Fail** off.
Each operation below checks the device capabilities before sending a request.

| Operation            | Input and effect                                                                                                                         |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Set Refresh Interval | Set the seconds between check-ins. Use an integer from 300 to 86400 within the device limits. Shorter intervals use more battery power.  |
| Set Auto Advance     | Turn off to repeat the current screen until a button press or restart. This beta setting requires `auto_advance` in the writable fields. |
| Set Firmware Updates | Confirm whether the device accepts over-the-air updates. Turning them off can delay security fixes.                                      |
| Set Sleep Screen     | Show or hide the sleep screen during sleep mode. This leaves the daily sleep schedule unchanged.                                         |
| Update Notifications | Add **Low Battery**, **Offline** or both. Set each selected alert on or off. Omitted alerts keep their settings.                         |
| Rename               | Supply a nonempty **Device Name**. The device ID stays the same.                                                                         |
| Set Orientation      | Select `0` or `1`. Check the codes in `management.orientations` from **Device → Get**. Some models have a fixed orientation.             |
| Identify             | Enable **Confirm Identification** to request a screen with the friendly ID. Send one input item per device.                              |

For example, use a Schedule Trigger to set the refresh interval to 900
seconds in the morning and 3600 seconds at night. This setting does not
wake the device or force an immediate refresh.

**Set Firmware Updates** uses a fixed switch and a separate confirmation.
The same choice applies to every input device. The node verifies the
setting, firmware channel and pinned version. The action does not select
a version or request an installation.

For these settings operations, the node sends only the selected fields.
It checks the response and reads the device again. A successful result
includes `deviceId`, `operation`, `success` and the confirmed `settings`
with API field names. If verification fails, use **Device → Get** before
sending another write. The first request may have changed the device.

**Identify** returns `queued: true` when TRMNL accepts the request. The
screen can appear at the next check-in. The response cannot confirm
physical delivery. A second request can queue another identification.

### Check firmware versions

Use **Device → List Firmware** to get one item per model. Compare
`latest` with the version on your device. Each item includes a download
URL and a `versions` list. Before the first release, `latest` and `url`
can be null.

For **Get Firmware**, set **Firmware Model** to `{{ $json.model }}` from
List Firmware. For example, use `v2` for TRMNL X.

**List Flash Firmware** returns one item per web flasher model. Its
`keyname` can differ from the stable firmware model. Each build has a
version and a URL. Some builds also include an `elf_url` for debug symbols.
These operations read public metadata only. They do not download files
or install firmware.

## Diagnose a device

Use a scoped **TRMNL Account API** key with `read` access. After **Device → List**,
use `{{ $json.id }}` for **Device ID**. Each diagnostic operation returns one
item per input. These reads do not trigger a device check-in or advance the
playlist. Timelines and logs can contain private information. Check execution
retention before you use them.

### Device → Get Timeline

Leave **Timeline Date** empty for today in the account time zone. To select a
day, use `YYYY-MM-DD`. The node rejects invalid dates before it sends a request.

TRMNL can return a different day for a date outside the available history.
In live tests, both timelines returned dates from today through 29 days ago.
This range can change. If TRMNL substitutes another date, the node returns
an error to prevent duplicate or mislabeled reports.

- `data.recorded` contains recorded check-ins. Check `data.available` and
  `data.query_failed` before you interpret an empty list. The node rejects
  recorded events if telemetry is unavailable or the query failed.
  If `data.truncated` is true, the result covers only part of the day.
- `data.expected` contains predictions. Set **Timeline Source** to
  `PluginSetting:123` or `Mashup:456` to filter recorded and expected check-ins.
- `data.strip` shows the full rotation across all sources for the next 3, 12,
  or 24 hours. Only today's timeline includes predictions and the rotation.

Use `data.recorded` for historical analysis. Treat `data.check_in` as the
current device status, even when you request a previous day.

For an overdue alert, use an **If** node after today's device timeline.
Check `{{ $json.data.check_in?.state === 'overdue' }}`. A device can also be
asleep, on time, or unseen. A check-in does not confirm a physical screen update.

### Device → Get Logs

Get one page of logs, newest first. Select an exact level or source, or keep
**All**. **Log Limit** accepts 1 to 100 and defaults to 20.

To get an older page, first check that `data.more` is true. Keep the device
ID and filters the same. Enable **Use Log Cursor** on the next **Get Logs**
node and set both fields. Copy the full timestamp, including fractional
seconds, and the event UUID. The node rejects invalid cursors before HTTP.
The operation fails if the previous cursor's event ID appears in the next
page or its cursor. It also fails if TRMNL returns an empty page with
`more` set to true. Stop pagination on errors.

| Field            | Expression                                |
| ---------------- | ----------------------------------------- |
| Before Timestamp | `{{ $json.data.oldest_cursor.ts }}`       |
| Before Event ID  | `{{ $json.data.oldest_cursor.event_id }}` |

### Device → Get Forecast and Get Playlist Coverage

**Get Forecast** simulates the next 1 to 48 hours (default 24). Inspect
`data.steps` for wait times, reasons, and the next predicted render.

**Get Playlist Coverage** returns `data.period_count` and `data.gaps`.
A gap is a period with no scheduled item. Days run from Sunday (0) to
Saturday (6). Each window gives the start and end minutes from midnight
in the account time zone. The end minute is inclusive.

## Add a mashup to a device

Use **Device → Get** and check `mashup_layouts` for the target device.
Use **Mashup → Create** with read and content access. Enter the numeric
**Device ID**. Set **Mashup Layout** to a JSON object. Use plugin setting
IDs from your account. This example fills the left position and leaves
the right position empty.

```json
{ "layout": "1Lx1R", "contents": { "a": 123 }, "text_scales": { "a": "large" } }
```

For `3x3`, supply `grid_config`. Each cell has a unique position
(`pos`, a through i), a starting column and row (`col` and `row`,
1 through 3) and positive column and row spans (`cs` and `rs`).
Keep cells inside the grid. Do not overlap cells.

```json
{
	"layout": "3x3",
	"contents": { "a": 123, "b": 456 },
	"grid_config": [
		{ "pos": "a", "col": 1, "row": 1, "cs": 1, "rs": 3 },
		{ "pos": "b", "col": 2, "row": 1, "cs": 2, "rs": 3 }
	]
}
```

Confirm creation only once per intended item. Leave **Retry On Fail**
off. **The new item can be visible immediately.** Check **Playlist Item
→ List by Device** before you repeat a failed request. The result gives
the device ID, playlist item ID, visibility, `mashupId` and `version`.

The `1x1` layout adds a plain playlist item. Use only position a.
The result includes `pluginSettingId` in place of a mashup ID and
version. TRMNL ignores `text_scales` for this layout. Omit that field
and use **Playlist Item → Set Appearance** after creation.

## Inspect or change a mashup

A mashup combines several plugin settings on one screen. Use **Playlist
Item → List by Device** and copy the numeric `mashup_id` to **Mashup ID**.
Use **TRMNL Account API** with read access.

- **Mashup → Get** returns the layout, positions, plugin setting IDs in
  `contents`, text scales, grid, version, notification settings and health.
  An empty position can be absent from `contents`. The node omits the
  error message because it can contain private information.
- **Mashup → Get Timeline** returns one day of check-ins across devices
  under `data`. Enter **Timeline Date** in the account time zone or leave
  it empty for today. Check `available`, `query_failed` and `truncated`
  before using recorded events. Expected events are predictions. Protect
  access to saved executions.

For changes, use read and content access. Leave **Retry On Fail** off.
Confirm the operation for all input items. A mashup can appear on more
than one device.

- **Update** requires **Mashup Version** from Get. Review the current
  positions before each update. Enter only the fields to change in
  **Mashup Changes**. Use positive integer plugin setting IDs in
  `contents`. Use `small`, `regular`, `large`, `xlarge` or `null` in
  `text_scales`. A null value restores the device scale. The optional
  `health_notification_enabled` and `stopped_notification_enabled`
  fields take booleans. These settings can change email alerts.
- **Reset Health** asks TRMNL to resume renders. The node checks for
  healthy status and zero retries. Check the screen separately.

This example puts plugin setting 123 in position b and restores the
device text scale in position a.

```json
{ "contents": { "b": 123 }, "text_scales": { "a": null } }
```

Both operations return `operation`, `success`, `id` and `version` after
verification. If the version is stale or verification fails, use Get
and check the saved settings before you send another change.

## Schedule playlist items

Use **Playlist Item → List** for the account. To inspect one device, use
**Device → List** and set **Device ID** in **List by Device** to
`{{ $json.id }}`. The node returns one output per playlist item. An empty
playlist produces no output. An empty result can also mean that the device
is unavailable to the account. The node rejects duplicate item IDs within
one device response before it sends any items to the next node.

In **Get Schedule**, set **Playlist Item ID** to `{{ $json.id }}` from the
List by Device output. Each input returns one schedule under `data`. Check
`data.always_active` for an item with no schedule restrictions. Visibility
is a separate setting.

### Replace or clear a schedule

**Replace Schedule** replaces all weekly windows and dates. Save the original
schedule first. Select a **Schedule Source**.

- **Weekly Windows** requires one or more windows. Set the weekdays,
  start time and end time for each window. You can also set a date range.
  Use expressions for individual fields. Use **JSON** to supply the entire
  list of windows with an expression.
- **Dates Only** removes all weekly windows. Set at least one date.
- **From Get Schedule** reads `data` from the input item. Connect **Get
  Schedule** to **Replace Schedule** and supply the target item ID separately.
  The node copies weekly windows, dates and priority. It leaves out extra
  response fields. To copy an unrestricted schedule, use **Clear Schedule**.
- **JSON** accepts an object or JSON text. Supply only supported fields.
  Duplicate field names in JSON text, a field that evaluates to
  `undefined` or a missing array element stop the write.

Use local times in the account time zone and dates in `YYYY-MM-DD` format.
A range can have only a start or end date. **Repeat Yearly** needs both dates
and can cross New Year.

**Keep Current** preserves the priority. While an **Important** item is
active, only important items can appear. Select **Normal** to turn this off.

This **JSON** example schedules an item on weekdays from 09:00 to 17:00.
Sunday is 0 and Saturday is 6. In JSON text, use plain integers for
weekdays. Decimal points and exponents are invalid.

```json
{
	"week_schedules": [{ "week_days": [1, 2, 3, 4, 5], "start_time": "09:00", "end_time": "17:00" }],
	"date_range": null,
	"important": false
}
```

For dates only, use `"week_schedules": []` with a `date_range` object that
contains `start_on`, `end_on`, and `repeats_yearly`. Omit `important` to keep
its current value. Set `date_range` to `null` or omit it to remove date
restrictions.

**Clear Schedule** removes all windows, dates and priority. A blank
replacement fails before the request. Clearing does not unhide an item.

### Set Visibility

Use one positive integer or a string of decimal digits for **Playlist Item ID**.
Earlier versions accepted a one-element array. If an expression returns
an array, select the intended ID or use **Set Visibility in Bulk**.

### Set Visibility in Bulk

Supply one device ID, a JSON array of unique numeric playlist item IDs
from that device, and a **Visible** value. In JSON text, use only digits
for each ID. Decimal points and exponents are invalid. Use one input per
batch. For example, after **List by Device** for a single device, use an **Aggregate**
node to put all items in `data`. Set **Device ID** to
`{{ $json.data[0].device_id }}` and **Playlist Item IDs** to
`{{ $json.data.map(item => item.id) }}`.

Each write returns one confirmation with the TRMNL result under
`response.data`. A failed request can leave changes on TRMNL. Check
**List by Device** or **Get Schedule** before you retry. Playlist changes
affect future screen selection. They do not force a device refresh.

## Edit a device playlist

Select **Playlist Item** and the **TRMNL Account API** credential. Use
**Device → List** for the device ID and **List by Device** for current item
IDs. Back up the playlist and schedules before you edit them. A restore or
a scheduled switch can change item IDs. Leave **Retry On Fail** off.

- **Move** takes an item ID and a zero-based **Position**. The default
  is `0`, the first item in **List by Device**. The API field `row_order`
  is an internal sort key.
- **Set Duration** sets the time in whole seconds until the next check-in
  after the device shows this item. The default is 900 seconds.
  Choose **Use Device Refresh Rate** to clear the override. The output
  then has `duration: null`.
- **Add to Device** adds an existing plugin installation. Supply its numeric
  **Plugin Setting ID** from **Plugin Setting → List**. Use the returned
  `playlistItemId` for subsequent edits.
- **Duplicate** creates a copy of the plugin setting or mashup on the same
  device. The copy can be visible even when the source is hidden. Check
  the device and item IDs before you enable **Confirm Duplication**.
  Each input creates a copy. The output includes `sourcePlaylistItemId`,
  the new `playlistItemId`, its `visible` value and the new
  `pluginSettingId` or `mashupId`. Check the schedule separately.
- **Reorder** takes one input item with all current playlist item IDs in
  the required order. Use a JSON array such as `[302, 301, 303]`. Include
  each ID exactly once, including hidden items. Aggregate the rows from
  **List by Device** before you call **Reorder**.
- **Remove From Device** requires **Confirm Removal**. This removes one
  playlist entry per input item and keeps the plugin installation. If you
  add the plugin again, the new entry can have a different ID and settings.

Each operation reads the selected device playlist, sends one write and
checks the playlist again. The IDs and their order must match the requested
change. An unexpected addition, removal or change in order fails the check.
A successful edit returns `success: true`, `operation`,
`deviceId` and the verified edit fields. If the last check fails, the edit
can already be in effect. Check **List by Device** before you send another
request. Avoid concurrent edits. A successful edit does not confirm a
physical screen refresh.

### Change one item's appearance

Use **Playlist Item → Set Appearance** with the device ID and playlist
item ID. Add only the fields you want to change. Each input item sends
one edit. A blank value stops the edit.

| Field       | Accepted value                                                              |
| ----------- | --------------------------------------------------------------------------- |
| Palette ID  | A palette ID supported by the device model, such as `gray-4`                |
| Font Family | A TRMNL font identifier, such as `classic`                                  |
| Text Scale  | `small`, `regular`, `large` or `xlarge`                                     |
| Theme       | `none`, `dark`, `black-and-yellow`, `white-and-red` or a custom `theme_ref` |

**Device → List Models** returns one item per model with its `name` and
`palette_ids`. **Device → List Palettes** returns one item per palette.
To filter it, set **Model Name** to the model's `name` or to
`{{ $json.model }}` from **Device → Get**. Both lists work without a key.
The filtered list follows the model's `palette_ids` order, with the default
palette first. If TRMNL omits the IDs or lists none, List Models returns
an empty `palette_ids` array. The filtered list then returns no items.
Set Appearance checks the actual device model before it sends a palette.
The model list describes hardware support. TRMNL can still reject a
palette for a playlist item with HTTP 422. Check **List by Device**.
To change only the font, text scale or theme, omit **Palette ID**.
The node never sends a second write with a different palette.

**User Theme → List** returns `id`, `name` and `theme_ref` for each custom
theme. An empty list returns no items. Use `theme_ref` for **Theme**.
The node checks custom references against the account.

For example, set **Text Scale** to **Large** and **Theme** to `dark` in
the evening. In the morning, use **Playlist Item → Reset Appearance**
and select **Text Scale** and **Theme**. This clears those two overrides
and uses the device defaults. Select all four fields to clear all overrides.
The theme `none` is an explicit override. A reset sends `null`.

The confirmation includes only the selected fields under `appearance`,
with API names such as `text_scale` and `palette_id`. The node verifies
the item's appearance, duration and visibility and the playlist order.
If you need to restore earlier overrides, save them before the edit.

## Manage user themes

Select **User Theme** and a **TRMNL Account API** credential. Give the
key read access for verification and permission for the operation.
Turn off **Retry On Fail** for theme writes.

- **Get** takes the numeric **Theme ID** from **List**. It returns the
  theme name, ID, reference, settings and available timestamps. Enable
  **Include SCSS** to include the exported stylesheet in execution data.
  An expression for this option must return a boolean.
- **Create** takes a unique **Theme Name** and a **Settings** JSON object.
  For example, use `{"chip":"outlined","layout":{"corners":"round"}}`.
  Use `{}` for the framework defaults. For Create and Update, use each
  field name only once per object. Supply `advanced` as a JSON object,
  for example `{"advanced":{"channels":{"canvas":"black"}}}`. The node
  cannot verify YAML text and rejects it before sending a request.
- **Import** saves a copy under a unique name. In the TRMNL theme builder,
  select [Share](https://help.trmnl.com/en/articles/17569404-themes).
  Enter the public `https://trmnl.com/t/…` link or the snippet. The node
  sends the token to the Account API. It never opens the link. Masking
  does not encrypt a saved workflow value. The node removes the share
  field from errors. n8n can still store a literal link in the workflow
  and execution data. Keep private links out of workflow exports and
  check execution data retention.
- **Update** can rename a theme, replace its settings, or do both.
  Leave **Theme Name** empty to keep the name. For a rename, leave
  **Replace Settings** off. To change one setting, start with the full
  `settings` object from **Get** and change the field. Then enable
  **Replace Settings** and supply the complete object. **Omitted fields
  return to their defaults. An empty object clears all settings.**
- **Delete** permanently removes the theme for each input item. Check
  the IDs and playlist references before you enable **Confirm Deletion**.

Create, Import and Update read the saved theme again. They return
`success`, `operation`, `id`, `name`, `theme_ref` and the saved `settings`.
Use `theme_ref` with **Playlist Item → Set Appearance**. Delete checks
the list and returns `success`, `operation` and `id`. If verification
fails, check **List** and **Get** before another write.

## Save and switch playlists

Select **Saved Playlist** with a **TRMNL Account API** credential. Use the
numeric device ID from **Device → List**. Turn off **Retry On Fail** for all
writes. Check the target of each input item before you run the node.

- **Save From Device** stores the current playlist, including schedules,
  appearance and mashups. Use a unique name of up to 80 characters. An
  account can hold 50 saved playlists. The node checks **List** for a name
  conflict unless you select **Allow Overwrite**. Grant `read` for the
  check and `content` for the save. If the check fails, the node sends no
  save request for that input item. TRMNL replaces a saved copy with the
  same name. The check and the write are separate requests. Avoid concurrent
  saves with the same name. If TRMNL returns an ID seen during the check,
  the node reports a possible overwrite. Inspect **List** before you retry.
- **List** returns one item per saved copy, newest first. The output includes
  `id`, `name`, `item_count`, `created_at` and `updated_at`. An empty list
  returns no items. Use `{{ $json.id }}` from **Save From Device** or a
  single selected list item as **Saved Playlist ID**.
- **Restore to Device** requires **Confirm Restore**. This replaces the
  device playlist and uses the hourly render allowance. TRMNL can save
  changes back to the previous saved playlist and skip deleted plugins.
  Back up the target first. The result `queued: true` only confirms that
  TRMNL accepted the request. Wait and check **Playlist Item → List by
  Device** for up to two minutes. Even if you restore the same playlist,
  TRMNL can assign new playlist item IDs. After a restore or a scheduled
  switch, get the current IDs from **List by Device** before you change
  an item. Update any fixed item IDs in your workflows.
- **Delete** requires **Confirm Delete**. It deletes the saved copy and
  its switches on all devices. The current device playlists stay in place.

### Switch playlists automatically

**Create Switch** schedules a saved playlist on a device. Select weekdays
for **Weekly**. For **Yearly**, supply a start date and a return date in
`YYYY-MM-DD` format. TRMNL repeats the month and day. Weekly switches wait
during the yearly period. The weekly playlist returns at the switch time
on the return date.

Use `HH:MM` in the TRMNL account time zone. The first change occurs at the
next scheduled time. For example, schedule a work playlist on Monday at
08:00 and a weekend playlist on Friday at 18:00. Changes to the active
playlist can update its saved copy when TRMNL switches away from it.

**List Switches** returns one item per switch, including the device ID
and the switch ID. Check `next_switch_at` when available. To remove one
schedule, use **Delete Switch** with its `device_id` and `id` and turn on
**Confirm Delete Switch**. The device keeps its current playlist.

If TRMNL does not confirm a write, check the device, saved playlists or
switches before sending another request. See the
[TRMNL saved playlists guide](https://help.trmnl.com/en/articles/18636646-saved-playlists).

## Diagnose a plugin

Select **Plugin Setting** and a scoped **TRMNL Account API** key (`trmnl_`)
with `read` access to the selected setting. If a legacy `user_` key passes
the credential test but diagnostics return HTTP 403, use a scoped key.
After **Plugin Setting → List**, use `{{ $json.id }}` to check each returned
setting. **Get Timeline** requires a numeric ID. **Get Health & Logs** and
**Get Merge Variables** also accept a UUID. Each operation returns one
item per input. These reads do not start a refresh.

- **Get Timeline** shows recorded and expected check-ins for a plugin setting
  across devices. Use the same date and telemetry checks as for a device
  timeline. The response has a null `data.check_in` and an empty `data.strip`.

- **Get Health & Logs** returns `data.health`, `data.logs_status`, and
  `data.logs`. Select one exact log level or keep **All**. The default limit
  is 20 entries. You can request 1 to 50. If the list is empty, check
  `data.logs_status`. The value `unavailable` means TRMNL could not read the logs.
  You can still check `data.health.state` and `data.health.last_refresh`.
- **Get Merge Variables** shows what a Liquid template can use. Inspect
  `data.variables`, `data.schema`, `data.strategy`, and `data.global_variables`.
  [TRMNL](https://docs.trmnl.com/go/private-api/plugin-data) returns a count
  and two samples for lists with more than three entries. Do not use this
  preview as a backup or send it directly to **Update Data**.

For current native plugin data, use **Get Data**. Private and global plugins
return HTTP 422 for this operation. For stored Webhook Private Plugin content,
use **Private Plugin → Get Content** with the Private Plugin credential.

Logs and variables can contain private information. TRMNL can also return
input before a transform and sensor readings. Check n8n execution retention
before you run diagnostics. Do not pin or share sensitive output.

## Debug and recover a plugin

Use **Plugin Setting** with a **TRMNL Account API** credential and the
numeric ID from **List**. Use decimal digits for the ID. Each operation
sends one request per input item. Check the selected items first. Turn off
**Retry On Fail**. If it is on, the node stops before it sends a recovery
request.

- **Enable Debug Logs** records private plugin fetch requests and responses
  for 24 hours. Check the expiry in `data.debug_logs_until`. The activation
  entry can take time to appear. In **Get Health & Logs**, start with
  **Log Level** set to **All**. TRMNL can record the activation at **Info**
  even when the **Debug** filter returns no entries.
  Logs can contain credentials and private data. Limit access to TRMNL
  logs and saved n8n executions.
- **Reset Health** clears the error count and resumes scheduled renders for
  the selected installation only. Fix the cause first. Use **Get Health & Logs**
  to check `data.health.error_retry_count` and `data.health.state` before and
  after the reset. A reset does not confirm a successful render.
- **Clear State** permanently deletes the private plugin's saved
  [`trmnl.state`](https://help.trmnl.com/en/articles/16777795-saved-state).
  The plugin keeps its data and settings. Turn on **Confirm Clear State**
  only if you intend to clear state for every input item. The next transform
  can write new state.

Reset Health and Clear State return `data.success` set to `true` when TRMNL
acknowledges the request with HTTP 204. All three operations return a numeric
ID as `pluginSettingId`. If you supply a UUID, the node omits it from the
output because it can authorize private plugin Webhook writes.

## Refresh a plugin

Use **Plugin Setting → Start Refresh** with the existing **TRMNL Account
API** credential and the numeric ID from **List**. This sends one request
per input item. A refresh uses the shared hourly render allowance. It
does not wake a device or confirm that the screen changed.

- For `data.status` equal to `queued`, TRMNL queues a render of the current
  data. There is no job ID. Use **Get Health & Logs** to check the plugin.
- For `pending`, TRMNL fetches the configured polling URL. Add a **Wait**
  node, then use **Get Refresh**. Set **Plugin Setting ID or UUID** to
  `{{ $json.pluginSettingId }}` and **Refresh Job ID** to
  `{{ $json.data.job_id }}`. Each check reads the same job once.
  If it is still pending, return to **Wait**. Limit the number of checks.
  Save the first complete result. A second read can return HTTP 410,
  even immediately after the first. An expired or unknown job also
  returns HTTP 410. Use a single **Get Refresh** loop, then send its
  output to all branches that need the result.
- For `complete`, check `data.success`, `data.warning` and the expected
  fields in `data.variables`. Use `data.schema` to check the types.
  A failed transform can leave stale data. TRMNL can report
  `success: true` even if the source returned a 404 error as text.
  **Include Logs** adds fetch messages to `data.logs`. It defaults
  to off. The node omits the polling URL field and removes HTTP URLs
  from messages. Variables and logs can still contain private data.

Do not loop back to **Start Refresh**. A second request can repeat a
fetch, including a request to an n8n Polling trigger. If the result of a
start request is uncertain, check **Get Health & Logs** before retrying.

## Review and restore saved markup

Select **Plugin Setting** and a **TRMNL Account API** credential. Use the
numeric ID from **List** when possible. The version, refresh and preview operations
return this ID as `pluginSettingId`. They also accept a UUID but omit it
from the output because it can authorize private plugin Webhook writes.
If you use a UUID, supply it separately to each operation.

Each size has its own version history. Source code, diffs, and preview
images can contain private information. Limit access to saved executions.

1. Use **List Markup Versions** for one size. TRMNL keeps the latest 30
   versions, newest first. The node returns one item per input, even when
   `data.versions` is empty.
2. Use **Get Markup Version** with a version ID from that list. Check the
   literal source in `data.content` and the unified diff in `data.diff`.
   **Compare to Version ID** selects a different base version. Leave it
   empty to compare with the previous version. The diff can be empty.
3. Before you use **Restore Markup Version**, back up the current content.
   Use an editable plugin and a key with `content` access. Restore saves
   the selected content as a new version. The output shows the selected
   `versionId` and the new `response.data.version_id`. Check the current
   markup after a restore. If the request fails, check the history before
   you retry. Each restore can add a version.

### Remove a transform

Use **Plugin Setting → Remove Transform** to delete a private plugin's
JavaScript transform. Future renders use the original data. Check that
the layout can safely display that data. Back up the script with **Read
Markup** and the size `transform_js` first. Use the numeric ID from
**List**, enable **Confirm Remove Transform** and leave **Retry On Fail**
off. The node checks for a script before deletion and verifies its
removal. If a check fails, inspect the script in TRMNL before you retry.

### Send a screen image

Use **Plugin Setting → Upload Image** with the native **Webhook Image**
plugin. Select its numeric **Plugin Setting ID** from **List**. This
operation uses the Account API. A Private Plugin with the Webhook
strategy accepts merge variables and uses a different operation.

1. Put a PNG, JPEG or WebP in the input item's binary field. For a URL,
   download the file in a preceding node. Set **Input Binary Field** to
   the field name. The default is `data`.
2. Check the target model's dimensions, color depth and size limit.
   The node accepts up to 10 MiB. The device can have a lower limit.
3. Check all devices that use this setting. Enable **Confirm Image
   Upload** and leave **Retry On Fail** off. Each input sends one image.

The receipt includes `id`, `operation` and `success`. TRMNL can also
return `next_check_in_at` and `following_check_in_at`. These are
estimates. Check the device to confirm display. If a request times out,
check the plugin before you repeat the upload.

### Change the featured image

Use the numeric **Plugin Setting ID** from **List**. Check the render
and screenshot for private data before you change a marketplace listing.
Enable the confirmation for the selected operation. Leave **Retry On Fail**
off.

- **Generate Featured Image** requests a fresh render. The response
  `status: generating` can also mean a render is already running. Check
  the result in TRMNL before you request another change.
- **Remove Featured Image** removes the image. The listing can show
  a screenshot instead. Wait for any active render to finish first.
  TRMNL returns HTTP 422 when there is no image to remove.

## Read and write plugin markup

For **Get Details**, **Read Markup** and **Write Markup**, enter one UUID
or a positive numeric ID in **Plugin Setting UUID**. Use a string for
**Markup Size** and supply **Liquid Markup** as literal text. The node
keeps Liquid tags and whitespace.

Earlier versions could convert an array to a single ID or size.
Select one value in your expression. For **Plugin Setting → List**, leave
**Plugin ID** blank to list all settings. An empty array now fails
before the request.

## Preview a saved layout

Use **Plugin Setting → Get Details** to check that the size has saved
markup. A job can start successfully and then fail with HTTP 422 if the
markup is missing.

1. Use **Start Preview** once with the numeric Plugin Setting ID.
   Select Full, Half Horizontal, Half Vertical, or Quadrant. Leave **Device Model** empty for the standard preview or
   enter a model key such as `v2` for TRMNL X. Each request uses the hourly
   render allowance shared with the dashboard and MCP.
2. Add a **Wait** node, then **Get Preview**. Set **Plugin Setting ID or UUID**
   to `{{ $json.pluginSettingId }}` and **Job ID** to `{{ $json.data.job_id }}`.
3. Check `data.status` with an **If** node. For `pending`, go back to
   **Wait** with a limit on the number of checks. Each **Get Preview**
   checks the same job once. HTTP 410 means the job expired or is unknown.
4. For `complete`, use the binary field `data` in the next node. The
   reduced PNG is for layout checks. Save it if you need it again. A later
   request can return HTTP 410. A preview does not refresh the device.

## Render Liquid markup

Select **Markup → Render** and a **TRMNL Account API** credential with read
access. The node sends the template and variables to TRMNL for rendering.
It does not change saved plugin content.

Node v1.3 requires this credential. On saved v1, v1.1, and v1.2 nodes, set
**Authentication** to **Account API** and select the credential. These versions
keep **None (Legacy)** by default. TRMNL now returns HTTP 401 for anonymous
requests.

On v1.3, **Variables Source → Automatic** uses saved JSON from older nodes.
If there is no saved JSON, the node stops before it sends a request.
Select **Using JSON** or **Using Fields Below** to send specific values.
Use `{}` for a template without variables. Select **Input Data** only if
you want to send the full input item to TRMNL.

## Quick Start: Webhook Content

1. In TRMNL, save a Private Plugin with the **Webhook** strategy. Open its
   configuration and copy the [Webhook URL](https://docs.trmnl.com/go/private-plugins/webhooks#authorization).
   The last path segment is the Plugin Setting UUID.
2. In n8n, create a **TRMNL Private Plugin API** credential. Paste the full URL
   or only the UUID into **Webhook URL or Plugin Setting UUID**. Save the
   credential. Keep both values out of workflow parameters and logs.
3. Add a TRMNL node. Select **Private Plugin** and **Set Content**. Select
   the credential.
4. Add merge variables in the fields, or select **Using JSON** for nested
   objects and arrays. On v1.3, **Automatic** uses saved JSON if present.
   Select **Using JSON** to view or edit that data.
5. Execute the node. Use those variable names in the Private Plugin Liquid
   markup.
6. Make sure that TRMNL contains the data and shows the preview. For a device
   check, wait for the next refresh.

### Webhook size limits

On action node v1.3, **Set Content** checks the UTF-8 size of the JSON in
`merge_variables`. The default limit is 5 KB. For TRMNL+, select **Options →
Payload Limit → TRMNL+ (10 KB)**. The request wrapper does not count. For
Deep Merge and Stream, TRMNL also checks the final stored data. The node
does not fetch existing data before a write.

Saved nodes through v1.2 keep the original 2 KB and 5 KB full-request limits.
On upgrade to v1.3, Regular changes to 5 KB and TRMNL+ changes to 10 KB.
The node keeps your plan selection.

Older workflows can contain **Legacy Merge Strategy**, **Legacy Stream Limit**,
or **Legacy Payload Limit Bytes** under **Options**. A legacy merge strategy
or stream limit applies only when the main control has its fixed default
(Replace or 10). An expression in the main control always takes precedence,
even if it returns the default. To use a fixed default, remove the
corresponding legacy option. A custom byte limit still applies to the
entire request.

[TRMNL webhooks with a transform](https://docs.trmnl.com/go/private-plugins/webhooks)
can accept up to 1 MB before transformation. The node does not detect transforms
or raise the plan limit automatically. To use the standard plan limits, reduce
the data in n8n before you send it.

## Polling

Add a **TRMNL Trigger**. Connect it to a workflow that returns one root JSON
object. Activate the workflow. Copy the production URL to the Private Plugin
Polling URL.

The production webhook must be public through HTTPS. The HTTP verb must be the
same in TRMNL and n8n. The workflow must send the response quickly because the
operation is synchronous.

Use Header Auth. Type the same pair in TRMNL Polling Headers as `Name: Value` or
`name=value`. Incorrect credentials return HTTP 401 before the workflow starts.
The workflow data does not contain the incoming headers.

## Async Polling

Use [Async Polling](https://docs.trmnl.com/go/private-plugins/async-polling)
when a workflow needs time to prepare the data. The device that owns the plugin
must have Developer edition. Existing workflows keep synchronous Polling.

1. In **TRMNL Trigger**, select **Async Polling**. Select a Polling Header Auth
   credential and the HTTP method. Async Polling always requires this credential,
   even if the previous Polling configuration used **None**.
2. Connect your processing steps. Finish with **TRMNL → Async Polling → Send
   Callback**. If the workflow produces several items for one refresh, use
   **Aggregate** to combine them first. Leave **Retry On Fail** off.
3. Keep **Callback URL** mapped to `{{ $json.callbackUrl }}`. If an intermediate
   node removes that field, use `{{ $('TRMNL Trigger').first().json.callbackUrl }}`
   with the name of your trigger. Never paste a saved callback URL.
4. Set **Merge Variables** to a non-empty JSON object such as `{"message":"Ready"}`. The
   node adds the `merge_variables` wrapper. The callback replaces all variables.
   Send only the display data. The limit is 5 KB, or 10 KB for TRMNL+.
5. Activate the workflow. In a TRMNL Private Plugin, select **Async Polling**.
   Match the method and secret header. Append the following query to the public
   HTTPS production URL in **Polling URL**.

   ```text
   ?callback={{ callback_url | url_encode }}
   ```

6. Save markup such as `<div class="layout">{{ message }}</div>` and run a real
   refresh. **Test request** omits the version, so the trigger returns HTTP 400
   and skips execution. A missing or incorrect header returns HTTP 401.

The action checks every item before the first POST. If any URL is repeated or
any input is invalid, it sends no callbacks for that batch. With **Continue On
Fail**, each input gets a paired error. Distinct callback URLs can share a batch.

On a valid request, the trigger answers HTTP 202 and emits `event` set to
`asyncPolling` and a one-time `callbackUrl`. The action must post within 15
minutes. A successful response returns `{"status":"ok"}`. On HTTP 410, wait
for the next refresh. Treat the URL as sensitive. Restrict access to execution
history and avoid saving or pinning trigger data.

## Compatibility

Existing node names, credential names, parameters, versions, and saved-workflow
behavior are compatibility contracts. CI tests Node.js 22, the current LTS,
and Node.js 26. A scheduled workflow checks the latest n8n runtime and tools
on the current LTS and Node.js 26.

Automated checks do not prove hosted TRMNL or physical-device behavior. Use the
[manual test matrix](https://github.com/cojoj/n8n-nodes-trmnl/blob/main/docs/manual-test-matrix.md)
for live validation.

## Development

Use Node.js 26 for development and the pnpm version declared in `package.json`.
The `mise.toml` and `mise.lock` files configure the local development runtime.
Publishing uses the current Node.js LTS release.

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm test
pnpm lint
pnpm format:check
pnpm pack --dry-run
pnpm exec n8n-node cloud-support
```

Run `pnpm dev` for local n8n editor validation. Do not commit generated `dist/`
output. Do not change the package version. Only a stable GitHub Release starts
publication. Refer to the
[maintainer release process](https://github.com/cojoj/n8n-nodes-trmnl/blob/main/docs/releasing.md).

## Project Links

- [Architecture](https://github.com/cojoj/n8n-nodes-trmnl/blob/main/docs/architecture.md)
- [Contributing](https://github.com/cojoj/n8n-nodes-trmnl/blob/main/CONTRIBUTING.md)
- [Security policy](https://github.com/cojoj/n8n-nodes-trmnl/blob/main/SECURITY.md)
- [Manual test matrix](https://github.com/cojoj/n8n-nodes-trmnl/blob/main/docs/manual-test-matrix.md)
- [TRMNL API documentation](https://docs.trmnl.com/go)
- [n8n community-node documentation](https://docs.n8n.io/integrations/community-nodes/)

TRMNL and n8n own their trademarks. They do not endorse this project.
