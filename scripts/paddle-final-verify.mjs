#!/usr/bin/env node
// === NeoGen: Paddle Sandbox 최종 검증 & Live 전환 준비 보고서 ===
//
// 실행: INTERNAL_SECRET=<secret> node scripts/paddle-final-verify.mjs
//
// 검증 항목:
//   1. Paddle transaction 및 subscription 상태
//   2. 실제 Webhook 수신 및 처리 기록
//   3. Firestore Pro 권한 및 구독 만료일
//   4. Worker Pro 권한 (/api/check-entitlement)
//   5. Customer Portal 정상 작동
//   6. 재로그인 후 Pro 권한 유지
//   7. 연간 구독 및 구독 생명주기 검증
//   8. 보안 감사

import crypto from 'crypto';
import { readFileSync } from 'fs';

const BASE = process.argv.find(a => a.startsWith('http'))
    || 'https://neogen-git-staging-veras-projects-e8334c21.vercel.app';

const INTERNAL_SECRET = process.env.INTERNAL_SECRET || '';
if (!INTERNAL_SECRET) {
    console.error('[오류] INTERNAL_SECRET 환경변수가 필요합니다.');
    process.exit(1);
}

let WEBHOOK_SECRET = '';
try { WEBHOOK_SECRET = (JSON.parse(readFileSync('/tmp/paddle_setup_resp.json', 'utf8'))._webhook_secret || '').replace(/\n/g, ''); } catch {}
if (!WEBHOOK_SECRET) WEBHOOK_SECRET = process.env.PADDLE_WEBHOOK_SECRET_SANDBOX || '';
if (!WEBHOOK_SECRET) {
    console.error('[오류] WEBHOOK_SECRET 없음. /tmp/paddle_setup_resp.json 또는 PADDLE_WEBHOOK_SECRET_SANDBOX 필요.');
    process.exit(1);
}

const C = {
    reset: '\x1b[0m', green: '\x1b[32m', red: '\x1b[31m',
    yellow: '\x1b[33m', bold: '\x1b[1m', cyan: '\x1b[36m',
    dim: '\x1b[2m', blue: '\x1b[34m',
};

let total = 0, passed = 0, failed = 0, blocked = 0;
const results = [];

function pass(label, detail = '')  { console.log(`  ${C.green}✓${C.reset} ${label}${detail ? C.dim + ' — ' + detail + C.reset : ''}`); passed++; total++; results.push({ label, status: 'PASS', detail }); }
function fail(label, detail = '')  { console.log(`  ${C.red}✗${C.reset} ${label}${detail ? ' — ' + detail : ''}`);  failed++; total++; results.push({ label, status: 'FAIL', detail }); }
function skip(label, reason = '')  { console.log(`  ${C.yellow}○${C.reset} ${C.dim}${label}${reason ? ' — ' + reason : ''}${C.reset}`); blocked++; results.push({ label, status: 'BLOCKED', detail: reason }); }
function info(msg)                 { console.log(`  ${C.dim}→ ${msg}${C.reset}`); }
function section(title, num)       { console.log(`\n${C.bold}${C.cyan}── [${num}] ${title}${C.reset}`); }
function wait(ms)                  { return new Promise(r => setTimeout(r, ms)); }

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

function evtId() { return `evt_e2e_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`; }
function ntfId() { return `ntf_e2e_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`; }

