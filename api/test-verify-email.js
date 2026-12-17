// === STAGING ONLY — 임시 테스트 헬퍼 ===
import { adminAuth, db, admin } from './_lib/firebaseAdmin.js';
import { syncKvEntitlement } from './_lib/kvHelper.js';
const ALLOWED = /^neo-stagingtest-[a-z0-9]+@neogenworld\.com$/;
export default async function handler(req, res) {
    // 1. 운영 환경 차단 (Vercel production 배포에서는 404)
    if (process.env.VERCEL_ENV === 'production') return res.status(404).end();
    if (req.method !== 'POST') return res.status(405).end();
    // 2. INTERNAL_SECRET 검증
    const secret = process.env.INTERNAL_SECRET || '';
    if (!secret || req.headers['x-internal-secret'] !== secret) return res.status(401).json({ error: 'forbidden' });
    // 3. Firebase 프로젝트 ID 강제 검증 — 운영 Firebase 연결 시 완전 차단
    const allowedFirebaseProject = 'neogen-bb343-test';
    const actualProject = process.env.FIREBASE_PROJECT_ID || '';
    if (actualProject !== allowedFirebaseProject) {
        return res.status(403).json({
            error: 'wrong_firebase_project',
            detail: `Admin test API is restricted to ${allowedFirebaseProject}. Actual: ${actualProject || 'NOT_SET'}`,
        });
    }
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

    // paddle-recent-tx: Paddle 최근 완료 트랜잭션 + 구독 상태 조회 (UID 역조회용, email 불필요)
    if (action === 'paddle-recent-tx') {
        const env = process.env.PADDLE_ENVIRONMENT || 'NOT_SET';
        const apiKey = env === 'sandbox'
            ? (process.env.PADDLE_API_KEY_2 || '')
            : (process.env.PADDLE_API_KEY || '');
        if (!apiKey) return res.status(503).json({ error: 'paddle_api_key_not_set', env });
        const base = env === 'sandbox' ? 'https://sandbox-api.paddle.com' : 'https://api.paddle.com';
        try {
            const r = await fetch(`${base}/transactions?per_page=20&status[]=completed&order_by=created_at[DESC]`, {
                headers: { Authorization: `Bearer ${apiKey}` },
            });
            const data = await r.json();
            if (!r.ok) return res.status(502).json({ error: 'paddle_api_error', detail: data.error });
            const txns = (data.data || []).map(t => ({
                id: t.id, status: t.status,
                customer_id: t.customer_id, subscription_id: t.subscription_id,
                uid: t.custom_data?.uid || null, plan: t.custom_data?.plan || null,
                created_at: t.created_at, currency_code: t.currency_code,
                total: t.details?.totals?.total || null,
                billing_period_ends_at: t.billing_period?.ends_at || null,
            }));
            // 구독 상태도 함께 조회
            const subIds = [...new Set(txns.map(t => t.subscription_id).filter(Boolean))].slice(0, 5);
            const subscriptions = {};
            await Promise.all(subIds.map(async (sid) => {
                const sr = await fetch(`${base}/subscriptions/${sid}`, {
                    headers: { Authorization: `Bearer ${apiKey}` },
                }).catch(() => null);
                if (!sr || !sr.ok) return;
                const sd = await sr.json().catch(() => ({}));
                if (sd.data) subscriptions[sid] = {
                    id: sd.data.id, status: sd.data.status,
                    billing_cycle: sd.data.billing_cycle,
                    next_billed_at: sd.data.next_billed_at || null,
                    canceled_at: sd.data.canceled_at || null,
                };
            }));
            return res.status(200).json({ ok: true, env, count: txns.length, transactions: txns, subscriptions });
        } catch (err) {
            return res.status(500).json({ error: err.message });
        }
    }

    // paddle-portal-debug: Paddle portal-sessions 직접 호출 — 오류 원인 확인용
    // 엔드포인트: POST /customers/{id}/portal-sessions (공식)
    if (action === 'paddle-portal-debug') {
        const { uid: quid, customer_id: overrideCustomerId } = req.body || {};
        if (!quid && !overrideCustomerId) return res.status(400).json({ error: 'uid_or_customer_id_required' });
        const env = process.env.PADDLE_ENVIRONMENT || 'NOT_SET';
        const apiKey = env === 'sandbox'
            ? (process.env.PADDLE_API_KEY_2 || '')
            : (process.env.PADDLE_API_KEY || '');
        if (!apiKey) return res.status(503).json({ error: 'paddle_api_key_not_set' });
        const base = env === 'sandbox' ? 'https://sandbox-api.paddle.com' : 'https://api.paddle.com';
        // customer_id: override > Firestore 조회
        let customerId = overrideCustomerId || null;
        if (!customerId && quid) {
            const snap = await db.collection('users').doc(quid).get().catch(() => null);
            customerId = snap?.exists ? snap.data()?.paddle_customer_id : null;
        }
        if (!customerId) return res.status(404).json({ error: 'no_customer_id', uid: quid });
        try {
            const r = await fetch(`${base}/customers/${encodeURIComponent(customerId)}/portal-sessions`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({}),
            });
            const data = await r.json().catch(() => ({}));
            return res.status(200).json({
                ok: r.ok, http_status: r.status, customer_id: customerId,
                endpoint: `POST /customers/${customerId}/portal-sessions`,
                paddle_response: data,
                portal_url: data?.data?.urls?.general?.overview || null,
            });
        } catch (err) {
            return res.status(500).json({ error: err.message });
        }
    }

    // set-sales-disabled / set-sales-enabled: Firestore config/sales 킬스위치 토글 (회귀 테스트용)
    if (action === 'set-sales-disabled') {
        await db.collection('config').doc('sales').set({ enabled: false }, { merge: true });
        return res.status(200).json({ ok: true, action: 'set-sales-disabled', enabled: false });
    }
    if (action === 'set-sales-enabled') {
        await db.collection('config').doc('sales').set({ enabled: true }, { merge: true });
        return res.status(200).json({ ok: true, action: 'set-sales-enabled', enabled: true });
    }

    // get-checkout-session: checkout_sessions 문서 조회 (회귀 테스트용)
    if (action === 'get-checkout-session') {
        const { sessionId: qsid } = req.body || {};
        if (!qsid) return res.status(400).json({ error: 'sessionId_required' });
        const snap = await db.collection('checkout_sessions').doc(qsid).get().catch(() => null);
        if (!snap?.exists) return res.status(404).json({ ok: false, error: 'not_found' });
        const d = snap.data();
        return res.status(200).json({
            ok: true, sessionId: qsid,
            status: d.status || null,
            uid: d.uid || null,
            plan: d.plan || null,
            used_for_txn_id: d.used_for_txn_id || null,
            expires_at: d.expires_at?.toDate?.().toISOString?.() || null,
        });
    }

    // set-notification-status: paddle_notification_log 문서 상태 강제 설정 (실패 복구 회귀 테스트용)
    // 실패 복구 시나리오: status='failed'로 설정 → 같은 event_id 재전송 → 웹훅이 재처리 허용하는지 검증
    if (action === 'set-notification-status') {
        const { eventId: qeid, status: qstatus } = req.body || {};
        if (!qeid) return res.status(400).json({ error: 'eventId_required' });
        const allowed = ['pending', 'in_progress', 'done', 'failed'];
        if (!allowed.includes(qstatus)) return res.status(400).json({ error: 'invalid_status', allowed });
        const ref = db.collection('paddle_notification_log').doc(qeid);
        const snap = await ref.get().catch(() => null);
        if (!snap?.exists) return res.status(404).json({ ok: false, error: 'not_found', eventId: qeid });
        await ref.update({ status: qstatus, _test_override_at: admin.firestore.FieldValue.serverTimestamp() });
        return res.status(200).json({ ok: true, eventId: qeid, status: qstatus });
    }

    // paddle-txn-exists: Paddle API GET /transactions/{txnId} — 사전 발급 txn_id가 실제로 존재하는지 검증
    // Issue 4: paddleTxnId가 서버가 발급한 실제 Paddle 트랜잭션인지 확인
    if (action === 'paddle-txn-exists') {
        const { txnId: qtxn, sessionId: qsid } = req.body || {};
        if (!qtxn) return res.status(400).json({ error: 'txnId_required' });
        const env = process.env.PADDLE_ENVIRONMENT || 'NOT_SET';
        const apiKey = env === 'sandbox'
            ? (process.env.PADDLE_API_KEY_2 || '')
            : (process.env.PADDLE_API_KEY || '');
        if (!apiKey) return res.status(503).json({ error: 'paddle_api_key_not_set', env });
        const base = env === 'sandbox' ? 'https://sandbox-api.paddle.com' : 'https://api.paddle.com';
        try {
            const r = await fetch(`${base}/transactions/${encodeURIComponent(qtxn)}`, {
                headers: { Authorization: `Bearer ${apiKey}` },
            });
            if (r.status === 404) return res.status(200).json({ ok: false, exists: false, txnId: qtxn });
            if (!r.ok) {
                const d = await r.json().catch(() => ({}));
                return res.status(200).json({ ok: false, exists: false, txnId: qtxn, paddle_error: d?.error });
            }
            const d = await r.json().catch(() => ({}));
            const txn = d?.data;
            const customData = txn?.custom_data || {};
            const sessionIdMatch = qsid ? customData.session_id === qsid : null;
            return res.status(200).json({
                ok: true, exists: true, txnId: qtxn,
                status: txn?.status || null,
                checkout_url: txn?.checkout?.url || null,
                custom_data: customData,
                session_id_match: sessionIdMatch,
                price_id: txn?.items?.[0]?.price?.id || null,
            });
        } catch (err) {
            return res.status(500).json({ error: err.message });
        }
    }

    // get-notification-log: paddle_notification_log 문서 조회 (event_id 기반 멱등성 검증용)
    if (action === 'get-notification-log') {
        const { eventId: qeid } = req.body || {};
        if (!qeid) return res.status(400).json({ error: 'eventId_required' });
        const snap = await db.collection('paddle_notification_log').doc(qeid).get().catch(() => null);
        if (!snap?.exists) return res.status(404).json({ ok: false, error: 'not_found' });
        const d = snap.data();
        return res.status(200).json({
            ok: true, docId: qeid,
            status: d.status || null,
            event_id: d.event_id || null,
            notification_id: d.notification_id || null,
            event_type: d.event_type || null,
        });
    }

    // get-plan-by-uid: uid로 직접 Firestore 조회 (관리자용, email 패턴 검증 없음)
    if (action === 'get-plan-by-uid') {
        const { uid: quid } = req.body || {};
        if (!quid) return res.status(400).json({ error: 'uid_required' });
        try {
            const snap = await db.collection('users').doc(quid).get();
            const d = snap.exists ? snap.data() : {};
            // 최근 Paddle 주문 확인 (Webhook 수신 증거)
            // txId 직접 제공 시: PAD-{txId} 문서 직접 조회 (복합 인덱스 불필요)
            // txId 없을 때: 복합 쿼리 (인덱스 필요, 없으면 null)
            let latestOrder = null;
            const { txId: qTxId } = req.body || {};
            if (qTxId) {
                const orderDoc = await db.collection('orders').doc(`PAD-${qTxId}`).get().catch(() => null);
                if (orderDoc?.exists) {
                    latestOrder = {
                        id: orderDoc.id,
                        status: orderDoc.data().status,
                        plan: orderDoc.data().plan,
                        paddle_transaction_id: orderDoc.data().paddle_transaction_id,
                        createdAt: orderDoc.data().createdAt?.toDate?.().toISOString?.() || null,
                    };
                }
            } else {
                const ordersQ = await db.collection('orders')
                    .where('uid', '==', quid)
                    .where('provider', '==', 'paddle')
                    .orderBy('createdAt', 'desc')
                    .limit(1)
                    .get().catch(() => null);
                if (ordersQ && !ordersQ.empty) {
                    latestOrder = {
                        id: ordersQ.docs[0].id,
                        status: ordersQ.docs[0].data().status,
                        plan: ordersQ.docs[0].data().plan,
                        paddle_transaction_id: ordersQ.docs[0].data().paddle_transaction_id,
                        createdAt: ordersQ.docs[0].data().createdAt?.toDate?.().toISOString?.() || null,
                    };
                }
            }
            return res.status(200).json({
                ok: true, uid: quid,
                plan: d.plan || null,
                plan_expires_at: d.plan_expires_at?.toDate?.().toISOString?.() || null,
                paddle_subscription_id: d.paddle_subscription_id || null,
                paddle_customer_id: d.paddle_customer_id || null,
                paddle_subscription_status: d.paddle_subscription_status || null,
                web_entitlement_status: d.web_entitlement?.status || null,
                web_entitlement_expires_at: d.web_entitlement?.expires_at?.toDate?.().toISOString?.() || null,
                web_entitlement_provider: d.web_entitlement?.payment_provider || null,
                latest_paddle_order: latestOrder,
            });
        } catch (err) {
            return res.status(500).json({ error: err.message });
        }
    }

    // id-token-by-uid: uid로 직접 ID Token 발급 (관리자용, email 패턴 검증 없음)
    if (action === 'id-token-by-uid') {
        const { uid: quid } = req.body || {};
        if (!quid) return res.status(400).json({ error: 'uid_required' });
        try {
            const customToken = await adminAuth.createCustomToken(quid);
            const fbApiKey = process.env.FIREBASE_API_KEY || 'AIzaSyATrH_tiqBLr0jp52ZSUqDpLh-iJHwUjHQ';
            const r = await fetch(
                `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${fbApiKey}`,
                { method: 'POST', headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ token: customToken, returnSecureToken: true }) },
            );
            const tokenData = await r.json();
            if (!tokenData.idToken) return res.status(502).json({ error: 'token_exchange_failed', detail: tokenData.error });
            return res.status(200).json({ ok: true, uid: quid, idToken: tokenData.idToken, expiresIn: tokenData.expiresIn });
        } catch (err) {
            return res.status(500).json({ error: err.message });
        }
    }

    // paddle-rotate-webhook: 기존 Sandbox webhook destination 삭제 후 재생성
    // → 신규 endpoint_secret_key 반환 (Sandbox 환경만, INTERNAL_SECRET 보호)
    if (action === 'paddle-rotate-webhook') {
        const env = process.env.PADDLE_ENVIRONMENT || '';
        if (env !== 'sandbox') return res.status(403).json({ error: 'sandbox_only' });
        const apiKey = process.env.PADDLE_API_KEY_2 || '';
        if (!apiKey) return res.status(503).json({ error: 'api_key_not_set' });
        const base = 'https://sandbox-api.paddle.com';
        const WEBHOOK_URL = 'https://neogen-git-staging-veras-projects-e8334c21.vercel.app/api/paddle-webhook';
        const EVENTS = [
            'transaction.completed', 'transaction.payment_failed',
            'subscription.created', 'subscription.activated',
            'subscription.updated', 'subscription.canceled',
            'subscription.paused', 'subscription.resumed',
        ];
        try {
            const h = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' };
            const listR = await fetch(`${base}/notification-settings?per_page=20`, { headers: h });
            const listD = await listR.json().catch(() => ({}));
            const existing = (listD.data || []).filter(n => n.destination === WEBHOOK_URL);
            for (const n of existing) {
                await fetch(`${base}/notification-settings/${n.id}`, { method: 'DELETE', headers: h }).catch(() => {});
            }
            const cr = await fetch(`${base}/notification-settings`, {
                method: 'POST', headers: h,
                body: JSON.stringify({
                    type: 'url',
                    description: 'NeoGen Staging Webhook (rotated)',
                    destination: WEBHOOK_URL,
                    include_sensitive_fields: false,
                    subscribed_events: EVENTS,
                    active: true,
                }),
            });
            const cd = await cr.json().catch(() => ({}));
            if (!cr.ok) return res.status(502).json({ error: 'create_failed', detail: cd.error });
            const newSecret = cd.data?.endpoint_secret_key || null;
            if (!newSecret) return res.status(502).json({ error: 'secret_not_returned' });
            return res.status(200).json({ ok: true, notif_id: cd.data?.id, secret: newSecret });
        } catch (e) {
            return res.status(500).json({ error: e.message });
        }
    }

    if (!email || !ALLOWED.test(email)) return res.status(400).json({ error: 'invalid_email' });

    // create-test-user: 테스트 계정 생성 (없으면 생성, 있으면 기존 반환)
    if (action === 'create-test-user') {
        try {
            let userRecord;
            try { userRecord = await adminAuth.getUserByEmail(email); }
            catch { userRecord = await adminAuth.createUser({ email, emailVerified: true }); }
            return res.status(200).json({ ok: true, uid: userRecord.uid, existed: !!userRecord.metadata?.creationTime });
        } catch (err) {
            return res.status(500).json({ error: err.message });
        }
    }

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
            // Firestore 반영 후 Worker DO에도 동기화 (Worker가 DO에서 구독 상태 읽음)
            let synced = false;
            if (!!(process.env.WORKER_INTERNAL_URL && process.env.INTERNAL_SECRET)) {
                try {
                    await syncKvEntitlement(uid);
                    synced = true;
                } catch (e) {
                    console.error('[set-pro] Worker sync failed:', e.message);
                }
            }
            return res.status(200).json({ ok: true, uid, action: 'set-pro', expires: expires.toISOString(), synced });
        }
        // set-pro-expires-in: Pro 설정 with custom expiry (T4 — Pro 만료 시나리오 테스트용)
        if (action === 'set-pro-expires-in') {
            const { expiresInSeconds } = req.body || {};
            if (!Number.isInteger(expiresInSeconds) || expiresInSeconds < 1 || expiresInSeconds > 86400) {
                return res.status(400).json({ error: 'invalid_expiresInSeconds', range: '1–86400' });
            }
            const expires = new Date(Date.now() + expiresInSeconds * 1000);
            await db.collection('users').doc(uid).set({
                plan: 'pro',
                plan_expires_at: admin.firestore.Timestamp.fromDate(expires),
                web_entitlement: { status: 'active', plan: 'pro', expires_at: admin.firestore.Timestamp.fromDate(expires), payment_provider: 'test', updated_at: admin.firestore.FieldValue.serverTimestamp() },
            }, { merge: true });
            // Worker DO에도 동기화 (만료 시각 포함)
            let synced = false;
            if (!!(process.env.WORKER_INTERNAL_URL && process.env.INTERNAL_SECRET)) {
                try {
                    await syncKvEntitlement(uid);
                    synced = true;
                } catch (e) {
                    console.error('[set-pro-expires-in] Worker sync failed:', e.message);
                }
            }
            return res.status(200).json({ ok: true, uid, action: 'set-pro-expires-in', expires: expires.toISOString(), expiresInSeconds, synced });
        }
        // sync-entitlement: Firebase 현재 상태 → Worker DO 재동기화 (DO sync 실패 복구 경로)
        // set-pro와 달리 Firebase write 없이 syncKvEntitlement만 호출 — 순수 재동기화
        if (action === 'sync-entitlement') {
            let synced = false;
            try {
                await syncKvEntitlement(uid);
                synced = true;
            } catch (e) {
                console.error('[sync-entitlement] Worker sync failed:', e.message);
            }
            return res.status(200).json({ ok: true, uid, action: 'sync-entitlement', synced });
        }
        if (action === 'custom-token') {
            const customToken = await adminAuth.createCustomToken(uid);
            return res.status(200).json({ ok: true, uid, customToken });
        }
        // id-token: custom token → ID token 서버 측 교환 (Firebase REST API)
        if (action === 'id-token') {
            const customToken = await adminAuth.createCustomToken(uid);
            const fbApiKey = process.env.FIREBASE_API_KEY || 'AIzaSyATrH_tiqBLr0jp52ZSUqDpLh-iJHwUjHQ';
            const r = await fetch(
                `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${fbApiKey}`,
                { method: 'POST', headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ token: customToken, returnSecureToken: true }) },
            );
            const data = await r.json();
            if (!data.idToken) return res.status(502).json({ error: 'token_exchange_failed', detail: data.error });
            return res.status(200).json({ ok: true, uid, idToken: data.idToken, expiresIn: data.expiresIn });
        }
        // reset-plan: 테스트 계정 플랜을 초기 상태로 리셋
        if (action === 'reset-plan') {
            const userRef = db.collection('users').doc(uid);
            const snap = await userRef.get();
            if (snap.exists) {
                const { FieldValue } = admin.firestore;
                await userRef.update({
                    plan: FieldValue.delete(), plan_expires_at: FieldValue.delete(),
                    web_entitlement: FieldValue.delete(),
                    paddle_subscription_id: FieldValue.delete(), paddle_customer_id: FieldValue.delete(),
                    paddle_subscription_status: FieldValue.delete(),
                    updated_at: FieldValue.serverTimestamp(),
                });
            }
            return res.status(200).json({ ok: true, uid, action: 'reset-plan', existed: snap.exists });
        }
        // get-plan: Firestore 플랜 상태 서버 측 조회 (Admin SDK — 인증 불필요)
        if (action === 'get-plan') {
            const snap = await db.collection('users').doc(uid).get();
            const d = snap.exists ? snap.data() : {};
            return res.status(200).json({
                ok: true, uid,
                plan: d.plan || null,
                plan_expires_at: d.plan_expires_at?.toDate?.().toISOString?.() || null,
                paddle_subscription_id: d.paddle_subscription_id || null,
                paddle_customer_id: d.paddle_customer_id || null,
                paddle_subscription_status: d.paddle_subscription_status || null,
                web_entitlement_status: d.web_entitlement?.status || null,
            });
        }
        // paddle-cancel-subscription: Sandbox 전용 — Paddle API로 구독 취소
        // 웹훅 발생 테스트 목적 (subscription.canceled 수신 → Firebase 반영 검증)
        if (action === 'paddle-cancel-subscription') {
            const { subscriptionId } = req.body || {};
            if (!subscriptionId) return res.status(400).json({ error: 'subscriptionId required' });
            const env = process.env.PADDLE_ENVIRONMENT || '';
            if (env !== 'sandbox') return res.status(403).json({ error: 'sandbox_only' });
            const apiKey = process.env.PADDLE_API_KEY_2 || '';
            if (!apiKey) return res.status(503).json({ error: 'paddle_api_key_not_set' });
            const base = 'https://sandbox-api.paddle.com';
            try {
                const r = await fetch(`${base}/subscriptions/${subscriptionId}/cancel`, {
                    method: 'POST',
                    headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ effective_from: 'immediately' }),
                });
                const data = await r.json();
                return res.status(200).json({ ok: r.ok, paddle_status: r.status, data });
            } catch (e) {
                return res.status(502).json({ error: e.message });
            }
        }
        // paddle-get-notification-log: event_id로 paddle_notification_log 조회
        if (action === 'paddle-get-notification-log') {
            const { eventId } = req.body || {};
            if (!eventId) return res.status(400).json({ error: 'eventId required' });
            const snap = await db.collection('paddle_notification_log').doc(eventId).get();
            if (!snap.exists) return res.status(404).json({ error: 'not_found' });
            const d = snap.data();
            return res.status(200).json({
                ok: true, eventId,
                status: d.status,
                do_synced: d.do_synced ?? null,
                event_type: d.event_type,
                processed_at: d.processed_at?.toDate?.().toISOString?.() || null,
            });
        }
        // paddle-list-notification-logs: uid의 최근 paddle_notification_log 조회
        // event_id는 uid와 직접 연결되지 않으므로 orders에서 event_id 역조회
        if (action === 'paddle-list-recent-logs') {
            // orders/{PAD-txId}에서 uid의 최근 txId 조회 → notification_log에서 event 찾기
            const ordersSnap = await db.collection('orders')
                .where('uid', '==', uid)
                .where('provider', '==', 'paddle')
                .orderBy('createdAt', 'desc')
                .limit(5)
                .get();
            const txIds = ordersSnap.docs.map(d => d.data().paddle_transaction_id).filter(Boolean);
            // paddle_notification_log를 event_type + 최근 항목으로 조회
            const logsSnap = await db.collection('paddle_notification_log')
                .where('event_type', '==', 'transaction.completed')
                .orderBy('started_at', 'desc')
                .limit(20)
                .get();
            const logs = logsSnap.docs
                .map(d => ({ id: d.id, ...d.data(), started_at: d.data().started_at?.toDate?.().toISOString?.() || null }))
                .filter(l => l.status === 'done');
            return res.status(200).json({ ok: true, uid, txIds, logs: logs.slice(0, 5) });
        }
        await adminAuth.updateUser(uid, { emailVerified: true });
        return res.status(200).json({ ok: true, uid, emailVerified: true, project: process.env.FIREBASE_PROJECT_ID || 'unknown' });
    } catch (err) {
        return res.status(500).json({ error: err.message });
    }
}
