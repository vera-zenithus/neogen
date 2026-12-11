#!/usr/bin/env node
// === NeoGen: Paddle Sandbox 자동 구성 스크립트 ===
// 실행: node scripts/paddle-sandbox-setup.mjs
//       (API Key는 스크립트가 비표시 입력으로 요청합니다)
//
// 처리 순서:
//   0.  API Key 비표시 입력 → 접두사 검증 (pdl_sdbx_apikey_)
//   1.  GET /products + GET /prices → 403 해소 확인
//   2.  Live 환경변수를 Preview/Development 에서 제거 (Production 보존)
//   3.  NeoGen Pro 상품 조회/생성 (중복 방지)
//   4.  Monthly $14 / Yearly $99 가격 조회/생성
//   5.  Client-side Token 조회/생성
//   6.  Webhook Destination 조회/생성
//   7.  Default Checkout Return URL 설정
//   8.  Vercel Preview/staging 환경변수 직접 등록 (비밀값 화면 미출력)
//   9.  Staging 재배포 트리거
//  10.  서버 환경 paddle-price-preview 호출로 PADDLE_API_KEY_2 실증

import readline from 'readline';
import { spawn }  from 'child_process';
import { setTimeout as sleep } from 'timers/promises';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR   = path.resolve(__dirname, '..');

const SANDBOX_BASE  = 'https://sandbox-api.paddle.com';
const STAGING_URL   = 'https://neogen-git-staging-veras-projects-e8334c21.vercel.app';
const WEBHOOK_URL   = `${STAGING_URL}/api/paddle-webhook`;
const SUCCESS_URL   = `${STAGING_URL}/app/payment-success.html?source=paddle`;

// 가격 (USD cents)
const PRICE_MONTHLY = '1400'; // $14.00
const PRICE_YEARLY  = '9900'; // $99.00

const WEBHOOK_EVENTS = [
    'transaction.completed',    'transaction.payment_failed',
    'subscription.created',     'subscription.activated',
    'subscription.updated',     'subscription.canceled',
    'subscription.paused',      'subscription.resumed',
];

// Live 환경변수 — Preview/Development 에서 제거할 항목 (Production 유지)
const LIVE_VARS_TO_ISOLATE = [
    'PADDLE_PRICE_PRO_MONTHLY',
    'PADDLE_PRICE_PRO_YEARLY',
    'PADDLE_WEBHOOK_SECRET',
];

// ── 출력 헬퍼 ─────────────────────────────────────────
const C = {
    reset: '\x1b[0m', bold: '\x1b[1m',
    green: '\x1b[32m', red: '\x1b[31m', yellow: '\x1b[33m', dim: '\x1b[2m',
};
let _step = 0;
function step(label)   { process.stdout.write(`\n${C.bold}[${++_step}]${C.reset} ${label}... `); }
function ok(msg = '')  { console.log(`${C.green}OK${C.reset}${msg ? ' — ' + msg : ''}`); }
function warn(msg)     { console.log(`${C.yellow}WARN${C.reset} — ${msg}`); }
function abort(msg, detail) {
    console.log(`${C.red}FAIL${C.reset}`);
    console.error(`    ${C.red}[오류]${C.reset} ${msg}`);
    if (detail) console.error(`    ${C.dim}${JSON.stringify(detail)}${C.reset}`);
    process.exit(1);
}
function sub(msg) { console.log(`    ${C.dim}${msg}${C.reset}`); }

// ── 비표시 입력 ───────────────────────────────────────
// terminal.isTTY 여부에 관계없이 _writeToOutput 로 echo 차단
function readSecret(prompt) {
    // CI/테스트: 환경변수로 미리 설정된 경우 재사용
    if (process.env.PADDLE_API_KEY_2) {
        process.stdout.write(`${prompt}${C.dim}(환경변수에서 로드)${C.reset}\n`);
        return Promise.resolve(process.env.PADDLE_API_KEY_2);
    }
    return new Promise((resolve) => {
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
        rl._writeToOutput = () => {}; // echo 완전 차단
        rl.question(prompt, (answer) => {
            process.stdout.write('\n');
            rl.close();
            resolve(answer.trim());
        });
    });
}

