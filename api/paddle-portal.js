// === NeoGen: Paddle Customer Portal URL 생성 ===
// 로그인 사용자의 paddle_customer_id를 Firestore에서 조회한 뒤
// Paddle REST API POST /customers/{id}/auth-token 으로 1회용 Portal URL을 발급한다.
//
// 환경변수: PADDLE_API_KEY, PADDLE_ENVIRONMENT
// 클라이언트 → POST /api/paddle-portal (Authorization: Bearer <idToken>)
// 서버  → Paddle API → 반환 URL로 클라이언트 리다이렉트

import { applyCors, requireUser, db } from './_lib/firebaseAdmin.js';

function paddleBase() {
    return process.env.PADDLE_ENVIRONMENT === 'sandbox'
        ? 'https://sandbox-api.paddle.com'
        : 'https://api.paddle.com';
}

function portalBase() {
    return process.env.PADDLE_ENVIRONMENT === 'sandbox'
        ? 'https://sandbox-customer.paddle.com'
        : 'https://customer.paddle.com';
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

    const user = await requireUser(req);
    if (!user) return res.status(401).json({ error: '로그인이 필요합니다.' });

    const apiKey = resolveApiKey();
    if (!apiKey) return res.status(503).json({ error: 'paddle_not_configured' });

    // Firestore에서 paddle_customer_id 조회
    const snap = await db.collection('users').doc(user.uid).get();
    const customerId = snap.exists ? snap.data()?.paddle_customer_id : null;
    if (!customerId) {
        return res.status(404).json({ error: 'no_paddle_customer', message: 'Paddle 구독 이력이 없습니다.' });
    }

    try {
        const r = await fetch(`${paddleBase()}/customers/${encodeURIComponent(customerId)}/auth-token`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        });
        const data = await r.json();
        if (!r.ok) {
            console.error('[paddle-portal]', data?.error);
            return res.status(502).json({ error: 'paddle_api_error' });
        }

        const authToken = data?.data?.customer_auth_token;
        if (!authToken) return res.status(502).json({ error: 'no_auth_token' });

        const portalUrl = `${portalBase()}?customer_auth_token=${encodeURIComponent(authToken)}`;
        return res.status(200).json({ ok: true, url: portalUrl });
    } catch (e) {
        console.error('[paddle-portal]', e);
        return res.status(500).json({ error: 'internal' });
    }
}
