/**
 * NeoGen Account Deletion UX Regression Test
 * ─────────────────────────────────────────────────────────────────────────────
 * Covers all 11 UX requirements:
 *
 *  D01  /account-deleted?status=deleted renders correctly (KO)
 *  D02  /account-deleted?status=deleted renders correctly (EN)
 *  D03  /account-deleted?status=pending renders correctly (KO)
 *  D04  /account-deleted?status=pending renders correctly (EN)
 *  D05  Invalid/missing status redirects to home
 *  D06  URL cleaned to /account-deleted (query params stripped)
 *  D07  Feedback form: skip hides form
 *  D08  Feedback form: text + submit shows thanks message
 *  D09  "홈으로 돌아가기" / "Return to home" button links to /
 *  D10  Mobile viewport renders correctly
 *  D11  auth.js deleteAccount() — success path redirects to /account-deleted?status=deleted
 *  D12  auth.js deleteAccount() — deletion_pending path redirects to /account-deleted?status=pending
 *  D13  auth.js deleteAccount() — subscription_active shows alert (no redirect)
 *  D14  auth.js deleteAccount() — recent_login_required shows alert (no redirect)
 *  D15  Neo AI result cleared on successful deletion
 *
 * Scope: local dist build, controllable Firebase mock, intercepted navigation.
 * No real auth, billing, or cloud calls.
 */

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

// ── Directories ───────────────────────────────────────────────────────────────
const dist  = fileURLToPath(new URL('../dist/', import.meta.url));
const ssDir = fileURLToPath(new URL('./screenshots/account-deleted/', import.meta.url));
await mkdir(ssDir, { recursive: true });

// ── MIME types ────────────────────────────────────────────────────────────────
const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js':   'text/javascript; charset=utf-8',
    '.css':  'text/css; charset=utf-8',
    '.png':  'image/png',
    '.svg':  'image/svg+xml',
    '.ico':  'image/x-icon',
    '.woff2':'font/woff2',
};

// ── Firebase mock ─────────────────────────────────────────────────────────────
const FIREBASE_MOCK = `
let _signOutResolve = null;
let _signOutReject  = null;

const auth = {
    currentUser: null,
    onAuthStateChanged(cb) {
        document.addEventListener('DOMContentLoaded', () => cb(null), { once: true });
    },
    signOut() {
        return new Promise((resolve, reject) => {
            _signOutResolve = resolve;
            _signOutReject  = reject;
            window.__signOutPending = true;
        });
    }
};

window.__signOutPending = false;
window.__resolveSignOut = () => {
    if (_signOutResolve) { _signOutResolve(); _signOutResolve = null; }
};
window.__rejectSignOut = (msg) => {
    if (_signOutReject)  { _signOutReject(new Error(msg || 'sign-out-failed')); _signOutReject = null; }
};

const db = {};
const googleProvider = {};
`;

// ── delete-account API mock state (mutable per test) ─────────────────────────
let deleteAccountResponse = { ok: true };