// ── Paddle REST 호출 ──────────────────────────────────
let _apiKey = '';
async function paddle(method, urlPath, body) {
    const opts = {
        method,
        headers: {
            Authorization: `Bearer ${_apiKey}`,
            'Content-Type': 'application/json',
        },
    };
    if (body !== undefined) opts.body = JSON.stringify(body);
    const r = await fetch(`${SANDBOX_BASE}${urlPath}`, opts);
    const data = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, data };
}

// ── Vercel env rm (특정 환경만 제거) ─────────────────
function vercelEnvRm(name, environment) {
    return new Promise((resolve) => {
        const args = ['vercel', 'env', 'rm', name, environment, '--yes', '--cwd', WEB_DIR];
        const proc = spawn('npx', args, { cwd: WEB_DIR, stdio: ['ignore', 'pipe', 'pipe'] });
        let out = '', err = '';
        proc.stdout.on('data', d => out += d);
        proc.stderr.on('data', d => err += d);
        proc.on('close', code => {
            const notFound = err.toLowerCase().includes('not found')
                || err.toLowerCase().includes('does not exist')
                || out.toLowerCase().includes('not found')
                || code === 1;
            resolve({ ok: code === 0, notFound, raw: err.trim() || out.trim() });
        });
    });
}

// ── Vercel env add (staging 전용) ────────────────────
// sensitive=true: 값을 stdin으로 주입 (화면/로그/프로세스 목록 미노출)
// sensitive=false: --value 플래그 (가격ID, 클라이언트 토큰 등 비민감)
function vercelEnvAdd(name, value, { sensitive = false } = {}) {
    return new Promise((resolve, reject) => {
        const args = [
            'vercel', 'env', 'add', name, 'preview', 'staging',
            '--force', '--yes', '--cwd', WEB_DIR,
        ];
        if (sensitive)   args.push('--sensitive');
        if (!sensitive)  args.push('--value', value);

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
            if (code === 0) resolve();
            else reject(new Error(err.trim() || `vercel env add exit ${code}`));
        });
    });
}

// ── Vercel 재배포 ─────────────────────────────────────
function vercelDeploy() {
    return new Promise((resolve, reject) => {
        const args = ['vercel', '--no-wait', '--cwd', WEB_DIR];
        const proc = spawn('npx', args, { cwd: WEB_DIR, stdio: ['ignore', 'pipe', 'pipe'] });
        let out = '', err = '';
        proc.stdout.on('data', d => out += d);
        proc.stderr.on('data', d => err += d);
        proc.on('close', code => {
            const url = (out + err).match(/https:\/\/\S+\.vercel\.app/)?.[0] ?? null;
            if (code === 0 || url) resolve(url);
            else reject(new Error(err.trim() || `vercel deploy exit ${code}`));
        });
    });
}

// ── 서버 검증 폴링 ────────────────────────────────────
async function verifyServer(monthlyId, yearlyId, maxMs = 180_000) {
    const deadline = Date.now() + maxMs;
    while (Date.now() < deadline) {
        try {
            const r = await fetch(`${STAGING_URL}/api/paddle-price-preview`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ priceIds: [monthlyId, yearlyId] }),
            });
            const d = await r.json().catch(() => ({}));
            if (r.ok && d.ok && (d.items?.length ?? 0) >= 2) return { ok: true, items: d.items };
        } catch (_) {}
        process.stdout.write('.');
        await sleep(8000);
    }
    return { ok: false };
}

// ═══════════════════════════════════════════════════════
//  MAIN
// ═══════════════════════════════════════════════════════
console.log(`\n${C.bold}=== NeoGen Paddle Sandbox Setup ===${C.reset}`);

// 0. 비표시 입력 + 접두사 검증
_apiKey = await readSecret('\nSandbox API Key: ');

if (!_apiKey) {
    console.error(`${C.red}[오류]${C.reset} API Key가 입력되지 않았습니다.`);
    process.exit(1);
}
if (!_apiKey.startsWith('pdl_sdbx_apikey_')) {
    console.error(`${C.red}[오류]${C.reset} Sandbox 키 접두사가 올바르지 않습니다.`);
    console.error(`       필요: pdl_sdbx_apikey_...  |  입력: ${_apiKey.slice(0, 16)}...`);
    process.exit(1);
}
sub(`접두사 pdl_sdbx_apikey_ 확인`);

