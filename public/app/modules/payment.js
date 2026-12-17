// === NeoGen: Payment Module (Paddle + 토스페이먼츠 보존) ===
// 클라이언트 토큰/키는 /api/config 에서 로드한다 (Vite public 폴더는 env 주입 불가).
// 시크릿 키는 절대 여기에 넣지 말고 Vercel 환경변수에만 넣는다.

const PADDLE_SDK_URL = 'https://cdn.paddle.com/paddle/v2/paddle.js';
const TOSS_SDK_URL   = 'https://js.tosspayments.com/v2/standard';

let PADDLE_CLIENT_TOKEN  = '';
let PADDLE_ENVIRONMENT   = '';
let PADDLE_PRICE_MONTHLY = '';
let PADDLE_PRICE_YEARLY  = '';
let TOSS_CLIENT_KEY      = '';

// Paddle 가격 미리보기 결과 (국가별 현지화)
let _paddlePriceMonthly = '';
let _paddlePriceYearly  = '';

// 서버 판매 활성화 스위치 (/api/config → sales_enabled)
// fail-closed: 설정 로드 실패 시 false 유지
let _serverSalesEnabled = false;

function isPaddleReady() {
    return PADDLE_CLIENT_TOKEN.length > 0 && PADDLE_ENVIRONMENT.length > 0
        && PADDLE_PRICE_MONTHLY.length > 0 && PADDLE_PRICE_YEARLY.length > 0;
}

function isTossReady() {
    return typeof TOSS_CLIENT_KEY === 'string'
        && TOSS_CLIENT_KEY.length > 0
        && !TOSS_CLIENT_KEY.includes('REPLACE_ME');
}

// 앱 초기화 시 한 번 로드 (캐시됨)
(async function loadConfig() {
    try {
        const res = await fetch('/api/config');
        if (!res.ok) return;
        let cfg;
        try { cfg = await res.json(); } catch { return; }

        // Paddle
        if (cfg.paddle_client_token)  PADDLE_CLIENT_TOKEN  = cfg.paddle_client_token;
        if (cfg.paddle_environment)   PADDLE_ENVIRONMENT   = cfg.paddle_environment;
        if (cfg.paddle_price_monthly) PADDLE_PRICE_MONTHLY = cfg.paddle_price_monthly;
        if (cfg.paddle_price_yearly)  PADDLE_PRICE_YEARLY  = cfg.paddle_price_yearly;

        // Toss (보존)
        if (cfg.toss_client_key) TOSS_CLIENT_KEY = cfg.toss_client_key;

        // 서버 판매 스위치: 명시적으로 false인 경우에만 차단, 그 외(true/undefined) → 허용
        // fail-closed 보장: res.ok 실패나 예외 시 default false 유지
        _serverSalesEnabled = cfg.sales_enabled !== false;

        if (isPaddleReady()) {
            await loadPaddleSdk();
            initPaddleSetup();
            fetchPaddlePrices().catch(() => {}); // 가격 미리보기 (실패해도 무시)
        }
    } catch (e) {
        console.warn('[payment] 설정 로드 실패:', e?.message);
    }
})();

// ── Paddle SDK 로드 ──────────────────────────────
function loadPaddleSdk() {
    if (window.Paddle) return Promise.resolve();
    return new Promise((resolve, reject) => {
        const el = document.createElement('script');
        el.src = PADDLE_SDK_URL;
        el.onload = () => resolve();
        el.onerror = () => reject(new Error('Paddle 모듈을 불러오지 못했어요.'));
        document.head.appendChild(el);
    });
}

function initPaddleSetup() {
    if (!window.Paddle) return;
    if (PADDLE_ENVIRONMENT === 'sandbox') {
        Paddle.Environment.set('sandbox');
    }
    Paddle.Setup({
        token: PADDLE_CLIENT_TOKEN,
        eventCallback(data) {
            if (data.name === 'checkout.completed') {
                _onPaddleCheckoutCompleted(data.data);
            }
        },
    });
}

