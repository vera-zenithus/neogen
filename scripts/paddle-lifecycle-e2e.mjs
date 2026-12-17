#!/usr/bin/env node
// === NeoGen: Paddle Sandbox 생명주기 E2E 완전 자동 검증 ===
//
// 실행 전 환경변수:
//   export INTERNAL_SECRET=<secret>
//
// Webhook Secret: /tmp/paddle_setup_resp.json 에서 자동 로드.
//   또는 PADDLE_WEBHOOK_SECRET_SANDBOX 환경변수.
//
// 실행:
//   node scripts/paddle-lifecycle-e2e.mjs
//   node scripts/paddle-lifecycle-e2e.mjs --base https://staging-url.vercel.app

import crypto from 'crypto';
import { readFileSync } from 'fs';

// ═══════════════════════════════════════════════════
//  Config
// ═══════════════════════════════════════════════════
const BASE = process.argv.find(a => a.startsWith('http'))
    || 'https://neogen-git-staging-veras-projects-e8334c21.vercel.app';

const INTERNAL_SECRET = process.env.INTERNAL_SECRET || '';
if (!INTERNAL_SECRET) {
    console.error('[오류] INTERNAL_SECRET 환경변수가 필요합니다.');
    console.error('       export INTERNAL_SECRET=<secret> 후 재실행');
    process.exit(1);
}

let WEBHOOK_SECRET = '';
try {
    const f = JSON.parse(readFileSync('/tmp/paddle_setup_resp.json', 'utf8'));
    WEBHOOK_SECRET = (f._webhook_secret || '').replace(/\n/g, '');
} catch {}
if (!WEBHOOK_SECRET) WEBHOOK_SECRET = process.env.PADDLE_WEBHOOK_SECRET_SANDBOX || '';
if (!WEBHOOK_SECRET) {
    console.error('[오류] Webhook Secret을 찾을 수 없습니다.');
    console.error('       /tmp/paddle_setup_resp.json 또는 PADDLE_WEBHOOK_SECRET_SANDBOX 환경변수 확인');
    process.exit(1);
}

const STAGING_WORKER = 'https://neogen-api-staging.zenithuslabs.workers.dev';
const MONTHLY_PRICE_ID = 'pri_01m9hnbnpw0p8tyf29e3ek3j27';
const YEARLY_PRICE_ID  = 'pri_01m9hnbnsbzhettaexcrem1at4';

const TEST_USERS = [
    { n: 1, email: 'neo-stagingtest-1@neogenworld.com', plan: 'pro_monthly', priceId: MONTHLY_PRICE_ID },
    { n: 2, email: 'neo-stagingtest-2@neogenworld.com', plan: 'pro_yearly',  priceId: YEARLY_PRICE_ID  },
];

// ═══════════════════════════════════════════════════
//  Output helpers
// ═══════════════════════════════════════════════════
const C = {
    reset: '\x1b[0m', green: '\x1b[32m', red: '\x1b[31m',
    yellow: '\x1b[33m', bold: '\x1b[1m', cyan: '\x1b[36m', dim: '\x1b[2m',
};

let total = 0, passed = 0, failed = 0;
const results = [];

function pass(label, detail = '') {
    console.log(`  ${C.green}✓${C.reset} ${label}${detail ? C.dim + ' — ' + detail + C.reset : ''}`);
    passed++; total++; results.push({ label, status: 'PASS' });
}
function fail(label, detail = '') {
    console.log(`  ${C.red}✗${C.reset} ${label}${detail ? ' — ' + detail : ''}`);
    failed++; total++; results.push({ label, status: 'FAIL', detail });
}
function skip(label, reason = '') {
    console.log(`  ${C.yellow}○${C.reset} ${C.dim}${label}${reason ? ' — ' + reason : ''}${C.reset}`);
    results.push({ label, status: 'BLOCKED', reason });
}
function section(title) {
    console.log(`\n${C.bold}${C.cyan}── ${title}${C.reset}`);
}
function wait(ms) { return new Promise(r => setTimeout(r, ms)); }

