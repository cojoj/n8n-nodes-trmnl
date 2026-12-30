import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'node:test';
import { Trmnl } from '../dist/nodes/Trmnl/Trmnl.node.js';

const inventory = readFileSync(
	new URL('../docs/api-coverage.md', import.meta.url),
	'utf8',
).replaceAll('\r\n', '\n');

function rows(section) {
	const table = inventory.split('## ' + section + ' operations\n')[1]?.split('\n## ')[0];
	assert.ok(table, 'Missing ' + section + ' table');
	const lines = table
		.split('\n')
		.filter((line) => line.startsWith('|'))
		.slice(2);
	assert.ok(lines.length);
	return lines.map((line) => {
		const parsed = /^\| `(\w+)` \| `([A-Z]+ \/api\/[^\s`]+)` \| (.+) \|$/.exec(line);
		assert.ok(parsed, line);
		const [, id, route, value] = parsed;
		return { id, route, value };
	});
}

const mapped = rows('Mapped');
const outstanding = rows('Outstanding');
const all = [...mapped, ...outstanding];

it('lists each REST route and operation ID once and explains every gap', () => {
	assert.ok(
		inventory.includes(
			`**${mapped.length} of ${all.length}** REST operations. **${outstanding.length}** remain open.`,
		),
		'Update the coverage totals',
	);
	assert.equal(new Set(all.map((row) => row.id)).size, all.length);
	assert.equal(new Set(all.map((row) => row.route)).size, all.length);
	for (const { value } of outstanding) assert.ok(inventory.includes('**' + value + '**'), value);
});

it('lists each saved REST action in the built node exactly once', () => {
	const actions = [];
	for (const property of new Trmnl().description.properties) {
		if (property.name !== 'operation') continue;
		for (const resource of property.displayOptions.show.resource) {
			if (resource === 'asyncPolling' || resource === 'privatePlugin') continue;
			for (const option of property.options)
				actions.push('`' + resource + '.' + option.value + '`');
		}
	}
	const documented = mapped.flatMap((row) => row.value.split(', '));
	assert.deepEqual(documented.sort(), actions.sort());
});

if (process.env.TRMNL_API_REFERENCE) {
	it('matches the operation IDs, methods and paths in the TRMNL reference', () => {
		const text = readFileSync(process.env.TRMNL_API_REFERENCE, 'utf8').replaceAll('\r\n', '\n');
		const pattern =
			/^- \*\*Method:\*\*\s+`([A-Z]+)`\n- \*\*Path:\*\*\s+`([^`]+)`\n- \*\*Operation ID:\*\*\s+`([^`]+)`/gm;
		const routes = Array.from(
			text.matchAll(pattern),
			([, method, path, id]) => id + ' ' + method + ' ' + path,
		);
		assert.equal(
			routes.length,
			text.match(/^- \*\*Operation ID:/gm)?.length,
			'Unexpected API reference format',
		);
		assert.deepEqual(all.map(({ id, route }) => id + ' ' + route).sort(), routes.sort());
	});
}