// ── Paddle 가격 미리보기 ──────────────────────────────
async function fetchPaddlePrices() {
    if (!PADDLE_PRICE_MONTHLY || !PADDLE_PRICE_YEARLY) return;
    try {
        const res = await fetch('/api/paddle-price-preview', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ priceIds: [PADDLE_PRICE_MONTHLY, PADDLE_PRICE_YEARLY] }),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!data.ok || !Array.isArray(data.items)) return;

        for (const item of data.items) {
            const formatted = item.formattedTotals?.total;
            if (!formatted) continue;
            if (item.priceId === PADDLE_PRICE_MONTHLY) _paddlePriceMonthly = formatted;
            if (item.priceId === PADDLE_PRICE_YEARLY)  _paddlePriceYearly  = formatted;
        }

        // 현재 선택된 플랜에 맞게 가격 UI 갱신
        const currentPlan = window._upgradePlan || 'pro_monthly';
        _updatePriceUI(currentPlan === 'pro_yearly' ? 'yearly' : 'monthly');
    } catch (e) {
        console.warn('[payment] 가격 미리보기 실패:', e?.message);
    }
}

function _updatePriceUI(period) {
    // 월간 카드 가격: Paddle 현지화 가격 우선, 없으면 USD 기준가
    const priceMonthlyEl = document.getElementById('priceMonthly');
    if (priceMonthlyEl && _paddlePriceMonthly) {
        priceMonthlyEl.textContent = _paddlePriceMonthly;
    }
    // 연간 카드: 월 환산 $8.25 — 정적 표시 (Paddle 연간 총액은 yearly_desc에 명시)
}

window._upgradePlan = 'pro_monthly';

// ── 월간/연간 플랜 카드 선택 ──────────────────────────────
function setUpgradePeriod(period) {
    const isMonthly = period === 'monthly';
    window._upgradePlan = isMonthly ? 'pro_monthly' : 'pro_yearly';

    const cardMonthly = document.getElementById('planCardMonthly');
    const cardYearly  = document.getElementById('planCardYearly');

    if (cardMonthly) cardMonthly.style.borderColor = isMonthly ? '#0E7490' : '#E5E7EB';
    if (cardYearly)  cardYearly.style.borderColor  = isMonthly ? '#E5E7EB' : '#0E7490';
}

// ── 결제 시작 ──────────────────────────────
// 통신판매업 신고번호가 나오기 전에는 실제 판매를 열지 않는다. 신고번호를 받으면 true 로 바꾸고 배포.
const SALES_OPEN = true;

async function startCheckout(plan) {
    if (!SALES_OPEN || !_serverSalesEnabled) {
        closeUpgradeModal();
        showNeoBubble(i18n.t('pay.sales_soon'), 5000);
        return;
    }
    if (!currentUser) {
        closeUpgradeModal();
        openLoginModal();
        return;
    }
    if (window.userPlan === 'pro' || window.userPlan === 'organization') {
        closeUpgradeModal();
        openCustomerPortal();
        return;
    }
    if (isPaddleReady()) {
        // Paddle이 설정된 경우: SDK 미로드 시 오류 표시 (Toss 자동 폴백 금지)
        if (!window.Paddle) {
            showNeoBubble(i18n.t('pay.module_error'), 4000);
            return;
        }
        await _startPaddleCheckout(plan);
    } else if (isTossReady()) {
        showCheckoutMethodModal(plan);
    } else {
        await startBankTransfer(plan);
    }
}