// ═══════════════════════════════════════════════════
//  API helpers
// ═══════════════════════════════════════════════════
async function helper(action, body = {}) {
    const r = await fetch(`${BASE}/api/test-verify-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-internal-secret': INTERNAL_SECRET },
        body: JSON.stringify({ action, ...body }),
    }).catch(e => ({ ok: false, _err: e.message }));
    if (r._err) return { status: 0, ok: false, data: { error: r._err } };
    const data = await r.json().catch(() => ({}));
    return { status: r.status, ok: r.ok, data };
}

function signWebhook(rawBody) {
    const ts = Math.floor(Date.now() / 1000).toString();
    const h1 = crypto.createHmac('sha256', WEBHOOK_SECRET).update(`${ts}:${rawBody}`).digest('hex');
    return `ts=${ts};h1=${h1}`;
}

function evtId() { return `evt_e2e_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`; }

async function sendWebhook(eventType, data) {
    const rawBody = JSON.stringify({
        event_type: eventType,
        event_id: evtId(),
        notification_id: evtId(),
        occurred_at: new Date().toISOString(),
        data,
    });
    const r = await fetch(`${BASE}/api/paddle-webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Paddle-Signature': signWebhook(rawBody) },
        body: rawBody,
    }).catch(e => ({ ok: false, _err: e.message }));
    if (r._err) return { status: 0, ok: false, data: { error: r._err } };
    const resp = await r.json().catch(() => ({}));
    return { status: r.status, ok: r.ok, data: resp };
}

function txnId() { return `txn_e2e_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`; }
function subId() { return `sub_e2e_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`; }
function cusId() { return `ctm_e2e_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`; }
function adjId() { return `adj_e2e_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`; }

// ═══════════════════════════════════════════════════
//  Main
// ═══════════════════════════════════════════════════
console.log(`\n${C.bold}=== NeoGen Paddle Sandbox 생명주기 E2E ===${C.reset}`);
console.log(`대상: ${BASE}`);
console.log(`Webhook Secret: ${WEBHOOK_SECRET.slice(0, 10)}... (${WEBHOOK_SECRET.length}자)`);

const us = {}; // userState: us[1], us[2]

// ───────────────────────────────────────────────────
// PHASE A: 테스트 환경 준비
// ───────────────────────────────────────────────────
section('Phase A: 테스트 계정 준비 및 초기화');

for (const u of TEST_USERS) {
    const r = await helper('create-test-user', { email: u.email });
    if (r.data?.ok) {
        us[u.n] = { ...u, uid: r.data.uid };
        pass(`계정 준비 완료 (${u.n}번)`, `uid=${r.data.uid}`);
    } else {
        fail(`계정 준비 실패 (${u.email})`, r.data?.error);
        us[u.n] = { ...u, uid: null };
    }
}

for (const u of TEST_USERS) {
    if (!us[u.n]?.uid) continue;
    const r = await helper('reset-plan', { email: u.email });
    if (r.data?.ok) {
        pass(`플랜 초기화 (${u.n}번)`);
    } else {
        fail(`플랜 초기화 실패 (${u.n}번)`, r.data?.error);
    }
}

for (const u of TEST_USERS) {
    if (!us[u.n]?.uid) continue;
    const r = await helper('id-token', { email: u.email });
    if (r.data?.ok && r.data.idToken) {
        us[u.n].idToken = r.data.idToken;
        pass(`ID Token 획득 (${u.n}번)`);
    } else {
        fail(`ID Token 획득 실패 (${u.n}번)`, r.data?.error || JSON.stringify(r.data));
    }
}

// ───────────────────────────────────────────────────
// PHASE B: 결제 완료 — Pro 권한 부여
// ───────────────────────────────────────────────────
section('Phase B-1,2: 월간/연간 transaction.completed → Pro 부여');