// ── Local test server ─────────────────────────────────────────────────────────
const server = createServer(async (req, res) => {
    try {
        if (req.method !== 'GET' && req.method !== 'POST') { res.writeHead(405); return res.end(); }
        const path = new URL(req.url, 'http://localhost').pathname;

        if (path === '/api/config') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ sales_enabled: false, paddle_ready: false, toss_ready: false, country_code: 'US' }));
        }
        if (path === '/api/delete-account') {
            const payload = deleteAccountResponse;
            const status  = payload.ok === true ? 200 : 400;
            res.writeHead(status, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify(payload));
        }
        if (path === '/app/modules/firebase-config.js') {
            res.writeHead(200, { 'Content-Type': 'text/javascript' });
            return res.end(FIREBASE_MOCK);
        }

        const isAppPath = path === '/app' || path.startsWith('/app/');
        const isAsset   = /\.[a-z0-9]+$/i.test(path);

        let filePath;
        if (isAsset || isAppPath) {
            // Serve exact file (with trailing-slash index.html expansion for dirs)
            filePath = path.endsWith('/') ? path + 'index.html' : path;
        } else {
            // SPA fallback for React Router routes (e.g. /account-deleted)
            filePath = '/index.html';
        }

        const file = resolve(dist, '.' + filePath);
        const distWithSep = dist.endsWith(sep) ? dist : dist + sep;
        if (!file.startsWith(distWithSep) && file !== dist.slice(0, -1)) {
            res.writeHead(403); return res.end();
        }
        const data = await readFile(file);
        res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
        res.end(data);
    } catch { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const origin = 'http://127.0.0.1:' + server.address().port;

// ── Helpers ───────────────────────────────────────────────────────────────────
const results = [];
let screenshotIndex = 1;

async function check(name, fn) {
    try {
        await fn();
        results.push({ name, pass: true });
        console.log('PASS  ' + name);
    } catch (e) {
        results.push({ name, pass: false, error: e.message });
        console.error('FAIL  ' + name + '\n      ' + e.message);
    }
}

async function snap(page, label) {
    const file = resolve(ssDir, String(screenshotIndex++).padStart(2, '0') + '-' + label + '.png');
    await page.screenshot({ path: file, fullPage: false });
    console.log('      screenshot: ' + file);
}

function localOnly(context) {
    return context.route('**/*', async route => {
        const u   = new URL(route.request().url());
        const cdn = u.origin === 'https://cdnjs.cloudflare.com' &&
            route.request().method() === 'GET' &&
            ['/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', '/ajax/libs/xlsx/0.18.5/xlsx.full.min.js']
                .includes(u.pathname);
        if (u.origin === origin || cdn) await route.continue();
        else await route.abort();
    });
}

// Open /account-deleted?status=...&lang=... (React SPA)
async function openDeletedPage(context, status, lang = 'ko') {
    await localOnly(context);
    const page = await context.newPage();
    const url = `${origin}/account-deleted?status=${status}&lang=${lang}`;
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => document.body && document.body.children.length > 0, { timeout: 8000 });
    return page;
}

// Open /app/?lang=... with controllable auth
async function openApp(context, lang = 'ko') {
    await localOnly(context);
    const page = await context.newPage();
    await page.goto(origin + '/app/?lang=' + lang, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() =>
        typeof accounts !== 'undefined' && accounts.length > 0 &&
        document.querySelector('#smart-input')?.children.length > 0
    );
    return page;
}