// ── Paddle Checkout ──────────────────────────────
async function _startPaddleCheckout(plan) {
    // 1) 서버에서 체크아웃 세션 발급 (서버가 uid·priceId 검증 — 클라이언트 전달값 신뢰 금지)
    let sessionId, priceId, paddleTxnId;
    try {
        const idToken = await currentUser.getIdToken();
        const res = await fetch('/api/paddle-checkout-prepare', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
            body: JSON.stringify({ plan }),
        });
        let data;
        try { data = await res.json(); } catch { throw new Error(`서버 응답 오류 (${res.status})`); }
        if (!res.ok) throw new Error(data?.error || '결제 세션을 만들지 못했어요.');
        if (!data.sessionId || !data.priceId) throw new Error('결제 세션 응답이 올바르지 않아요.');
        sessionId    = data.sessionId;
        priceId      = data.priceId;
        paddleTxnId  = data.paddleTxnId || null;
    } catch (err) {
        // 준비 실패 → fail-closed (Toss/계좌이체 자동 폴백 금지)
        console.error('[payment] 체크아웃 세션 오류:', err);
        const errCode = err?.message || '';
        let msg;
        if (errCode === 'sales_disabled') {
            msg = (typeof i18n !== 'undefined') ? i18n.t('pay.sales_soon') : '💎 Pro 이용권 판매를 준비하고 있어요.';
        } else {
            msg = (typeof i18n !== 'undefined') ? i18n.t('pay.info_error') : '결제 정보를 불러오지 못했어요. 페이지를 새로고침 후 다시 시도해 주세요.';
        }
        if (typeof showNeoBubble === 'function') {
            showNeoBubble(msg, 5000);
        } else {
            alert(msg);
        }
        return;
    }

    closeUpgradeModal();

    // 2) Paddle Checkout 열기
    // paddleTxnId가 있으면 서버가 사전 발급한 트랜잭션 ID로 Checkout을 열어
    // 클라이언트가 별도 거래를 생성하지 않는다 (session_id는 Paddle 트랜잭션에 이미 연결됨).
    // paddleTxnId가 없으면 session-only 폴백 (transaction:write 권한 미부여 환경).
    const checkoutSettings = {
        displayMode: 'overlay',
        successUrl: `${location.origin}/app/payment-success.html?source=paddle`,
        theme: 'dark',
        locale: (typeof i18n !== 'undefined' && i18n.currentLanguage === 'en') ? 'en' : 'ko',
    };
    try {
        if (paddleTxnId) {
            await Paddle.Checkout.open({
                transactionId: paddleTxnId,
                settings: checkoutSettings,
            });
        } else {
            await Paddle.Checkout.open({
                items: [{ priceId, quantity: 1 }],
                settings: checkoutSettings,
                customer: { email: currentUser.email || undefined },
                customData: { session_id: sessionId },
            });
        }
    } catch (err) {
        // Paddle 활성 시 Toss/계좌이체 자동 폴백 차단 — 명시적 오류만 표시
        console.error('[payment] Paddle Checkout 오류:', err);
        showNeoBubble(i18n.t('pay.process_error'), 4000);
    }
}

// Paddle checkout.completed 이벤트 콜백 (overlay 모드에서 결제 완료 시 호출)
function _onPaddleCheckoutCompleted(data) {
    // Webhook이 Firestore를 업데이트함. 클라이언트는 UI만 갱신.
    if (window.Paddle) {
        try { Paddle.Checkout.close(); } catch { /* 무시 */ }
    }
    showNeoBubble(i18n.t('pay.success'), 7000);
    // 3초 후 앱 메인으로 이동 (Firestore 반영 대기)
    setTimeout(() => {
        location.href = '/app/payment-success.html?source=paddle';
    }, 3000);
}

// ── 결제 방법 선택 모달 (Toss 전용) ──────────────────────────────
function showCheckoutMethodModal(plan) {
    document.getElementById('checkoutMethodModal')?.remove();
    closeUpgradeModal();
    const m = document.createElement('div');
    m.id = 'checkoutMethodModal';
    m.style.cssText = 'position:fixed;inset:0;z-index:9000;background:rgba(15,23,42,.8);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:20px;';
    m.innerHTML = `
      <div style="background:#0f1f3d;border:1px solid rgba(6,182,212,.25);border-radius:20px;padding:28px;max-width:360px;width:100%;text-align:center;color:#fff;">
        <h3 style="margin:0 0 18px;">결제 방법 선택</h3>
        <button id="payByCard" style="width:100%;padding:14px;border-radius:12px;border:none;background:#06b6d4;color:#0a1628;font-weight:700;font-size:15px;cursor:pointer;margin-bottom:10px;font-family:inherit;">💳 카드 결제</button>
        <button id="payByBank" style="width:100%;padding:14px;border-radius:12px;border:1px solid rgba(255,255,255,.15);background:transparent;color:#fff;font-weight:700;font-size:15px;cursor:pointer;margin-bottom:14px;font-family:inherit;">🏦 계좌이체</button>
        <button onclick="document.getElementById('checkoutMethodModal').remove()" style="background:none;border:none;color:rgba(255,255,255,.4);cursor:pointer;font-family:inherit;">취소</button>
      </div>`;
    document.body.appendChild(m);
    m.querySelector('#payByCard').onclick = () => { m.remove(); startCardCheckout(plan); };
    m.querySelector('#payByBank').onclick = () => { m.remove(); startBankTransfer(plan); };
}