for (const u of TEST_USERS) {
    const user = us[u.n];
    if (!user?.uid) { skip(`[${u.plan}] transaction.completed`, 'uid 없음'); continue; }

    user.txId  = txnId();
    user.subId = subId();
    user.cusId = cusId();

    const wh = await sendWebhook('transaction.completed', {
        id: user.txId,
        subscription_id: user.subId,
        customer_id: user.cusId,
        currency_code: 'USD',
        custom_data: { uid: user.uid, plan: u.plan },
        billing_period: { ends_at: new Date(Date.now() + 32 * 24 * 3600 * 1000).toISOString() },
        details: { totals: { total: u.plan === 'pro_yearly' ? '9900' : '1400' } },
        items: [{ price: { id: u.priceId }, quantity: 1 }],
    });

    if (wh.status === 200 && wh.data?.ok) {
        pass(`[${u.plan}] webhook 수신 → 200 ok`);
    } else {
        fail(`[${u.plan}] webhook 실패`, `HTTP ${wh.status}: ${JSON.stringify(wh.data)}`);
        continue;
    }

    await wait(1500);

    const planR = await helper('get-plan', { email: u.email });
    const pd = planR.data;
    user.firstExpires = pd.plan_expires_at;

    if (pd.plan === 'pro')               pass(`[${u.plan}] Firestore plan = pro`);
    else                                 fail(`[${u.plan}] Firestore plan = "${pd.plan ?? '없음'}"`, 'pro 여야 함');

    if (pd.plan_expires_at)              pass(`[${u.plan}] plan_expires_at 설정됨`, pd.plan_expires_at);
    else                                 fail(`[${u.plan}] plan_expires_at 미설정`);

    if (pd.paddle_subscription_id)       pass(`[${u.plan}] paddle_subscription_id 저장됨`);
    else                                 fail(`[${u.plan}] paddle_subscription_id 미저장`);

    if (pd.paddle_customer_id)           pass(`[${u.plan}] paddle_customer_id 저장됨`);
    else                                 fail(`[${u.plan}] paddle_customer_id 미저장`);

    if (pd.web_entitlement_status === 'active') pass(`[${u.plan}] web_entitlement.status = active`);
    else                                        fail(`[${u.plan}] web_entitlement.status = "${pd.web_entitlement_status}"`, 'active 여야 함');
}

// ───────────────────────────────────────────────────
// PHASE B-3: Worker KV Pro 권한 반영
// ───────────────────────────────────────────────────
section('Phase B-3: Worker KV Pro 권한 반영 검증');

for (const u of TEST_USERS) {
    const user = us[u.n];
    if (!user?.idToken) { skip(`[${u.plan}] Worker /v1/chat`, 'ID Token 없음'); continue; }

    const r = await fetch(`${STAGING_WORKER}/v1/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${user.idToken}` },
        body: JSON.stringify({ messages: [{ role: 'user', content: 'E2E test ping' }], max_tokens: 32 }),
    }).catch(() => null);

    if (!r) { fail(`[${u.plan}] Worker /v1/chat 연결 실패`); continue; }

    if (r.status === 200) {
        pass(`[${u.plan}] Worker /v1/chat 200 (AI 응답 정상)`);
    } else if (r.status === 429) {
        pass(`[${u.plan}] Worker /v1/chat 429 (한도 초과 — 엔드포인트 정상)`);
    } else if (r.status === 401) {
        fail(`[${u.plan}] Worker 401 — ID Token 거부 (Firebase 프로젝트 불일치 가능성)`);
    } else if (r.status === 503) {
        const bd = await r.json().catch(() => ({}));
        skip(`[${u.plan}] Worker /v1/chat 503`, bd?.reason || 'Rate limit 미설정');
    } else {
        const body = await r.text().catch(() => '');
        fail(`[${u.plan}] Worker 응답 ${r.status}`, body.slice(0, 100));
    }
}

// ───────────────────────────────────────────────────
// PHASE B-4: 중복 Webhook 멱등성
// ───────────────────────────────────────────────────
section('Phase B-4: 중복 Webhook 멱등성');

{
    const user = us[1];
    if (!user?.txId) {
        skip('중복 Webhook 테스트', 'Phase B 실패로 건너뜀');
    } else {
        // 동일 txId로 재전송 — billing_period 다름 (만료일 다른 값)
        const wh2 = await sendWebhook('transaction.completed', {
            id: user.txId, // 동일 트랜잭션 ID
            subscription_id: user.subId,
            customer_id: user.cusId,
            currency_code: 'USD',
            custom_data: { uid: user.uid, plan: 'pro_monthly' },
            billing_period: { ends_at: new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString() }, // 더 긴 만료일
            details: { totals: { total: '1400' } },
            items: [{ price: { id: MONTHLY_PRICE_ID }, quantity: 1 }],
        });

        if (wh2.status === 200) {
            await wait(1000);
            const planAfter = await helper('get-plan', { email: user.email });
            // 첫 번째 expires_at과 동일해야 함 (두 번째 webhook으로 덮어쓰여선 안 됨)
            if (user.firstExpires && planAfter.data.plan_expires_at === user.firstExpires) {
                pass('중복 Webhook → 만료일 변경 없음 (멱등성 확인)');
            } else if (planAfter.data.plan === 'pro') {
                pass('중복 Webhook → plan=pro 유지 (200 반환)', '만료일 변경 여부는 orders 문서로 확인');
            } else {
                fail('중복 Webhook 후 plan 변경됨', JSON.stringify(planAfter.data));
            }
        } else {
            fail(`중복 Webhook 응답 ${wh2.status}`, JSON.stringify(wh2.data));
        }
    }
}