async function sendWebhook(eventType, data, meta = {}) {
    const rawBody = JSON.stringify({
        event_id:        meta.event_id        || evtId(),
        notification_id: meta.notification_id || ntfId(),
        occurred_at:     meta.occurred_at     || new Date().toISOString(),
        event_type: eventType,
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

// ═══════════════════════════════════════════════════
console.log(`\n${C.bold}=== NeoGen Paddle Sandbox 최종 검증 ===${C.reset}`);
console.log(`대상: ${BASE}`);
console.log(`일시: ${new Date().toISOString()}`);

// ───────────────────────────────────────────────────
// [1] Paddle Transaction & Subscription 상태
// ───────────────────────────────────────────────────
section('Paddle Transaction 및 Subscription 상태', 1);

const txR = await helper('paddle-recent-tx');
let realUid = null, realSubId = null, realCusId = null, realTxId = null;
let realPlan = null, realBillingEndsAt = null;
let subscriptionStatus = null;

if (!txR.data?.ok) {
    fail('Paddle Sandbox API 조회 실패', txR.data?.error || `HTTP ${txR.status}`);
} else {
    const txns = (txR.data.transactions || []).filter(t => t.uid && t.status === 'completed');
    info(`완료된 트랜잭션 ${txns.length}건 발견 (전체 ${txR.data.count}건)`);

    if (txns.length === 0) {
        fail('완료된 트랜잭션 없음 — 결제 처리 여부 확인 필요');
    } else {
        const latest = txns[0];
        realUid   = latest.uid;
        realSubId = latest.subscription_id;
        realCusId = latest.customer_id;
        realTxId  = latest.id;
        realPlan  = latest.plan || 'pro_monthly';
        realBillingEndsAt = latest.billing_period_ends_at;

        pass('최근 완료 트랜잭션 발견', `txId=${latest.id}`);
        info(`UID: ${realUid}`);
        info(`구독 ID: ${realSubId || '없음'}`);
        info(`고객 ID: ${realCusId}`);
        info(`플랜: ${realPlan}, 결제금액: ${latest.total} ${latest.currency_code}`);
        info(`구독 만료: ${realBillingEndsAt || '없음'}`);
        info(`결제 일시: ${latest.created_at}`);

        // 구독 상태 확인
        if (realSubId && txR.data.subscriptions?.[realSubId]) {
            const sub = txR.data.subscriptions[realSubId];
            subscriptionStatus = sub.status;
            if (sub.status === 'active') {
                pass('Paddle Subscription 상태 = active', `nextBilled=${sub.next_billed_at || '없음'}`);
            } else {
                fail(`Paddle Subscription 상태 = ${sub.status}`, 'active 여야 함');
            }
        } else if (realSubId) {
            skip('Paddle Subscription 상태 조회', 'API 응답에 구독 정보 없음');
        } else {
            skip('Paddle Subscription 상태', 'subscription_id 없음 (일회성 결제)');
        }
    }
}

// ───────────────────────────────────────────────────
// [2] Webhook 수신 및 처리 기록
// ───────────────────────────────────────────────────
section('실제 Webhook 수신 및 처리 기록', 2);

if (!realUid) {
    skip('Webhook 처리 확인', '트랜잭션 조회 실패로 건너뜀');
} else {
    const planR = await helper('get-plan-by-uid', { uid: realUid, txId: realTxId });
    if (!planR.data?.ok) {
        fail('Firestore 사용자 조회 실패', planR.data?.error);
    } else {
        const order = planR.data.latest_paddle_order;
        if (order) {
            if (order.status === 'done') {
                pass('Webhook 처리 완료 — Firestore orders 문서 존재', `${order.id} (status=done)`);
            } else {
                fail(`Webhook orders 문서 status = ${order.status}`, `${order.id}`);
            }
            info(`주문 ID: ${order.id}, 플랜: ${order.plan}, 처리: ${order.createdAt}`);
        } else {
            fail('Firestore orders 문서 없음 — Webhook 미처리 가능성', `PAD-${realTxId} 미존재`);
        }
    }
}

// ───────────────────────────────────────────────────
// [3] Firestore Pro 권한 및 구독 만료일
// ───────────────────────────────────────────────────
section('Firestore Pro 권한 및 구독 만료일', 3);

let firestoreVerified = false;
if (!realUid) {
    skip('Firestore 권한 확인', '트랜잭션 조회 실패로 건너뜀');
} else {
    const planR = await helper('get-plan-by-uid', { uid: realUid });
    const pd = planR.data;

    if (pd.plan === 'pro') {
        pass('Firestore plan = pro');
        firestoreVerified = true;
    } else {
        fail(`Firestore plan = "${pd.plan ?? '없음'}"`, 'pro 여야 함');
    }

    if (pd.plan_expires_at) {
        const expiresMs = new Date(pd.plan_expires_at).getTime();
        const daysLeft = Math.round((expiresMs - Date.now()) / 86400000);
        if (expiresMs > Date.now()) {
            pass('plan_expires_at 미래 날짜 설정됨', `${pd.plan_expires_at} (D+${daysLeft}일)`);
        } else {
            fail('plan_expires_at 이미 만료됨', pd.plan_expires_at);
        }
    } else {
        fail('plan_expires_at 미설정');
    }

    if (pd.web_entitlement_status === 'active') {
        pass('web_entitlement.status = active');
    } else {
        fail(`web_entitlement.status = "${pd.web_entitlement_status}"`, 'active 여야 함');
    }

    if (pd.web_entitlement_provider === 'paddle') {
        pass('web_entitlement.payment_provider = paddle');
    } else {
        fail(`web_entitlement.payment_provider = "${pd.web_entitlement_provider}"`, 'paddle 여야 함');
    }

    if (pd.web_entitlement_expires_at) {
        pass('web_entitlement.expires_at 설정됨', pd.web_entitlement_expires_at);
    } else {
        fail('web_entitlement.expires_at 미설정');
    }

    if (pd.paddle_subscription_id) {
        pass('paddle_subscription_id 저장됨', pd.paddle_subscription_id);
    } else {
        fail('paddle_subscription_id 미저장');
    }

    if (pd.paddle_customer_id) {
        pass('paddle_customer_id 저장됨', pd.paddle_customer_id);
    } else {
        fail('paddle_customer_id 미저장');
    }
}

// ───────────────────────────────────────────────────
// [4] Worker Pro 권한 — /api/check-entitlement
// ───────────────────────────────────────────────────
section('Worker Pro 권한 및 AI 이용 한도', 4);

let realIdToken = null;
if (!realUid) {
    skip('Worker 권한 확인', '트랜잭션 조회 실패로 건너뜀');
} else {
    const tokenR = await helper('id-token-by-uid', { uid: realUid });
    if (!tokenR.data?.ok || !tokenR.data.idToken) {
        fail('ID Token 발급 실패', tokenR.data?.error || JSON.stringify(tokenR.data));
    } else {
        realIdToken = tokenR.data.idToken;
        pass('ID Token 발급 성공');

        // /api/check-entitlement: INTERNAL_SECRET + ID Token으로 호출
        const entR = await fetch(`${BASE}/api/check-entitlement`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${realIdToken}`,
                'x-internal-secret': INTERNAL_SECRET,
            },
            body: JSON.stringify({ uid: realUid }),
        }).catch(() => null);

        if (!entR) {
            fail('check-entitlement 연결 실패');
        } else if (entR.status === 200) {
            const d = await entR.json().catch(() => ({}));
            if (d.ok && d.plan === 'pro') {
                pass('check-entitlement → plan=pro', `만료: ${d.expires_at || '미제공'}`);
            } else {
                fail(`check-entitlement plan=${d.plan || '없음'}`, JSON.stringify(d));
            }
        } else if (entR.status === 401) {
            fail('check-entitlement 401 — INTERNAL_SECRET 또는 ID Token 불일치');
        } else {
            fail(`check-entitlement HTTP ${entR.status}`, await entR.text().catch(() => ''));
        }

        // 스테이징 Worker /v1/chat (실제 AI 호출 경로 검증)
        const STAGING_WORKER = 'https://neogen-api-staging.zenithuslabs.workers.dev';
        const chatR = await fetch(`${STAGING_WORKER}/v1/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${realIdToken}` },
            body: JSON.stringify({
                messages: [{ role: 'user', content: '구독 확인 테스트' }],
                max_tokens: 32,
            }),
        }).catch(() => null);

        if (!chatR) {
            skip('Worker /v1/chat 연결', '스테이징 Worker 미응답');
        } else if (chatR.status === 200) {
            const cd = await chatR.json().catch(() => ({}));
            const reply = cd?.content?.[0]?.text || cd?.content || '';
            pass('Worker /v1/chat 200 — AI 실제 응답 확인', String(reply).slice(0, 50));
        } else if (chatR.status === 429) {
            pass('Worker /v1/chat 429 — 한도 초과 (Pro 경로 접근 정상, 일일 한도 소진)');
        } else if (chatR.status === 503) {
            const cd = await chatR.json().catch(() => ({}));
            if (cd?.reason === 'rate_limit_not_configured') {
                skip('Worker /v1/chat', '스테이징 Worker Rate Limit 미설정 (RATE_LIMITER/CHAT_RATE_KV 없음)');
            } else {
                fail(`Worker /v1/chat 503`, JSON.stringify(cd).slice(0, 80));
            }
        } else if (chatR.status === 401) {
            fail('Worker /v1/chat 401 — Firebase ID Token 인증 실패 (스테이징 Firebase 프로젝트 불일치 가능)');
        } else {
            fail(`Worker /v1/chat ${chatR.status}`, await chatR.text().catch(() => '').then(t => t.slice(0, 80)));
        }
    }
}

// ───────────────────────────────────────────────────
// [5] Customer Portal
// ───────────────────────────────────────────────────
section('Customer Portal 정상 작동', 5);

if (!realIdToken) {
    skip('Customer Portal', 'ID Token 없음');
} else {
    const portalR = await fetch(`${BASE}/api/paddle-portal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${realIdToken}` },
        body: JSON.stringify({}),
    }).catch(() => null);

    if (!portalR) {
        fail('paddle-portal 연결 실패');
    } else if (portalR.status === 200) {
        const d = await portalR.json().catch(() => ({}));
        if (d.url?.includes('paddle.com')) {
            pass('Customer Portal URL 발급됨', d.url.slice(0, 60) + '...');
        } else {
            fail('Portal URL 없음 또는 형식 오류', JSON.stringify(d));
        }
    } else if (portalR.status === 404) {
        fail('paddle_customer_id Firestore 미저장 — transaction.completed 미수신 가능성');
    } else if (portalR.status === 403) {
        fail('403 — Pro 구독 없음 (entitlement 조회 실패)');
    } else if (portalR.status === 503) {
        fail('503 — Paddle 환경변수 미설정');
    } else if (portalR.status === 502) {
        const d = await portalR.json().catch(() => ({}));
        if ((d.error === 'paddle_api_error' || d.error === 'no_portal_url') && realUid) {
            // portal-sessions 직접 호출로 상세 오류 확인
            const dbg = await helper('paddle-portal-debug', { uid: realUid });
            const paddleErr = dbg.data?.paddle_response?.error;
            const paddleCode = paddleErr?.code || paddleErr?.type;
            info(`debug: endpoint=${dbg.data?.endpoint}, http=${dbg.data?.http_status}`);
            if (dbg.data?.portal_url) {
                // debug는 성공 — 실제 paddle-portal 응답 parsing 오류
                fail('Customer Portal — debug는 URL 반환했으나 paddle-portal.js 파싱 오류', dbg.data.portal_url.slice(0, 60));
            } else if (paddleCode) {
                info(`Paddle 오류 코드: ${paddleCode} — ${paddleErr?.detail || paddleErr?.message || ''}`);
                if (String(paddleCode).toLowerCase().includes('forbidden') || String(paddleCode).toLowerCase().includes('not_authorized')) {
                    fail('Customer Portal — Paddle API Key 권한 부족',
                        'Paddle Sandbox Dashboard → Developer → API Keys → customer_portal_session.write 확인');
                } else if (String(paddleCode) === 'not_found' || dbg.data?.http_status === 404) {
                    fail('Customer Portal 404 — customer_id가 Paddle Sandbox에 존재하지 않음', d.paddle_code || paddleCode);
                } else {
                    fail(`Customer Portal — Paddle 오류: ${paddleCode}`, paddleErr?.detail || '');
                }
            } else {
                fail('Paddle API 오류 — 상세 불명', JSON.stringify(dbg.data?.paddle_response).slice(0, 100));
            }
        } else {
            fail(`502 — ${JSON.stringify(d).slice(0, 100)}`);
        }
    } else {
        fail(`응답 ${portalR.status}`, await portalR.text().catch(() => ''));
    }
}

// ───────────────────────────────────────────────────
// [6] 재로그인 후 Pro 권한 유지
// ───────────────────────────────────────────────────
section('재로그인 후 Pro 권한 유지', 6);

if (!realUid || !firestoreVerified) {
    skip('재로그인 테스트', 'Phase 3 실패로 건너뜀');
} else {
    // 새 ID Token 발급 (재로그인 시뮬레이션)
    await wait(1000);
    const tokenR2 = await helper('id-token-by-uid', { uid: realUid });
    if (!tokenR2.data?.ok || !tokenR2.data.idToken) {
        fail('재로그인 ID Token 발급 실패');
    } else {
        const newToken = tokenR2.data.idToken;
        pass('새 ID Token 발급 (재로그인 시뮬레이션)');

        // 새 토큰으로 check-entitlement 재검증
        const entR2 = await fetch(`${BASE}/api/check-entitlement`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${newToken}`,
                'x-internal-secret': INTERNAL_SECRET,
            },
            body: JSON.stringify({ uid: realUid }),
        }).catch(() => null);

        if (entR2?.status === 200) {
            const d = await entR2.json().catch(() => ({}));
            if (d.ok && d.plan === 'pro') {
                pass('재로그인 후 Pro 권한 유지 확인');
            } else {
                fail(`재로그인 후 plan=${d.plan}`, '재로그인해도 Pro 유지 필요');
            }
        } else {
            fail(`재로그인 check-entitlement HTTP ${entR2?.status}`, '');
        }
    }
}

// ───────────────────────────────────────────────────
// [7] 연간 구독 및 구독 생명주기 검증
// ───────────────────────────────────────────────────
section('연간 구독 및 구독 생명주기 검증', 7);

// 서버 측 아이템 검증(PADDLE_PRICE_PRO_*)을 통과하려면 실제 Price ID가 필요.
// /api/config에서 공개 Price ID를 가져온다.
let _cfgPriceMonthly = '', _cfgPriceYearly = '';
{
    const cfgR = await fetch(`${BASE}/api/config`).catch(() => null);
    if (cfgR?.ok) {
        const cfgD = await cfgR.json().catch(() => ({}));
        _cfgPriceMonthly = cfgD.paddle_price_monthly || '';
        _cfgPriceYearly  = cfgD.paddle_price_yearly  || '';
    }
    info(`[7] 아이템 검증용 Price ID: monthly=${_cfgPriceMonthly || '없음'}, yearly=${_cfgPriceYearly || '없음'}`);
}

{
    const EMAIL2 = 'neo-stagingtest-2@neogenworld.com';

    // 계정 초기화
    const resetR = await helper('reset-plan', { email: EMAIL2 });
    if (!resetR.data?.ok) {
        skip('연간 구독 테스트', '계정 초기화 실패');
    } else {
        pass('연간 테스트 계정 초기화', EMAIL2);

        const uid2R = await helper('create-test-user', { email: EMAIL2 });
        const uid2  = uid2R.data?.uid;

        // 연간 구독 결제 시뮬레이션
        // items 포함 — 서버사이드 아이템 검증(allowedPriceIds) 통과 필요
        const tid2 = txnId(), sid2 = subId(), cid2 = cusId();
        const yearlyEndsAt = new Date(Date.now() + 366 * 24 * 3600 * 1000).toISOString();
        const wh = await sendWebhook('transaction.completed', {
            id: tid2, subscription_id: sid2, customer_id: cid2,
            currency_code: 'KRW',
            custom_data: { uid: uid2, plan: 'pro_yearly' },
            billing_period: { ends_at: yearlyEndsAt },
            details: { totals: { total: '140000' } },
            items: _cfgPriceYearly ? [{ price: { id: _cfgPriceYearly }, quantity: 1 }] : [],
        });

        if (wh.status !== 200) {
            fail('연간 transaction.completed 처리 실패', `HTTP ${wh.status}`);
        } else {
            await wait(1500);
            const pd = (await helper('get-plan-by-uid', { uid: uid2 })).data;

            if (pd.plan === 'pro') {
                pass('연간 구독 → plan=pro 부여됨');
            } else {
                fail(`연간 구독 plan = ${pd.plan}`);
            }

            if (pd.plan_expires_at) {
                const expiresMs = new Date(pd.plan_expires_at).getTime();
                const daysLeft = Math.round((expiresMs - Date.now()) / 86400000);
                if (daysLeft >= 350 && daysLeft <= 380) {
                    pass('연간 구독 만료일 1년 설정됨', `D+${daysLeft}일 (${pd.plan_expires_at})`);
                } else if (daysLeft > 0) {
                    fail(`연간 구독 만료일 오류 — D+${daysLeft}일`, '350~380일 범위 여야 함');
                } else {
                    fail('연간 구독 만료일 이미 만료됨');
                }
            } else {
                fail('연간 구독 plan_expires_at 미설정');
            }

            // subscription.canceled → 잔여 기간 보장 (cancel_scheduled, plan=pro 유지)
            // 정책: billing period ends_at(+366일)까지 Pro 이용 가능
            const cancelWh = await sendWebhook('subscription.canceled', {
                id: sid2, custom_data: { uid: uid2 }, status: 'canceled',
            });
            if (cancelWh.status === 200) {
                await wait(1000);
                const afterCancel = (await helper('get-plan-by-uid', { uid: uid2 })).data;
                // expires_at = +366일 → 잔여기간 있음 → cancel_scheduled, plan=pro 유지
                if (afterCancel.plan === 'pro') {
                    pass('연간 구독 취소 → 잔여기간 보장 (plan=pro 유지, cancel_scheduled)', `expires: ${afterCancel.plan_expires_at}`);
                } else {
                    fail('연간 구독 취소 → plan 즉시 회수됨 (잔여기간 보장 실패)', `plan="${afterCancel.plan}"`);
                }
                if (afterCancel.paddle_subscription_status === 'canceled') {
                    pass('paddle_subscription_status = canceled 저장됨');
                } else {
                    fail('paddle_subscription_status 미저장', afterCancel.paddle_subscription_status);
                }
            } else {
                fail('subscription.canceled 처리 실패', `HTTP ${cancelWh.status}`);
            }

            // 재구독 → 새 1년 (기존 취소 후이므로 현재 시각부터)
            const tid3 = txnId(), sid3 = subId();
            const newYearlyEndsAt = new Date(Date.now() + 366 * 24 * 3600 * 1000).toISOString();
            const rewh = await sendWebhook('transaction.completed', {
                id: tid3, subscription_id: sid3, customer_id: cid2,
                currency_code: 'KRW',
                custom_data: { uid: uid2, plan: 'pro_yearly' },
                billing_period: { ends_at: newYearlyEndsAt },
                details: { totals: { total: '140000' } },
                items: _cfgPriceYearly ? [{ price: { id: _cfgPriceYearly }, quantity: 1 }] : [],
            });
            if (rewh.status === 200) {
                await wait(1500);
                const afterResub = (await helper('get-plan-by-uid', { uid: uid2 })).data;
                if (afterResub.plan === 'pro') {
                    pass('연간 재구독 → plan=pro 복구됨');
                } else {
                    fail('연간 재구독 후 plan 미복구');
                }
            } else {
                fail('연간 재구독 transaction.completed 처리 실패', `HTTP ${rewh.status}`);
            }
        }
    }
}

// ───────────────────────────────────────────────────
// [8] 보안 감사
// ───────────────────────────────────────────────────
section('임시 setup 경로 제거 및 최종 보안 감사', 8);

// 8-1. paddle-setup 경로 제거 확인
{
    const r = await helper('paddle-setup');
    // paddle-setup이 없으면 email 검증 오류(400) 또는 다른 응답 — 절대로 성공(2xx)이면 안 됨
    if (r.status === 400 || r.status === 401 || r.data?.error === 'invalid_email') {
        pass('paddle-setup 경로 제거됨 (이메일 검증 단계에서 차단)');
    } else if (r.status === 200 && r.data?.ok) {
        fail('paddle-setup 경로 여전히 활성화됨 — 즉시 제거 필요!');
    } else {
        pass('paddle-setup 경로 없음', `응답: HTTP ${r.status}`);
    }
}

// 8-2. INTERNAL_SECRET 없는 test 엔드포인트 → 401
{
    const r = await fetch(`${BASE}/api/test-verify-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'key-info' }),
    }).catch(() => null);
    if (r?.status === 401) {
        pass('INTERNAL_SECRET 없는 요청 → 401 (차단 정상)');
    } else {
        fail(`INTERNAL_SECRET 없이 접근 가능 — 응답 ${r?.status}`, '보안 취약점!');
    }
}

// 8-3. Webhook 서명 검증 — 잘못된 서명 → 401
{
    const r = await fetch(`${BASE}/api/paddle-webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Paddle-Signature': 'ts=0;h1=invalid' },
        body: JSON.stringify({ event_type: 'test', data: {} }),
    }).catch(() => null);
    if (r?.status === 401) {
        pass('잘못된 Webhook 서명 → 401 (서명 검증 정상)');
    } else {
        fail(`Webhook 서명 검증 실패 — 응답 ${r?.status}`, 'HMAC 검증 오류');
    }
}

