import { execFileSync, spawnSync } from 'node:child_process';

import { auditDecision } from './audit-report.mjs';

const audit = spawnSync('pnpm', ['audit', '--audit-level', 'high', '--json'], {
	encoding: 'utf8',
	stdio: ['ignore', 'pipe', 'inherit'],
});
if (audit.error) throw audit.error;
const report = JSON.parse(audit.stdout);
const decision = auditDecision(audit.status, report);
if (decision === 'fail') {
	console.error(audit.stdout);
	process.exitCode = 1;
} else if (decision === 'verify-backport') {
	console.log('GHSA-mrhx-c7xc-m3w5 — checking the local Zod 3.25.76 backport');
	execFileSync(process.execPath, ['--test', 'test/zod-backport.test.mjs'], { stdio: 'inherit' });
} else {
	console.log('No high or critical findings.');
}
