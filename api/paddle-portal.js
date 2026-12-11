// === NeoGen: Paddle Customer Portal URL 생성 ===
// 로그인 사용자의 paddle_customer_id를 Firestore에서 조회한 뒤
// Paddle REST API POST /customers/{id}/portal-sessions 으로 1회용 Portal URL을 발급한다.
// 공식 문서: https://developer.paddle.com/api-reference/customer-portals/create-customer-portal-session/
//
// 환경변수: PADDLE_API_KEY(prod) / PADDLE_API_KEY_2(sandbox), PADDLE_ENVIRONMENT
// 클라이언트 → POST /api/paddle-portal (Authorization: Bearer <idToken>)
// 서버  → Paddle API → 반환 URL로 클라이언트 리다이렉트

import { applyCors, requireUser, db } from './_lib/firebaseAdmin.js';
import { resolvePaddleConfig } from './_lib/paddleEnv.js';

export default async function handler(req, res) {
    applyCors(req, res);
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method !== 'POST') return res.status(405).end();

    const user = await requireUser(req);
    if (!user) return res.status(401).json({ error: '로그인이 필요합니다.' });

    const cfg = resolvePaddleConfig();
    if (cfg.error) return res.status(503).json({ error: 'paddle_not_configured', detail: cfg.error });
    const { apiKey, base, portalBase } = cfg;

    // Firestore에서 paddle_customer_id 조회
    const snap = await db.collection('users').doc(user.uid).get();
    const customerId = snap.exists ? snap.data()?.paddle_customer_id : null;
    if (!customerId) {
        return res.status(404).json({ error: 'no_paddle_customer', message: 'Paddle 구독 이력이 없습니다.' });
    }

    try {
        // POST /customers/{customer_id}/portal-sessions (공식 엔드포인트)
        const r = await fetch(`${base}/customers/${encodeURIComponent(customerId)}/portal-sessions`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
        });
        const data = await r.json();
        if (!r.ok) {
            console.error('[paddle-portal] API error', r.status, data?.error);
            return res.status(502).json({ error: 'paddle_api_error', paddle_code: data?.error?.code, paddle_detail: data?.error?.detail });
        }

        // 응답: data.urls.general.overview (직접 접근 URL)
        const portalUrl = data?.data?.urls?.general?.overview;
        if (!portalUrl) return res.status(502).json({ error: 'no_portal_url', raw: data?.data });

        return res.status(200).json({ ok: true, url: portalUrl });
    } catch (e) {
        console.error('[paddle-portal]', e);
        return res.status(500).json({ error: 'internal' });
    }
}