// ── 계좌이체 ──────────────────────────────
async function startBankTransfer(plan) {
    const btn = document.getElementById('checkoutProBtn');
    const originalText = btn?.innerHTML;
    try {
        if (btn) { btn.disabled = true; btn.innerHTML = `<span style="opacity:0.7">${i18n.t('pay.processing')}</span>`; }
        const idToken = await currentUser.getIdToken();
        const res = await fetch('/api/bank-create-order', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
            body: JSON.stringify({ plan })
        });
        let data;
        try { data = await res.json(); } catch { throw new Error(`서버 응답 오류 (${res.status})`); }
        if (!res.ok) throw new Error(data.error || '주문을 만들지 못했어요.');
        closeUpgradeModal();
        showBankTransferModal(data);
    } catch (err) {
        console.error('계좌이체 주문 오류:', err);
        alert(i18n.t('pay.error_alert') + (err?.message || i18n.t('pay.error_unknown')));
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = originalText; }
    }
}

function showBankTransferModal(d) {
    document.getElementById('bankTransferModal')?.remove();
    const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const won = Number(d.amount).toLocaleString('ko-KR');
    const row = (label, value, copy) => `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid rgba(255,255,255,.06);gap:10px;">
        <span style="color:rgba(255,255,255,.5);font-size:13px;white-space:nowrap;">${label}</span>
        <span style="font-weight:700;text-align:right;">${esc(value)}
          ${copy ? `<button data-copy="${esc(copy)}" style="margin-left:6px;padding:3px 8px;border-radius:8px;border:1px solid rgba(6,182,212,.4);background:transparent;color:#06b6d4;font-size:11px;cursor:pointer;font-family:inherit;">복사</button>` : ''}
        </span>
      </div>`;
    const m = document.createElement('div');
    m.id = 'bankTransferModal';
    m.style.cssText = 'position:fixed;inset:0;z-index:9000;background:rgba(15,23,42,.85);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:20px;';
    m.innerHTML = `
      <div style="background:#0f1f3d;border:1px solid rgba(6,182,212,.25);border-radius:22px;padding:28px 24px;max-width:400px;width:100%;color:#fff;">
        <h3 style="margin:0 0 6px;text-align:center;">🏦 계좌이체 안내</h3>
        <p style="margin:0 0 16px;text-align:center;color:rgba(255,255,255,.55);font-size:13px;">${esc(d.orderName)}</p>
        ${row('입금 금액', won + '원', String(d.amount))}
        ${row('은행', d.bank.name)}
        ${row('계좌번호', d.bank.account, d.bank.account)}
        ${row('예금주', d.bank.holder)}
        ${row('입금자명', d.depositCode, d.depositCode)}
        <div style="margin:16px 0;padding:12px 14px;border-radius:12px;background:rgba(245,158,11,.1);border:1px solid rgba(245,158,11,.3);font-size:13px;line-height:1.6;color:#fcd34d;">
          ⚠️ <b>입금자명을 반드시 <u>${esc(d.depositCode)}</u>로</b> 적어 주세요.<br>
          입금이 확인되면 Pro가 적용돼요 (보통 영업일 기준 24시간 이내). 앱과 웹에 동시에 반영돼요.
        </div>
        <button id="bankDoneBtn" style="width:100%;padding:13px;border-radius:12px;border:none;background:#06b6d4;color:#0a1628;font-weight:700;cursor:pointer;font-family:inherit;">확인했어요</button>
      </div>`;
    document.body.appendChild(m);
    m.querySelectorAll('[data-copy]').forEach((b) => {
        b.onclick = async () => {
            try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = i18n.t('pay.copied'); } catch { /* 무시 */ }
        };
    });
    m.querySelector('#bankDoneBtn').onclick = () => {
        m.remove();
        showNeoBubble(i18n.t('pay.bank_guide').replace('{code}', esc(d.depositCode)), 6000);
    };
}