// 1. 403 해소 선행 확인 (GET /products + GET /prices)
step('API 인증 — GET /products');
const ping1 = await paddle('GET', '/products?per_page=1');
if (!ping1.ok) abort(`인증 실패 (HTTP ${ping1.status})`, ping1.data?.error);
ok(`HTTP ${ping1.status}`);

step('API 인증 — GET /prices');
const ping2 = await paddle('GET', '/prices?per_page=1');
if (!ping2.ok) abort(`인증 실패 (HTTP ${ping2.status})`, ping2.data?.error);
ok(`HTTP ${ping2.status}`);
sub('403 해소 확인 — Sandbox 키 정상 작동');

// 2. Live 환경변수를 Preview / Development 에서 제거 (Production 보존)
step('Live 환경변수 Preview/Development 분리');
let rmOk = 0, rmSkip = 0;
for (const varName of LIVE_VARS_TO_ISOLATE) {
    for (const env of ['preview', 'development']) {
        const r = await vercelEnvRm(varName, env);
        if (r.ok)       rmOk++;
        else if (r.notFound) rmSkip++;
        else {
            warn(`${varName} (${env}) 제거 실패 — 수동 확인 필요`);
            sub(r.raw);
        }
    }
}
ok(`${rmOk}개 제거, ${rmSkip}개 이미 없음`);
sub('PADDLE_PRICE_PRO_MONTHLY/YEARLY, PADDLE_WEBHOOK_SECRET → Production 전용 유지');

// 3. 상품 조회 / 생성 (중복 방지)
step('NeoGen Pro 상품 조회');
const productsRes = await paddle('GET', '/products?per_page=50&status=active');
if (!productsRes.ok) abort('상품 목록 조회 실패', productsRes.data?.error);

let product = (productsRes.data?.data ?? [])
    .find(p => p.name === 'NeoGen Pro' || p.name?.toLowerCase().includes('neogen pro'));

if (!product) {
    process.stdout.write(`없음 → 생성 중... `);
    const cr = await paddle('POST', '/products', {
        name: 'NeoGen Pro',
        tax_category: 'standard',
        description: 'NeoGen Pro 이용권 — 모든 기능 무제한',
    });
    if (!cr.ok) abort('상품 생성 실패', cr.data?.error);
    product = cr.data?.data;
    ok(`신규: ${product.id}`);
} else {
    ok(`기존: ${product.id} (${product.name})`);
}

// 4. 가격 조회 / 생성 (중복 방지)
step('가격 조회 (Monthly $14 / Yearly $99)');
const pricesRes = await paddle('GET', `/prices?product_id=${product.id}&per_page=50&status=active`);
if (!pricesRes.ok) abort('가격 목록 조회 실패', pricesRes.data?.error);

const priceList    = pricesRes.data?.data ?? [];
let monthlyPrice   = priceList.find(p => p.billing_cycle?.interval === 'month');
let yearlyPrice    = priceList.find(p => p.billing_cycle?.interval === 'year');
const newPrices    = [];

if (!monthlyPrice) {
    process.stdout.write(`\n    Monthly 없음 → 생성... `);
    const cr = await paddle('POST', '/prices', {
        description: 'NeoGen Pro — Monthly',
        product_id:  product.id,
        unit_price:  { amount: PRICE_MONTHLY, currency_code: 'USD' },
        billing_cycle: { interval: 'month', frequency: 1 },
        tax_mode: 'account_setting',
    });
    if (!cr.ok) abort('Monthly 가격 생성 실패', cr.data?.error);
    monthlyPrice = cr.data?.data;
    console.log(`${C.green}신규${C.reset}: ${monthlyPrice.id}`);
    newPrices.push('monthly');
} else {
    console.log(`\n    Monthly ${C.dim}기존${C.reset}: ${monthlyPrice.id}`);
}

