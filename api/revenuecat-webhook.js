// === NeoGen: RevenueCat 웹훅 (앱내 구독 → Firestore 반영) ===
// 공식 이벤트: https://www.revenuecat.com/docs/integrations/webhooks/event-types-and-fields
// RevenueCat 대시보드 > Integrations > Webhooks
//   URL: https://neogenworld.com/api/revenuecat-webhook
//   Authorization header: Vercel 환경변수 REVENUECAT_WEBHOOK_AUTH 와 같은 값
// 앱은 Firebase uid 를 RevenueCat app_user_id 로 쓰므로, 여기서 users/{uid} 에 바로 반영한다.
import crypto from 'crypto';
import { db, admin } from './_lib/firebaseAdmin.js';
import { writeKvPlan, clearKvPlan } from './_lib/kvHelper.js';
import { applyAppEntitlementInTx, expireAppEntitlementInTx } from './_lib/entitlement.js';

// 공식 GRANT 이벤트 (구독 활성화 → Pro 부여)
const GRANT = new Set([
    'INITIAL_PURCHASE',
    'RENEWAL',
    'PRODUCT_CHANGE',
    'UNCANCELLATION',
    'NON_RENEWING_PURCHASE',
    'SUBSCRIPTION_EXTENDED',   // 구독 연장
    'REFUND_REVERSED',         // 환불 취소 → 재활성화
    'TEMPORARY_ENTITLEMENT_GRANT', // RevenueCat 장애 시 임시 부여
]);

// 공식 REVOKE 이벤트 (구독 종료 → 처리)
const REVOKE = new Set([
    'EXPIRATION',
    'SUBSCRIPTION_PAUSED',
]);

function authorized(req) {
    const expected = process.env.REVENUECAT_WEBHOOK_AUTH || '';
    const got = req.headers.authorization || '';
    if (!expected || got.length !== expected.length) return false;
    return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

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

    // Sandbox 이벤트가 운영 권한에 영향 금지
    // NODE_ENV=production 이면 Sandbox 이벤트를 무시한다.
    if (process.env.NODE_ENV === 'production' && ev.environment === 'SANDBOX') {
        return res.status(200).json({ ok: true, skipped: 'sandbox_in_production' });
    }

    const uid = pickUid(ev);
    if (!uid) return res.status(200).json({ ok: true, skipped: 'anonymous' });

    const userRef = db.collection('users').doc(uid);
    const logRef = db.collection('orders').doc(`RC-${ev.id}`);
    const provider = providerOf(ev.store);
    const expiresMs = Number(ev.expiration_at_ms) || 0;

    // TRANSFER 이벤트: app_user_id 전환 처리
    if (ev.type === 'TRANSFER') {
        return res.status(200).json({ ok: true, skipped: 'transfer_not_implemented' });
    }

    try {
        await db.runTransaction(async (tx) => {
            const [logSnap, userSnap] = await Promise.all([tx.get(logRef), tx.get(userRef)]);
            if (logSnap.exists()) return; // 같은 이벤트 중복 수신 방지

            const currentData = userSnap.exists() ? userSnap.data() : {};

            if (GRANT.has(ev.type) && expiresMs) {
                // 앱 플랫폼별 entitlement 업데이트
                applyAppEntitlementInTx(tx, userRef, {
                    provider,
                    productId: ev.product_id,
                    transactionId: ev.id,
                    expiresMs,
                    currentData,
                });
            } else if (ev.type === 'CANCELLATION') {
                // 자동갱신 OFF — 만료일까지는 Pro 유지 (entitlement status는 'active' 유지)
                const field = provider === 'app_store' ? 'ios_entitlement' : 'android_entitlement';
                tx.set(userRef, {
                    [field]: {
                        status: 'active',       // 만료일까지는 활성
                        cancellation_pending: true,
                        updated_at: admin.firestore.FieldValue.serverTimestamp(),
                    },
                    status: 'cancelled',        // 기존 호환 필드
                }, { merge: true });
            } else if (ev.type === 'BILLING_ISSUE') {
                const field = provider === 'app_store' ? 'ios_entitlement' : 'android_entitlement';
                tx.set(userRef, {
                    [field]: {
                        status: 'billing_issue',
                        updated_at: admin.firestore.FieldValue.serverTimestamp(),
                    },
                    status: 'billing_issue',    // 기존 호환
                }, { merge: true });
            } else if (REVOKE.has(ev.type)) {
                // 만료/일시정지 — 해당 플랫폼 entitlement 종료, 웹은 유지
                expireAppEntitlementInTx(tx, userRef, { provider, currentData });
            }

            // 이벤트 로그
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

        // KV 플래그 업데이트 (트랜잭션 외부)
        if (GRANT.has(ev.type) && expiresMs) {
            await writeKvPlan(uid, 'pro', new Date(expiresMs)).catch(() => {});
        } else if (REVOKE.has(ev.type)) {
            // 웹 구독이 살아 있으면 KV는 유지 (외부에서 aggregate로 판단)
            const snap = await userRef.get();
            const d = snap.exists() ? snap.data() : {};
            const webEnt = d.web_entitlement;
            const webActive = webEnt?.status === 'active'
                && webEnt?.expires_at?.toDate?.()?.getTime?.() > Date.now();
            if (!webActive) {
                await clearKvPlan(uid).catch(() => {});
            }
        }

        return res.status(200).json({ ok: true });
    } catch (e) {
        console.error('[revenuecat-webhook]', e);
        return res.status(500).json({ error: 'internal' }); // RevenueCat 이 재시도한다
    }
}
