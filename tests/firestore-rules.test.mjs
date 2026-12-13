// === NeoGen: Firestore Rules 에뮬레이터 테스트 ===
// ZEN Final P0 Review — Item 7 & 8 (firestore.rules 정확성 검증)
//
// 실행: node tests/firestore-rules.test.mjs
// 에뮬레이터: firebase emulators:start --only firestore (별도 터미널)
// 또는: npx firebase-tools emulators:exec --only firestore "node tests/firestore-rules.test.mjs"

import {
    initializeTestEnvironment,
    assertFails,
    assertSucceeds,
} from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RULES = readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8');

const C = {
    reset: '\x1b[0m', green: '\x1b[32m', red: '\x1b[31m',
    yellow: '\x1b[33m', bold: '\x1b[1m', cyan: '\x1b[36m', dim: '\x1b[2m',
};

let total = 0, passed = 0, failed = 0;

async function test(label, fn) {
    total++;
    try {
        await fn();
        console.log(`  ${C.green}✓${C.reset} ${label}`);
        passed++;
    } catch (e) {
        console.log(`  ${C.red}✗${C.reset} ${label}`);
        console.log(`    ${C.dim}${e?.message?.slice(0, 120) || e}${C.reset}`);
        failed++;
    }
}

function section(title) {
    console.log(`\n${C.bold}${C.cyan}── ${title}${C.reset}`);
}

// ── 테스트 환경 초기화 ──────────────────────────────
let testEnv;
try {
    testEnv = await initializeTestEnvironment({
        projectId: 'neogen-emulator-test',
        firestore: {
            rules: RULES,
            host: '127.0.0.1',
            port: 9100,
        },
    });
} catch (e) {
    console.error(`\n${C.red}[오류] Firestore 에뮬레이터에 연결할 수 없습니다.${C.reset}`);
    console.error('다음 명령으로 에뮬레이터를 먼저 실행하세요:');
    console.error('  npx firebase-tools emulators:start --only firestore --project neogen-emulator-test');
    process.exit(1);
}

// ── 헬퍼 ──────────────────────────────
function authedUser(uid, emailVerified = true, provider = 'google.com') {
    return testEnv.authenticatedContext(uid, {
        email_verified: emailVerified,
        firebase: { sign_in_provider: provider },
    });
}
function anonCtx() {
    return testEnv.unauthenticatedContext();
}
function adminCtx() {
    return testEnv.withSecurityRulesDisabled(ctx => ctx);
}

const UID_A = 'user_alice';
const UID_B = 'user_bob';

// ── 1. users/{userId} CREATE ──────────────────────────────
section('users — CREATE (plan=free, billing 필드 없음)');

await test('자신 uid, plan=free, billing 없음 → 허용', async () => {
    const db = authedUser(UID_A).firestore();
    await assertSucceeds(db.collection('users').doc(UID_A).set({
        plan: 'free',
        email: 'alice@example.com',
        displayName: 'Alice',
    }));
});

await test('자신 uid, plan=pro → 거부 (plan 직접 설정 금지)', async () => {
    const db = authedUser(UID_A).firestore();
    await assertFails(db.collection('users').doc(UID_A).set({
        plan: 'pro',
        email: 'alice@example.com',
    }));
});

await test('자신 uid, billing 필드(plan_expires_at) 포함 → 거부', async () => {
    const db = authedUser(UID_A).firestore();
    await assertFails(db.collection('users').doc(UID_A).set({
        plan: 'free',
        email: 'alice@example.com',
        plan_expires_at: new Date(),
    }));
});

await test('자신 uid, billing 필드(web_entitlement) 포함 → 거부', async () => {
    const db = authedUser(UID_A).firestore();
    await assertFails(db.collection('users').doc(UID_A).set({
        plan: 'free',
        web_entitlement: { status: 'active' },
    }));
});

await test('자신 uid, paddle_customer_id 포함 → 거부', async () => {
    const db = authedUser(UID_A).firestore();
    await assertFails(db.collection('users').doc(UID_A).set({
        plan: 'free',
        paddle_customer_id: 'ctm_fake',
    }));
});