if (!yearlyPrice) {
    process.stdout.write(`    Yearly 없음 → 생성... `);
    const cr = await paddle('POST', '/prices', {
        description: 'NeoGen Pro — Yearly',
        product_id:  product.id,
        unit_price:  { amount: PRICE_YEARLY, currency_code: 'USD' },
        billing_cycle: { interval: 'year', frequency: 1 },
        tax_mode: 'account_setting',
    });
    if (!cr.ok) abort('Yearly 가격 생성 실패', cr.data?.error);
    yearlyPrice = cr.data?.data;
    console.log(`${C.green}신규${C.reset}: ${yearlyPrice.id}`);
    newPrices.push('yearly');
} else {
    console.log(`    Yearly  ${C.dim}기존${C.reset}: ${yearlyPrice.id}`);
}

// 5. Client-side Token 조회 / 생성
step('Client-side Token 조회');
let clientToken = null;
const tokRes = await paddle('GET', '/client-tokens?per_page=10');
if (tokRes.ok) {
    clientToken = (tokRes.data?.data ?? [])
        .find(t => !t.status || t.status === 'active') ?? null;
}

if (!clientToken) {
    process.stdout.write(`없음 → 생성... `);
    const cr = await paddle('POST', '/client-tokens', {
        description: 'NeoGen Sandbox Client Token',
    });
    if (!cr.ok) {
        warn(`생성 실패 — Paddle 대시보드 > Developer Tools > Client-side tokens에서 수동 확인`);
        sub(JSON.stringify(cr.data?.error ?? {}));
    } else {
        clientToken = cr.data?.data;
        ok(`신규 (${clientToken?.token?.slice(0, 24)}...)`);
    }
} else {
    ok(`기존 (${clientToken?.token?.slice(0, 24)}...)`);
}

// 6. Webhook Destination 조회 / 생성
step('Webhook Destination 조회');
const notifRes = await paddle('GET', '/notification-settings?per_page=20');
if (!notifRes.ok) abort('Webhook 목록 조회 실패', notifRes.data?.error);

let notif         = (notifRes.data?.data ?? []).find(n => n.destination === WEBHOOK_URL);
let webhookSecret = null;
let webhookNew    = false;

if (!notif) {
    process.stdout.write(`없음 → 생성... `);
    const cr = await paddle('POST', '/notification-settings', {
        description:              'NeoGen Staging Webhook',
        destination:              WEBHOOK_URL,
        include_sensitive_fields: false,
        subscribed_events:        WEBHOOK_EVENTS.map(name => ({ name })),
        active:                   true,
    });
    if (!cr.ok) abort('Webhook 생성 실패', cr.data?.error);
    notif         = cr.data?.data;
    webhookSecret = notif?.endpoint_secret_key ?? null;
    webhookNew    = true;
    ok(`신규: ${notif.id}`);
    if (!webhookSecret) warn('endpoint_secret_key 미반환 — 대시보드에서 복사 필요');
} else {
    webhookSecret = notif?.endpoint_secret_key ?? null;
    ok(`기존: ${notif.id} (active=${notif.active})`);
    if (!webhookSecret)
        sub('기존 Webhook Secret은 API 재조회 불가 — 아래 수동 등록 안내 참고');
}

// 7. Default Checkout Return URL
step('Default Checkout Return URL 설정');
let checkoutSet = false;
for (const [method, urlPath, body] of [
    ['PATCH', '/settings',              { checkout: { success_url: SUCCESS_URL } }],
    ['PATCH', '/settings/checkout-url', { url: SUCCESS_URL }],
]) {
    const r = await paddle(method, urlPath, body);
    if (r.ok) { checkoutSet = true; break; }
}
checkoutSet ? ok(SUCCESS_URL) : warn('API 설정 실패 — Paddle 대시보드에서 수동 설정 가능 (필수 아님)');

// 8. Vercel 환경변수 등록 (Preview/staging 전용)
console.log(`\n${C.bold}── Vercel 환경변수 등록 (Preview/staging)${C.reset}`);

async function envAdd(name, value, opts = {}) {
    process.stdout.write(`  ${name.padEnd(28)} → `);
    if (!value) { console.log(`${C.yellow}SKIP${C.reset} (값 없음)`); return; }
    try {
        await vercelEnvAdd(name, value, opts);
        const display = opts.sensitive
            ? `${C.dim}*** (등록됨)${C.reset}`
            : `${value.slice(0, 32)}${value.length > 32 ? '...' : ''}`;
        console.log(`${C.green}OK${C.reset}  [${display}]`);
    } catch (e) {
        console.log(`${C.red}FAIL${C.reset} — ${e.message}`);
    }
}

