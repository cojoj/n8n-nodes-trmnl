import assert from 'node:assert/strict';
import { it } from 'node:test';
import { changeFailure, changeGuidance } from '../dist/nodes/Trmnl/helpers/changeErrors.js';

it('distinguishes rejection of the write from an ambiguous timeout or failed verification', () => {
	for (const phase of ['devicePhase', 'themePhase']) {
		const ctx = { operationLabel: 'saving', operation: 'update', [phase]: 'write' };
		assert.match(changeFailure(ctx, 403), /TRMNL rejected/);
		for (const status of [408, 500, undefined]) {
			assert.match(changeFailure(ctx, status), /may have been applied/);
		}
		assert.match(changeFailure({ ...ctx, [phase]: 'after' }, 403), /may have been applied/);
	}
});
it('keeps phase guidance consistent for malformed acknowledgments and transport failures', () => {
	for (const phase of ['devicePhase', 'themePhase', 'pluginPhase', 'filePhase', 'profilePhase']) {
		const ctx = { operationLabel: 'saving', operation: 'update', [phase]: 'write' };
		const guidance = changeGuidance(ctx);
		assert.match(guidance, /Retry On Fail off/);
		const rateLimited = changeGuidance(ctx, 429);
		assert.ok(changeFailure(ctx, 429, '9').includes(rateLimited));
		if (phase === 'devicePhase' || phase === 'themePhase') assert.match(rateLimited, /rejected/);
		else assert.equal(rateLimited, guidance);
		assert.match(changeFailure(ctx, 429, '9'), /after 9 seconds/);
		assert.ok(changeFailure(ctx).endsWith(guidance));
	}
	assert.equal(changeFailure({ operation: 'list' }, 401), undefined);
});