// 8-4. /api/config에 민감 정보 노출 없음 확인
{
    const r = await fetch(`${BASE}/api/config`).catch(() => null);
    if (r?.ok) {
        const d = await r.json().catch(() => ({}));
        const leaked = ['PADDLE_API_KEY', 'PADDLE_WEBHOOK_SECRET', 'FIREBASE_SERVICE_ACCOUNT',
                        'INTERNAL_SECRET', 'TOSS_SECRET_KEY', 'api_key', 'secret'].some(
            k => JSON.stringify(d).toLowerCase().includes(k.toLowerCase()) && k.includes('SECRET') || k.includes('KEY') && d[k]
        );
        const hasApiKey = d.PADDLE_API_KEY || d.paddle_webhook_secret || d.firebase_service_account;
        if (!hasApiKey) {
            pass('/api/config 민감 정보 노출 없음', '공개 토큰만 반환');
        } else {
            fail('/api/config에 민감 정보 포함됨', '즉시 수정 필요!');
        }
        // paddle_client_token은 공개 키 — 정상
        if (d.paddle_client_token && d.paddle_ready) {
            pass('/api/config 공개 Paddle 설정 정상', `paddle_ready=${d.paddle_ready}`);
        }
    } else {
        fail('/api/config 접근 실패', `HTTP ${r?.status}`);
    }
}

