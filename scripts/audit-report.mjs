// pnpm reports the original registry version even when the installed code is patched.
export function auditDecision(status, report) {
	if (report?.error || !report?.advisories || typeof report.advisories !== 'object') return 'fail';
	const advisories = Object.values(report.advisories);
	const counts = report.metadata?.vulnerabilities;
	const [issue] = advisories;
	const clean =
		status === 0 && counts?.high === 0 && counts.critical === 0 && advisories.length === 0;
	const backported =
		status === 1 &&
		counts?.high === 1 &&
		counts.critical === 0 &&
		advisories.length === 1 &&
		issue?.github_advisory_id === 'GHSA-mrhx-c7xc-m3w5' &&
		issue.module_name === 'zod' &&
		issue.severity === 'high' &&
		issue.vulnerable_versions === '<4.6.6' &&
		Array.isArray(issue.findings) &&
		issue.findings.length === 1 &&
		issue.findings[0]?.version === '3.25.76';

	if (clean) return 'pass';
	return backported ? 'verify-backport' : 'fail';
}
