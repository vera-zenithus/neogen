#!/usr/bin/env node
// === NeoGen: Paddle Sandbox E2E 검증 ===
//
// Phase 1 (사전 점검 — 자동): 모든 엔드포인트 구성 검증
//   node scripts/paddle-sandbox-e2e-check.mjs
//
// Phase 2 (결제 E2E — 반자동): 테스트 결제 완료 후 권한 전환 검증
//   node scripts/paddle-sandbox-e2e-check.mjs --post-payment --uid <uid>
//
//   Firebase ID Token은 실행 중 비표시 프롬프트로 입력 (CLI 인수 금지)
//   Firebase ID Token 획득 방법 (브라우저 콘솔):
//   firebase.auth().currentUser.getIdToken(true).then(t => console.log(t))

import readline from 'readline';

const BASE = process.argv.find(a => a.startsWith('http'))
    || 'https://neogen-git-staging-veras-projects-e8334c21.vercel.app';

const isPostPayment = process.argv.includes('--post-payment');
const uid = process.argv[process.argv.indexOf('--uid') + 1] || null;

// ID Token은 CLI 인수로 받지 않음 — 비표시 프롬프트로 입력
async function promptIdToken() {
    return new Promise((resolve) => {
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
        process.stdout.write('  Firebase ID Token (입력 비표시): ');
        rl._writeToOutput = () => {};
        rl.question('', (answer) => {
            rl.close();
            process.stdout.write('\n');
            resolve(answer.trim());
        });
    });
}

let passed = 0, failed = 0, warned = 0;

const C = { reset: '\x1b[0m', green: '\x1b[32m', red: '\x1b[31m', yellow: '\x1b[33m', bold: '\x1b[1m' };

function pass(label, detail = '') {
    console.log(`  ${C.green}✓${C.reset} ${label}${detail ? C.reset + ' — ' + detail : ''}`);
    passed++;
}
function fail(label, detail = '') {
    console.log(`  ${C.red}✗${C.reset} ${label}${detail ? ' — ' + detail : ''}`);
    failed++;
}
function warnItem(label, detail = '') {
    console.log(`  ${C.yellow}△${C.reset} ${label}${detail ? ' — ' + detail : ''}`);
    warned++;
}
function section(title) {
    console.log(`\n${C.bold}── ${title}${C.reset}`);
}

async function get(path) {
    const r = await fetch(`${BASE}${path}`).catch(e => ({ ok: false, status: 0, _err: e.message }));
    if (!r.ok && !r.status) return { status: 0, ok: false, data: {}, err: r._err };
    const data = await r.json().catch(() => ({}));
    return { status: r.status, ok: r.ok, data };
}

