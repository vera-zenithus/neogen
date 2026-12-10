// === NeoGen: Paddle Sandbox 자체 구성 (Staging 전용) ===
// INTERNAL_SECRET + PADDLE_ENVIRONMENT === 'sandbox' 조건에서만 실행.
// 상품/가격/Client Token/Webhook Destination 조회 및 누락 시 생성.
// 비밀키(endpoint_secret_key)는 응답에 포함하지 않음 — Vercel 등록은 별도 처리.
//
// POST /api/paddle-setup  (x-internal-secret: <INTERNAL_SECRET>)

import { applyCors } from './_lib/firebaseAdmin.js';
import { resolvePaddleConfig } from './_lib/paddleEnv.js';

const WEBHOOK_URL = 'https://neogen-git-staging-veras-projects-e8334c21.vercel.app/api/paddle-webhook';

const SUBSCRIBED_EVENTS = [
    'transaction.completed',
    'transaction.payment_failed',
    'subscription.created',
    'subscription.activated',
    'subscription.updated',
    'subscription.canceled',
    'subscription.paused',
    'subscription.resumed',
];

// 월간: $14.00 / 연간: $99.00 (USD 기준, 한국 현지화는 Live 이후 별도 설정)
const MONTHLY_AMOUNT = '1400'; // cents
const YEARLY_AMOUNT  = '9900';

export default async function handler(req, res) {
    applyCors(req, res);
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method !== 'POST') return res.status(405).end();

    // Production 차단
    if (process.env.VERCEL_ENV === 'production') return res.status(404).end();

    // 인증
    const secret = process.env.INTERNAL_SECRET || '';
    if (!secret || req.headers['x-internal-secret'] !== secret) {
        return res.status(401).json({ error: 'forbidden' });
    }

    // 환경 검증 — Sandbox 전용
    const cfg = resolvePaddleConfig();
    if (cfg.error) return res.status(503).json({ error: cfg.error });
    if (cfg.env !== 'sandbox') {
        return res.status(400).json({ error: 'sandbox 환경에서만 실행 가능합니다.' });
    }

    const { apiKey, base } = cfg;

    // Paddle REST 헬퍼
    async function paddle(method, path, body) {
        const r = await fetch(`${base}${path}`, {
            method,
            headers: {
                Authorization: `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
            },
            body: body !== undefined ? JSON.stringify(body) : undefined,
        });
        const data = await r.json().catch(() => ({}));
        return { ok: r.ok, status: r.status, data };
    }

    const result = {};

    // ── 1. API 연결 확인 ──
    const ping = await paddle('GET', '/products?per_page=1');
    if (!ping.ok) {
        return res.status(502).json({
            error: 'paddle_connection_failed',
            detail: ping.data?.error,
            hint: 'PADDLE_API_KEY_2 또는 PADDLE_ENVIRONMENT 확인',
        });
    }
    result.connection = 'ok';

    // ── 2. 상품 조회 / 생성 ──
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
        if (!cr.ok) return res.status(502).json({ error: 'product_create_failed', detail: cr.data?.error });
        product = cr.data?.data;
        result.product_created = true;
    } else {
        result.product_found = true;
    }
    result.product = { id: product.id, name: product.name };

    // ── 3. 가격 조회 / 생성 ──
    const pricesRes = await paddle('GET', `/prices?product_id=${product.id}&per_page=50&status=active`);
    const prices = pricesRes.data?.data || [];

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
        if (!cr.ok) return res.status(502).json({ error: 'monthly_price_create_failed', detail: cr.data?.error });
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
        if (!cr.ok) return res.status(502).json({ error: 'yearly_price_create_failed', detail: cr.data?.error });
        yearlyPrice = cr.data?.data;
        result.yearly_created = true;
    } else {
        result.yearly_found = true;
    }
    result.yearly = { id: yearlyPrice.id, unit_price: yearlyPrice.unit_price };

    // ── 4. Client-side Token 조회 / 생성 ──
    const tokensRes = await paddle('GET', '/client-tokens?per_page=10');
    const tokens = (tokensRes.data?.data || []).filter(t => t.status === 'active' || !t.status);
    let clientToken = tokens[0];

    if (!clientToken) {
        const cr = await paddle('POST', '/client-tokens', {
            description: 'NeoGen Sandbox Client Token',
        });
        if (!cr.ok) return res.status(502).json({ error: 'client_token_create_failed', detail: cr.data?.error });
        clientToken = cr.data?.data;
        result.client_token_created = true;
    } else {
        result.client_token_found = true;
    }
    // Client-side Token은 공개 가능 (prefix: test_ in sandbox)
    result.client_token = clientToken.token;

    // ── 5. Notification Destination 조회 / 생성 ──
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
        if (!cr.ok) return res.status(502).json({ error: 'webhook_create_failed', detail: cr.data?.error });
        notifSetting = cr.data?.data;
        result.webhook_created = true;
        // endpoint_secret_key: 최초 생성 시에만 반환됨 — Vercel 등록 필요
        result._webhook_secret = notifSetting.endpoint_secret_key || null;
    } else {
        result.webhook_found = true;
        // GET 응답에서 endpoint_secret_key 반환 여부는 Paddle 정책에 따름
        result._webhook_secret = notifSetting.endpoint_secret_key || null;
    }
    result.webhook = {
        id: notifSetting.id,
        destination: notifSetting.destination,
        active: notifSetting.active,
        secret_available: !!result._webhook_secret,
    };

    // ── 6. Default Checkout Return URL 확인 / 설정 ──
    const checkoutUrlRes = await paddle('GET', '/settings/checkout-url');
    const currentCheckoutUrl = checkoutUrlRes.data?.data?.url || '';
    const targetCheckoutUrl  = 'https://neogen-git-staging-veras-projects-e8334c21.vercel.app/app/payment-success.html?source=paddle';

    if (!currentCheckoutUrl || currentCheckoutUrl !== targetCheckoutUrl) {
        const patchRes = await paddle('PATCH', '/settings/checkout-url', { url: targetCheckoutUrl });
        result.checkout_url_set = patchRes.ok;
        if (!patchRes.ok) result.checkout_url_error = patchRes.data?.error;
    } else {
        result.checkout_url_already_set = true;
    }
    result.checkout_url = targetCheckoutUrl;

    // ── 등록 필요한 Vercel 환경변수 목록 (값 포함 — secret 제외) ──
    result.vercel_env = {
        PADDLE_ENVIRONMENT:      'sandbox',
        PADDLE_PRICE_PRO_MONTHLY: monthlyPrice.id,
        PADDLE_PRICE_PRO_YEARLY:  yearlyPrice.id,
        PADDLE_CLIENT_TOKEN:      clientToken.token,
        PADDLE_WEBHOOK_SECRET:    result._webhook_secret
            ? '(응답 _webhook_secret 필드에 있음 — Vercel 등록 후 삭제)'
            : '(Paddle 대시보드에서 직접 확인 필요)',
    };

    return res.status(200).json({ ok: true, ...result });
}