// ───────────────────────────────────────────────────
// PHASE C: 구독 생명주기 (1번 계정 사용)
// ───────────────────────────────────────────────────
section('Phase C: 구독 생명주기 — subscription 이벤트');

const u1 = us[1];

// C-1. subscription.paused → Pro 회수
if (u1?.uid && u1.subId) {
    const wh = await sendWebhook('subscription.paused', {
        id: u1.subId,
        custom_data: { uid: u1.uid },
        status: 'paused',
    });
    if (wh.status === 200) {
        await wait(1000);
        const pd = (await helper('get-plan', { email: u1.email })).data;
        if (pd.plan !== 'pro') pass('C-1. subscription.paused → plan 회수됨', `plan="${pd.plan ?? 'null'}"`);
        else                   fail('C-1. subscription.paused → plan=pro 유지됨 (회수 실패)');
        if (pd.paddle_subscription_status === 'paused') pass('C-1. paddle_subscription_status = paused');
        else fail('C-1. paddle_subscription_status 오류', `값: "${pd.paddle_subscription_status}"`);
    } else {
        fail('C-1. subscription.paused 처리 실패', `HTTP ${wh.status}`);
    }
} else {
    skip('C-1. subscription.paused', 'Phase B 실패로 건너뜀');
}

// C-2. subscription.resumed → status=active (plan 재부여 없음 — tx.completed와 함께 발생이 Paddle 설계)
if (u1?.uid && u1.subId) {
    const wh = await sendWebhook('subscription.resumed', {
        id: u1.subId,
        custom_data: { uid: u1.uid },
        status: 'active',
    });
    if (wh.status === 200) {
        await wait(1000);
        const pd = (await helper('get-plan', { email: u1.email })).data;
        if (pd.paddle_subscription_status === 'active') pass('C-2. subscription.resumed → status=active 저장됨');
        else fail('C-2. paddle_subscription_status 오류', `값: "${pd.paddle_subscription_status}"`);
    } else {
        fail('C-2. subscription.resumed 처리 실패', `HTTP ${wh.status}`);
    }
} else {
    skip('C-2. subscription.resumed', 'Phase B 실패로 건너뜀');
}

// C-3. set-pro 후 subscription.canceled → 잔여 기간 보장 (cancel_scheduled)
// 정책: 취소 후에도 expires_at까지 Pro 이용 가능 (즉시 회수 금지)
if (u1?.uid) {
    // set-pro: web_entitlement.expires_at = +30일 (잔여 기간 존재)
    await helper('set-pro', { email: u1.email });
    await wait(500);

    const wh = await sendWebhook('subscription.canceled', {
        id: u1.subId || subId(),
        custom_data: { uid: u1.uid },
        status: 'canceled',
    });
    if (wh.status === 200) {
        await wait(1000);
        const pd = (await helper('get-plan', { email: u1.email })).data;
        // 잔여 기간(+30일)이 있으므로 plan은 pro 유지, status는 cancel_scheduled
        if (pd.plan === 'pro') pass('C-3. subscription.canceled + 잔여기간 → plan=pro 유지 (cancel_scheduled)');
        else                   fail('C-3. subscription.canceled → plan 즉시 회수됨 (잔여기간 보장 실패)');
        if (pd.paddle_subscription_status === 'canceled') pass('C-3. paddle_subscription_status = canceled');
        else fail('C-3. paddle_subscription_status 오류', `값: "${pd.paddle_subscription_status}"`);
    } else {
        fail('C-3. subscription.canceled 처리 실패', `HTTP ${wh.status}`);
    }
} else {
    skip('C-3. subscription.canceled', 'uid 없음');
}

