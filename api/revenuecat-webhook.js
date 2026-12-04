// === NeoGen: RevenueCat 웹훅 (앱내 구독 → Firestore 반영) ===
// RevenueCat 대시보드 > Integrations > Webhooks
//   URL: https://neogenworld.com/api/revenuecat-webhook
//   Authorization header: Vercel 환경변수 REVENUECAT_WEBHOOK_AUTH 와 같은 값
// 앱은 Firebase uid 를 RevenueCat app_user_id 로 쓰므로, 여기서 users/{uid} 에 바로 반영한다.
import crypto from 'crypto';
import { db, admin } from './_lib/firebaseAdmin.js';

// 구독이 살아 있는 상태가 되는 이벤트
const GRANT = new Set(['INITIAL_PURCHASE', 'RENEWAL', 'PRODUCT_CHANGE', 'UNCANCELLATION', 'NON_RENEWING_PURCHASE']);

function authorized(req) {
    const expected = process.env.REVENUECAT_WEBHOOK_AUTH || '';
    const got = req.headers.authorization || '';
    if (!expected || got.length !== expected.length) return false;
    return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

// 익명 ID가 아닌 실제 Firebase uid 를 찾는다
function pickUid(ev) {
    const ids = [ev.app_user_id, ev.original_app_user_id, ...(ev.aliases || [])];
    return ids.find((id) => id && !String(id).startsWith('$RCAnonymousID')) || null;
}

function providerOf(store) {
    if (store === 'APP_STORE') return 'app_store';
    if (store === 'PLAY_STORE') return 'play_store';
    return `rc_${String(store || 'unknown').toLowerCase()}`;
}

export default async function handler(req, res) {
    if (req.method !== 'POST') return res.status(405).end();
    if (!authorized(req)) return res.status(401).json({ error: 'unauthorized' });

    const ev = req.body?.event;
    if (!ev?.type || !ev?.id) return res.status(400).json({ error: 'bad payload' });
    if (ev.type === 'TEST') return res.status(200).json({ ok: true, test: true });

    const uid = pickUid(ev);
    if (!uid) return res.status(200).json({ ok: true, skipped: 'anonymous' });

    const userRef = db.collection('users').doc(uid);
    const logRef = db.collection('orders').doc(`RC-${ev.id}`);
    const provider = providerOf(ev.store);
    const expiresMs = Number(ev.expiration_at_ms) || 0;

    try {
        await db.runTransaction(async (tx) => {
            const [logSnap, userSnap] = await Promise.all([tx.get(logRef), tx.get(userRef)]);
            if (logSnap.exists) return; // 같은 이벤트 중복 수신
            const u = userSnap.exists ? userSnap.data() : {};
            const curMs = u.plan_expires_at?.toDate?.()?.getTime?.() || 0;
            const fromApp = u.payment_provider === 'app_store' || u.payment_provider === 'play_store';

            if (GRANT.has(ev.type) && expiresMs) {
                // 웹 이용권이 더 길게 남아 있으면 줄이지 않는다
                const keep = curMs > expiresMs && !fromApp;
                tx.set(userRef, {
                    plan: 'pro',
                    status: 'active',
                    payment_provider: keep ? u.payment_provider : provider,
                    plan_expires_at: admin.firestore.Timestamp.fromMillis(keep ? curMs : expiresMs),
                    last_order_id: logRef.id,
                }, { merge: true });
            } else if (ev.type === 'CANCELLATION' && fromApp) {
                // 자동갱신만 꺼짐 — 만료일까지는 Pro 유지
                tx.set(userRef, { status: 'cancelled', last_order_id: logRef.id }, { merge: true });
            } else if (ev.type === 'BILLING_ISSUE' && fromApp) {
                tx.set(userRef, { status: 'billing_issue', last_order_id: logRef.id }, { merge: true });
            } else if (ev.type === 'EXPIRATION' && fromApp && curMs <= Date.now() + 60 * 1000) {
                tx.set(userRef, { plan: 'free', status: 'expired', last_order_id: logRef.id }, { merge: true });
            }

            tx.set(logRef, {
                uid,
                provider,
                type: ev.type,
                product_id: ev.product_id || '',
                environment: ev.environment || '',
                expiration_at_ms: expiresMs || null,
                price_in_purchased_currency: ev.price_in_purchased_currency ?? null,
                currency: ev.currency || '',
                status: 'rc_event',
                createdAt: admin.firestore.FieldValue.serverTimestamp(),
            });
        });
        return res.status(200).json({ ok: true });
    } catch (e) {
        console.error('[revenuecat-webhook]', e);
        return res.status(500).json({ error: 'internal' }); // RevenueCat 이 재시도한다
    }
}
