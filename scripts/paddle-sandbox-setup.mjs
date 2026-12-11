#!/usr/bin/env node
// === NeoGen: Paddle Sandbox 자원 자동 구성 + Vercel 환경변수 등록 ===
// 실행: PADDLE_API_KEY_2=pdl_sdbx_apikey_... node scripts/paddle-sandbox-setup.mjs
//
// 수행 순서:
//   0. API Key 접두사 검증 (pdl_sdbx_apikey_)
//   1. GET /products + GET /prices — 403 해소 여부 확인
//   2. NeoGen Pro 상품 조회 / 없으면 생성
//   3. Monthly / Yearly 가격 조회 / 없으면 생성
//   4. Client-side Token 조회 / 없으면 생성
//   5. Webhook Destination 조회 / 없으면 생성
//   6. Default Checkout Return URL 설정
//   7. Vercel staging 환경변수 직접 등록 (비밀값 화면 미출력)
//   8. Vercel staging 재배포 트리거
//   9. 서버 환경에서 API Key 작동 확인 (paddle-price-preview 엔드포인트)

import { spawn } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import { setTimeout as sleep } from 'timers/promises';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR   = path.resolve(__dirname, '..');

const API_KEY     = process.env.PADDLE_API_KEY_2 || '';
const BASE        = 'https://sandbox-api.paddle.com';
const STAGING_URL = 'https://neogen-git-staging-veras-projects-e8334c21.vercel.app';
const WEBHOOK_URL = `${STAGING_URL}/api/paddle-webhook`;
const SUCCESS_URL = `${STAGING_URL}/app/payment-success.html?source=paddle`;

const MONTHLY_AMOUNT = '1400'; // USD cents
const YEARLY_AMOUNT  = '9900';

const SUBSCRIBED_EVENTS = [
    'transaction.completed', 'transaction.payment_failed',
    'subscription.created',  'subscription.activated',
    'subscription.updated',  'subscription.canceled',
    'subscription.paused',   'subscription.resumed',
];

// ── 출력 헬퍼 ─────────────────────────────────────────
let stepIdx = 0;
function step(label)   { process.stdout.write(`\n[${++stepIdx}] ${label}... `); }
function ok(msg = '')  { console.log(`OK${msg ? ' — ' + msg : ''}`); }
function warn(msg)     { console.log(`WARN — ${msg}`); }
function fail(msg, detail) {
    console.log(`FAIL`);
    console.error(`    [오류] ${msg}`);
    if (detail) console.error(`    detail:`, JSON.stringify(detail ?? {}, null, 2));
    process.exit(1);
}
function info(msg)     { console.log(`    ${msg}`); }

// ── Paddle REST 헬퍼 ─────────────────────────────────
async function paddle(method, path, body) {
    const opts = {
        method,
        headers: { Authorization: `Bearer ${API_KEY}`, 'Content-Type': 'application/json' },
    };
    if (body !== undefined) opts.body = JSON.stringify(body);
    const r = await fetch(`${BASE}${path}`, opts);
    const data = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, data };
}

// ── Vercel env 등록 ───────────────────────────────────
// sensitive=true: 값을 stdin으로 주입 (화면/로그 미출력)
// sensitive=false: --value 플래그 (비밀 아닌 값 한정)
function vercelEnvAdd(name, value, { sensitive = false } = {}) {
    return new Promise((resolve, reject) => {
        const args = [
            'vercel', 'env', 'add', name, 'preview', 'staging',
            '--force', '--yes',
            '--cwd', WEB_DIR,
        ];
        if (sensitive) args.push('--sensitive');
        if (!sensitive) args.push('--value', value);

        const proc = spawn('npx', args, {
            cwd: WEB_DIR,
            stdio: ['pipe', 'pipe', 'pipe'],
        });

        if (sensitive) {
            proc.stdin.write(value + '\n');
            proc.stdin.end();
        }

        let out = '', err = '';
        proc.stdout.on('data', d => out += d);
        proc.stderr.on('data', d => err += d);
        proc.on('close', code => {
            if (code === 0) resolve({ ok: true });
            else reject(new Error(err.trim() || `vercel env add exit ${code}`));
        });
    });
}