await test('자신 uid, paddle_subscription_id 포함 → 거부', async () => {
    const db = authedUser(UID_A).firestore();
    await assertFails(db.collection('users').doc(UID_A).set({
        plan: 'free',
        paddle_subscription_id: 'sub_fake',
    }));
});

await test('자신 uid, last_payment_key 포함 → 거부', async () => {
    const db = authedUser(UID_A).firestore();
    await assertFails(db.collection('users').doc(UID_A).set({
        plan: 'free',
        last_payment_key: 'key123',
    }));
});

await test('다른 uid에 쓰기 → 거부', async () => {
    const db = authedUser(UID_A).firestore();
    await assertFails(db.collection('users').doc(UID_B).set({
        plan: 'free',
    }));
});

await test('미인증 → 거부', async () => {
    const db = anonCtx().firestore();
    await assertFails(db.collection('users').doc(UID_A).set({
        plan: 'free',
    }));
});

// 이메일/비밀번호 가입자 이메일 미인증 → 거부
await test('이메일 미인증(password provider) → 거부', async () => {
    const db = authedUser(UID_A, false, 'password').firestore();
    await assertFails(db.collection('users').doc(UID_A).set({
        plan: 'free',
    }));
});

// ── 2. users/{userId} UPDATE ──────────────────────────────
section('users — UPDATE (billing 필드 불변)');

// 테스트용 데이터 사전 삽입 (에뮬레이터 직접 쓰기)
await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.collection('users').doc(UID_A).set({
        plan: 'free',
        displayName: 'Alice',
        email: 'alice@example.com',
    });
    await db.collection('users').doc(UID_B).set({
        plan: 'pro',
        displayName: 'Bob',
        email: 'bob@example.com',
        paddle_customer_id: 'ctm_real_111',
    });
});

await test('비결제 필드(displayName) 수정 → 허용', async () => {
    const db = authedUser(UID_A).firestore();
    await assertSucceeds(db.collection('users').doc(UID_A).update({
        displayName: 'Alice Updated',
    }));
});

await test('plan 필드 클라이언트 수정 → 거부', async () => {
    const db = authedUser(UID_A).firestore();
    await assertFails(db.collection('users').doc(UID_A).update({
        plan: 'pro',
    }));
});

await test('plan_expires_at 클라이언트 수정 → 거부', async () => {
    const db = authedUser(UID_A).firestore();
    await assertFails(db.collection('users').doc(UID_A).update({
        plan_expires_at: new Date(),
    }));
});

await test('web_entitlement 클라이언트 수정 → 거부', async () => {
    const db = authedUser(UID_A).firestore();
    await assertFails(db.collection('users').doc(UID_A).update({
        web_entitlement: { status: 'active', expires_at: new Date() },
    }));
});

await test('paddle_customer_id 클라이언트 수정 → 거부', async () => {
    const db = authedUser(UID_B).firestore();
    await assertFails(db.collection('users').doc(UID_B).update({
        paddle_customer_id: 'ctm_hacker_inject',
    }));
});

await test('paddle_subscription_id 클라이언트 수정 → 거부', async () => {
    const db = authedUser(UID_B).firestore();
    await assertFails(db.collection('users').doc(UID_B).update({
        paddle_subscription_id: 'sub_fake',
    }));
});

await test('paddle_subscription_status 클라이언트 수정 → 거부', async () => {
    const db = authedUser(UID_B).firestore();
    await assertFails(db.collection('users').doc(UID_B).update({
        paddle_subscription_status: 'active',
    }));
});

await test('last_order_id 클라이언트 수정 → 거부', async () => {
    const db = authedUser(UID_A).firestore();
    await assertFails(db.collection('users').doc(UID_A).update({
        last_order_id: 'PAD-fake',
    }));
});

await test('다른 uid 수정 → 거부', async () => {
    const db = authedUser(UID_A).firestore();
    await assertFails(db.collection('users').doc(UID_B).update({
        displayName: 'Hacker',
    }));
});

// ── 3. users/{userId} DELETE ──────────────────────────────
section('users — DELETE (server only)');

await test('plan=free 사용자 본인 삭제 → 거부', async () => {
    const db = authedUser(UID_A).firestore();
    await assertFails(db.collection('users').doc(UID_A).delete());
});

