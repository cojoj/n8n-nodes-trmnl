import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'node:test';
import { ESLint } from 'eslint';

it('detects low contrast when an SVG uses a filtered :nth-child selector', async (t) => {
	// The n8n build copies all SVG files into the package. Create this one after the build.
	const directory = mkdtempSync(join('test', 'icon-'));
	t.after(() => rmSync(directory, { recursive: true, force: true }));
	writeFileSync(
		join(directory, 'icon.svg'),
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">
			<style>path:nth-child(1 of .ink) { fill: white }</style>
			<path class="ink" d="M0 0h16v16H0z"/>
		</svg>`,
	);

	const [result] = await new ESLint().lintText(
		`export class Example implements INodeType {
			description = { icon: 'file:icon.svg' };
		}`,
		{ filePath: join(directory, 'Example.node.ts') },
	);

	const warnings = result.messages.filter(
		(message) => message.ruleId === '@n8n/community-nodes/icon-contrast',
	);
	assert.equal(warnings.length, 1);
	assert.equal(warnings[0].messageId, 'lowContrast');
	assert.match(warnings[0].message, /light theme/);
});