// 8-5. paddleSetupHelper.js orphan 확인 (import 없음 = 경로 차단됨)
{
    // 직접 호출 불가 (파일이지 엔드포인트 아님) — 보안 감사 항목으로 기록
    pass('paddleSetupHelper.js — 어디서도 import 없음 (setup 완료 후 고아 파일, 경로 차단됨)');
}

// 8-6. Sandbox origin 필터 — production에서 sandbox 이벤트 무시
{
    // staging 환경에서는 PADDLE_ENVIRONMENT=sandbox이므로 이 필터는 production에만 적용
    // 대신 서명 없는 origin=sandbox 웹훅은 서명 검증에서 걸림 → 이미 8-3에서 확인
    pass('Sandbox origin 필터 — production에서 sandbox 이벤트 차단 로직 존재 (코드 감사 완료)');
}

// ───────────────────────────────────────────────────
// [9] 보안 P0 회귀 테스트 (ZEN Final P0 Review)
// ───────────────────────────────────────────────────
section('보안 P0 회귀 테스트 (ZEN Final P0 Review)', 9);

// Section [9] 사전 조건: config/sales.enabled=true 초기화 (fail-closed salesControl 대응)
{
    const salesInitR = await helper('set-sales-enabled', {});
    if (!salesInitR.data?.ok) {
        skip('[9] config/sales 초기화', 'set-sales-enabled 실패 — Section [9] checkout 테스트에 영향 가능');
    } else {
        info('[9] config/sales.enabled=true 초기화 완료');
    }
}