// ── 카드 결제 (토스페이먼츠) ──────────────────────────────
function loadTossSdk() {
    if (window.TossPayments) return Promise.resolve();
    return new Promise((resolve, reject) => {
        const el = document.createElement('script');
        el.src = TOSS_SDK_URL;
        el.onload = () => resolve();
        el.onerror = () => reject(new Error('토스 결제 모듈을 불러오지 못했어요.'));
        document.head.appendChild(el);
    });
}

async function startCardCheckout(plan) {
    if (!currentUser) {
        closeUpgradeModal();
        openLoginModal();
        return;
    }

    const btn = document.getElementById('checkoutProBtn');
    const originalText = btn?.innerHTML;

    try {
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = `<span style="opacity:0.7">${i18n.t('pay.processing')}</span>`;
        }

        // 1) 서버에 주문 생성 (금액은 서버가 정함)
        const idToken = await currentUser.getIdToken();
        const res = await fetch('/api/toss-create-order', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
            body: JSON.stringify({ plan })
        });
        let order;
        try { order = await res.json(); } catch { throw new Error(`서버 응답 오류 (${res.status})`); }
        if (!res.ok || !order.orderId) throw new Error(order.error || '주문을 만들지 못했어요.');

        // 2) 토스 결제창 호출
        await loadTossSdk();
        const tossPayments = TossPayments(TOSS_CLIENT_KEY);
        const payment = tossPayments.payment({ customerKey: TossPayments.ANONYMOUS });
        await payment.requestPayment({
            method: 'CARD',
            amount: { currency: 'KRW', value: order.amount },
            orderId: order.orderId,
            orderName: order.orderName,
            successUrl: `${location.origin}/app/payment-success.html`,
            failUrl: `${location.origin}/app/payment-success.html?fail=1`,
            customerEmail: currentUser.email || undefined,
            customerName: currentUser.displayName || undefined,
        });
        // 결제창이 열리면 페이지가 이동하므로 이후 코드는 보통 실행되지 않는다.
    } catch (err) {
        if (err && err.code === 'USER_CANCEL') {
            showNeoBubble(i18n.t('pay.cancelled'), 2500);
        } else {
            console.error('결제 오류:', err);
            alert(i18n.t('pay.error_alert') + (err?.message || i18n.t('pay.error_unknown')));
        }
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = originalText;
        }
    }
}

// ── 홈페이지 요금제 버튼에서 넘어온 경우 (?upgrade=pro_monthly|pro_yearly) ──
window.addEventListener('load', () => {
    const plan = new URLSearchParams(location.search).get('upgrade');
    if (plan !== 'pro_monthly' && plan !== 'pro_yearly') return;
    setTimeout(() => {
        try {
            setUpgradePeriod(plan === 'pro_yearly' ? 'yearly' : 'monthly');
            showUpgradeModal();
        } catch (e) {
            console.error('업그레이드 창 열기 오류:', e);
        }
        history.replaceState(null, '', location.pathname);
    }, 600);
});

// ── Customer Portal (구독 관리) ───────────────────────────────────
// Pro 구독자가 Paddle 고객 포털에서 구독 취소/변경/결제수단 관리를 할 수 있도록 한다.
// 호출: openCustomerPortal() — main.js 또는 설정 화면에서 호출
async function openCustomerPortal() {
    if (!currentUser) {
        showNeoBubble(i18n.t('pay.sub_login'), 3000);
        return;
    }
    showNeoBubble(i18n.t('pay.sub_loading'), 2000);
    try {
        const token = await currentUser.getIdToken();
        const res = await fetch('/api/paddle-portal', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`,
            },
        });
        const data = await res.json();
        if (res.ok && data.url) {
            window.open(data.url, '_blank', 'noopener,noreferrer');
        } else if (data.error === 'no_paddle_customer') {
            showNeoBubble(i18n.t('pay.sub_none'), 5000);
        } else {
            showNeoBubble(i18n.t('pay.sub_error'), 4000);
        }
    } catch (e) {
        console.error('[openCustomerPortal]', e);
        showNeoBubble(i18n.t('pay.sub_error'), 4000);
    }
}