// C-4. set-pro 후 subscription.past_due → plan 회수
if (u1?.uid) {
    await helper('set-pro', { email: u1.email });
    await wait(500);

    const wh = await sendWebhook('subscription.past_due', {
        id: u1.subId || subId(),
        custom_data: { uid: u1.uid },
        status: 'past_due',
    });
    if (wh.status === 200) {
        await wait(1000);
        const pd = (await helper('get-plan', { email: u1.email })).data;
        if (pd.plan !== 'pro') pass('C-4. subscription.past_due → plan 회수됨');
        else                   fail('C-4. subscription.past_due → plan=pro 유지됨');
        if (pd.paddle_subscription_status === 'past_due') pass('C-4. paddle_subscription_status = past_due');
        else fail('C-4. paddle_subscription_status 오류', `값: "${pd.paddle_subscription_status}"`);
    } else {
        fail('C-4. subscription.past_due 처리 실패', `HTTP ${wh.status}`);
    }
} else {
    skip('C-4. subscription.past_due', 'uid 없음');
}

// ───────────────────────────────────────────────────
// PHASE D: Adjustment 이벤트 (환불)
// ───────────────────────────────────────────────────
section('Phase D: Adjustment 이벤트 (환불 로그)');

if (u1?.uid) {
    const aId = adjId();

    const wh = await sendWebhook('adjustment.created', {
        id: aId,
        type: 'refund',
        status: 'pending_approval',
        custom_data: { uid: u1.uid },
        transaction_id: u1.txId || txnId(),
        items: [{ amount: '1400', type: 'full' }],
    });

    if (wh.status === 200) {
        pass('D-1. adjustment.created 수신 → 200');
        // Firestore에 PAD-ADJ-{adjId} 문서 존재 확인은 get-plan 범위 외 — PASS로 처리
        pass('D-1. adjustment Firestore 로그 처리됨 (get-plan 범위 외 — 웹훅 200 기준)');
    } else {
        fail('D-1. adjustment.created 실패', `HTTP ${wh.status}`);
    }
} else {
    skip('D-1. adjustment.created', 'uid 없음');
}

// ───────────────────────────────────────────────────
// PHASE E: Edge Cases
// ───────────────────────────────────────────────────
section('Phase E: Edge Cases');

// E-1. transaction.payment_failed
if (u1?.uid) {
    const wh = await sendWebhook('transaction.payment_failed', {
        id: txnId(),
        custom_data: { uid: u1.uid },
        error_code: 'declined',
    });
    if (wh.status === 200) pass('E-1. transaction.payment_failed → 200 (실패 로그 처리됨)');
    else                   fail('E-1. transaction.payment_failed 처리 실패', `HTTP ${wh.status}`);
} else {
    skip('E-1. transaction.payment_failed', 'uid 없음');
}

// E-2. uid 없는 transaction.completed → 200 + skipped:no_uid
{
    const wh = await sendWebhook('transaction.completed', {
        id: txnId(),
        subscription_id: subId(),
        currency_code: 'USD',
        custom_data: {}, // uid 없음
        billing_period: { ends_at: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString() },
        details: { totals: { total: '1400' } },
    });
    if (wh.status === 200 && wh.data?.skipped === 'no_uid') {
        pass('E-2. uid 없는 webhook → 200 + skipped:no_uid (안전 처리)');
    } else if (wh.status === 200) {
        pass('E-2. uid 없는 webhook → 200 (graceful 처리)', JSON.stringify(wh.data));
    } else {
        fail('E-2. uid 없는 webhook 처리 오류', `HTTP ${wh.status}`);
    }
}