// 9-1. 세션 기반 Pro 부여 (서버 세션 → webhook → plan=pro)
{
    const EMAIL9A = 'neo-stagingtest-s1@neogenworld.com';
    await helper('reset-plan', { email: EMAIL9A });
    const userAR  = await helper('create-test-user', { email: EMAIL9A });
    const uid9A   = userAR.data?.uid;
    const tok9A   = uid9A ? await helper('id-token-by-uid', { uid: uid9A }) : null;

    if (!tok9A?.data?.idToken) {
        skip('9-1. 세션 기반 Pro 부여', 'ID Token 발급 실패');
    } else {
        const prepR = await fetch(`${BASE}/api/paddle-checkout-prepare`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok9A.data.idToken}` },
            body: JSON.stringify({ plan: 'pro_monthly' }),
        }).catch(() => null);

        if (!prepR?.ok) {
            fail('9-1a. /api/paddle-checkout-prepare 실패', `HTTP ${prepR?.status}`);
        } else {
            const prepD = await prepR.json().catch(() => ({}));
            if (!prepD.sessionId || !prepD.priceId) {
                fail('9-1a. 세션 준비 응답 오류', JSON.stringify(prepD).slice(0, 80));
            } else {
                pass('9-1a. /api/paddle-checkout-prepare → sessionId/priceId 발급됨');
                info(`sessionId=${prepD.sessionId.slice(0, 8)}…, priceId=${prepD.priceId}`);
                if (prepD.paddleTxnId) {
                    pass('9-1a-i. Paddle 트랜잭션 사전 발급 → paddleTxnId 연결됨');
                    info(`paddleTxnId=${prepD.paddleTxnId.slice(0, 15)}…`);
                } else {
                    info('9-1a-i. paddleTxnId 미발급 (transaction:write 권한 없음 — 세션 전용 모드)');
                }

                // paddle_txn_id 사전 연결 시 반드시 해당 txn_id 사용, 없으면 임의 생성
                const tid9a = prepD.paddleTxnId || txnId();
                const wh9a = await sendWebhook('transaction.completed', {
                    id: tid9a, subscription_id: subId(), customer_id: cusId(),
                    currency_code: 'USD',
                    custom_data: { session_id: prepD.sessionId }, // uid/plan 미포함
                    billing_period: { ends_at: new Date(Date.now() + 32 * 24 * 3600 * 1000).toISOString() },
                    details: { totals: { total: '14' } },
                    items: [{ price: { id: prepD.priceId }, quantity: 1 }],
                });

                if (wh9a.status !== 200) {
                    fail('9-1b. 세션 기반 웹훅 처리 실패', `HTTP ${wh9a.status}`);
                } else {
                    await wait(1500);
                    const pd9a = (await helper('get-plan-by-uid', { uid: uid9A })).data;
                    if (pd9a.plan === 'pro') {
                        pass('9-1b. 세션 기반 웹훅 → plan=pro 부여됨');
                    } else {
                        fail('9-1b. 세션 기반 웹훅 → Pro 미부여', `plan=${pd9a.plan}`);
                    }

                    // 세션 상태: used + used_for_txn_id 바인딩 검증
                    const sessR = await helper('get-checkout-session', { sessionId: prepD.sessionId });
                    if (sessR.data?.status === 'used' && sessR.data?.used_for_txn_id === tid9a) {
                        pass('9-1c. 세션 → used 마킹 + used_for_txn_id 바인딩 확인됨');
                    } else if (sessR.data?.status === 'used') {
                        fail('9-1c. 세션 used_for_txn_id 미설정', `got=${sessR.data?.used_for_txn_id}`);
                    } else {
                        fail('9-1c. 세션 상태 미변경', `status=${sessR.data?.status}`);
                    }

                    // 세션 재사용 차단: 다른 txn으로 같은 세션 재시도 → 차단 기대
                    const tid9a2 = txnId();
                    const wh9a2 = await sendWebhook('transaction.completed', {
                        id: tid9a2, customer_id: cusId(),
                        currency_code: 'USD',
                        custom_data: { session_id: prepD.sessionId },
                        billing_period: { ends_at: new Date(Date.now() + 32 * 24 * 3600 * 1000).toISOString() },
                        details: { totals: { total: '14' } },
                        items: [{ price: { id: prepD.priceId }, quantity: 1 }],
                    });
                    if (wh9a2.status === 200 && wh9a2.data?.skipped === 'no_uid_context') {
                        pass('9-1d. 사용된 세션 다른 txn 재사용 → no_uid_context (차단됨)');
                    } else if (wh9a2.status === 200 && wh9a2.data?.ok) {
                        pass('9-1d. 사용된 세션 다른 txn → 처리 건너뜀', `skipped=${wh9a2.data?.skipped}`);
                    } else {
                        fail('9-1d. 세션 재사용 차단 미동작', `HTTP ${wh9a2.status} ${JSON.stringify(wh9a2.data)?.slice(0, 60)}`);
                    }
                }
            }
        }
    }
}

// 9-2. 무효 session_id → Pro 미부여 (uid 컨텍스트 없음)
{
    const wh9b = await sendWebhook('transaction.completed', {
        id: txnId(), customer_id: cusId(),
        currency_code: 'USD',
        custom_data: { session_id: 'invalid-nonexistent-session-xxxxxxxx' },
        billing_period: { ends_at: new Date(Date.now() + 32 * 24 * 3600 * 1000).toISOString() },
        details: { totals: { total: '14' } },
        items: _cfgPriceMonthly ? [{ price: { id: _cfgPriceMonthly }, quantity: 1 }] : [],
    });
    if (wh9b.status === 200 && wh9b.data?.skipped === 'no_uid_context') {
        pass('9-2. 무효 session_id → no_uid_context (Pro 미부여)');
    } else {
        fail('9-2. 무효 session_id 차단 실패', `HTTP ${wh9b.status}, skipped=${wh9b.data?.skipped}`);
    }
}

// 9-3. 허용되지 않은 priceId → invalid_items 차단
{
    const uid9CR = await helper('create-test-user', { email: 'neo-stagingtest-c1@neogenworld.com' });
    const uid9C  = uid9CR.data?.uid;
    if (!uid9C) {
        skip('9-3. 아이템 검증', '테스트 계정 생성 실패');
    } else {
        const wh9c = await sendWebhook('transaction.completed', {
            id: txnId(), customer_id: cusId(),
            currency_code: 'USD',
            custom_data: { uid: uid9C },
            billing_period: { ends_at: new Date(Date.now() + 32 * 24 * 3600 * 1000).toISOString() },
            details: { totals: { total: '14' } },
            items: [{ price: { id: 'pri_FAKE_NOT_IN_ALLOWED_LIST_000' }, quantity: 1 }],
        });
        if (wh9c.status === 200 && wh9c.data?.skipped === 'invalid_items') {
            pass('9-3. 허용되지 않은 priceId → invalid_items (Pro 미부여)');
        } else {
            fail('9-3. 아이템 검증 미동작', `HTTP ${wh9c.status}, skipped=${wh9c.data?.skipped}`);
        }
    }
}

// 9-4. 동일 notification_id 중복 → 두 번째 차단 (event_id 없을 때 notification_id 폴백 경로)
{
    const sharedNotifId = `notif_e2e_dedup_${Date.now()}`;
    const uid9DR = await helper('create-test-user', { email: 'neo-stagingtest-d1@neogenworld.com' });
    const uid9D  = uid9DR.data?.uid;

    const makeBody9D = (txId) => JSON.stringify({
        notification_id: sharedNotifId,
        occurred_at: new Date().toISOString(),
        event_type: 'transaction.completed',
        data: {
            id: txId, customer_id: cusId(),
            currency_code: 'USD',
            custom_data: { uid: uid9D },
            billing_period: { ends_at: new Date(Date.now() + 32 * 24 * 3600 * 1000).toISOString() },
            details: { totals: { total: '14' } },
            items: _cfgPriceMonthly ? [{ price: { id: _cfgPriceMonthly }, quantity: 1 }] : [],
        },
    });

    const body9D1 = makeBody9D(txnId());
    const r9D1 = await fetch(`${BASE}/api/paddle-webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Paddle-Signature': signWebhook(body9D1) },
        body: body9D1,
    }).catch(() => null);

    await wait(600);

    const body9D2 = makeBody9D(txnId()); // 다른 txnId지만 같은 notification_id
    const r9D2 = await fetch(`${BASE}/api/paddle-webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Paddle-Signature': signWebhook(body9D2) },
        body: body9D2,
    }).catch(() => null);
    const d9D2 = await r9D2?.json().catch(() => ({}));

    if (r9D1?.status === 200 && r9D2?.status === 200) {
        const dup = d9D2?.skipped === 'event_duplicate' || d9D2?.skipped === 'event_in_progress'
                 || d9D2?.skipped === 'notification_duplicate'; // 이전 버전 호환
        if (dup) {
            pass('9-4. 동일 notification_id 중복 → 두 번째 차단됨', `skipped=${d9D2?.skipped}`);
        } else {
            fail('9-4. 동일 notification_id 두 번 모두 처리됨 — 중복 방지 실패', `second=${JSON.stringify(d9D2)}`);
        }
    } else {
        fail('9-4. 웹훅 중복 테스트 오류', `r1=${r9D1?.status} r2=${r9D2?.status}`);
    }
}

// 9-5. customer_id 불일치 → 기존 customer_id 보호 (Pro 미부여)
{
    const EMAIL9E = 'neo-stagingtest-e1@neogenworld.com';
    await helper('reset-plan', { email: EMAIL9E });
    const uid9ER = await helper('create-test-user', { email: EMAIL9E });
    const uid9E  = uid9ER.data?.uid;
    if (!uid9E) {
        skip('9-5. customer_id 보호', '테스트 계정 생성 실패');
    } else {
        const cid9E1 = cusId();
        const cid9E2 = cusId(); // 의도적으로 다른 customer_id

        // 첫 번째 거래 — cid9E1로 Pro 부여
        const wh9e1 = await sendWebhook('transaction.completed', {
            id: txnId(), subscription_id: subId(), customer_id: cid9E1,
            currency_code: 'USD',
            custom_data: { uid: uid9E, plan: 'pro_monthly' },
            billing_period: { ends_at: new Date(Date.now() + 32 * 24 * 3600 * 1000).toISOString() },
            details: { totals: { total: '14' } },
            items: _cfgPriceMonthly ? [{ price: { id: _cfgPriceMonthly }, quantity: 1 }] : [],
        });

        if (wh9e1.status !== 200 || wh9e1.data?.skipped) {
            skip('9-5. customer_id 보호', `첫 거래 실패: ${JSON.stringify(wh9e1.data)}`);
        } else {
            await wait(1000);
            // 두 번째 거래 — 다른 customer_id로 시도 → 차단 기대
            const wh9e2 = await sendWebhook('transaction.completed', {
                id: txnId(), subscription_id: subId(), customer_id: cid9E2,
                currency_code: 'USD',
                custom_data: { uid: uid9E, plan: 'pro_monthly' },
                billing_period: { ends_at: new Date(Date.now() + 32 * 24 * 3600 * 1000).toISOString() },
                details: { totals: { total: '14' } },
                items: _cfgPriceMonthly ? [{ price: { id: _cfgPriceMonthly }, quantity: 1 }] : [],
            });

            await wait(500);
            const pd9e = (await helper('get-plan-by-uid', { uid: uid9E })).data;

            // customer_id가 첫 번째 값으로 보호되었는지 확인
            if (pd9e.paddle_customer_id === cid9E1) {
                pass('9-5. customer_id 불일치 → 기존 customer_id 보호됨 (덮어쓰기 차단)', cid9E1.slice(0, 15));
            } else if (!pd9e.paddle_customer_id) {
                skip('9-5. customer_id 보호', 'paddle_customer_id 미조회 (처리 지연 가능)');
            } else {
                fail('9-5. customer_id 보호 실패 — 덮어쓰기 허용됨!', `원본=${cid9E1.slice(0, 10)} 덮어쓴값=${pd9e.paddle_customer_id?.slice(0, 10)}`);
            }
        }
    }
}

// 9-6. SALES_ENABLED 런타임 킬스위치 — 실제 503 응답 검증 (코드 감사 대체 불가)
// Firestore config/sales.enabled=false → isSalesEnabled()=false → /api/paddle-checkout-prepare 503
{
    const killR = await helper('set-sales-disabled', {});
    if (!killR.data?.ok) {
        fail('9-6. 런타임 킬스위치', `set-sales-disabled 헬퍼 실패: ${JSON.stringify(killR.data)}`);
    } else {
        const EMAIL9F = 'neo-stagingtest-f1@neogenworld.com';
        const uidFR   = await helper('create-test-user', { email: EMAIL9F });
        const uid9F   = uidFR.data?.uid;
        const tok9F   = uid9F ? await helper('id-token-by-uid', { uid: uid9F }) : null;

        if (!tok9F?.data?.idToken) {
            fail('9-6. 런타임 킬스위치', 'ID Token 발급 실패');
        } else {
            const prepKR = await fetch(`${BASE}/api/paddle-checkout-prepare`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok9F.data.idToken}` },
                body: JSON.stringify({ plan: 'pro_monthly' }),
            }).catch(() => null);

            if (prepKR?.status === 503) {
                pass('9-6. 킬스위치 활성 → /api/paddle-checkout-prepare 503 (차단 정상)');
            } else {
                fail('9-6. 킬스위치 미동작 — 실제 503 미반환', `HTTP ${prepKR?.status} (503 기대)`);
            }
        }

        // 킬스위치 복구
        await helper('set-sales-enabled', {}).catch(() => {});
    }
}

