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
- **TRMNL Account API** stores the `user_` Bearer key used for Device, Playlist
  Item, and Plugin Setting operations.
- **TRMNL Polling Header Auth API** authenticates inbound requests to the TRMNL
  Trigger.

Do not use a credential for a different trust boundary. Private Plugin endpoints
accept only documented TRMNL URLs and UUID shorthand. Do not put secrets in
logs, fixtures, screenshots, or errors.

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

You can set retries for read operations and Markup Render. Do not set automatic
retries for write operations. If the software sends the same write more than
one time, hosted state can change more than one time.

These surfaces are not part of the 1.0 contract:

- Device Display API operations and routes that can advance playlist state
- Force Refresh
- Image upload
- Plugin lifecycle operations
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
