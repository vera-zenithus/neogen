/**
 * NeoGen Logout Regression Test
 * ─────────────────────────────────────────────────────────────────────────────
 * Covers all 9 security / UX requirements:
 *
 *  L01-L02  signOut uses window.location.replace() with correct params (KO/EN)
 *  L03-L06  Landing page banner text, URL cleanup, auto-hide
 *  L07-L09  signOut failure toast (KO/EN), confirm-cancel stays on app
 *  L10-L13  BFCache pageshow: data cleared before auth re-verify (desktop/mobile)
 *           BFCache: login modal shown when logged out
 *           BFCache: re-login attempted when still logged in
 *  L14      A/B account ledger isolation (financial data)
 *  L15      Neo AI result cleared on onUserLoggedOut()
 *  L16-L17  Mobile signOut redirect + landing banner
 *  L18      Data persistence after reload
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
const dist   = fileURLToPath(new URL('../dist/', import.meta.url));
const ssDir  = fileURLToPath(new URL('./screenshots/logout/', import.meta.url));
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

// ── Firebase mock (controllable signOut promise) ──────────────────────────────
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
        });
    }
};

window.__resolveSignOut = () => {
    if (_signOutResolve) { _signOutResolve(); _signOutResolve = null; }
};
window.__rejectSignOut = (msg) => {
    if (_signOutReject)  { _signOutReject(new Error(msg || 'sign-out-failed')); _signOutReject = null; }
};

const db = {};
const googleProvider = {};
`;

// ── Local test server (serves from dist/) ────────────────────────────────────
const server = createServer(async (req, res) => {
    try {
        if (req.method !== 'GET') { res.writeHead(405); return res.end(); }
        const path = new URL(req.url, 'http://localhost').pathname;

        // Mock API
        if (path === '/api/config') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ sales_enabled: false, paddle_ready: false, toss_ready: false, country_code: 'US' }));
        }
        // Firebase mock
        if (path === '/app/modules/firebase-config.js') {
            res.writeHead(200, { 'Content-Type': 'text/javascript' });
            return res.end(FIREBASE_MOCK);
        }
        // Static files from dist/
        const filePath = path.endsWith('/') ? path + 'index.html' : path;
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

// Allow only local origin + allowed CDN libraries (same policy as browser-release.test.mjs)
function routePolicy(context) {
    return context.route('**/*', async route => {
        const u    = new URL(route.request().url());
        const local = u.origin === origin && route.request().method() === 'GET';
        const cdn   = u.origin === 'https://cdnjs.cloudflare.com' && route.request().method() === 'GET' &&
            ['/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', '/ajax/libs/xlsx/0.18.5/xlsx.full.min.js']
                .includes(u.pathname);
        if (local || cdn) await route.continue(); else await route.abort();
    });
}

// Open app page, wait for it to be ready
async function openApp(context, lang = 'ko') {
    await routePolicy(context);
    const page = await context.newPage();
    await page.goto(origin + '/app/?lang=' + lang, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() =>
        typeof accounts !== 'undefined' && accounts.length > 0 &&
        document.querySelector('#smart-input')?.children.length > 0
    );
    return page;
}

// Open landing page (React build)
async function openLanding(context, search = '') {
    const page = await context.newPage();
    await page.route('**/*', async route => {
        if (new URL(route.request().url()).origin === origin) await route.continue();
        else await route.abort();
    });
    await page.goto(origin + '/?' + search, { waitUntil: 'networkidle' });
    // Wait for React render
    await page.waitForFunction(() => document.body && document.body.children.length > 0, { timeout: 8000 });
    return page;
}

// Intercept the first navigation request matching a predicate; abort it.
// Returns the captured URL (or null on timeout).
async function captureNavigation(page, predicate, timeoutMs = 3000) {
    return new Promise(resolve => {
        const timer = setTimeout(() => { resolve(null); }, timeoutMs);
        page.once('request', req => {
            if (req.isNavigationRequest() && predicate(req.url())) {
                clearTimeout(timer);
                resolve(req.url());
            }
        });
    });
}

