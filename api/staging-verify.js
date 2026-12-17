// === 임시 Staging 검증 엔드포인트 (remove after verification) ===
// Preview 환경 전용 — 베라의 Sandbox 결제 사후 검증용
// 보안: VERCEL_ENV=preview에서만 활성화 + 헤더 패스프레이즈 필수

import { db, admin } from './_lib/firebaseAdmin.js';
import { resolvePaddleConfig } from './_lib/paddleEnv.js';

const PASSPHRASE = 'stg-verify-2026-neo';

export default async function handler(req, res) {
    if (req.method !== 'POST') return res.status(405).end();
    if (process.env.VERCEL_ENV !== 'preview') return res.status(404).end();
    if (req.headers['x-stg-verify'] !== PASSPHRASE) return res.status(403).json({ error: 'forbidden' });

    const { uid } = req.body || {};
    if (!uid || !/^[A-Za-z0-9]{20,36}$/.test(uid)) return res.status(400).json({ error: 'invalid_uid' });

    const report = { uid, timestamp: new Date().toISOString() };

    // ── 1. users/{uid} — web_entitlement, plan, paddle fields ──
    try {
        const snap = await db.collection('users').doc(uid).get();
        if (snap.exists) {
            const d = snap.data();
            report.user = {
                plan: d.plan || null,
                web_entitlement: d.web_entitlement || null,
                paddle_customer_id: d.paddle_customer_id || null,
                paddle_subscription_id: d.paddle_subscription_id || null,
                paddle_subscription_status: d.paddle_subscription_status || null,
                deleted: d.deleted || false,
            };
        } else {
            report.user = null;
        }
    } catch (e) {
        report.user_error = e.message;
    }

    // ── 2. orders — uid 기준 최근 5건 + 직접 doc 조회 폴백 ──
    const { docIds } = req.body || {};
    try {
        const q = await db.collection('orders')
            .where('uid', '==', uid)
            .orderBy('createdAt', 'desc')
            .limit(5)
            .get();
        report.orders = q.docs.map(d => ({
            id: d.id, ...d.data(),
            createdAt: d.data().createdAt?.toDate?.()?.toISOString() || null,
        }));
    } catch (e) {
        report.orders_error = e.message.substring(0, 60);
        // 인덱스 없을 경우: docIds 파라미터로 직접 조회
        if (docIds && Array.isArray(docIds)) {
            report.orders_direct = await Promise.all(docIds.map(async id => {
                try {
                    const snap = await db.collection('orders').doc(id).get();
                    if (!snap.exists) return { id, found: false };
                    const d = snap.data();
                    return { id, uid: d.uid, provider: d.provider, plan: d.plan,
                        status: d.status, paddle_transaction_id: d.paddle_transaction_id,
                        paddle_subscription_id: d.paddle_subscription_id,
                        amount: d.amount, currency_code: d.currency_code,
                        createdAt: d.createdAt?.toDate?.()?.toISOString() || null };
                } catch (e2) { return { id, error: e2.message }; }
            }));
        }
    }

    // ── 3. paddle_notification_log — 최근 10건 (event_type, status, do_synced) ──
    try {
        const q = await db.collection('paddle_notification_log')
            .orderBy('started_at', 'desc')
            .limit(10)
            .get();
        report.notification_log = q.docs.map(d => ({
            id: d.id,
            event_type: d.data().event_type,
            status: d.data().status,
            do_synced: d.data().do_synced,
            notification_id: d.data().notification_id,
            event_id: d.data().event_id,
            occurred_at: d.data().occurred_at,
            processed_at: d.data().processed_at?.toDate?.()?.toISOString() || null,
            started_at: d.data().started_at?.toDate?.()?.toISOString() || null,
            error: d.data().error || null,
        }));
    } catch (e) {
        report.notification_log_error = e.message;
    }

    // ── 4. checkout_sessions — uid 기준 최근 5건 ──
    try {
        const q = await db.collection('checkout_sessions')
            .where('uid', '==', uid)
            .orderBy('created_at', 'desc')
            .limit(5)
            .get();
        report.checkout_sessions = q.docs.map(d => ({
            id: d.id,
            status: d.data().status,
            plan: d.data().plan,
            paddle_txn_id: d.data().paddle_txn_id,
            paddle_environment: d.data().paddle_environment,
            expires_at: d.data().expires_at?.toDate?.()?.toISOString() || null,
            created_at: d.data().created_at?.toDate?.()?.toISOString() || null,
            used_for_txn_id: d.data().used_for_txn_id || null,
            used_at: d.data().used_at?.toDate?.()?.toISOString() || null,
        }));
    } catch (e) {
        report.checkout_sessions_error = e.message;
    }

    // ── 5. Paddle API — recent transactions ──
    try {
        const cfg = resolvePaddleConfig();
        if (!cfg.error && cfg.apiKey) {
            const r = await fetch(`${cfg.base}/transactions?per_page=10&order_by=created_at[DESC]`, {
                headers: { Authorization: `Bearer ${cfg.apiKey}` },
            });
            if (r.ok) {
                const txData = await r.json();
                report.paddle_transactions = (txData?.data || []).map(tx => ({
                    id: tx.id,
                    status: tx.status,
                    created_at: tx.created_at,
                    customer_id: tx.customer_id,
                    subscription_id: tx.subscription_id,
                    custom_data: tx.custom_data,
                    total: tx.details?.totals?.total,
                    currency: tx.currency_code,
                }));
            } else {
                report.paddle_transactions_error = `HTTP ${r.status}`;
            }
        } else {
            report.paddle_transactions_error = 'paddle not configured: ' + (cfg.error || 'no apiKey');
        }
    } catch (e) {
        report.paddle_transactions_error = e.message;
    }

    // ── 6. KV entitlement (Worker sync 결과) ──
    try {
        const kvUrl = process.env.WORKER_INTERNAL_URL;
        if (kvUrl) {
            const r = await fetch(`${kvUrl}/sync-status?uid=${uid}`, {
                headers: { 'x-internal-secret': process.env.WORKER_INTERNAL_SECRET || '' },
            });
            if (r.ok) {
                report.kv_entitlement = await r.json();
            } else {
                report.kv_entitlement_error = `HTTP ${r.status}`;
            }
        } else {
            report.kv_entitlement_error = 'WORKER_INTERNAL_URL not set';
        }
    } catch (e) {
        report.kv_entitlement_error = e.message;
    }

    return res.status(200).json(report);
}