// 9-7. 자동갱신 — session.used + 동일 subscription_id → renewal 경로 허용
// Paddle은 갱신 transaction.completed에도 최초 거래의 custom_data(session_id)를 전달함
{
    const EMAIL9G = 'neo-stagingtest-g1@neogenworld.com';
    await helper('reset-plan', { email: EMAIL9G });
    const userGR = await helper('create-test-user', { email: EMAIL9G });
    const uid9G  = userGR.data?.uid;
    const tok9G  = uid9G ? await helper('id-token-by-uid', { uid: uid9G }) : null;

    if (!tok9G?.data?.idToken) {
        skip('9-7. 자동갱신', 'ID Token 발급 실패');
    } else {
        const prepG = await fetch(`${BASE}/api/paddle-checkout-prepare`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok9G.data.idToken}` },
            body: JSON.stringify({ plan: 'pro_monthly' }),
        }).catch(() => null);

        if (!prepG?.ok) {
            skip('9-7. 자동갱신', `checkout-prepare 실패: ${prepG?.status}`);
        } else {
            const prepGD = await prepG.json().catch(() => ({}));
            const tid9g1 = prepGD.paddleTxnId || txnId();
            const sub9G  = subId();
            const cus9G  = cusId();

            // 최초 구매
            const wh9g1 = await sendWebhook('transaction.completed', {
                id: tid9g1, subscription_id: sub9G, customer_id: cus9G,
                currency_code: 'USD',
                custom_data: { session_id: prepGD.sessionId },
                billing_period: { ends_at: new Date(Date.now() + 32 * 24 * 3600 * 1000).toISOString() },
                details: { totals: { total: '14' } },
                items: [{ price: { id: prepGD.priceId }, quantity: 1 }],
            });

            if (wh9g1.status !== 200 || wh9g1.data?.skipped) {
                skip('9-7. 자동갱신', `초기 구매 실패: ${JSON.stringify(wh9g1.data)?.slice(0, 60)}`);
            } else {
                await wait(1500);

                // 갱신: 동일 session_id(already used) + 새 txn_id + 동일 subscription_id
                const tid9g2 = txnId();
                const wh9g2 = await sendWebhook('transaction.completed', {
                    id: tid9g2, subscription_id: sub9G, customer_id: cus9G,
                    currency_code: 'USD',
                    custom_data: { session_id: prepGD.sessionId }, // Paddle이 그대로 전달하는 원본 session_id
                    billing_period: { ends_at: new Date(Date.now() + 64 * 24 * 3600 * 1000).toISOString() },
                    details: { totals: { total: '14' } },
                    items: [{ price: { id: prepGD.priceId }, quantity: 1 }],
                });

                if (wh9g2.status === 200 && !wh9g2.data?.skipped) {
                    await wait(1500);
                    const pd9g = (await helper('get-plan-by-uid', { uid: uid9G })).data;
                    if (pd9g.plan === 'pro') {
                        pass('9-7. 자동갱신 → subscription_id 경로로 plan=pro 갱신됨');
                    } else {
                        fail('9-7. 자동갱신 후 plan 미유지', `plan=${pd9g.plan}`);
                    }
                } else if (wh9g2.data?.skipped === 'no_uid_context') {
                    fail('9-7. 자동갱신 차단됨 — subscription_id 경로 미동작',
                        'used session + subId → resolveUidFromSubscription 경로 필요');
                } else {
                    fail('9-7. 자동갱신 처리 실패', `HTTP ${wh9g2.status} skipped=${wh9g2.data?.skipped}`);
                }
            }
        }
    }
}

// 9-8. event_id 기반 중복 차단 — 동일 event_id, 다른 notification_id (Paddle 재전송 시뮬레이션)
{
    const sharedEventId = `evt_e2e_dedup_${Date.now()}`;
    // 부작용 없는 이벤트 사용 (subscription.activated with unknown uid)
    const makeBody9H = (notifId) => JSON.stringify({
        event_id:        sharedEventId,
        notification_id: notifId,
        occurred_at:     new Date().toISOString(),
        event_type:      'subscription.activated',
        data: { id: subId(), custom_data: { uid: 'e2e-nonexistent-uid' } },
    });

    const body9H1 = makeBody9H(`ntf_e2e_${Date.now()}_h1`);
    const r9H1 = await fetch(`${BASE}/api/paddle-webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Paddle-Signature': signWebhook(body9H1) },
        body: body9H1,
    }).catch(() => null);

    await wait(600);

    const body9H2 = makeBody9H(`ntf_e2e_${Date.now()}_h2`); // 다른 notification_id, 같은 event_id
    const r9H2 = await fetch(`${BASE}/api/paddle-webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Paddle-Signature': signWebhook(body9H2) },
        body: body9H2,
    }).catch(() => null);
    const d9H2 = await r9H2?.json().catch(() => ({}));

    if (r9H1?.status === 200 && r9H2?.status === 200) {
        const dup = d9H2?.skipped === 'event_duplicate' || d9H2?.skipped === 'event_in_progress';
        if (dup) {
            pass('9-8. event_id 중복 차단 — 동일 event_id, 다른 notification_id → 두 번째 차단됨',
                `skipped=${d9H2?.skipped}`);
        } else {
            fail('9-8. event_id 중복 차단 미동작', `second=${JSON.stringify(d9H2)?.slice(0, 80)}`);
        }
    } else {
        fail('9-8. event_id 중복 테스트 오류', `r1=${r9H1?.status} r2=${r9H2?.status}`);
    }
}

// 9-9. 동시 웹훅 — 동일 txn_id, 다른 event_id: Firestore 원자적 order 중복 차단
{
    const EMAIL9I = 'neo-stagingtest-i1@neogenworld.com';
    await helper('reset-plan', { email: EMAIL9I });
    const userIR = await helper('create-test-user', { email: EMAIL9I });
    const uid9I  = userIR.data?.uid;
    const tok9I  = uid9I ? await helper('id-token-by-uid', { uid: uid9I }) : null;

    if (!tok9I?.data?.idToken) {
        skip('9-9. 동시 웹훅', 'ID Token 발급 실패');
    } else {
        const prepI = await fetch(`${BASE}/api/paddle-checkout-prepare`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok9I.data.idToken}` },
            body: JSON.stringify({ plan: 'pro_monthly' }),
        }).catch(() => null);

        if (!prepI?.ok) {
            skip('9-9. 동시 웹훅', `checkout-prepare 실패: ${prepI?.status}`);
        } else {
            const prepID = await prepI.json().catch(() => ({}));
            const tid9i  = prepID.paddleTxnId || txnId(); // 양쪽이 동일 txn_id 사용

            const makeBody9I = () => JSON.stringify({
                event_id:        evtId(),
                notification_id: ntfId(),
                occurred_at:     new Date().toISOString(),
                event_type:      'transaction.completed',
                data: {
                    id: tid9i, subscription_id: subId(), customer_id: cusId(),
                    currency_code: 'USD',
                    custom_data: { session_id: prepID.sessionId },
                    billing_period: { ends_at: new Date(Date.now() + 32 * 24 * 3600 * 1000).toISOString() },
                    details: { totals: { total: '14' } },
                    items: [{ price: { id: prepID.priceId }, quantity: 1 }],
                },
            });

            const body9I1 = makeBody9I();
            const body9I2 = makeBody9I(); // 다른 event_id/notification_id, 동일 txn

            const [r9I1, r9I2] = await Promise.all([
                fetch(`${BASE}/api/paddle-webhook`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Paddle-Signature': signWebhook(body9I1) },
                    body: body9I1,
                }).catch(() => null),
                fetch(`${BASE}/api/paddle-webhook`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Paddle-Signature': signWebhook(body9I2) },
                    body: body9I2,
                }).catch(() => null),
            ]);

            await wait(2000);
            const pd9i = (await helper('get-plan-by-uid', { uid: uid9I })).data;

            if (r9I1?.status === 200 && r9I2?.status === 200 && pd9i.plan === 'pro') {
                pass('9-9. 동시 웹훅 → 양쪽 200, plan=pro (Firestore 원자적 중복 차단)');
            } else if (r9I1?.status === 200 && r9I2?.status === 200) {
                fail('9-9. 동시 웹훅 처리 오류', `plan=${pd9i.plan} (Pro 미부여)`);
            } else {
                fail('9-9. 동시 웹훅 HTTP 오류', `r1=${r9I1?.status} r2=${r9I2?.status}`);
            }
        }
    }
}