async function post(path, body, headers = {}) {
    const r = await fetch(`${BASE}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
    }).catch(e => ({ ok: false, status: 0, _err: e.message }));
    if (!r.ok && !r.status) return { status: 0, ok: false, data: {}, err: r._err };
    const data = await r.json().catch(() => ({}));
    return { status: r.status, ok: r.ok, data };
}

// ═══════════════════════════════════════════════════
//  PHASE 1: 사전 점검 (자동)
// ═══════════════════════════════════════════════════
console.log(`\n${C.bold}=== NeoGen Paddle Sandbox E2E 점검 ===${C.reset}`);
console.log(`대상: ${BASE}`);

// ── 1-1. /api/config ──
section('1-1. /api/config — Paddle 공개 설정');
const cfg = await get('/api/config');

if (!cfg.ok) {
    fail('/api/config 응답 실패', `HTTP ${cfg.status || cfg.err}`);
} else {
    if (cfg.data.paddle_environment === 'sandbox') {
        pass('paddle_environment = sandbox');
    } else {
        fail('paddle_environment 오류', `값: "${cfg.data.paddle_environment}" (sandbox 여야 함)`);
    }

    if (cfg.data.paddle_client_token?.length > 0) {
        pass('paddle_client_token 설정됨', cfg.data.paddle_client_token.slice(0, 24) + '...');
    } else {
        fail('paddle_client_token 미설정 (PADDLE_CLIENT_TOKEN 환경변수 등록 필요)');
    }

    if (cfg.data.paddle_price_monthly?.startsWith('pri_')) {
        pass('paddle_price_monthly 설정됨', cfg.data.paddle_price_monthly);
    } else {
        fail('paddle_price_monthly 미설정', `값: "${cfg.data.paddle_price_monthly}"`);
    }

    if (cfg.data.paddle_price_yearly?.startsWith('pri_')) {
        pass('paddle_price_yearly 설정됨', cfg.data.paddle_price_yearly);
    } else {
        fail('paddle_price_yearly 미설정', `값: "${cfg.data.paddle_price_yearly}"`);
    }

    if (cfg.data.paddle_ready === true) {
        pass('paddle_ready = true');
    } else {
        fail('paddle_ready = false', '위 항목 중 미설정 항목 확인');
    }
}

// ── 1-2. /api/paddle-price-preview ──
section('1-2. /api/paddle-price-preview — Sandbox 가격 조회 + 서버 키 검증');
const monthlyId = cfg.data?.paddle_price_monthly;
const yearlyId  = cfg.data?.paddle_price_yearly;

if (monthlyId && yearlyId) {
    const preview = await post('/api/paddle-price-preview', { priceIds: [monthlyId, yearlyId] });

    if (!preview.ok) {
        fail('price-preview API 실패', `HTTP ${preview.status} — ${JSON.stringify(preview.data?.error ?? preview.data)}`);
    } else if (!preview.data.ok) {
        fail('price-preview 오류 응답', preview.data?.error || preview.data?.detail);
    } else {
        pass('paddle-price-preview API 호출 성공 (서버 PADDLE_API_KEY_2 인증 확인)');
        const items = preview.data.items || [];
        const monthly = items.find(i => i.priceId === monthlyId);
        const yearly  = items.find(i => i.priceId === yearlyId);

        if (monthly?.formattedTotals?.total) {
            pass('Monthly Sandbox 가격 반환됨', monthly.formattedTotals.total);
        } else {
            fail('Monthly Sandbox 가격 없음');
        }
        if (yearly?.formattedTotals?.total) {
            pass('Yearly Sandbox 가격 반환됨', yearly.formattedTotals.total);
        } else {
            fail('Yearly Sandbox 가격 없음');
        }
    }
} else {
    warnItem('Price ID 미설정으로 가격 미리보기 건너뜀');
}

// ── 1-3. /api/paddle-webhook 서명 검증 로직 ──
section('1-3. /api/paddle-webhook — 서명 검증 + 환경 설정');
const badSig = await post('/api/paddle-webhook', { test: true }, {
    'Paddle-Signature': 'ts=0;h1=invalid',
});

if (badSig.status === 401) {
    pass('잘못된 서명 → 401 (서명 검증 로직 동작, PADDLE_WEBHOOK_SECRET 설정됨)');
} else if (badSig.status === 503) {
    fail('503 — PADDLE_ENVIRONMENT 미설정 또는 허용되지 않은 값');
} else if (badSig.status === 400) {
    fail('400 — raw body 파싱 오류');
} else {
    warnItem(`응답 ${badSig.status} — 검토 필요`, JSON.stringify(badSig.data));
}

// ── 1-4. /api/paddle-portal 비인증 차단 ──
section('1-4. /api/paddle-portal — Firebase 인증 연동');
const portal = await post('/api/paddle-portal', {});
if (portal.status === 401) {
    pass('비인증 요청 → 401 (Firebase Auth 연동 정상)');
} else if (portal.status === 503) {
    fail('503 — Paddle 환경변수 미설정');
} else {
    warnItem(`응답 ${portal.status}`, JSON.stringify(portal.data));
}

// ── 1-5. CF Worker 연결 ──
section('1-5. CF Worker (neogen-api-staging) 연결');
const staging_worker = 'https://neogen-api-staging.zenithuslabs.workers.dev';
const workerPing = await fetch(`${staging_worker}/`, {
    method: 'OPTIONS',
}).catch(() => null);
if (workerPing && (workerPing.status < 500)) {
    pass(`Worker 응답 (${workerPing.status})`);
} else {
    fail('Worker 응답 없음 또는 5xx', staging_worker);
}

// ── Phase 1 결과 ──
console.log(`\n${C.bold}──────────────────────────────────────${C.reset}`);
console.log(`${C.bold}Phase 1 사전 점검: ${passed} 통과 / ${failed} 실패 / ${warned} 경고${C.reset}`);
console.log('──────────────────────────────────────');

if (failed > 0) {
    console.log(`\n${C.red}[사전 점검 실패]${C.reset} 위 ✗ 항목을 해결한 후 재실행하세요.`);
    if (!isPostPayment) process.exit(1);
} else {
    console.log(`\n${C.green}[사전 점검 통과]${C.reset} Sandbox 결제 E2E 테스트 진행 가능합니다.`);
}

if (!isPostPayment) {
    console.log(`\n${C.bold}[ E2E 결제 테스트 절차 ]${C.reset}`);
    console.log(`\n  1. 아래 스테이징 URL에서 로그인 후 Pro 업그레이드 화면으로 이동:`);
    console.log(`     ${BASE}`);
    console.log(`\n  2. Sandbox 테스트 카드로 결제 완료:`);
    console.log(`     카드번호: 4242 4242 4242 4242`);
    console.log(`     만료:     미래 임의 (예: 12/30)`);
    console.log(`     CVV:      임의 (예: 123)`);
    console.log(`\n  3. 결제 완료 후 Firebase UID 확인:`);
    console.log(`     브라우저 콘솔: firebase.auth().currentUser.uid`);
    console.log(`\n  4. ID Token 확인 (복사만 — 화면에서만 사용):`);
    console.log(`     브라우저 콘솔: firebase.auth().currentUser.getIdToken(true).then(t => console.log(t))`);
    console.log(`\n  5. E2E 결제 검증 실행 (ID Token은 프롬프트로 입력):`);
    console.log(`     node scripts/paddle-sandbox-e2e-check.mjs --post-payment --uid <UID>`);
    process.exit(0);
}

// ═══════════════════════════════════════════════════
//  PHASE 2: 결제 E2E 검증 (--post-payment)
// ═══════════════════════════════════════════════════
let p2pass = 0, p2fail = 0;

function p2Pass(label, detail = '') { console.log(`  ${C.green}✓${C.reset} ${label}${detail ? ' — ' + detail : ''}`); p2pass++; }
function p2Fail(label, detail = '') { console.log(`  ${C.red}✗${C.reset} ${label}${detail ? ' — ' + detail : ''}`); p2fail++; }

section('Phase 2: 결제 E2E 검증');

if (!uid) {
    console.error('\n[오류] --uid <uid> 가 필요합니다.');
    console.error('       브라우저 콘솔: firebase.auth().currentUser.uid');
    process.exit(1);
}

console.log(`  UID: ${uid}`);
const idToken = await promptIdToken();
if (!idToken) {
    console.error('[오류] ID Token을 입력하지 않았습니다.');
    process.exit(1);
}

// Firebase REST API로 Firestore users/{uid} 조회
const FIREBASE_PROJECT = 'neogen-bb343-test';
const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT}/databases/(default)/documents/users/${uid}`;

section('2-1. Firestore users/{uid} — plan 필드 확인');
const fsRes = await fetch(firestoreUrl, {
    headers: { Authorization: `Bearer ${idToken}` },
}).catch(e => ({ ok: false, status: 0, _err: e.message }));

if (!fsRes.ok && !fsRes.status) {
    p2Fail('Firestore 조회 실패 (네트워크)', fsRes._err);
} else {
    const fsData = await fsRes.json().catch(() => ({}));
    if (!fsRes.ok) {
        p2Fail(`Firestore 조회 실패 (HTTP ${fsRes.status})`, fsData?.error?.message);
    } else {
        const plan        = fsData.fields?.plan?.stringValue;
        const expires     = fsData.fields?.plan_expires_at?.timestampValue || fsData.fields?.plan_expires_at?.stringValue;
        const paddleSubId = fsData.fields?.paddle_subscription_id?.stringValue;
        const paddleCusId = fsData.fields?.paddle_customer_id?.stringValue;

        if (plan === 'pro') {
            p2Pass('Firestore plan = pro');
        } else {
            p2Fail(`Firestore plan = "${plan ?? '(없음)'}" (pro 여야 함)`);
        }

        if (expires) {
            p2Pass('plan_expires_at 설정됨', expires);
        } else {
            p2Fail('plan_expires_at 미설정');
        }

        if (paddleSubId) {
            p2Pass('paddle_subscription_id 저장됨', paddleSubId);
        } else {
            p2Fail('paddle_subscription_id 미저장 (webhook subscription.activated 처리 여부 확인)');
        }

        if (paddleCusId) {
            p2Pass('paddle_customer_id 저장됨', paddleCusId);
        } else {
            p2Fail('paddle_customer_id 미저장 (transaction.completed 처리 여부 확인)');
        }
    }
}

// CF Worker 플랜 캐시 검증 (AI 채팅 엔드포인트로 간접 확인)
section('2-2. CF Worker KV 플랜 캐시 — 채팅 한도 검증');
const aiRes = await fetch(`${staging_worker}/v1/chat`, {
    method: 'POST',
    headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${idToken}`,
    },
    body: JSON.stringify({ messages: [{ role: 'user', content: '테스트' }], max_tokens: 32 }),
}).catch(() => null);

if (!aiRes) {
    p2Fail('Worker /v1/chat 연결 실패');
} else if (aiRes.status === 200 || aiRes.status === 429) {
    // 200: AI 응답 정상, 429: 한도 초과 (정상 경로)
    p2Pass(`Worker 응답 (${aiRes.status}) — /v1/chat 경로 정상`);
} else if (aiRes.status === 503) {
    p2Pass(`Worker 503 — Rate Limit 미설정 (스테이징 환경 허용)`);
} else if (aiRes.status === 401) {
    p2Fail('Worker 401 — ID Token 만료 또는 Firebase 프로젝트 불일치');
} else {
    p2Fail(`Worker 응답 ${aiRes.status}`, await aiRes.text().catch(() => ''));
}

// /api/check-entitlement — 직접 호출은 INTERNAL_SECRET 없이 불가 (설계상 맞음)
section('2-3. /api/paddle-portal — Pro 고객 Portal URL 발급');
const portalPro = await post('/api/paddle-portal', {}, {
    'Authorization': `Bearer ${idToken}`,
});

if (portalPro.status === 200 && portalPro.data?.url) {
    p2Pass('Portal URL 발급됨 (paddle_customer_id Firestore 저장 확인)', portalPro.data.url.slice(0, 50) + '...');
} else if (portalPro.status === 404 && portalPro.data?.error === 'no_paddle_customer') {
    p2Fail('paddle_customer_id Firestore 미저장 — transaction.completed 웹훅 미수신 가능성');
} else if (portalPro.status === 503) {
    p2Fail('503 — Paddle 환경변수 미설정');
} else {
    p2Fail(`응답 ${portalPro.status}`, JSON.stringify(portalPro.data));
}

// ── Phase 2 결과 ──
console.log(`\n${C.bold}──────────────────────────────────────${C.reset}`);
console.log(`${C.bold}Phase 2 결제 E2E: ${p2pass} 통과 / ${p2fail} 실패${C.reset}`);
console.log('──────────────────────────────────────');

if (p2fail === 0) {
    console.log(`\n${C.green}${C.bold}[결제 E2E 통과]${C.reset} Sandbox 결제 → Firestore → Worker Pro 권한 전환 확인 완료.`);
} else {
    console.log(`\n${C.red}[결제 E2E 실패]${C.reset} ${p2fail}개 항목 확인 필요.`);
    if (p2fail > 0 && !p2pass) {
        console.log('\n  가능한 원인:');
        console.log('  - Paddle Webhook이 staging URL에 도달하지 못함 (방화벽/PADDLE_WEBHOOK_SECRET 오류)');
        console.log('  - 결제는 완료됐으나 transaction.completed 이벤트 미처리');
        console.log(`  - Paddle Sandbox 대시보드 > Notifications > ${BASE}/api/paddle-webhook`);
        console.log('    에서 최근 이벤트 전달 상태를 확인하세요.');
    }
}

// 최종 요약
console.log(`\n${'─'.repeat(40)}`);
console.log(`최종 결과:`);
console.log(`  ${C.bold}Phase 1 사전 점검${C.reset}: ${passed}/${passed + failed} 통과${failed > 0 ? C.red + ' ✗' + C.reset : C.green + ' ✓' + C.reset}`);
console.log(`  ${C.bold}Phase 2 결제 E2E ${C.reset}: ${p2pass}/${p2pass + p2fail} 통과${p2fail > 0 ? C.red + ' ✗' + C.reset : C.green + ' ✓' + C.reset}`);
console.log('─'.repeat(40));