await envAdd('PADDLE_ENVIRONMENT',       'sandbox');
await envAdd('PADDLE_PRICE_PRO_MONTHLY', monthlyPrice.id);
await envAdd('PADDLE_PRICE_PRO_YEARLY',  yearlyPrice.id);
if (clientToken?.token)
    await envAdd('PADDLE_CLIENT_TOKEN',  clientToken.token);
if (webhookSecret)
    await envAdd('PADDLE_WEBHOOK_SECRET', webhookSecret, { sensitive: true });
else {
    console.log(`\n  ${C.yellow}[수동 필요]${C.reset} PADDLE_WEBHOOK_SECRET`);
    console.log(`  Paddle Sandbox > Notifications > 해당 endpoint > Secret 복사 후:`);
    console.log(`  ${C.dim}printf '<secret>' | npx vercel env add PADDLE_WEBHOOK_SECRET preview staging --sensitive --force --yes${C.reset}`);
}

// 9. Staging 재배포
console.log(`\n${C.bold}── Staging 재배포 트리거${C.reset}`);
let deployUrl = null;
try {
    deployUrl = await vercelDeploy();
    console.log(`  배포 시작: ${deployUrl ?? '(URL 대기 중)'}`);
} catch (e) {
    warn(`배포 트리거 실패: ${e.message}`);
    console.log(`  수동: cd ~/neogenworld/web && npx vercel --no-wait`);
}

// 10. 서버 환경 검증 (paddle-price-preview로 PADDLE_API_KEY_2 실증)
console.log(`\n${C.bold}── 서버 환경 검증 (최대 3분)${C.reset}`);
console.log(`  ${C.dim}대상: ${STAGING_URL}/api/paddle-price-preview${C.reset}`);
process.stdout.write('  재배포 완료 대기 중');

const verify = await verifyServer(monthlyPrice.id, yearlyPrice.id);

if (verify.ok) {
    const m = verify.items?.find(i => i.priceId === monthlyPrice.id);
    const y = verify.items?.find(i => i.priceId === yearlyPrice.id);
    console.log(`\n  ${C.green}✓ 서버 PADDLE_API_KEY_2 인증 확인${C.reset}`);
    console.log(`  Monthly: ${m?.formattedTotals?.total ?? '(가격 미확인)'}`);
    console.log(`  Yearly:  ${y?.formattedTotals?.total ?? '(가격 미확인)'}`);
} else {
    console.log(`\n  ${C.yellow}[경고]${C.reset} 서버 검증 실패 — 잠시 후 e2e-check 스크립트로 재확인`);
    console.log(`  예상 원인:`);
    console.log(`    1. Vercel PADDLE_API_KEY_2 가 Sandbox 키가 아님`);
    console.log(`    2. 재배포 아직 미완료`);
    console.log(`    3. PADDLE_WEBHOOK_SECRET 수동 등록 미완료`);
}

// 완료 요약
console.log(`\n${'─'.repeat(44)}`);
console.log(`${C.bold}Setup 완료${C.reset}`);
console.log(`  상품:    ${product.id}`);
console.log(`  Monthly: ${monthlyPrice.id}`);
console.log(`  Yearly:  ${yearlyPrice.id}`);
console.log(`  Token:   ${clientToken?.token?.slice(0, 24) ?? '(수동 등록 필요)'}...`);
console.log(`  Webhook: ${notif.id} → ${WEBHOOK_URL}`);
console.log(`  Secret:  ${webhookSecret ? '*** (등록됨)' : '(수동 등록 필요)'}`);
console.log(`\n다음 단계:`);
if (!webhookSecret)
    console.log(`  1. PADDLE_WEBHOOK_SECRET 수동 등록 후`);
console.log(`  ${webhookSecret ? '1' : '2'}. node scripts/paddle-sandbox-e2e-check.mjs`);
console.log('─'.repeat(44));
