import assert from 'node:assert/strict';
import { it } from 'node:test';

import { auditDecision } from '../scripts/audit-report.mjs';

const zod = {
	github_advisory_id: 'GHSA-mrhx-c7xc-m3w5',
	module_name: 'zod',
	severity: 'high',
	vulnerable_versions: '<4.6.6',
	findings: [{ version: '3.25.76' }],
};

function report(...issues) {
	return {
		advisories: { ...issues },
		metadata: { vulnerabilities: { high: issues.length, critical: 0 } },
	};
}

it('only accepts a clean audit directly and requires verification for the exact Zod finding', () => {
	assert.equal(auditDecision(0, report()), 'pass');
	assert.equal(auditDecision(1, report(zod)), 'verify-backport');
	for (const change of [
		{ module_name: 'other' },
		{ github_advisory_id: 'other' },
		{ severity: 'critical' },
		{ vulnerable_versions: '<4.6.7' },
		{ findings: [] },
		{ findings: [{ version: '3.25.75' }] },
		{ findings: [...zod.findings, { version: '4.6.5' }] },
	]) {
		assert.equal(auditDecision(1, report({ ...zod, ...change })), 'fail');
	}
	assert.equal(auditDecision(1, report(zod, zod)), 'fail');
});

it('fails on registry errors, inconsistent counts and unexpected audit results', () => {
	const critical = report(zod);
	critical.metadata.vulnerabilities.critical++;
	assert.equal(auditDecision(1, critical), 'fail');
	assert.equal(auditDecision(1, { ...report(zod), error: 'registry error' }), 'fail');
	assert.equal(auditDecision(1, report()), 'fail');
	assert.equal(auditDecision(0, report(zod)), 'fail');
	assert.equal(auditDecision(0, {}), 'fail');
	assert.equal(auditDecision(null, report(zod)), 'fail');
});