await test('plan=pro 사용자 본인 삭제 → 거부', async () => {
    const db = authedUser(UID_B).firestore();
    await assertFails(db.collection('users').doc(UID_B).delete());
});

await test('다른 uid 삭제 → 거부', async () => {
    const db = authedUser(UID_A).firestore();
    await assertFails(db.collection('users').doc(UID_B).delete());
});

// ── 4. orders/{orderId} ──────────────────────────────
section('orders — 클라이언트 접근 금지');

await test('orders 읽기 → 거부', async () => {
    const db = authedUser(UID_A).firestore();
    await assertFails(db.collection('orders').doc('PAD-txn123').get());
});

await test('orders 쓰기 → 거부', async () => {
    const db = authedUser(UID_A).firestore();
    await assertFails(db.collection('orders').doc('PAD-txn123').set({ plan: 'pro' }));
});

await test('orders 미인증 읽기 → 거부', async () => {
    const db = anonCtx().firestore();
    await assertFails(db.collection('orders').doc('any').get());
});

// ── 5. paddle_notification_log/{notificationId} ──────────────────────────────
section('paddle_notification_log — 클라이언트 접근 금지');

await test('paddle_notification_log 읽기 → 거부', async () => {
    const db = authedUser(UID_A).firestore();
    await assertFails(db.collection('paddle_notification_log').doc('notif123').get());
});

await test('paddle_notification_log 쓰기 → 거부', async () => {
    const db = authedUser(UID_A).firestore();
    await assertFails(db.collection('paddle_notification_log').doc('notif123').set({ status: 'done' }));
});

// ── 6. checkout_sessions/{sessionId} ──────────────────────────────
section('checkout_sessions — 클라이언트 접근 금지 (신규)');

await test('checkout_sessions 읽기 → 거부', async () => {
    const db = authedUser(UID_A).firestore();
    await assertFails(db.collection('checkout_sessions').doc('sess_abc').get());
});

await test('checkout_sessions 쓰기 → 거부', async () => {
    const db = authedUser(UID_A).firestore();
    await assertFails(db.collection('checkout_sessions').doc('sess_abc').set({ uid: UID_A }));
});

await test('checkout_sessions 미인증 읽기 → 거부', async () => {
    const db = anonCtx().firestore();
    await assertFails(db.collection('checkout_sessions').doc('any').get());
});

// ── 7. config/{docId} ──────────────────────────────
section('config — 클라이언트 접근 금지 (신규)');

await test('config 읽기 → 거부', async () => {
    const db = authedUser(UID_A).firestore();
    await assertFails(db.collection('config').doc('sales').get());
});

await test('config 쓰기 → 거부', async () => {
    const db = authedUser(UID_A).firestore();
    await assertFails(db.collection('config').doc('sales').set({ enabled: false }));
});

await test('config 미인증 읽기 → 거부', async () => {
    const db = anonCtx().firestore();
    await assertFails(db.collection('config').doc('sales').get());
});

// ── 8. userData/{userId} ──────────────────────────────
section('userData — 본인 접근 허용');

await test('userData 본인 읽기 → 허용', async () => {
    // 에뮬레이터에 사전 삽입
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await ctx.firestore().collection('userData').doc(UID_A).set({ foo: 'bar' });
    });
    const db = authedUser(UID_A).firestore();
    await assertSucceeds(db.collection('userData').doc(UID_A).get());
});

await test('userData 본인 쓰기 → 허용', async () => {
    const db = authedUser(UID_A).firestore();
    await assertSucceeds(db.collection('userData').doc(UID_A).set({ notes: 'test' }));
});

await test('userData 타인 읽기 → 거부', async () => {
    const db = authedUser(UID_A).firestore();
    await assertFails(db.collection('userData').doc(UID_B).get());
});

// ── 9. Admin SDK bypass (에뮬레이터 직접 쓰기) ──────────────────────────────
section('Admin SDK — 보안 규칙 우회 (서버 전용 쓰기 검증)');

await test('Admin SDK로 orders 쓰기 → 성공 (규칙 우회)', async () => {
    await assertSucceeds(
        testEnv.withSecurityRulesDisabled(async (ctx) => {
            await ctx.firestore().collection('orders').doc('PAD-admin-test').set({
                uid: UID_A, plan: 'pro_monthly', status: 'done',
            });
        })
    );
});

