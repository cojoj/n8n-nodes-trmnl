import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'node:test';
import { pathToFileURL } from 'node:url';

// Resolve every copy in the current lockfile, including the latest-n8n CI matrix.
// Looking up one hoisted copy could miss an unpatched transitive dependency.
const copies = new Set();
const tree = execFileSync(
	'pnpm',
	['list', 'zod', '--depth', 'Infinity', '--lockfile-only', '--json'],
	// The package manager is a separate tool. Collect coverage for the node only.
	{ encoding: 'utf8', env: { ...process.env, NODE_V8_COVERAGE: '' } },
);
JSON.parse(tree, (_, pkg) => {
	if (pkg?.from === 'zod' && pkg.version === '3.25.76') copies.add(pkg.path);
	return pkg;
});
assert.ok(copies.size, 'Recheck the Zod backport and audit gate when n8n drops Zod 3.25.76');

for (const dir of copies) {
	assert.equal(JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).version, '3.25.76');
	for (const api of ['v3', 'v4']) {
		for (const ext of ['cjs', 'js']) {
			it(`Zod 3.25.76 ${api} ${ext} rejects oversized collections before visiting elements`, async () => {
				const { z } = await import(pathToFileURL(join(dir, api, 'index.' + ext)));
				let visits = 0;
				const item = z.string().refine(() => {
					visits++;
					return true;
				});
				const pairs = [
					[z.array(item).max(1), ['a', 'b']],
					[z.array(item).length(1), ['a', 'b']],
					[z.set(item).max(1), new Set(['a', 'b'])],
					[z.set(item).size(1), new Set(['a', 'b'])],
				];
				if (api === 'v4') {
					const map = z.map(item, item);
					const input = new Map([
						['a', 'b'],
						['c', 'd'],
					]);
					pairs.push([map.check(z.maxSize(1)), input], [map.check(z.size(1)), input]);
					// A prior transform can shrink the array before the size check.
					assert.deepEqual(
						z
							.array(z.string())
							.overwrite(() => [])
							.max(0)
							.parse(['a']),
						[],
					);
				}
				for (const [schema, input] of pairs) {
					for (const result of [schema.safeParse(input), await schema.safeParseAsync(input)]) {
						assert.equal(result.success, false);
						assert.deepEqual(
							result.error.issues.map((issue) => issue.code),
							['too_big'],
						);
						assert.equal(visits, 0);
					}
				}
				assert.deepEqual(z.array(item).max(1).parse(['a']), ['a']);
				assert.equal(visits, 1);
				assert.equal(z.array(item).max(1).safeParse([0]).success, false);
			});
		}
	}
}
