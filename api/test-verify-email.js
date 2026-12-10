// === STAGING ONLY — 임시 테스트 헬퍼 ===
import { adminAuth, db, admin } from './_lib/firebaseAdmin.js';
import { runPaddleSetup } from './_lib/paddleSetupHelper.js';
const ALLOWED = /^neo-stagingtest-\d+@neogenworld\.com$/;
export default async function handler(req, res) {
    if (process.env.VERCEL_ENV === 'production') return res.status(404).end();
    if (req.method !== 'POST') return res.status(405).end();
    const secret = process.env.INTERNAL_SECRET || '';
    if (!secret || req.headers['x-internal-secret'] !== secret) return res.status(401).json({ error: 'forbidden' });
    const { email, action } = req.body || {};

    // key-info: 환경변수 키 타입(test/live) 및 매칭 여부 확인 (실제 값 비노출)
    if (action === 'key-info') {
        const sk = process.env.TOSS_SECRET_KEY || '';
        const ck = process.env.TOSS_CLIENT_KEY || '';
        const skMode = sk.startsWith('test_sk_') ? 'test' : sk.startsWith('live_sk_') ? 'live' : sk ? 'unknown' : 'NOT_SET';
        const ckMode = ck.startsWith('test_ck_') ? 'test' : ck.startsWith('live_ck_') ? 'live' : ck ? 'unknown' : 'NOT_SET';
        // 상점코드는 _sk_/_ck_ 뒤 첫 20자가 동일해야 함
        const skShop = sk.replace(/^(test|live)_sk_/, '').slice(0, 20);
        const ckShop = ck.replace(/^(test|live)_ck_/, '').slice(0, 20);
        return res.status(200).json({
            sk_mode: skMode,
            ck_mode: ckMode,
            mode_match: skMode === ckMode && skMode !== 'NOT_SET',
            shop_match: skShop && ckShop && skShop === ckShop,
            sk_prefix: sk.slice(0, 12) || null,  // e.g. "test_sk_D5PA" — 충분히 비공개
            ck_prefix: ck.slice(0, 12) || null,
            vercel_env: process.env.VERCEL_ENV || 'unknown',
            node_env: process.env.NODE_ENV || 'unknown',
        });
    }

    // test-toss-connection: email 없이 호출 가능 (Toss API 연결 테스트 + 발신 IP 반환)
    if (action === 'test-toss-connection') {
        const tossKey = process.env.TOSS_SECRET_KEY || '';
        if (!tossKey) return res.status(503).json({ error: 'TOSS_SECRET_KEY_NOT_SET' });
        const basic = Buffer.from(`${tossKey}:`).toString('base64');
        try {
            // /v1/payments/orders/{orderId} — test_sk_ 지원 엔드포인트
            // 존재하지 않는 orderId → 404(NOT_FOUND) 이면 키/IP 정상, 403이면 IP 차단 중
            const r = await fetch('https://api.tosspayments.com/v1/payments/orders/__connection_test__', {
                headers: { Authorization: `Basic ${basic}` },
            });
            const text = await r.text();
            let body;
            try { body = JSON.parse(text); } catch { body = text; }
            // 차단 시 오류 메시지에서 발신 IP 추출
            const ipMatch = text.match(/IP:\s*([\d.]+)/);
            return res.status(200).json({ ok: r.ok, status: r.status, body, outbound_ip: ipMatch?.[1] || null });
        } catch (err) {
            return res.status(502).json({ error: err.message });
        }
    }

    // paddle-setup: Sandbox 자체 구성 (상품/가격/토큰/Webhook 생성)
    if (action === 'paddle-setup') {
        const result = await runPaddleSetup();
        return res.status(result.ok ? 200 : 502).json(result);
    }

    // test-paddle-connection: Paddle Sandbox API 연결 + 자산 목록 확인
    if (action === 'test-paddle-connection') {
        const env = process.env.PADDLE_ENVIRONMENT || 'NOT_SET';
        // Sandbox에서는 PADDLE_API_KEY_2 전용 — Live 키로 폴백 없음
        const apiKey = env === 'sandbox'
            ? (process.env.PADDLE_API_KEY_2 || '')
            : (process.env.PADDLE_API_KEY || '');
        if (!apiKey) return res.status(503).json({ error: 'paddle_api_key_not_set', env });

        const base = env === 'sandbox'
            ? 'https://sandbox-api.paddle.com'
            : 'https://api.paddle.com';

        try {
            const [productsR, pricesR] = await Promise.all([
                fetch(`${base}/products?per_page=10`, { headers: { Authorization: `Bearer ${apiKey}` } }),
                fetch(`${base}/prices?per_page=10`,   { headers: { Authorization: `Bearer ${apiKey}` } }),
            ]);
            const [products, prices] = await Promise.all([productsR.json(), pricesR.json()]);

            const envVarCheck = {
                PADDLE_ENVIRONMENT:      env,
                PADDLE_API_KEY_2:        apiKey ? 'SET' : 'NOT_SET',
                PADDLE_CLIENT_TOKEN:     process.env.PADDLE_CLIENT_TOKEN     ? 'SET' : 'NOT_SET',
                PADDLE_WEBHOOK_SECRET:   process.env.PADDLE_WEBHOOK_SECRET   ? 'SET' : 'NOT_SET',
                PADDLE_PRICE_PRO_MONTHLY: process.env.PADDLE_PRICE_PRO_MONTHLY || 'NOT_SET',
                PADDLE_PRICE_PRO_YEARLY:  process.env.PADDLE_PRICE_PRO_YEARLY  || 'NOT_SET',
            };

            return res.status(200).json({
                ok: productsR.ok,
                env_vars: envVarCheck,
                products: productsR.ok
                    ? (products.data || []).map(p => ({ id: p.id, name: p.name, status: p.status }))
                    : { error: products.error },
                prices: pricesR.ok
                    ? (prices.data || []).map(p => ({
                        id: p.id, product_id: p.product_id,
                        billing_cycle: p.billing_cycle, unit_price: p.unit_price, status: p.status,
                      }))
                    : { error: prices.error },
            });
        } catch (err) {
            return res.status(502).json({ error: err.message });
        }
    }

    if (!email || !ALLOWED.test(email)) return res.status(400).json({ error: 'invalid_email' });
    try {
        const userRecord = await adminAuth.getUserByEmail(email);
        const uid = userRecord.uid;
        if (action === 'set-pro') {
            const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
            await db.collection('users').doc(uid).set({
                plan: 'pro',
                plan_expires_at: admin.firestore.Timestamp.fromDate(expires),
                web_entitlement: { status: 'active', plan: 'pro', expires_at: admin.firestore.Timestamp.fromDate(expires), payment_provider: 'test', updated_at: admin.firestore.FieldValue.serverTimestamp() },
            }, { merge: true });
            return res.status(200).json({ ok: true, uid, action: 'set-pro', expires: expires.toISOString() });
        }
        if (action === 'custom-token') {
            const customToken = await adminAuth.createCustomToken(uid);
            return res.status(200).json({ ok: true, uid, customToken });
        }
        await adminAuth.updateUser(uid, { emailVerified: true });
        return res.status(200).json({ ok: true, uid, emailVerified: true, project: process.env.FIREBASE_PROJECT_ID || 'unknown' });
    } catch (err) {
        return res.status(500).json({ error: err.message });
    }
}