await test('Admin SDK로 checkout_sessions 쓰기 → 성공 (규칙 우회)', async () => {
    await assertSucceeds(
        testEnv.withSecurityRulesDisabled(async (ctx) => {
            await ctx.firestore().collection('checkout_sessions').doc('sess_admin').set({
                uid: UID_A, plan: 'pro_monthly', status: 'pending',
            });
        })
    );
});

await test('Admin SDK로 users plan=pro 쓰기 → 성공 (서버 결제 처리)', async () => {
    await assertSucceeds(
        testEnv.withSecurityRulesDisabled(async (ctx) => {
            await ctx.firestore().collection('users').doc(UID_A).set({
                plan: 'pro',
                web_entitlement: { status: 'active' },
                paddle_customer_id: 'ctm_server_set',
            }, { merge: true });
        })
    );
});

// ── Account lifecycle security ──
section('Account lifecycle — server-owned deletion markers');
const UID_D='qa_deleted_user';
await testEnv.withSecurityRulesDisabled(async ctx=>{
    await ctx.firestore().collection('users').doc(UID_D).set({plan:'free',deleted:true,deletionState:'pending_auth'});
});
await test('Client cannot forge deletion marker at signup',async()=>{
    const uid='qa_marker_forgery';
    await assertFails(authedUser(uid).firestore().collection('users').doc(uid).set({plan:'free',deleted:true}));
});
await test('Client cannot modify deletion state',async()=>{
    await assertFails(authedUser(UID_A).firestore().collection('users').doc(UID_A).update({deletionState:'completed'}));
});
await test('Deleted account cannot remove tombstone',async()=>{
    await assertFails(authedUser(UID_D).firestore().collection('users').doc(UID_D).update({deleted:false}));
});
await test('Deleted account cannot recreate ledger',async()=>{
    await assertFails(authedUser(UID_D).firestore().collection('userData').doc(UID_D).set({journalEntries:[]}));
});
await test('Deleted account cannot read residual ledger',async()=>{
    await testEnv.withSecurityRulesDisabled(async ctx=>ctx.firestore().collection('userData').doc(UID_D).set({private:'test fixture'}));
    await assertFails(authedUser(UID_D).firestore().collection('userData').doc(UID_D).get());
});
await test('Deleted account cannot update residual ledger',async()=>{
    await assertFails(authedUser(UID_D).firestore().collection('userData').doc(UID_D).update({private:'changed'}));
});
await test('Unverified password account cannot read its ledger',async()=>{
    await assertFails(authedUser(UID_A,false,'password').firestore().collection('userData').doc(UID_A).get());
});
await test('Unverified password account cannot write its ledger',async()=>{
    await assertFails(authedUser(UID_A,false,'password').firestore().collection('userData').doc(UID_A).set({notes:'test'}));
});
await test('Owner cannot bypass server with direct ledger deletion',async()=>{
    await assertFails(authedUser(UID_A).firestore().collection('userData').doc(UID_A).delete());
});
await test('Other account cannot write ledger',async()=>{
    await assertFails(authedUser(UID_B).firestore().collection('userData').doc(UID_A).set({notes:'test'}));
});
await test('Unauthenticated account cannot read ledger',async()=>{
    await assertFails(anonCtx().firestore().collection('userData').doc(UID_A).get());
});

// ── 최종 결과 ──────────────────────────────
await testEnv.cleanup();

console.log(`\n${'═'.repeat(60)}`);
console.log(`${C.bold}Firestore Rules 에뮬레이터 테스트${C.reset}`);
console.log(`${C.bold}결과: ${passed} PASS / ${failed} FAIL (총 ${total}건)${C.reset}`);
console.log('═'.repeat(60));

if (failed > 0) {
    console.log(`\n${C.red}[FAIL] 규칙 오류가 있습니다. firestore.rules를 확인하세요.${C.reset}`);
    process.exit(1);
} else {
    console.log(`\n${C.green}[OK] 모든 규칙 테스트 통과 — firestore.rules 운영 배포 준비 완료${C.reset}`);
    process.exit(0);
}