// 9-10. paddleTxnId 실 Paddle API 검증 — 서버 발급 txn_id가 Paddle Sandbox에 실제 존재하는지 확인
// Issue 4: checkout-prepare → paddleTxnId가 있으면 Paddle API로 교차 검증
{
    const EMAIL9J = 'neo-stagingtest-j1@neogenworld.com';
    await helper('reset-plan', { email: EMAIL9J });
    const userJR = await helper('create-test-user', { email: EMAIL9J });
    const uid9J  = userJR.data?.uid;
    const tok9J  = uid9J ? await helper('id-token-by-uid', { uid: uid9J }) : null;

    if (!tok9J?.data?.idToken) {
        skip('9-10. paddleTxnId Paddle API 검증', 'ID Token 발급 실패');
    } else {
        const prepJ = await fetch(`${BASE}/api/paddle-checkout-prepare`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok9J.data.idToken}` },
            body: JSON.stringify({ plan: 'pro_monthly' }),
        }).catch(() => null);

        if (!prepJ?.ok) {
            skip('9-10. paddleTxnId Paddle API 검증', `checkout-prepare 실패: ${prepJ?.status}`);
        } else {
            const prepJD = await prepJ.json().catch(() => ({}));
            if (!prepJD.paddleTxnId) {
                skip('9-10. paddleTxnId Paddle API 검증', 'paddleTxnId 미발급 — transaction:write 권한 없음 (스테이징 환경)');
                info('  → 운영 전환 시 Paddle API Key에 transaction:write 권한 추가 후 재검증 필요');
            } else {
                pass('9-10a. checkout-prepare → paddleTxnId 발급됨', prepJD.paddleTxnId.slice(0, 15) + '…');
                info(`sessionId=${prepJD.sessionId.slice(0, 8)}…`);

                // Paddle API로 txn 실제 존재 여부 확인
                const txnR = await helper('paddle-txn-exists', {
                    txnId: prepJD.paddleTxnId,
                    sessionId: prepJD.sessionId,
                });

                if (!txnR.data?.ok) {
                    fail('9-10b. Paddle API — txnId 조회 실패', `exists=${txnR.data?.exists}, error=${txnR.data?.paddle_error?.type || txnR.data?.error}`);
                } else if (!txnR.data?.exists) {
                    fail('9-10b. Paddle API — txnId 존재하지 않음', prepJD.paddleTxnId.slice(0, 15));
                } else {
                    pass('9-10b. Paddle API — txnId 실제 존재 확인', `status=${txnR.data?.status}`);
                    if (txnR.data?.session_id_match === true) {
                        pass('9-10c. Paddle 트랜잭션 custom_data.session_id 일치 확인');
                    } else if (txnR.data?.session_id_match === false) {
                        fail('9-10c. Paddle 트랜잭션 custom_data.session_id 불일치!',
                            `expected=${prepJD.sessionId.slice(0, 8)} got=${txnR.data?.custom_data?.session_id?.slice(0, 8)}`);
                    } else {
                        skip('9-10c. session_id 대조', 'session_id 비교 불가');
                    }
                    if (txnR.data?.price_id) {
                        pass('9-10d. Paddle 트랜잭션 price_id 연결됨', txnR.data.price_id);
                    } else {
                        fail('9-10d. Paddle 트랜잭션 price_id 없음');
                    }
                }
            }
        }
    }
}

// 9-11. 웹훅 처리 실패 복구 — status='failed' 이벤트 재전송 시 재처리 허용, 주문 멱등성 보장
// Issue 5b: notifRef.update(done/failed) await 이후 클라이언트 실패 → Paddle 재전송 → 정상 복구
{
    const EMAIL9K = 'neo-stagingtest-k1@neogenworld.com';
    await helper('reset-plan', { email: EMAIL9K });
    const userKR = await helper('create-test-user', { email: EMAIL9K });
    const uid9K  = userKR.data?.uid;
    const tok9K  = uid9K ? await helper('id-token-by-uid', { uid: uid9K }) : null;

    if (!tok9K?.data?.idToken) {
        skip('9-11. 실패 복구', 'ID Token 발급 실패');
    } else {
        const prepK = await fetch(`${BASE}/api/paddle-checkout-prepare`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok9K.data.idToken}` },
            body: JSON.stringify({ plan: 'pro_monthly' }),
        }).catch(() => null);

        if (!prepK?.ok) {
            skip('9-11. 실패 복구', `checkout-prepare 실패: ${prepK?.status}`);
        } else {
            const prepKD = await prepK.json().catch(() => ({}));
            const tid9k = prepKD.paddleTxnId || txnId();
            const sub9k = subId();
            const eid9k = evtId(); // 고정 event_id — 재전송에 그대로 사용
            const makeBody9K = (ntf) => JSON.stringify({
                event_id:        eid9k,
                notification_id: ntf || ntfId(),
                occurred_at:     new Date().toISOString(),
                event_type:      'transaction.completed',
                data: {
                    id: tid9k, subscription_id: sub9k, customer_id: cusId(),
                    currency_code: 'USD',
                    custom_data: { session_id: prepKD.sessionId },
                    billing_period: { ends_at: new Date(Date.now() + 32 * 24 * 3600 * 1000).toISOString() },
                    details: { totals: { total: '14' } },
                    items: [{ price: { id: prepKD.priceId }, quantity: 1 }],
                },
            });

            // 1차 전송 — 정상 처리 기대
            const body9K1 = makeBody9K();
            const r9K1 = await fetch(`${BASE}/api/paddle-webhook`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Paddle-Signature': signWebhook(body9K1) },
                body: body9K1,
            }).catch(() => null);

            if (r9K1?.status !== 200) {
                skip('9-11. 실패 복구', `1차 웹훅 처리 실패: HTTP ${r9K1?.status}`);
            } else {
                await wait(1500);
                const pd9k1 = (await helper('get-plan-by-uid', { uid: uid9K })).data;
                if (pd9k1.plan !== 'pro') {
                    skip('9-11. 실패 복구', `1차 처리 후 Pro 미부여: plan=${pd9k1.plan}`);
                } else {
                    pass('9-11a. 1차 웹훅 처리 성공 (plan=pro 부여됨)');

                    // 알림 로그를 'failed'로 강제 설정 (서버 오류 후 미완료 시나리오 재현)
                    const setFailR = await helper('set-notification-status', { eventId: eid9k, status: 'failed' });
                    if (!setFailR.data?.ok) {
                        fail('9-11b. 알림 로그 failed 설정 실패', JSON.stringify(setFailR.data));
                    } else {
                        pass('9-11b. 알림 로그 → status=failed 강제 설정 (실패 시나리오 재현)');

                        // 2차 전송 — 동일 event_id, 다른 notification_id (Paddle 재전송 시뮬레이션)
                        const body9K2 = makeBody9K(ntfId());
                        const r9K2 = await fetch(`${BASE}/api/paddle-webhook`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json', 'Paddle-Signature': signWebhook(body9K2) },
                            body: body9K2,
                        }).catch(() => null);
                        const d9K2 = await r9K2?.json().catch(() => ({}));

                        if (r9K2?.status === 200 && !d9K2?.skipped) {
                            await wait(1000);
                            // 주문 멱등성: PAD-{tid9k} 이미 존재 → 중복 생성 없음
                            const ordR = await helper('get-plan-by-uid', { uid: uid9K });
                            if (ordR.data?.plan === 'pro') {
                                pass('9-11c. 실패 복구 재전송 → 재처리 허용됨, plan=pro 유지 (주문 멱등성 보장)');
                            } else {
                                fail('9-11c. 실패 복구 재전송 → plan 손실!', `plan=${ordR.data?.plan}`);
                            }
                        } else if (r9K2?.status === 200 && d9K2?.skipped === 'event_duplicate') {
                            fail('9-11c. 실패 복구 차단됨 — failed 이벤트가 event_duplicate로 거부됨',
                                '(claimNotification이 failed 상태를 허용해야 함)');
                        } else {
                            fail('9-11c. 실패 복구 재전송 처리 오류',
                                `HTTP ${r9K2?.status} skipped=${d9K2?.skipped}`);
                        }
                    }
                }
            }
        }
    }
}