// ── Vercel 재배포 트리거 ─────────────────────────────
function vercelDeploy() {
    return new Promise((resolve, reject) => {
        const proc = spawn('npx', ['vercel', '--no-wait', '--cwd', WEB_DIR], {
            cwd: WEB_DIR,
            stdio: ['ignore', 'pipe', 'pipe'],
        });
        let out = '', err = '';
        proc.stdout.on('data', d => out += d);
        proc.stderr.on('data', d => err += d);
        proc.on('close', code => {
            const url = out.match(/https:\/\/[^\s]+\.vercel\.app/)?.[0] || null;
            if (code === 0 || url) resolve({ url });
            else reject(new Error(err.trim() || `vercel deploy exit ${code}`));
        });
    });
}

// ── 서버 환경 검증 (재배포 후 최대 3분 대기) ──────────
async function verifyServer(monthlyId, yearlyId, maxMs = 180_000) {
    const deadline = Date.now() + maxMs;
    let lastErr = '';
    while (Date.now() < deadline) {
        try {
            const r = await fetch(`${STAGING_URL}/api/paddle-price-preview`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ priceIds: [monthlyId, yearlyId] }),
            });
            const d = await r.json().catch(() => ({}));
            if (r.ok && d.ok && d.items?.length >= 2) return { ok: true, items: d.items };
            lastErr = `HTTP ${r.status} — ${JSON.stringify(d?.error ?? d)}`;
        } catch (e) {
            lastErr = e.message;
        }
        await sleep(8000);
        process.stdout.write('.');
    }
    return { ok: false, lastErr };
}

// ═══════════════════════════════════════════════════
//  MAIN
// ═══════════════════════════════════════════════════
console.log('\n=== NeoGen Paddle Sandbox Setup ===');

// 0. API Key 검증 (로컬)
if (!API_KEY) {
    console.error('\n[오류] PADDLE_API_KEY_2 환경변수가 없습니다.');
    console.error('       실행: PADDLE_API_KEY_2=pdl_sdbx_apikey_... node scripts/paddle-sandbox-setup.mjs');
    process.exit(1);
}
if (!API_KEY.startsWith('pdl_sdbx_apikey_')) {
    console.error(`\n[오류] Sandbox 키 접두사가 올바르지 않습니다.`);
    console.error(`       필요: pdl_sdbx_apikey_...`);
    console.error(`       입력: ${API_KEY.slice(0, 20)}...`);
    process.exit(1);
}
console.log(`\n키 접두사: pdl_sdbx_apikey_ ✓`);

// 1. 403 해소 여부 확인 (GET /products + GET /prices)
step('GET /products 연결 확인');
const ping = await paddle('GET', '/products?per_page=1');
if (!ping.ok) {
    fail(`Paddle Sandbox API 인증 실패 (HTTP ${ping.status})`, ping.data?.error);
}
ok(`HTTP ${ping.status}`);

step('GET /prices 연결 확인');
const pricesPing = await paddle('GET', '/prices?per_page=1');
if (!pricesPing.ok) {
    fail(`GET /prices 실패 (HTTP ${pricesPing.status})`, pricesPing.data?.error);
}
ok(`HTTP ${pricesPing.status}`);
console.log('    → 403 해소 확인 완료\n');

// 2. 상품 조회 / 생성
step('NeoGen Pro 상품 조회');
const productsRes = await paddle('GET', '/products?per_page=50&status=active');
if (!productsRes.ok) fail('상품 목록 조회 실패', productsRes.data?.error);

let product = (productsRes.data?.data || []).find(p =>
    p.name === 'NeoGen Pro' || p.name?.toLowerCase().includes('neogen pro')
);

if (!product) {
    process.stdout.write('없음 → 생성 중... ');
    const cr = await paddle('POST', '/products', {
        name: 'NeoGen Pro', tax_category: 'standard',
        description: 'NeoGen Pro 이용권 — 모든 기능 무제한',
    });
    if (!cr.ok) fail('상품 생성 실패', cr.data?.error);
    product = cr.data?.data;
    ok(`신규: ${product.id}`);
} else {
    ok(`기존: ${product.id}`);
}

// 3. 가격 조회 / 생성
step('Monthly/Yearly 가격 조회');
const pricesListRes = await paddle('GET', `/prices?product_id=${product.id}&per_page=50&status=active`);
if (!pricesListRes.ok) fail('가격 목록 조회 실패', pricesListRes.data?.error);