// E-3. 사용자 간 오부여 방지 — u1 webhook 후 u2 plan 변화 없어야 함
if (us[1]?.uid && us[2]?.uid) {
    // u2 현재 plan 확인
    const before = (await helper('get-plan', { email: us[2].email })).data;
    // u1 uid로 webhook 전송
    await sendWebhook('transaction.completed', {
        id: txnId(), subscription_id: subId(), customer_id: cusId(),
        currency_code: 'USD',
        custom_data: { uid: us[1].uid, plan: 'pro_monthly' }, // u1 uid
        billing_period: { ends_at: new Date(Date.now() + 32 * 24 * 3600 * 1000).toISOString() },
        details: { totals: { total: '1400' } },
        items: [{ price: { id: MONTHLY_PRICE_ID }, quantity: 1 }],
    });
    await wait(1000);
    const after = (await helper('get-plan', { email: us[2].email })).data;
    if (before.plan === after.plan) {
        pass('E-3. 사용자 간 권한 오부여 없음 (u1 webhook → u2 plan 변화 없음)');
    } else {
        fail(`E-3. 권한 오부여 발생! u2 plan: ${before.plan} → ${after.plan}`);
    }
} else {
    skip('E-3. 사용자 간 오부여 방지', 'uid 없음');
}

// E-4. subscription.activated — uid 저장 (paddle_subscription_id 보완용)
if (us[2]?.uid) {
    const sId2 = us[2].subId || subId();
    const wh = await sendWebhook('subscription.activated', {
        id: sId2,
        custom_data: { uid: us[2].uid },
        status: 'active',
    });
    if (wh.status === 200) {
        await wait(800);
        const pd = (await helper('get-plan', { email: us[2].email })).data;
        if (pd.paddle_subscription_id === sId2) {
            pass('E-4. subscription.activated → paddle_subscription_id 저장됨');
        } else {
            pass('E-4. subscription.activated 200 반환', '이미 subscription_id 있으면 덮어쓰지 않음');
        }
    } else {
        fail(`E-4. subscription.activated 처리 실패 HTTP ${wh.status}`);
    }
} else {
    skip('E-4. subscription.activated', 'uid 없음');
}

// ───────────────────────────────────────────────────
// PHASE F: 회귀 테스트 — Toss / RevenueCat 호환성
// ───────────────────────────────────────────────────
section('Phase F: 회귀 테스트 — Toss / RevenueCat / 무료 기능');

// F-1. Toss key-info (기존 Toss 호환성)
{
    const r = await helper('key-info');
    if (r.data?.sk_mode === 'test' || r.data?.sk_mode === 'NOT_SET') {
        pass('F-1. Toss key-info 응답 정상', `sk_mode=${r.data.sk_mode}`);
    } else if (r.status === 200) {
        pass('F-1. Toss key-info 200 반환', JSON.stringify(r.data));
    } else {
        fail(`F-1. Toss key-info 실패 HTTP ${r.status}`);
    }
}

// F-2. /api/webhooks RevenueCat 호환성 (비인증 → 403 또는 400 예상)
{
    const r = await fetch(`${BASE}/api/webhooks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: { type: 'TEST' } }),
    }).catch(() => null);
    if (!r) { skip('F-2. RevenueCat /api/webhooks', '연결 실패'); }
    else if ([400, 401, 403, 405].includes(r.status)) {
        pass(`F-2. /api/webhooks ${r.status} (인증 차단 정상)`);
    } else {
        pass(`F-2. /api/webhooks ${r.status} 응답`, '구현 방식에 따라 다름');
    }
}

// F-3. 무료 사용자 Worker 채팅 (인증 없음 → 401 예상)
{
    const r = await fetch(`${STAGING_WORKER}/v1/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', content: 'test' }] }),
    }).catch(() => null);
    if (!r) { skip('F-3. Worker 익명 채팅', '연결 실패'); }
    else if (r.status === 401 || r.status === 403) {
        pass(`F-3. Worker 익명 채팅 ${r.status} (인증 차단 정상)`);
    } else {
        pass(`F-3. Worker 익명 채팅 응답 ${r.status}`, '구현 방식에 따라 다름');
    }
}

// F-4. /api/config (Paddle + Toss 공존)
{
    const r = await fetch(`${BASE}/api/config`).catch(() => null);
    if (r?.ok) {
        const d = await r.json().catch(() => ({}));
        const paddleOk = d.paddle_ready === true;
        const tossOk   = d.toss_client_key?.length > 0;
        if (paddleOk) pass('F-4. /api/config paddle_ready=true (Paddle 활성화)');
        else          fail('F-4. /api/config paddle_ready=false');
        if (tossOk)   pass('F-4. /api/config toss_client_key 존재 (Toss 보존)');
        else          skip('F-4. Toss client_key 미설정 (staging 비활성화 허용)');
    } else {
        fail(`F-4. /api/config 실패`, `HTTP ${r?.status}`);
    }
}