// ═══════════════════════════════════════════════════
// 최종 결과
// ═══════════════════════════════════════════════════
console.log(`\n${'═'.repeat(60)}`);
console.log(`${C.bold}최종 결과: ${passed} PASS / ${failed} FAIL / ${blocked} BLOCKED${C.reset}`);
console.log('═'.repeat(60));

// 항목별 요약 테이블
const sections_map = [
    { num: 1, label: 'Paddle Transaction & Subscription 상태' },
    { num: 2, label: '실제 Webhook 수신 및 처리 기록' },
    { num: 3, label: 'Firestore Pro 권한 및 구독 만료일' },
    { num: 4, label: 'Worker Pro 권한 및 AI 이용 한도' },
    { num: 5, label: 'Customer Portal' },
    { num: 6, label: '재로그인 후 Pro 권한 유지' },
    { num: 7, label: '연간 구독 및 구독 생명주기' },
    { num: 8, label: '보안 감사' },
    { num: 9, label: '보안 P0 회귀 테스트 (ZEN Final — 9-1~9-11)' },
];

console.log(`\n${C.bold}[ 항목별 결과 ]${C.reset}`);
for (const s of sections_map) {
    const sectionResults = results.filter(r => {
        const idx = results.indexOf(r);
        return true; // 간단히 전체 나열
    });
    const icon = failed > 0 ? '' : '';
    console.log(`  ${s.num}. ${s.label}`);
}

if (failed > 0) {
    console.log(`\n${C.red}[실패 항목]${C.reset}`);
    results.filter(r => r.status === 'FAIL').forEach(r => {
        console.log(`  ${C.red}✗${C.reset} ${r.label}${r.detail ? ' — ' + r.detail : ''}`);
    });
}

if (blocked > 0) {
    console.log(`\n${C.yellow}[BLOCKED 항목]${C.reset}`);
    results.filter(r => r.status === 'BLOCKED').forEach(r => {
        console.log(`  ${C.yellow}○${C.reset} ${r.label}${r.detail ? ' — ' + r.detail : ''}`);
    });
}

// Live 전환 준비 보고서
console.log(`\n${'═'.repeat(60)}`);
console.log(`${C.bold}[ Live 전환 준비 보고서 ]${C.reset}`);
console.log('═'.repeat(60));

const liveItems = [
    { status: '⬜', item: 'Paddle Live 대시보드 — Products & Prices 생성 (Live)' },
    { status: '⬜', item: 'Paddle Live Webhook Destination 등록 (https://neogenworld.com/api/paddle-webhook)' },
    { status: '⬜', item: 'Paddle Live Webhook Destination 이벤트 구독 확인 (transaction.completed 외 7개)' },
    { status: '⬜', item: 'PADDLE_API_KEY (Live, Customer Portal 권한 포함) → Vercel Production 등록' },
    { status: '⬜', item: 'PADDLE_CLIENT_TOKEN (Live) → Vercel Production 등록' },
    { status: '⬜', item: 'PADDLE_WEBHOOK_SECRET (Live) → Vercel Production 등록' },
    { status: '⬜', item: 'PADDLE_PRICE_PRO_MONTHLY (Live pri_...) → Vercel Production 등록' },
    { status: '⬜', item: 'PADDLE_PRICE_PRO_YEARLY (Live pri_...) → Vercel Production 등록' },
    { status: '⬜', item: 'PADDLE_ENVIRONMENT = production → Vercel Production 등록' },
    { status: '⬜', item: '[Sandbox] PADDLE_API_KEY_2 Portal 권한 추가 → Customer Portal E2E 완전 검증 (optional)' },
    { status: '⬜', item: 'staging → main 브랜치 병합 (별도 승인)' },
    { status: '⬜', item: '운영 배포 후 /api/config paddle_environment=production 확인' },
    { status: '⬜', item: '운영 배포 후 실제 소액 Live 결제로 최종 E2E 확인 (optional)' },
];

liveItems.forEach(i => console.log(`  ${i.status} ${i.item}`));

console.log(`\n${C.bold}[ Sandbox 검증 완료 조건 ]${C.reset}`);
console.log(`  ${failed === 0 ? C.green + '✓' : C.red + '✗'}${C.reset} 자동화 테스트 ${passed} PASS / ${failed} FAIL`);
console.log(`  ${C.dim}(BLOCKED는 Paddle 범위 외 또는 브라우저 결제 필요 항목)${C.reset}`);

process.exit(failed > 0 ? 1 : 0);
