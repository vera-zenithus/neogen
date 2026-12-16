// Tests for PADDLE_TEST_MODE UID isolation in paddle-checkout-prepare.js
// These are code/mock tests only — no Sandbox/Live Paddle API calls.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

// ── Minimal inline replica of the UID isolation logic ──────────────
function checkUidIsolation(uid, envTestMode, envTestUids) {
    if (envTestMode === 'true') {
        const allowedUids = (envTestUids || '')
            .split(',').map(s => s.trim()).filter(Boolean);
        if (!allowedUids.includes(uid)) {
            return { blocked: true, error: 'sales_disabled' };
        }
    }
    return { blocked: false };
}

describe('PADDLE_TEST_MODE UID isolation (code/mock)', () => {
    test('T01 — test mode OFF: any UID passes through', () => {
        const r = checkUidIsolation('uid-anyone', undefined, undefined);
        assert.equal(r.blocked, false);
    });

    test('T02 — test mode OFF with explicit "false": any UID passes through', () => {
        const r = checkUidIsolation('uid-anyone', 'false', 'uid-vera');
        assert.equal(r.blocked, false);
    });

    test('T03 — test mode ON, UID in allowlist: passes through', () => {
        const r = checkUidIsolation('uid-vera', 'true', 'uid-vera,uid-tester');
        assert.equal(r.blocked, false);
    });

    test('T04 — test mode ON, UID NOT in allowlist: blocked', () => {
        const r = checkUidIsolation('uid-stranger', 'true', 'uid-vera,uid-tester');
        assert.equal(r.blocked, true);
        assert.equal(r.error, 'sales_disabled');
    });

    test('T05 — test mode ON, PADDLE_TEST_UIDS empty string: ALL blocked (fail-closed)', () => {
        const r = checkUidIsolation('uid-vera', 'true', '');
        assert.equal(r.blocked, true);
        assert.equal(r.error, 'sales_disabled');
    });

    test('T06 — test mode ON, PADDLE_TEST_UIDS undefined: ALL blocked (fail-closed)', () => {
        const r = checkUidIsolation('uid-vera', 'true', undefined);
        assert.equal(r.blocked, true);
        assert.equal(r.error, 'sales_disabled');
    });

    test('T07 — test mode ON, whitespace-padded UID in list: trimmed correctly', () => {
        const r = checkUidIsolation('uid-vera', 'true', '  uid-vera  ,  uid-other  ');
        assert.equal(r.blocked, false);
    });

    test('T08 — test mode ON, single UID exact match', () => {
        const r = checkUidIsolation('uid-vera', 'true', 'uid-vera');
        assert.equal(r.blocked, false);
    });

    test('T09 — test mode ON, partial UID match does not pass (security: exact match only)', () => {
        const r = checkUidIsolation('uid-ver', 'true', 'uid-vera');
        assert.equal(r.blocked, true);
    });

    test('T10 — test mode ON, empty UID: blocked', () => {
        const r = checkUidIsolation('', 'true', 'uid-vera');
        assert.equal(r.blocked, true);
    });
});