// ══════════════════════════════════════════════════════════════════════════════
let browser;
try {
    browser = await chromium.launch({ headless: true });

    // ── L01-L02: signOut redirect uses replace() with correct params ─────────
    for (const lang of ['ko', 'en']) {
        await check(`L0${lang === 'ko' ? 1 : 2}: signOut redirect — replace() params correct [${lang}]`, async () => {
            const ctx  = await browser.newContext({ viewport: { width: 1440, height: 900 } });
            const page = await openApp(ctx, lang);

            // Add page-level route to intercept the redirect navigation
            let capturedUrl = null;
            await page.route((url) => url.href.includes('loggedout=1'), async route => {
                capturedUrl = route.request().url();
                await route.abort('aborted');
            });

            await page.evaluate(l => {
                auth.currentUser = { uid: 'qa-test', email: 'qa@test.com', displayName: 'QA' };
                i18n.currentLanguage = l;
                window.confirm = () => true;
                signOut(); // async — suspends at await auth.signOut()
            }, lang);

            // Resolve the pending signOut promise → signOut() continues → calls replace()
            await page.evaluate(() => window.__resolveSignOut());
            await new Promise(r => setTimeout(r, 800));

            assert.ok(capturedUrl !== null, 'No redirect navigation captured');
            assert.ok(capturedUrl.includes('loggedout=1'), 'URL missing loggedout=1');
            assert.ok(capturedUrl.includes('lang=' + encodeURIComponent(lang)),
                `URL missing lang=${lang}, got: ${capturedUrl}`);

            await snap(page, `L0${lang === 'ko' ? 1 : 2}-signout-redirect-${lang}`);
            await ctx.close();
        });
    }

    // ── L03-L04: Landing banner text (KO / EN) ───────────────────────────────
    const bannerCases = [
        { tag: 'L03', lang: 'ko', expected: '안전하게 로그아웃되었습니다.', absent: 'safely signed' },
        { tag: 'L04', lang: 'en', expected: 'You have been safely signed out.', absent: '안전하게' },
    ];
    for (const { tag, lang, expected, absent } of bannerCases) {
        await check(`${tag}: Landing banner text correct [${lang}]`, async () => {
            const ctx  = await browser.newContext({ viewport: { width: 1440, height: 900 } });
            const page = await openLanding(ctx, `loggedout=1&lang=${lang}`);

            await page.waitForFunction(
                (txt) => document.body.innerText.includes(txt),
                expected,
                { timeout: 6000 }
            );

            const bodyText = await page.evaluate(() => document.body.innerText);
            assert.ok(bodyText.includes(expected),     `Banner text missing: "${expected}"`);
            assert.ok(!bodyText.includes(absent),       `Wrong language shown: "${absent}"`);

            await snap(page, `${tag}-banner-${lang}`);
            await ctx.close();
        });
    }

    // ── L05: Landing banner URL cleaned immediately ───────────────────────────
    await check('L05: Landing banner cleans ?loggedout from URL immediately', async () => {
        const ctx  = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await openLanding(ctx, 'loggedout=1&lang=ko');
        // Banner appears → URL should already be clean
        await page.waitForFunction(() => document.body.innerText.includes('안전하게'), { timeout: 6000 });
        const search = await page.evaluate(() => window.location.search);
        assert.equal(search, '', `URL not cleaned: "${search}"`);
        await ctx.close();
    });

    // ── L06: Landing banner auto-hides after 4 s ─────────────────────────────
    await check('L06: Landing banner auto-hides after 4 s', async () => {
        const ctx  = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await openLanding(ctx, 'loggedout=1&lang=ko');
        await page.waitForFunction(() => document.body.innerText.includes('안전하게'), { timeout: 6000 });
        await new Promise(r => setTimeout(r, 4300)); // slightly more than 4 s
        const still = await page.evaluate(() => document.body.innerText.includes('안전하게'));
        assert.equal(still, false, 'Banner should have auto-hidden after 4 s');
        await ctx.close();
    });

    // ── L07-L08: signOut failure shows retry bubble, no redirect ─────────────
    for (const lang of ['ko', 'en']) {
        const tag = lang === 'ko' ? 'L07' : 'L08';
        const expectText = lang === 'ko' ? '로그아웃에 실패' : 'Sign-out failed';
        await check(`${tag}: signOut failure — retry bubble shown, no redirect [${lang}]`, async () => {
            const ctx  = await browser.newContext({ viewport: { width: 1440, height: 900 } });
            const page = await openApp(ctx, lang);
            let redirectHappened = false;
            await page.route((url) => url.href.includes('loggedout=1'), async route => {
                redirectHappened = true;
                await route.abort('aborted');
            });
            await page.evaluate(l => {
                auth.currentUser = { uid: 'qa-test' };
                i18n.currentLanguage = l;
                window.confirm = () => true;
                signOut();
            }, lang);
            // Reject the signOut promise
            await page.evaluate(() => window.__rejectSignOut('network error'));
            await new Promise(r => setTimeout(r, 600));
            const bubbleText = await page.evaluate(
                () => document.getElementById('neoBubble')?.textContent ?? ''
            );
            assert.ok(
                bubbleText.includes(expectText),
                `Bubble text missing "${expectText}", got: "${bubbleText}"`
            );
            assert.equal(redirectHappened, false, 'Must NOT redirect on failure');
            await snap(page, `${tag}-failure-bubble-${lang}`);
            await ctx.close();
        });
    }

    // ── L09: signOut confirm cancel stays on app ──────────────────────────────
    await check('L09: signOut confirm cancel — stays on app, no redirect', async () => {
        const ctx  = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await openApp(ctx, 'ko');
        let redirectHappened = false;
        await page.route((url) => url.href.includes('loggedout=1'), async route => {
            redirectHappened = true;
            await route.abort('aborted');
        });
        await page.evaluate(() => {
            auth.currentUser = { uid: 'qa-test' };
            window.confirm = () => false; // user cancels
            signOut();
        });
        await new Promise(r => setTimeout(r, 400));
        assert.equal(redirectHappened, false, 'Must NOT redirect when cancel pressed');
        // Page is still functional
        const appStillVisible = await page.evaluate(
            () => document.getElementById('smart-input') !== null
        );
        assert.equal(appStillVisible, true, 'App should still be visible');
        await ctx.close();
    });

    // ── L10-L11: BFCache pageshow — data cleared before auth re-verified ─────
    for (const [tag, viewport, device] of [
        ['L10', { width: 1440, height: 900 }, 'desktop'],
        ['L11', { width: 390,  height: 844 }, 'mobile'],
    ]) {
        await check(`${tag}: BFCache pageshow(persisted=true) clears sensitive data instantly [${device}]`, async () => {
            const ctx  = await browser.newContext({ viewport });
            const page = await openApp(ctx, 'ko');

            // Simulate a logged-in user with private data
            await page.evaluate(() => {
                auth.currentUser = { uid: 'qa-bfcache', email: 'x@test.com', displayName: 'BF' };
                selectLedgerOwner('qa-bfcache');
                ledgerReady = true;
                journalEntries = [{ id: 1, description: 'BFCache Private Data', entries: [] }];
                // Also inject Neo AI result
                const neo = document.getElementById('neoSearchResult');
                if (neo) { neo.textContent = 'BFCache Private AI'; neo.style.setProperty('display','block','important'); }
                updateHeaderAuthState(true);
            });

            const before = await page.evaluate(() => ({
                entries: journalEntries.length,
                neoText: document.getElementById('neoSearchResult')?.textContent ?? '',
            }));
            assert.equal(before.entries, 1,                  'Precondition: entries populated');
            assert.equal(before.neoText, 'BFCache Private AI', 'Precondition: Neo result populated');

            // Now user has logged out elsewhere; BFCache restores the page with auth.currentUser = null
            await page.evaluate(() => {
                auth.currentUser = null; // already signed out
                // Simulate BFCache restore
                window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
            });
            await new Promise(r => setTimeout(r, 400));

            const after = await page.evaluate(() => ({
                entries:  journalEntries.length,
                plan:     window.userPlan,
                neoText:  document.getElementById('neoSearchResult')?.textContent ?? '',
                headerLogin: getComputedStyle(document.getElementById('headerLoginBtn')).display !== 'none',
            }));

            assert.equal(after.entries, 0,     'Journal entries must be cleared');
            assert.equal(after.plan, 'free',   'userPlan must be free');
            assert.equal(after.neoText, '',    'Neo AI result must be cleared');
            assert.equal(after.headerLogin, true, 'Login button must be visible (logged-out header state)');

            await snap(page, `${tag}-bfcache-cleared-${device}`);
            await ctx.close();
        });
    }

    // ── L12: BFCache triggers openLoginModal when logged out ─────────────────
    await check('L12: BFCache pageshow opens login modal when auth.currentUser is null', async () => {
        const ctx  = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await openApp(ctx, 'ko');
        await page.evaluate(() => {
            auth.currentUser = null;
            window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
        });
        await new Promise(r => setTimeout(r, 400));
        const loginModalVisible = await page.evaluate(() => {
            const m = document.getElementById('loginScreen');
            return m ? getComputedStyle(m).display !== 'none' : false;
        });
        assert.equal(loginModalVisible, true, 'Login modal must open after BFCache restore with no user');
        await ctx.close();
    });

    // ── L13: BFCache triggers onUserLoggedIn when still logged in ─────────────
    await check('L13: BFCache pageshow re-initialises data when auth.currentUser is still set', async () => {
        const ctx  = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await openApp(ctx, 'ko');
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.evaluate(() => {
            // User is still logged in (did not sign out)
            auth.currentUser = {
                uid: 'qa-still-in', email: 's@test.com',
                displayName: 'Still',  photoURL: null,
                getIdToken: async () => 'mock-token',
            };
            window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
        });
        await new Promise(r => setTimeout(r, 600));
        // Should NOT show login modal
        const modalShown = await page.evaluate(() => {
            const m = document.getElementById('loginScreen');
            return m ? getComputedStyle(m).display !== 'none' : false;
        });
        assert.equal(modalShown, false, 'Login modal must NOT show when user is still logged in');
        // No uncaught JS errors
        assert.deepEqual(errors, [], 'No uncaught JS errors during BFCache restore');
        await ctx.close();
    });

    // ── L14: A/B account ledger isolation ────────────────────────────────────
    await check('L14: A/B account ledger isolation — B cannot read A financial data', async () => {
        const ctx  = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await openApp(ctx, 'ko');
        const result = await page.evaluate(() => {
            // Write A's private data
            selectLedgerOwner('qa-user-A');
            ledgerReady = true;
            journalEntries = [
                { id: 1, description: 'A_PRIVATE_ENTRY', entries: [{ account: '101', debit: true, credit: false, amount: 100 }] }
            ];
            saveLocalLedger();

            // Switch to B — load B's ledger
            selectLedgerOwner('qa-user-B');
            ledgerReady = true;
            loadData(); // loads B's snapshot (empty)

            const bSeesA  = journalEntries.some(e => e.description === 'A_PRIVATE_ENTRY');
            const bEmpty  = journalEntries.length === 0;

            // Verify B can write its own data without touching A
            journalEntries = [{ id: 1, description: 'B_PRIVATE_ENTRY', entries: [] }];
            saveLocalLedger();
            selectLedgerOwner('qa-user-A');
            ledgerReady = true;
            loadData();
            const aRestored = journalEntries.length === 1 && journalEntries[0].description === 'A_PRIVATE_ENTRY';

            // Cleanup
            for (const owner of ['uid:qa-user-A', 'uid:qa-user-B'])
                localStorage.removeItem(ledgerStorageKey('snapshot', owner));
            selectLedgerOwner(null); loadData(); updateAllPages();

            return { bSeesA, bEmpty, aRestored };
        });
        assert.equal(result.bSeesA,   false, 'B must not see A\'s financial data');
        assert.equal(result.bEmpty,   true,  'B ledger starts empty');
        assert.equal(result.aRestored, true,  'A data unaffected by B write');
        await ctx.close();
    });

    // ── L15: Neo AI result cleared on onUserLoggedOut() ──────────────────────
    await check('L15: Neo AI result cleared on onUserLoggedOut()', async () => {
        const ctx  = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await openApp(ctx, 'ko');
        // Inject a fake AI result
        await page.evaluate(() => {
            const r = document.getElementById('neoSearchResult');
            if (!r) throw new Error('#neoSearchResult not found');
            r.textContent = 'PRIVATE_AI_RESPONSE';
            r.style.setProperty('display', 'block', 'important');
            if (typeof neoContext !== 'undefined') neoContext.userActions = ['some-action'];
        });
        const before = await page.evaluate(
            () => document.getElementById('neoSearchResult')?.textContent
        );
        assert.equal(before, 'PRIVATE_AI_RESPONSE', 'Precondition: AI result injected');

        // Call the logout handler directly
        await page.evaluate(() => { auth.currentUser = null; onUserLoggedOut(); });

        const after = await page.evaluate(() => ({
            text:         document.getElementById('neoSearchResult')?.textContent ?? '',
            userActions:  typeof neoContext !== 'undefined' ? neoContext.userActions.length : -1,
        }));
        assert.equal(after.text, '',       'Neo AI result text must be cleared');
        assert.equal(after.userActions, 0, 'neoContext.userActions must be reset');
        await ctx.close();
    });

    // ── L16-L17: Mobile viewport – signOut redirect + landing banner ──────────
    await check('L16: Mobile signOut redirect — replace() with correct params', async () => {
        const ctx  = await browser.newContext({ viewport: { width: 390, height: 844 } });
        const page = await openApp(ctx, 'ko');
        let capturedUrl = null;
        await page.route((url) => url.href.includes('loggedout=1'), async route => {
            capturedUrl = route.request().url();
            await route.abort('aborted');
        });
        await page.evaluate(() => {
            auth.currentUser = { uid: 'qa-mobile' };
            i18n.currentLanguage = 'ko';
            window.confirm = () => true;
            signOut();
        });
        await page.evaluate(() => window.__resolveSignOut());
        await new Promise(r => setTimeout(r, 800));
        assert.ok(capturedUrl?.includes('loggedout=1'), `Mobile redirect not captured: ${capturedUrl}`);
        assert.ok(capturedUrl?.includes('lang=ko'),     `Mobile redirect missing lang param: ${capturedUrl}`);
        await snap(page, 'L16-mobile-signout-redirect');
        await ctx.close();
    });

    await check('L17: Mobile landing banner shows and cleans URL', async () => {
        const ctx  = await browser.newContext({ viewport: { width: 390, height: 844 } });
        const page = await openLanding(ctx, 'loggedout=1&lang=ko');
        await page.waitForFunction(
            () => document.body.innerText.includes('안전하게'),
            { timeout: 6000 }
        );
        const search = await page.evaluate(() => window.location.search);
        assert.equal(search, '', 'Mobile URL must be cleaned after banner shows');
        await snap(page, 'L17-mobile-landing-banner');
        await ctx.close();
    });

    // ── L18: Data persists after page reload ──────────────────────────────────
    await check('L18: Guest ledger data persists after page reload', async () => {
        const ctx  = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await openApp(ctx, 'ko');
        await page.evaluate(() => {
            journalEntries = [{ id: 1, description: 'ReloadTest', entries: [] }];
            saveLocalLedger();
        });
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() =>
            typeof journalEntries !== 'undefined' && journalEntries.length > 0
        );
        const count = await page.evaluate(() => journalEntries.length);
        assert.equal(count, 1, 'Data must persist across reload');
        await ctx.close();
    });

} finally {
    if (browser) await browser.close();
    await new Promise(r => server.close(r));
}

// ── Summary ───────────────────────────────────────────────────────────────────
const failed = results.filter(r => !r.pass);
console.log('');
console.log('Logout Regression: ' + (results.length - failed.length) + '/' + results.length + ' passed.');
if (failed.length) {
    console.error('Failed:');
    failed.forEach(f => console.error('  ✗ ' + f.name + '\n    ' + f.error));
}
console.log('Scope: dist build, Firebase mocked, navigations intercepted. No real auth or billing.');
if (failed.length) process.exitCode = 1;