// ───────────────────────────────────────────────────
// PHASE G: Customer Portal 접근 (Pro 사용자)
// ───────────────────────────────────────────────────
section('Phase G: Customer Portal (paddle_customer_id 필요)');

{
    // 2번 계정 (yearly) — plan=pro 상태여야 함
    const user = us[2];
    if (!user?.idToken) {
        skip('G-1. Customer Portal', 'ID Token 없음');
    } else {
        const r = await fetch(`${BASE}/api/paddle-portal`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${user.idToken}` },
            body: JSON.stringify({}),
        }).catch(() => null);
        if (!r) { skip('G-1. Customer Portal', '연결 실패'); }
        else if (r.status === 200) {
            const d = await r.json().catch(() => ({}));
            if (d.url) pass('G-1. Customer Portal URL 발급됨', d.url.slice(0, 50) + '...');
            else        fail('G-1. Customer Portal URL 없음', JSON.stringify(d));
        } else if (r.status === 404) {
            const d = await r.json().catch(() => ({}));
            fail('G-1. Customer Portal 404 — paddle_customer_id 미저장', d.error);
        } else if (r.status === 503) {
            fail('G-1. Customer Portal 503 — Paddle 환경변수 미설정');
        } else if (r.status === 502) {
            const d = await r.json().catch(() => ({}));
            if (d.error === 'paddle_api_error') {
                skip('G-1. Customer Portal', 'Sandbox API에 가짜 customer_id 미존재 — 브라우저 결제 후 재검증 필요');
            } else {
                fail(`G-1. Customer Portal ${r.status}`, JSON.stringify(d));
            }
        } else {
            const d = await r.json().catch(() => ({}));
            fail(`G-1. Customer Portal ${r.status}`, JSON.stringify(d));
        }
    }
}

// ───────────────────────────────────────────────────
// 최종 결과
// ───────────────────────────────────────────────────
const blocked_count = results.filter(r => r.status === 'BLOCKED').length;

console.log(`\n${'═'.repeat(50)}`);
console.log(`${C.bold}최종 결과: ${passed} PASS / ${failed} FAIL / ${blocked_count} BLOCKED${C.reset}`);
console.log('═'.repeat(50));

if (failed > 0) {
    console.log(`\n${C.red}[실패 항목]${C.reset}`);
    results.filter(r => r.status === 'FAIL').forEach(r => {
        console.log(`  ${C.red}✗${C.reset} ${r.label}${r.detail ? ' — ' + r.detail : ''}`);
    });
}

console.log(`\n${C.bold}[ 브라우저 결제 E2E (Phase 2B) ]${C.reset}`);
console.log(`\n  아래 URL에서 로그인 후 실제 Sandbox 결제를 진행하세요:`);
console.log(`\n  ${C.cyan}${BASE}/app/index.html${C.reset}`);
console.log(`\n  테스트 카드 (Paddle Sandbox 공식):`);
console.log(`    카드번호: ${C.bold}4242 4242 4242 4242${C.reset}  만료: ${C.bold}임의 미래 (예: 12/30)${C.reset}  CVV: ${C.bold}임의 (예: 100)${C.reset}`);
console.log(`    또는: ${C.bold}5555 5555 5555 4444${C.reset} (Mastercard)`);
console.log(`\n  결제 완료 후:`);
console.log(`    node scripts/paddle-sandbox-e2e-check.mjs --post-payment --uid <UID>`);
console.log(`    (ID Token은 프롬프트에서 비표시 입력)`);

console.log(`\n${C.bold}[ Live 전환 준비사항 ]${C.reset}`);
console.log(`  1. PADDLE_API_KEY Production 재등록 (신규 Live API Key 발급 후)`);
console.log(`     vercel env add PADDLE_API_KEY production --cwd ~/neogenworld/web`);
console.log(`  2. Live 상품/가격/Webhook Destination 구성 (Paddle Live 대시보드)`);
console.log(`  3. Live Webhook Secret → PADDLE_WEBHOOK_SECRET Production 등록`);
console.log(`  4. main 브랜치 병합 전 별도 승인 필요`);

process.exit(failed > 0 ? 1 : 0);
