// === NeoGen: Paddle 가격 미리보기 서버 프록시 ===
// PADDLE_API_KEY를 클라이언트에 노출하지 않기 위해 서버에서 Paddle REST API를 호출한다.
// x-vercel-ip-country 헤더에서 국가 코드를 추출해 현지화 가격을 반환한다.
//
// 환경변수: PADDLE_API_KEY, PADDLE_ENVIRONMENT
// POST /api/paddle-price-preview { priceIds: ['pri_xxx', 'pri_yyy'] }

import { applyCors } from './_lib/firebaseAdmin.js';

function paddleBase() {
    return process.env.PADDLE_ENVIRONMENT === 'sandbox'
        ? 'https://sandbox-api.paddle.com'
        : 'https://api.paddle.com';
}

// Sandbox 환경에서는 PADDLE_API_KEY_2 전용 사용 — Live 키로 폴백 없음
function resolveApiKey() {
    if (process.env.PADDLE_ENVIRONMENT === 'sandbox') {
        return process.env.PADDLE_API_KEY_2 || '';
    }
    return process.env.PADDLE_API_KEY || '';
}

export default async function handler(req, res) {
    applyCors(req, res);
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method !== 'POST') return res.status(405).end();

    const apiKey = resolveApiKey();
    if (!apiKey) return res.status(503).json({ error: 'paddle_not_configured' });

    const { priceIds } = req.body || {};
    if (!Array.isArray(priceIds) || priceIds.length === 0) {
        return res.status(400).json({ error: 'priceIds required' });
    }

    // 국가 코드: Vercel 헤더에서 추출 (신뢰할 수 없는 클라이언트 헤더 사용 금지)
    const rawCountry = req.headers['x-vercel-ip-country'] || '';
    // 2자리 ISO 3166-1 alpha-2 코드만 허용. OTHERS 등 내부 식별자 차단.
    const countryCode = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : null;

    const body = {
        items: priceIds.map((id) => ({ price_id: id, quantity: 1 })),
    };
    if (countryCode) {
        body.address = { country_code: countryCode };
    }

    try {
        const r = await fetch(`${paddleBase()}/pricing-preview`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(body),
        });
        const data = await r.json();
        if (!r.ok) {
            console.error('[paddle-price-preview] API error', data?.error);
            return res.status(502).json({ error: 'paddle_api_error', detail: data?.error?.detail });
        }

        // line_items 배열: priceId별 formattedTotals, unitPrice, currencyCode 반환
        const items = (data.data?.details?.line_items || []).map((item) => ({
            priceId:         item.price?.id,
            formattedTotals: item.formatted_totals,
            unitPrice:       item.unit_price,
            currencyCode:    item.formatted_totals?.total ? undefined : item.price?.unit_price?.currency_code,
            billingCycle:    item.price?.billing_cycle,
        }));

        return res.status(200).json({ ok: true, items, countryCode: countryCode || null });
    } catch (e) {
        console.error('[paddle-price-preview]', e);
        return res.status(502).json({ error: 'paddle_fetch_error' });
    }
}