const prices = pricesListRes.data?.data || [];
let monthlyPrice = prices.find(p => p.billing_cycle?.interval === 'month');
let yearlyPrice  = prices.find(p => p.billing_cycle?.interval === 'year');

const created = [];
if (!monthlyPrice) {
    process.stdout.write('\n    Monthly 없음 → 생성 중... ');
    const cr = await paddle('POST', '/prices', {
        description: 'NeoGen Pro — Monthly', product_id: product.id,
        unit_price: { amount: MONTHLY_AMOUNT, currency_code: 'USD' },
        billing_cycle: { interval: 'month', frequency: 1 }, tax_mode: 'account_setting',
    });
    if (!cr.ok) fail('Monthly 가격 생성 실패', cr.data?.error);
    monthlyPrice = cr.data?.data;
    console.log(`신규: ${monthlyPrice.id}`);
    created.push('monthly');
} else {
    process.stdout.write('\n    Monthly 기존: ' + monthlyPrice.id + '\n');
}

if (!yearlyPrice) {
    process.stdout.write('    Yearly 없음 → 생성 중... ');
    const cr = await paddle('POST', '/prices', {
        description: 'NeoGen Pro — Yearly', product_id: product.id,
        unit_price: { amount: YEARLY_AMOUNT, currency_code: 'USD' },
        billing_cycle: { interval: 'year', frequency: 1 }, tax_mode: 'account_setting',
    });
    if (!cr.ok) fail('Yearly 가격 생성 실패', cr.data?.error);
    yearlyPrice = cr.data?.data;
    console.log(`신규: ${yearlyPrice.id}`);
    created.push('yearly');
} else {
    console.log('    Yearly 기존: ' + yearlyPrice.id);
}

// 4. Client-side Token 조회 / 생성
step('Client-side Token 조회');
let clientToken = null;
const tokensRes = await paddle('GET', '/client-tokens?per_page=10');
if (tokensRes.ok) {
    clientToken = (tokensRes.data?.data || []).find(t => !t.status || t.status === 'active') || null;
}

if (!clientToken) {
    process.stdout.write('없음 → 생성 중... ');
    const cr = await paddle('POST', '/client-tokens', {
        description: 'NeoGen Sandbox Client Token',
    });
    if (!cr.ok) {
        warn(`생성 실패 — Paddle 대시보드에서 수동 확인 필요`);
        info(`detail: ${JSON.stringify(cr.data?.error)}`);
    } else {
        clientToken = cr.data?.data;
        ok(`신규: ${clientToken?.token?.slice(0, 24)}...`);
    }
} else {
    ok(`기존: ${clientToken?.token?.slice(0, 24)}...`);
}

// 5. Webhook Destination 조회 / 생성
step('Webhook Destination 조회');
const notifRes = await paddle('GET', '/notification-settings?per_page=20');
if (!notifRes.ok) fail('Webhook 목록 조회 실패', notifRes.data?.error);

let notifSetting = (notifRes.data?.data || []).find(n => n.destination === WEBHOOK_URL);
let webhookSecret = null;

if (!notifSetting) {
    process.stdout.write('없음 → 생성 중... ');
    const cr = await paddle('POST', '/notification-settings', {
        description: 'NeoGen Staging Webhook', destination: WEBHOOK_URL,
        include_sensitive_fields: false,
        subscribed_events: SUBSCRIBED_EVENTS.map(name => ({ name })),
        active: true,
    });
    if (!cr.ok) fail('Webhook 생성 실패', cr.data?.error);
    notifSetting = cr.data?.data;
    webhookSecret = notifSetting?.endpoint_secret_key || null;
    ok(`신규: ${notifSetting.id}`);
    if (!webhookSecret) {
        warn('endpoint_secret_key 미반환 — Paddle 대시보드 > Notifications에서 복사 필요');
    }
} else {
    webhookSecret = notifSetting?.endpoint_secret_key || null;
    ok(`기존: ${notifSetting.id} (active=${notifSetting.active})`);
    if (!webhookSecret) {
        warn('기존 Webhook Secret은 API로 조회 불가 — Paddle 대시보드에서 확인 필요');
    }
}

