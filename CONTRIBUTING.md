# Contributing

Thank you for your work on `n8n-nodes-trmnl`. You can contribute small bug
fixes, tests, documentation changes, and node operations.

## Before You Start

- For a small bug fix or documentation change, open a pull request.
- Before you add a resource, operation, credential type, breaking change, or
  runtime dependency, open an issue.
- For a security problem, use [SECURITY.md](SECURITY.md). Do not use a public
  issue.

## Development Setup

Use Node.js 26 and the pnpm version declared in `package.json`. If you use mise,
run `mise install` to install the versions in `mise.lock`. CI also checks the
current Node.js LTS release and Node.js 22. Publishing uses the current LTS.

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm test
pnpm lint
pnpm format:check
```

`pnpm test` builds before it starts the tests. For a package change, also
examine the published file set:

```bash
pnpm pack --dry-run
```

Use `pnpm dev` for editor or live-service validation.

## Project Boundaries

- Keep saved-workflow contracts. Before a breaking change, agree on the change
  and add a node version.
- Keep runtime `dependencies` empty, `n8n-workflow` as a peer dependency, and
  the pnpm lockfile authoritative.
- Keep credentials in their specified scope. Keep secret fields masked. Do not
  log or commit credentials, Webhook URLs, API keys, header values, or account
  data.
- Do not change the package version or add a changelog. Releases derive their
  version and notes from GitHub.

## Dependency Maintenance

Examine the toolchain with:

```bash
pnpm outdated
pnpm audit
pnpm run audit:high
```

Keep each dependency change small. Examine the manifest and lockfile changes.
Remove overrides that are not necessary. Run all package checks. Examine major
updates and security fixes in different pull requests.

The `Dependency Security` workflow audits the committed lockfile and a temporary
lockfile with the latest n8n runtime and tooling. It runs on pull requests, pushes
to `main`, and each day. It installs each dependency set with
`--frozen-lockfile --ignore-scripts` before the audit. A lockfile-only check does
not detect all missing dependency entries. Do not edit lockfile entries by hand.
CI, Dependency Security, and Publish use `pnpm run audit:high`. Registry errors
and unexpected reports fail the check. High and critical findings fail the
check except for the verified Zod backport and the existing development glob
exception below. The daily compatibility workflow also tests the latest n8n
runtime and tooling.

Run `pnpm audit` without a severity filter to examine all findings. Do not force
a transitive dependency across major versions only to clear an advisory.

### Open upstream advisories

The pinned and latest n8n toolchains require Zod 3.25.76. The
[collection validation advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5)
lists 4.6.6 as the first patched release. No patched 3.x release was available
on 2026-12-21. The pnpm patch adapts the
[upstream fix](https://github.com/colinhacks/zod/pull/6652) for the v3 and
bundled v4 APIs. It rejects oversized collections before it validates elements
when a schema has a leading upper bound. It does not impose a limit on
unbounded schemas. The patch applies to this workspace. The published node
uses the n8n host's dependencies and does not change them.

`pnpm audit --audit-level high` still reports the registry version. Keep this
finding visible. The repository check accepts only this advisory for Zod
3.25.76 with the reviewed range. It runs `test/zod-backport.test.mjs` against
each copy in the lockfile. The tests must pass for CommonJS and ES modules.
If n8n drops this version or a compatible fix becomes available, remove the
patch, its tests and the special audit handling. Restore the direct audit
command in all three workflows and check both dependency sets.

As of 2026-10-19, the development toolchain includes `stream-json@1.9.1` through
`@n8n/node-cli` and `@n8n/backend-common`. This version has three moderate findings:

- Path filter handling:
  [GHSA-528h-pc64-c93x](https://github.com/advisories/GHSA-528h-pc64-c93x)
- JSONC comment parsing:
  [GHSA-hqr4-qq8f-hg3x](https://github.com/advisories/GHSA-hqr4-qq8f-hg3x)
- Prototype pollution in `Assembler`:
  [GHSA-mjw6-4jj6-33hc](https://github.com/advisories/GHSA-mjw6-4jj6-33hc)

The audit requires 3.6.0 or later to address all three findings. There is no
patched 1.x release.

In the committed dependency tree, `@n8n/backend-common` uses the parser and
`Assembler` in `utils/flatted-async.js`. It does not use the affected path
filters, but it does use the component named in the `Assembler` advisory.
The TRMNL package has no runtime dependencies and does not pack this development
toolchain. Keep these advisories visible. Recheck the dependency path and API use
when n8n tooling changes, and update when a compatible fix is available.

The development toolchain also includes `braces@3.0.3` through
`fast-glob` and `micromatch`. Its high-severity finding is
[GHSA-vfj7-8cjw-p6xm](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm).
There is no published fix as of 2026-10-19. The audit suggests 3.0.4, but that
version is not in the registry. The n8n build and template commands use fixed
glob patterns; TypeScript and lint use repository configuration. These paths
do not process TRMNL workflow input.

The `audit.ignore` list in `pnpm-workspace.yaml` excludes only this advisory.
This is a temporary risk acceptance for development tooling, not a fix. All other
high and critical findings still fail the security gate. Recheck this exception
when n8n tooling or glob configuration changes. Remove it when a compatible fix
is available or the affected dependency is removed. If these tools start to
process untrusted glob patterns, reassess the risk before use. To inspect the
excluded finding, run `pnpm audit` in a temporary copy without this ignore entry.

## Tests and Fixtures

Add tests for behavior changes. Keep request assertions and response assertions
in different tests. Fixtures must be synthetic and must not contain secrets.

For credentials, requests, rendering, Polling, or device behavior, run the
applicable [manual test cases](docs/manual-test-matrix.md). Automated tests do
not prove hosted or physical-device behavior.

## Pull Requests

Keep each pull request small. Give this information:

- What changed and why
- Effects on workflows or credentials
- Automated check results
- Live check results, or a statement that live checks were not necessary

Do not commit generated `dist/` output. Run the applicable automated and manual
checks before you request a review.