// ══════════════════════════════════════════════════════════════════════════════
let browser;
try {
    browser = await chromium.launch({ headless: true });

    // ── D01: /account-deleted?status=deleted (KO) ─────────────────────────────
    await check('D01: status=deleted page renders — KO', async () => {
        const ctx  = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await openDeletedPage(ctx, 'deleted', 'ko');
        await snap(page, 'D01-deleted-ko');

        const bodyText = await page.textContent('body');
        assert.ok(bodyText.includes('함께해 주셔서 감사합니다'), 'Missing KO title');
        assert.ok(bodyText.includes('삭제 완료'), 'Missing KO badge');
        assert.ok(bodyText.includes('개인정보와 회계 데이터가 모두 삭제'), 'Missing KO body text');
        assert.ok(bodyText.includes('홈으로 돌아가기'), 'Missing KO home button');
        assert.ok(bodyText.includes('Paddle'), 'Missing Paddle subscription note');
        await ctx.close();
    });

    // ── D02: /account-deleted?status=deleted (EN) ─────────────────────────────
    await check('D02: status=deleted page renders — EN', async () => {
        const ctx  = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await openDeletedPage(ctx, 'deleted', 'en');
        await snap(page, 'D02-deleted-en');

        const bodyText = await page.textContent('body');
        assert.ok(bodyText.includes('Thank you for being with us'), 'Missing EN title');
        assert.ok(bodyText.includes('Account deleted'), 'Missing EN badge');
        assert.ok(bodyText.includes('permanently removed'), 'Missing EN body text');
        assert.ok(bodyText.includes('Return to home'), 'Missing EN home button');
        assert.ok(bodyText.includes('Paddle'), 'Missing Paddle note');
        await ctx.close();
    });

    // ── D03: /account-deleted?status=pending (KO) ────────────────────────────
    await check('D03: status=pending page renders — KO', async () => {
        const ctx  = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await openDeletedPage(ctx, 'pending', 'ko');
        await snap(page, 'D03-pending-ko');

        const bodyText = await page.textContent('body');
        assert.ok(bodyText.includes('처리 중'), 'Missing KO pending badge');
        assert.ok(bodyText.includes('함께해 주셔서 감사합니다'), 'Missing KO title');
        assert.ok(bodyText.includes('30일'), 'Missing 30-day note');
        assert.ok(bodyText.includes('로그인이 불가'), 'Missing login-disabled note');
        await ctx.close();
    });

    // ── D04: /account-deleted?status=pending (EN) ────────────────────────────
    await check('D04: status=pending page renders — EN', async () => {
        const ctx  = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await openDeletedPage(ctx, 'pending', 'en');
        await snap(page, 'D04-pending-en');

        const bodyText = await page.textContent('body');
        assert.ok(bodyText.includes('Deletion in progress'), 'Missing EN pending badge');
        assert.ok(bodyText.includes('Thank you for being with us'), 'Missing EN title');
        assert.ok(bodyText.includes('30 days'), 'Missing EN 30-day note');
        assert.ok(bodyText.includes('log in'), 'Missing EN login note');
        await ctx.close();
    });

    // ── D05: invalid status → redirect to home ───────────────────────────────
    await check('D05: invalid status redirects to home', async () => {
        const ctx  = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        await localOnly(ctx);
        const page = await ctx.newPage();
        await page.goto(origin + '/account-deleted?status=hacked', { waitUntil: 'networkidle' });
        await page.waitForFunction(() => document.body && document.body.children.length > 0, { timeout: 8000 });

        const url = new URL(page.url());
        assert.equal(url.pathname, '/', 'Should redirect to /');
        await ctx.close();
    });

    await check('D05b: missing status redirects to home', async () => {
        const ctx  = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        await localOnly(ctx);
        const page = await ctx.newPage();
        await page.goto(origin + '/account-deleted', { waitUntil: 'networkidle' });
        await page.waitForFunction(() => document.body && document.body.children.length > 0, { timeout: 8000 });

        const url = new URL(page.url());
        assert.equal(url.pathname, '/', 'Should redirect to /');
        await ctx.close();
    });

    // ── D06: URL cleaned after load ───────────────────────────────────────────
    await check('D06: URL cleaned to /account-deleted (no query params)', async () => {
        const ctx  = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await openDeletedPage(ctx, 'deleted', 'ko');

        const url = new URL(page.url());
        assert.equal(url.pathname, '/account-deleted', 'Path should be /account-deleted');
        assert.equal(url.search, '', 'Query params should be cleared');
        await ctx.close();
    });

    // ── D07: Feedback form — skip hides form ─────────────────────────────────
    await check('D07: feedback skip button hides form', async () => {
        const ctx  = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await openDeletedPage(ctx, 'deleted', 'ko');

        // textarea should be visible initially
        await page.waitForSelector('textarea', { timeout: 3000 });

        // click skip
        await page.getByRole('button', { name: '건너뛰기' }).click();

        // textarea should disappear
        const hasTextarea = await page.$('textarea');
        assert.equal(hasTextarea, null, 'textarea should be hidden after skip');
        await snap(page, 'D07-feedback-skip');
        await ctx.close();
    });

    // ── D08: Feedback form — text + submit shows thanks ───────────────────────
    await check('D08: feedback submit shows thanks message', async () => {
        const ctx  = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await openDeletedPage(ctx, 'deleted', 'ko');

        await page.waitForSelector('textarea', { timeout: 3000 });
        await page.fill('textarea', '더 나은 서비스가 되기를 바랍니다.');
        await page.getByRole('button', { name: '의견 보내기' }).click();

        const bodyText = await page.textContent('body');
        assert.ok(bodyText.includes('소중한 의견 감사합니다'), 'Thanks message not shown');
        await snap(page, 'D08-feedback-submitted');
        await ctx.close();
    });

    // ── D09: Home button links to / ───────────────────────────────────────────
    await check('D09: home button href is /', async () => {
        const ctx  = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await openDeletedPage(ctx, 'deleted', 'ko');

        // Find the home CTA anchor by text content (홈으로 돌아가기)
        const href = await page.evaluate(() => {
            const a = Array.from(document.querySelectorAll('a')).find(el =>
                el.textContent.includes('홈으로') || el.textContent.includes('Return to home')
            );
            return a?.getAttribute('href') ?? null;
        });
        assert.equal(href, '/', 'Home button href should be /');
        await ctx.close();
    });

    // ── D10: Mobile viewport ─────────────────────────────────────────────────
    await check('D10: mobile viewport renders correctly', async () => {
        const ctx  = await browser.newContext({ viewport: { width: 390, height: 844 } }); // iPhone 14
        const page = await openDeletedPage(ctx, 'deleted', 'ko');
        await snap(page, 'D10-mobile-deleted-ko');

        const bodyText = await page.textContent('body');
        assert.ok(bodyText.includes('함께해 주셔서 감사합니다'), 'Mobile KO title missing');
        assert.ok(bodyText.includes('홈으로 돌아가기'), 'Mobile KO home button missing');
        await ctx.close();
    });

    await check('D10b: mobile viewport pending EN renders correctly', async () => {
        const ctx  = await browser.newContext({ viewport: { width: 390, height: 844 } });
        const page = await openDeletedPage(ctx, 'pending', 'en');
        await snap(page, 'D10b-mobile-pending-en');

        const bodyText = await page.textContent('body');
        assert.ok(bodyText.includes('Deletion in progress'), 'Mobile EN pending badge missing');
        await ctx.close();
    });

    // ── D11: auth.js deleteAccount() success → redirect to /account-deleted?status=deleted
    await check('D11: deleteAccount() success redirects to /account-deleted?status=deleted (KO)', async () => {
        deleteAccountResponse = { ok: true };
        const ctx  = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await openApp(ctx, 'ko');

        let capturedUrl = null;
        await page.route((url) => url.href.includes('account-deleted'), async route => {
            capturedUrl = route.request().url();
            await route.abort('aborted');
        });

        await page.evaluate(() => {
            auth.currentUser = {
                uid: 'qa-delete-test',
                email: 'qa@test.com',
                getIdToken: async () => 'fake-token'
            };
            i18n.currentLanguage = 'ko';
            window.confirm = () => true;
            deleteAccount();
        });

        // Wait for auth.signOut() to actually be called (after fetch completes)
        await page.waitForFunction(() => window.__signOutPending === true, { timeout: 5000 });
        await page.evaluate(() => window.__resolveSignOut());
        await new Promise(r => setTimeout(r, 500));

        assert.ok(capturedUrl !== null, 'No redirect occurred');
        const u = new URL(capturedUrl);
        assert.equal(u.pathname, '/account-deleted', 'Wrong redirect path');
        assert.equal(u.searchParams.get('status'), 'deleted', 'Wrong status param');
        assert.equal(u.searchParams.get('lang'), 'ko', 'Wrong lang param');
        await ctx.close();
    });

    await check('D11b: deleteAccount() success redirects with lang=en', async () => {
        deleteAccountResponse = { ok: true };
        const ctx  = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await openApp(ctx, 'en');

        let capturedUrl = null;
        await page.route((url) => url.href.includes('account-deleted'), async route => {
            capturedUrl = route.request().url();
            await route.abort('aborted');
        });

        await page.evaluate(() => {
            auth.currentUser = {
                uid: 'qa-delete-en',
                email: 'qa@test.com',
                getIdToken: async () => 'fake-token'
            };
            i18n.currentLanguage = 'en';
            window.confirm = () => true;
            deleteAccount();
        });

        await page.waitForFunction(() => window.__signOutPending === true, { timeout: 5000 });
        await page.evaluate(() => window.__resolveSignOut());
        await new Promise(r => setTimeout(r, 500));

        assert.ok(capturedUrl !== null, 'No redirect occurred');
        const u = new URL(capturedUrl);
        assert.equal(u.searchParams.get('status'), 'deleted', 'Wrong status');
        assert.equal(u.searchParams.get('lang'), 'en', 'Wrong lang');
        await ctx.close();
    });

    // ── D12: deleteAccount() deletion_pending → redirect to /account-deleted?status=pending
    await check('D12: deleteAccount() deletion_pending redirects to status=pending', async () => {
        deleteAccountResponse = { ok: false, error: 'deletion_pending' };
        const ctx  = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await openApp(ctx, 'ko');

        let capturedUrl = null;
        await page.route((url) => url.href.includes('account-deleted'), async route => {
            capturedUrl = route.request().url();
            await route.abort('aborted');
        });

        await page.evaluate(() => {
            auth.currentUser = {
                uid: 'qa-pending-test',
                email: 'qa@test.com',
                getIdToken: async () => 'fake-token'
            };
            i18n.currentLanguage = 'ko';
            window.confirm = () => true;
            deleteAccount();
        });

        // deletion_pending path also calls auth.signOut() — wait for it
        await page.waitForFunction(() => window.__signOutPending === true, { timeout: 5000 });
        await page.evaluate(() => window.__resolveSignOut());
        await new Promise(r => setTimeout(r, 500));

        assert.ok(capturedUrl !== null, 'No redirect occurred for deletion_pending');
        const u = new URL(capturedUrl);
        assert.equal(u.pathname, '/account-deleted', 'Wrong redirect path');
        assert.equal(u.searchParams.get('status'), 'pending', 'Wrong status param');
        await ctx.close();
    });

    // ── D13: subscription_active → alert, no redirect ────────────────────────
    await check('D13: subscription_active shows alert, does not redirect', async () => {
        deleteAccountResponse = { ok: false, error: 'subscription_active' };
        const ctx  = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await openApp(ctx, 'ko');

        let redirected = false;
        await page.route((url) => url.href.includes('account-deleted'), async route => {
            redirected = true;
            await route.abort('aborted');
        });

        let alertMessage = null;
        page.on('dialog', async dialog => {
            alertMessage = dialog.message();
            await dialog.accept();
        });

        await page.evaluate(() => {
            auth.currentUser = {
                uid: 'qa-sub-test',
                email: 'qa@test.com',
                getIdToken: async () => 'fake-token'
            };
            i18n.currentLanguage = 'ko';
            window.confirm = () => true;
            deleteAccount();
        });

        await new Promise(r => setTimeout(r, 1000));

        assert.ok(!redirected, 'Should NOT redirect on subscription_active');
        assert.ok(alertMessage !== null, 'Alert should have been shown');
        assert.ok(alertMessage.includes('구독'), 'Alert should mention subscription');
        await ctx.close();
    });

    // ── D14: recent_login_required → alert, no redirect ──────────────────────
    await check('D14: recent_login_required shows alert, does not redirect', async () => {
        deleteAccountResponse = { ok: false, error: 'recent_login_required' };
        const ctx  = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await openApp(ctx, 'ko');

        let redirected = false;
        await page.route((url) => url.href.includes('account-deleted'), async route => {
            redirected = true;
            await route.abort('aborted');
        });

        let alertMessage = null;
        page.on('dialog', async dialog => {
            alertMessage = dialog.message();
            await dialog.accept();
        });

        await page.evaluate(() => {
            auth.currentUser = {
                uid: 'qa-relogin-test',
                email: 'qa@test.com',
                getIdToken: async () => 'fake-token'
            };
            i18n.currentLanguage = 'ko';
            window.confirm = () => true;
            deleteAccount();
        });

        await new Promise(r => setTimeout(r, 1000));

        assert.ok(!redirected, 'Should NOT redirect on recent_login_required');
        assert.ok(alertMessage !== null, 'Alert should be shown');
        assert.ok(alertMessage.includes('로그인') || alertMessage.includes('sign'), 'Alert should mention re-login');
        await ctx.close();
    });

    // ── D15: Neo AI result cleared on successful deletion ─────────────────────
    await check('D15: Neo AI result cleared on deleteAccount() success', async () => {
        deleteAccountResponse = { ok: true };
        const ctx  = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await openApp(ctx, 'ko');

        // suppress redirect
        await page.route((url) => url.href.includes('account-deleted'), async route => {
            await route.abort('aborted');
        });

        // inject fake Neo AI result
        await page.evaluate(() => {
            const el = document.createElement('div');
            el.id = 'neoSearchResult';
            el.textContent = 'AI 분석 결과입니다.';
            el.style.display = 'block';
            document.body.appendChild(el);
        });

        await page.evaluate(() => {
            auth.currentUser = {
                uid: 'qa-neo-clear-test',
                email: 'qa@test.com',
                getIdToken: async () => 'fake-token'
            };
            i18n.currentLanguage = 'ko';
            window.confirm = () => true;
            deleteAccount();
        });

        await page.waitForFunction(() => typeof window.__resolveSignOut === 'function', { timeout: 3000 });
        await page.evaluate(() => window.__resolveSignOut());
        await new Promise(r => setTimeout(r, 500));

        const neoText = await page.evaluate(() =>
            document.getElementById('neoSearchResult')?.textContent ?? 'cleared'
        );
        assert.ok(
            neoText === '' || neoText === 'cleared',
            'Neo AI result should be cleared on deletion, found: ' + neoText
        );
        await ctx.close();
    });

} finally {
    await browser?.close();
    server.close();
}

// ── Summary ───────────────────────────────────────────────────────────────────
const passed = results.filter(r => r.pass).length;
const failed = results.filter(r => !r.pass).length;
console.log('\n─────────────────────────────────────────────────────────────────────────────');
console.log(`Account Deletion UX: ${passed}/${results.length} passed${failed ? ' (' + failed + ' failed)' : ''}`);
if (failed) {
    console.log('\nFailed tests:');
    results.filter(r => !r.pass).forEach(r => console.log('  FAIL  ' + r.name + '\n        ' + r.error));
    process.exit(1);
}
