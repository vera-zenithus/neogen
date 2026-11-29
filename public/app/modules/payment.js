// === NeoGen: Payment Module (토스페이먼츠) ===
// 토스 개발자센터의 '클라이언트 키'(test_ck_... 또는 live_ck_...)를 넣는다. 공개돼도 되는 키다.
// 시크릿 키(test_sk_/live_sk_)는 절대 여기에 넣지 말고 Vercel 환경변수 TOSS_SECRET_KEY 에만 넣는다.
const TOSS_CLIENT_KEY = 'test_ck_REPLACE_ME';
const TOSS_SDK_URL = 'https://js.tosspayments.com/v2/standard';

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

async function startCheckout(plan) {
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
        const order = await res.json();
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
