// === NeoGen: Paddle Sandbox 자체 구성 헬퍼 ===
// test-verify-email.js의 'paddle-setup' 액션에서 호출.
// Sandbox API Key로 상품/가격/Client Token/Webhook Destination 조회 및 생성.

import { resolvePaddleConfig } from './paddleEnv.js';

const WEBHOOK_URL = 'https://neogen-git-staging-veras-projects-e8334c21.vercel.app/api/paddle-webhook';

const SUBSCRIBED_EVENTS = [
    'transaction.completed', 'transaction.payment_failed',
    'subscription.created', 'subscription.activated',
    'subscription.updated', 'subscription.canceled',
    'subscription.paused', 'subscription.resumed',
    'subscription.past_due',
    'adjustment.created', 'adjustment.updated',
];

const MONTHLY_AMOUNT = '1400'; // $14.00 USD
const YEARLY_AMOUNT  = '9900'; // $99.00 USD

/**
 * Paddle Sandbox 환경을 자체 구성한다.
 * @returns {Promise<{ ok: boolean, [key: string]: any }>}
 */
export async function runPaddleSetup() {
    const cfg = resolvePaddleConfig();
    if (cfg.error) return { ok: false, error: cfg.error };
    if (cfg.env !== 'sandbox') return { ok: false, error: 'sandbox 환경에서만 실행 가능합니다.' };

    const { apiKey, base } = cfg;

    async function paddle(method, path, body) {
        const r = await fetch(`${base}${path}`, {
            method,
            headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
            body: body !== undefined ? JSON.stringify(body) : undefined,
        });
        const data = await r.json().catch(() => ({}));
        return { ok: r.ok, status: r.status, data };
    }

    const result = {};

    // 1. API 연결 확인
    const ping = await paddle('GET', '/products?per_page=1');
    if (!ping.ok) {
        return { ok: false, error: 'paddle_connection_failed', detail: ping.data?.error,
            hint: 'PADDLE_API_KEY_2 또는 PADDLE_ENVIRONMENT=sandbox 확인' };
    }
    result.connection = 'ok';

    // 2. 상품 조회 / 생성
    const productsRes = await paddle('GET', '/products?per_page=50&status=active');
    const products = productsRes.data?.data || [];
    let product = products.find(p =>
        p.name === 'NeoGen Pro' || p.name?.toLowerCase().includes('neogen pro')
    );
    if (!product) {
        const cr = await paddle('POST', '/products', {
            name: 'NeoGen Pro',
            tax_category: 'standard',
            description: 'NeoGen Pro 이용권 — 모든 기능 무제한',
        });
        if (!cr.ok) return { ok: false, error: 'product_create_failed', detail: cr.data?.error };
        product = cr.data?.data;
        result.product_created = true;
    } else {
        result.product_found = true;
    }
    result.product = { id: product.id, name: product.name };

    // 3. 가격 조회 / 생성
    const pricesRes = await paddle('GET', `/prices?product_id=${product.id}&per_page=50&status=active`);
    let prices = pricesRes.data?.data || [];
    if (prices.length === 0) {
        const allPricesRes = await paddle('GET', '/prices?per_page=100');
        prices = (allPricesRes.data?.data || []).filter(p => p.product_id === product.id);
    }

    let monthlyPrice = prices.find(p => p.billing_cycle?.interval === 'month');
    let yearlyPrice  = prices.find(p => p.billing_cycle?.interval === 'year');

    if (!monthlyPrice) {
        const cr = await paddle('POST', '/prices', {
            description: 'NeoGen Pro — Monthly',
            product_id: product.id,
            unit_price: { amount: MONTHLY_AMOUNT, currency_code: 'USD' },
            billing_cycle: { interval: 'month', frequency: 1 },
            tax_mode: 'account_setting',
        });
        if (!cr.ok) return { ok: false, error: 'monthly_price_create_failed', detail: cr.data?.error };
        monthlyPrice = cr.data?.data;
        result.monthly_created = true;
    } else {
        result.monthly_found = true;
    }
    result.monthly = { id: monthlyPrice.id, unit_price: monthlyPrice.unit_price };

    if (!yearlyPrice) {
        const cr = await paddle('POST', '/prices', {
            description: 'NeoGen Pro — Yearly',
            product_id: product.id,
            unit_price: { amount: YEARLY_AMOUNT, currency_code: 'USD' },
            billing_cycle: { interval: 'year', frequency: 1 },
            tax_mode: 'account_setting',
        });
        if (!cr.ok) return { ok: false, error: 'yearly_price_create_failed', detail: cr.data?.error };
        yearlyPrice = cr.data?.data;
        result.yearly_created = true;
    } else {
        result.yearly_found = true;
    }
    result.yearly = { id: yearlyPrice.id, unit_price: yearlyPrice.unit_price };

    // 4. Client-side Token 조회 / 생성
    const tokensRes = await paddle('GET', '/client-tokens?per_page=10');
    const tokens = (tokensRes.data?.data || []).filter(t => !t.status || t.status === 'active');
    let clientToken = tokens[0];
    if (!clientToken) {
        const cr = await paddle('POST', '/client-tokens', { description: 'NeoGen Sandbox Client Token' });
        if (!cr.ok) return { ok: false, error: 'client_token_create_failed', detail: cr.data?.error };
        clientToken = cr.data?.data;
        result.client_token_created = true;
    } else {
        result.client_token_found = true;
    }
    result.client_token = clientToken.token; // 공개 가능 (prefix: test_ in sandbox)

    // 5. Notification Destination 조회 / 생성
    const notifRes = await paddle('GET', '/notification-settings?per_page=20');
    const notifList = notifRes.data?.data || [];
    let notifSetting = notifList.find(n => n.destination === WEBHOOK_URL);
    if (!notifSetting) {
        const cr = await paddle('POST', '/notification-settings', {
            description: 'NeoGen Staging Webhook',
            destination: WEBHOOK_URL,
            include_sensitive_fields: false,
            subscribed_events: SUBSCRIBED_EVENTS.map(name => ({ name })),
            active: true,
        });
        if (!cr.ok) return { ok: false, error: 'webhook_create_failed', detail: cr.data?.error };
        notifSetting = cr.data?.data;
        result.webhook_created = true;
        result._webhook_secret = notifSetting.endpoint_secret_key || null;
    } else {
        result.webhook_found = true;
        result._webhook_secret = notifSetting.endpoint_secret_key || null;
    }
    result.webhook = { id: notifSetting.id, destination: notifSetting.destination, active: notifSetting.active };

    // 6. Default Checkout Return URL 설정
    const checkoutUrlRes = await paddle('GET', '/settings/checkout-url');
    const targetUrl = 'https://neogen-git-staging-veras-projects-e8334c21.vercel.app/app/payment-success.html?source=paddle';
    if (checkoutUrlRes.data?.data?.url !== targetUrl) {
        const patchRes = await paddle('PATCH', '/settings/checkout-url', { url: targetUrl });
        result.checkout_url_set = patchRes.ok;
    } else {
        result.checkout_url_already_set = true;
    }

    // 7. Vercel 등록 필요 항목 (값 포함 — 비밀키 제외)
    result.vercel_env = {
        PADDLE_ENVIRONMENT:       'sandbox',
        PADDLE_PRICE_PRO_MONTHLY: monthlyPrice.id,
        PADDLE_PRICE_PRO_YEARLY:  yearlyPrice.id,
        PADDLE_CLIENT_TOKEN:      clientToken.token,
        PADDLE_WEBHOOK_SECRET:    result._webhook_secret
            ? '(응답 _webhook_secret 필드 참조)'
            : '(Paddle 대시보드에서 직접 확인)',
    };

    return { ok: true, ...result };
}