// 6. Default Checkout Return URL 설정
step('Default Checkout Return URL 설정');
const patchRes = await paddle('PATCH', '/settings', { checkout: { success_url: SUCCESS_URL } });
if (!patchRes.ok) {
    // /settings/checkout-url 로도 시도
    const patchRes2 = await paddle('PATCH', '/settings/checkout-url', { url: SUCCESS_URL });
    if (!patchRes2.ok) {
        warn('Return URL API 설정 실패 — Paddle 대시보드에서 수동 설정 가능 (필수 아님)');
    } else {
        ok(SUCCESS_URL);
    }
} else {
    ok(SUCCESS_URL);
}

// 7. Vercel 환경변수 등록
console.log('\n──────────────────────────────────────');
console.log('Vercel 환경변수 등록 (Preview staging)');
console.log('──────────────────────────────────────');

async function envAdd(name, value, opts = {}) {
    process.stdout.write(`  ${name.padEnd(28)} → `);
    if (!value) {
        console.log('SKIP (값 없음)');
        return;
    }
    try {
        await vercelEnvAdd(name, value, opts);
        const display = opts.sensitive ? '*** (등록됨)' : value.slice(0, 30) + (value.length > 30 ? '...' : '');
        console.log(`OK  [${display}]`);
    } catch (e) {
        console.log(`FAIL — ${e.message}`);
    }
}

await envAdd('PADDLE_ENVIRONMENT',       'sandbox');
await envAdd('PADDLE_PRICE_PRO_MONTHLY', monthlyPrice.id);
await envAdd('PADDLE_PRICE_PRO_YEARLY',  yearlyPrice.id);
if (clientToken?.token) {
    await envAdd('PADDLE_CLIENT_TOKEN',  clientToken.token);
}
if (webhookSecret) {
    await envAdd('PADDLE_WEBHOOK_SECRET', webhookSecret, { sensitive: true });
} else {
    info('PADDLE_WEBHOOK_SECRET: 값 없음 — Paddle 대시보드에서 복사 후 수동 등록 필요');
    info('  등록 명령: echo "<secret>" | npx vercel env add PADDLE_WEBHOOK_SECRET preview staging --sensitive --force --yes');
}

// 8. Staging 재배포 트리거
console.log('\n──────────────────────────────────────');
console.log('Staging 재배포 트리거');
console.log('──────────────────────────────────────');
let deployUrl = null;
try {
    const d = await vercelDeploy();
    deployUrl = d.url;
    console.log(`  배포 시작: ${deployUrl || '(URL 확인 중)'}`);
} catch (e) {
    warn(`배포 트리거 실패: ${e.message}`);
    console.log('  수동 재배포: cd neogenworld/web && npx vercel --no-wait');
}

// 9. 서버 환경 검증 (paddle-price-preview로 PADDLE_API_KEY_2 실증)
console.log('\n──────────────────────────────────────');
console.log('서버 환경 검증 (최대 3분 대기)');
console.log('──────────────────────────────────────');
console.log(`  대상: ${STAGING_URL}/api/paddle-price-preview`);
process.stdout.write('  재배포 완료 대기 중');
const verify = await verifyServer(monthlyPrice.id, yearlyPrice.id);

if (verify.ok) {
    const m = verify.items?.find(i => i.priceId === monthlyPrice.id);
    const y = verify.items?.find(i => i.priceId === yearlyPrice.id);
    console.log(`\n  서버 환경 PADDLE_API_KEY_2 인증: OK`);
    console.log(`  Monthly: ${m?.formattedTotals?.total ?? '(가격 미확인)'}`);
    console.log(`  Yearly:  ${y?.formattedTotals?.total ?? '(가격 미확인)'}`);
    console.log('\n  → 사전 점검 준비 완료: node scripts/paddle-sandbox-e2e-check.mjs');
} else {
    console.log(`\n  [경고] 서버 환경 검증 실패: ${verify.lastErr}`);
    console.log('  원인 가능성:');
    console.log('    1. Vercel에 등록된 PADDLE_API_KEY_2가 Sandbox 키가 아님');
    console.log('    2. 재배포 아직 미완료 (잠시 후 e2e-check 스크립트 실행)');
    console.log('    3. PADDLE_ENVIRONMENT 미설정');
}

console.log('\n=== Setup 완료 ===\n');
