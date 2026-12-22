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

<!-- prettier-ignore -->
| Node | Resource | Operations |
| --- | --- | --- |
| TRMNL | Private Plugin | Set Content, Get Content |
| TRMNL | Markup | Render |
| TRMNL | Device | List, Get, Update Sleep Mode |
| TRMNL | Playlist Item | List, Set Visibility |
| TRMNL | Plugin Setting | List, Get Details, Get Health & Logs, Get Merge Variables, Get Data, Update Data, Read Markup, Write Markup |
| TRMNL Trigger | Polling | GET or POST, with optional Header Auth |
| TRMNL Trigger | Async Polling | GET or POST with Header Auth, immediate HTTP 202 |
| TRMNL | Async Polling | Send Callback |

Action operations do not have automatic retries. Use **Retry On Fail** only for
temporary read errors or Markup Render. Before you use it for a write operation,
examine the possible side effects.

## Credentials

- **TRMNL Private Plugin API** stores a saved Private Plugin Webhook URL or its
  Plugin Setting UUID. Use it for Private Plugin Set/Get Content.
- **TRMNL Account API** stores an [Account API key](https://docs.trmnl.com/go/private-api/account).
  A developer license is required. Use this key for Markup Render, Device,
  Playlist Item, and compatible Plugin Setting operations. Use Private Plugin
  Set/Get Content for a Webhook Private Plugin. Do not use Account API Update/Get Data for it.
- **TRMNL Polling Header Auth API** stores the custom header name and value used
  to authenticate incoming Polling requests. Configure the same pair in TRMNL.

Each credential has a different trust boundary. Do not use a credential for a
different trust boundary. Use Polling without authentication only when you
intentionally make it public.

### Account API permissions

Use a scoped `trmnl_` key. Legacy `user_` keys still work on the endpoints
that TRMNL permits. Give the key access to the selected device or plugin.

| Operation                                     | Required capability |
| --------------------------------------------- | ------------------- |
| Device list, other reads, and Markup Render   | `read`              |
| Set Visibility, Update Data, and Write Markup | `content`           |
| Update Sleep Mode                             | `devices`           |

The credential test lists devices without requesting your profile. When
TRMNL returns a recognized message that only reports missing `read` access,
the test accepts the key and reports that it could not verify writes.
Other HTTP 403 responses fail the test. Check the key's permissions and resource restrictions.

If the key is an expression, n8n evaluates it separately for each input item.

## Diagnose a plugin

Select **Plugin Setting** and a scoped **TRMNL Account API** key (`trmnl_`)
with `read` access to the selected setting. If a legacy `user_` key passes
the credential test but diagnostics return HTTP 403, use a scoped key.
Enter the Plugin Setting ID or UUID. After **Plugin Setting → List**, use
`{{ $json.id }}` to check each returned setting. Each diagnostic operation
returns one item per input. Neither operation starts a refresh.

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
