// === NeoGen: Payment Module (토스페이먼츠) ===
// 클라이언트 키는 /api/config 에서 로드한다 (Vite public 폴더는 env 주입 불가).
// 시크릿 키(test_sk_/live_sk_)는 절대 여기에 넣지 말고 Vercel 환경변수 TOSS_SECRET_KEY 에만 넣는다.
let TOSS_CLIENT_KEY = '';
const TOSS_SDK_URL = 'https://js.tosspayments.com/v2/standard';

// 앱 초기화 시 한 번 로드 (캐시됨)
(async function loadConfig() {
    try {
        const res = await fetch('/api/config');
        if (!res.ok) return;
        let cfg;
        try { cfg = await res.json(); } catch { return; }
        if (cfg.toss_client_key) TOSS_CLIENT_KEY = cfg.toss_client_key;
    } catch (e) {
        console.warn('[payment] 설정 로드 실패:', e?.message);
    }
})();

window._upgradePlan = 'pro_monthly';

// ── 월간/연간 토글 ──────────────────────────────
function setUpgradePeriod(period) {
    const isMonthly = period === 'monthly';
    window._upgradePlan = isMonthly ? 'pro_monthly' : 'pro_yearly';

    const priceEl      = document.getElementById('upgradePrice');
    const labelEl      = document.getElementById('upgradePeriodLabel');
    const savingEl     = document.getElementById('upgradeSaving');
    const strikeEl     = document.getElementById('strikePrice');
    const savingTextEl = document.getElementById('savingText');
    const glowEl       = document.getElementById('amberGlow');
    const monthlyBtn   = document.getElementById('toggleMonthly');
    const yearlyBtn    = document.getElementById('toggleYearly');

    if (priceEl)  priceEl.textContent  = isMonthly ? '₩20,000' : '₩140,000';
    if (labelEl)  labelEl.textContent  = isMonthly ? '/1개월' : '/1년';
    
    // 연간 선택 시에만 보이는 요소들
    if (savingEl)     savingEl.style.display     = isMonthly ? 'none' : 'inline-block';
    if (strikeEl)     strikeEl.style.display     = isMonthly ? 'none' : 'inline-block';
    if (savingTextEl) savingTextEl.style.display = isMonthly ? 'none' : 'block';
    if (glowEl)       glowEl.style.display       = isMonthly ? 'none' : 'block';

    const activeStyle   = { background: 'var(--neo-cyan)', color: 'var(--neo-navy)', fontWeight: '800', boxShadow: '0 4px 12px rgba(6,182,212,0.3)' };
    const inactiveStyle = { background: 'transparent',     color: 'rgba(255,255,255,0.4)', fontWeight: '600', boxShadow: 'none' };
    
    const yearlyActiveStyle = { background: '#f59e0b', color: '#000', fontWeight: '800', boxShadow: '0 4px 12px rgba(245,158,11,0.3)' };

    if (isMonthly) {
        Object.assign(monthlyBtn.style, activeStyle);
        Object.assign(yearlyBtn.style, inactiveStyle);
    } else {
        Object.assign(monthlyBtn.style, inactiveStyle);
        Object.assign(yearlyBtn.style, yearlyActiveStyle);
    }
}

// ── 결제 시작 ──────────────────────────────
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

// 카드(토스) 키가 아직 설정되지 않았으면 계좌이체만 보여준다.
function isCardPaymentReady() {
    return typeof TOSS_CLIENT_KEY === 'string' && !TOSS_CLIENT_KEY.includes('REPLACE_ME');
}

// 통신판매업 신고번호가 나오기 전에는 실제 판매를 열지 않는다. 신고번호를 받으면 true 로 바꾸고 배포.
const SALES_OPEN = true;

async function startCheckout(plan) {
    if (!SALES_OPEN) {
        closeUpgradeModal();
        showNeoBubble('💎 Pro 이용권 판매를 준비하고 있어요.<br>곧 오픈할게요! 그동안 무료 플랜으로 이용해 주세요.', 5000);
        return;
    }
    if (!currentUser) {
        closeUpgradeModal();
        openLoginModal();
        return;
    }
    if (!isCardPaymentReady()) return startBankTransfer(plan);
    showCheckoutMethodModal(plan);
}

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
        if (btn) { btn.disabled = true; btn.innerHTML = '<span style="opacity:0.7">처리 중...</span>'; }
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
        alert('결제 오류: ' + (err?.message || '알 수 없는 오류'));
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
            try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = '복사됨'; } catch { /* 무시 */ }
        };
    });
    m.querySelector('#bankDoneBtn').onclick = () => {
        m.remove();
        showNeoBubble(`입금자명 <b>${esc(d.depositCode)}</b>로 입금해 주시면 확인 후 Pro를 적용해 드릴게요!`, 6000);
    };
}

// ── 카드 결제 (토스페이먼츠) ──────────────────────────────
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
            btn.innerHTML = '<span style="opacity:0.7">처리 중...</span>';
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
        // 사용자가 결제창을 닫은 경우는 조용히 처리
        if (err && err.code === 'USER_CANCEL') {
            showNeoBubble('결제를 취소했어요.', 2500);
        } else {
            console.error('결제 오류:', err);
            alert('결제 오류: ' + (err?.message || '알 수 없는 오류'));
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
