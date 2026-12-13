// === NeoGen: Webhook 통합 핸들러 ===
// /api/toss-webhook       → /api/webhooks?source=toss        (vercel.json rewrite)
// /api/revenuecat-webhook → /api/webhooks?source=revenuecat  (vercel.json rewrite)
//
// bodyParser: false — raw body 필수 (Toss 서명 검증). RevenueCat은 raw body에서 직접 파싱.

export const config = { api: { bodyParser: false } };

import crypto from 'crypto';
import { db, admin } from './_lib/firebaseAdmin.js';
import { syncKvEntitlement } from './_lib/kvHelper.js';
import {validateRcEvent,rcTransition} from './_lib/revenueCatPolicy.js';
import {
    applyAppEntitlementInTx,
    expireAppEntitlementInTx,
    recalcPlanFromOrders,
    computeAggregate,
    updateWebEntitlement,
} from './_lib/entitlement.js';

async function readRawBody(req) {
    const chunks = [];
    for await (const chunk of req) {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
}

// ════════════════════════════════════════
// Toss Webhook (구: toss-webhook.js)
// ════════════════════════════════════════

function verifyTossSignature(sigHeader, body, transmissionTime) {
    const secret = process.env.TOSS_WEBHOOK_SECRET || '';
    if (!secret) return false;
    const signingInput = `${body}:${transmissionTime}`;
    const computedHash = crypto.createHmac('sha256', secret).update(signingInput).digest();
    const sigs = String(sigHeader || '').split(',').map((s) => s.trim());
    return sigs.some((s) => {
        if (!s.startsWith('v1:')) return false;
        try {
            const decoded = Buffer.from(s.slice(3), 'base64');
            if (decoded.length !== computedHash.length) return false;
            return crypto.timingSafeEqual(decoded, computedHash);
        } catch { return false; }
    });
}

function isTransmissionFresh(transmissionTime) {
    if (!transmissionTime) return false;
    return Math.abs(Date.now() - new Date(transmissionTime).getTime()) <= 5 * 60 * 1000;
}

async function verifyTossPayment(orderId, expectedAmount) {
    const secretKey = process.env.TOSS_SECRET_KEY || '';
    if (!secretKey) return false;
    try {
        const basic = Buffer.from(`${secretKey}:`).toString('base64');
        const r = await fetch(
            `https://api.tosspayments.com/v1/payments/orders/${encodeURIComponent(orderId)}`,
            { headers: { Authorization: `Basic ${basic}` } },
        );
        if (!r.ok) return false;
        const payment = await r.json();
        return payment.status === 'DONE' && Number(payment.totalAmount) === expectedAmount;
    } catch { return false; }
}

async function recalcWebProAfterCancel(uid) {
    const q = await db.collection('orders')
        .where('uid', '==', uid).where('source', '==', 'web').where('status', '==', 'done').get();
    if (q.empty) {
        await updateWebEntitlement(uid, { status: 'expired' });
        await syncKvEntitlement(uid);
        return;
    }
    const now = Date.now();
    let maxExpires = 0;
    for (const doc of q.docs) {
        const exp = doc.data().plan_expires_at?.toDate?.()?.getTime?.() || 0;
        if (exp > maxExpires) maxExpires = exp;
    }
    if (maxExpires > now) {
        await updateWebEntitlement(uid, { status: 'active', expires_at: admin.firestore.Timestamp.fromMillis(maxExpires) });
        await syncKvEntitlement(uid);
    } else {
        await updateWebEntitlement(uid, { status: 'expired' });
        await syncKvEntitlement(uid);
    }
}

async function handleTossWebhook(req, res, rawBody) {
    let parsedBody;
    try { parsedBody = JSON.parse(rawBody); } catch {
        return res.status(400).json({ error: 'invalid json' });
    }

    const sigHeader = req.headers['tosspayments-webhook-signature'] || '';
    const transmissionTime = req.headers['tosspayments-webhook-transmission-time'] || '';

    if (!verifyTossSignature(sigHeader, rawBody, transmissionTime)) {
        return res.status(401).json({ error: 'invalid signature' });
    }
    if (process.env.TOSS_WEBHOOK_SECRET && !isTransmissionFresh(transmissionTime)) {
        return res.status(400).json({ error: 'stale transmission' });
    }

    const { eventType, data } = parsedBody || {};
    if (!eventType || !data) return res.status(400).json({ error: 'bad payload' });

    try {
        if (eventType === 'PAYMENT_STATUS_CHANGED') {
            const { paymentKey, orderId, status, totalAmount } = data;
            if (!orderId) return res.status(200).json({ ok: true, skipped: 'no orderId' });
            const orderRef = db.collection('orders').doc(orderId);

            if (status === 'DONE') {
                await db.runTransaction(async (tx) => {
                    const snap = await tx.get(orderRef);
                    if (!snap.exists) return;
                    const o = snap.data();
                    if (o.status === 'done' || o.status === 'confirming') return;
                    tx.update(orderRef, {
                        status: 'webhook_pending_review', webhookDone: true,
                        webhookAt: admin.firestore.FieldValue.serverTimestamp(),
                        webhookPaymentKey: paymentKey || null, webhookTotalAmount: totalAmount || null,
                    });
                });
            } else if (status === 'CANCELED') {
                await db.runTransaction(async (tx) => {
                    const snap = await tx.get(orderRef);
                    if (!snap.exists) return;
                    if (snap.data().status === 'cancelled') return;
                    tx.update(orderRef, {
                        status: 'cancelled', cancelledAt: admin.firestore.FieldValue.serverTimestamp(),
                        cancelledByWebhook: true, updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                    });
                });
                const snap = await orderRef.get();
                if (snap.exists && snap.data().uid) {
                    await recalcWebProAfterCancel(snap.data().uid);
                    await recalcPlanFromOrders(snap.data().uid);
                }
            } else if (status === 'PARTIAL_CANCELED') {
                await orderRef.set({
                    webhookPartialCancel: true, partialCancelAt: admin.firestore.FieldValue.serverTimestamp(),
                    needsManualReview: true,
                }, { merge: true });
            }

        } else if (eventType === 'DEPOSIT_CALLBACK') {
            const { orderId, status, secret: depositSecret } = data;
            if (!orderId) return res.status(200).json({ ok: true, skipped: 'no orderId' });
            const orderRef = db.collection('orders').doc(orderId);
            const snap = await orderRef.get();
            if (!snap.exists) return res.status(200).json({ ok: true, skipped: 'unknown order' });
            const o = snap.data();
            if (o.source !== 'toss_virtual') return res.status(200).json({ ok: true, skipped: 'manual_order' });

            if (status === 'DONE' && o.status === 'pending') {
                const verified = await verifyTossPayment(orderId, o.amount);
                if (!verified) {
                    console.error('[webhooks/toss] DEPOSIT_CALLBACK cross-validation failed', orderId);
                    return res.status(500).json({ error: 'cross_validation_failed' });
                }
                const { applyPaidOrder } = await import('./_lib/firebaseAdmin.js');
                await db.runTransaction(async (tx) => {
                    const freshSnap = await tx.get(orderRef);
                    if (!freshSnap.exists || freshSnap.data().status !== 'pending') return;
                    await applyPaidOrder(tx, { uid: o.uid, plan: o.plan, orderRef, provider: 'toss_virtual', extra: { depositSecret } });
                });
            } else if (status === 'CANCELED') {
                await orderRef.update({ status: 'cancelled', updatedAt: admin.firestore.FieldValue.serverTimestamp() });
            }

        } else if (eventType === 'CANCEL_STATUS_CHANGED') {
            const orderId = data.orderId || data.payment?.orderId;
            if (orderId) {
                await db.collection('orders').doc(orderId).set({
                    webhookCancelStatus: data.cancel?.status || 'unknown',
                    webhookCancelAt: admin.firestore.FieldValue.serverTimestamp(),
                }, { merge: true });
            }
        }

        return res.status(200).json({ ok: true });
    } catch (e) {
        console.error('[webhooks/toss]', e);
        return res.status(500).json({ error: 'internal' });
    }
}

// ════════════════════════════════════════
// RevenueCat Webhook (구: revenuecat-webhook.js)
// ════════════════════════════════════════

function rcAuthorized(req) {
    const expected=Buffer.from(process.env.REVENUECAT_WEBHOOK_AUTH||'');
    const got=Buffer.from(String(req.headers.authorization||''));
    return expected.length>0 && expected.length===got.length && crypto.timingSafeEqual(got,expected);
}

async function handleRevenueCatWebhook(req, res, body) {
    if (!rcAuthorized(req)) return res.status(401).json({ error: 'unauthorized' });

    const ev = body?.event;
    if (!ev?.type || !ev?.id) return res.status(400).json({ error: 'bad payload' });
    if (ev.type === 'TEST') return res.status(200).json({ ok: true, test: true });

    if (ev.type==='TRANSFER') return res.status(200).json({ok:true,skipped:'transfer_not_implemented'});
    const invalid=validateRcEvent(ev);
    if(invalid) {
        if(invalid==='products_not_configured') return res.status(503).json({error:invalid});
        return res.status(200).json({ok:true,skipped:invalid});
    }
    const uid=ev.app_user_id;
    const provider=ev.store==='APP_STORE'?'app_store':'play_store';
    const field=provider==='app_store'?'ios_entitlement':'android_entitlement';
    const userRef=db.collection('users').doc(uid);
    const logRef=db.collection('orders').doc('RC-'+ev.id);
    const expiresMs=Number(ev.expiration_at_ms)||0;

    try {
        await db.runTransaction(async (tx) => {
            const [logSnap, userSnap] = await Promise.all([tx.get(logRef), tx.get(userRef)]);
            if (logSnap.exists) return;
            const currentData = userSnap.exists ? userSnap.data() : {};

            if(!userSnap.exists || currentData.deleted===true) return;
            const current=currentData[field]||{};
            const transition=rcTransition(ev,current);
            if(transition) {
                const {expiresMs:nextExpiry,...fields}=transition;
                const patch={...current,...fields,payment_provider:provider,updated_at:admin.firestore.FieldValue.serverTimestamp()};
                if(nextExpiry) patch.expires_at=admin.firestore.Timestamp.fromMillis(nextExpiry);
                tx.set(userRef,{[field]:patch,...computeAggregate({...currentData,[field]:patch})},{merge:true});
            }

            tx.set(logRef, {
                uid, provider, type: ev.type, product_id: ev.product_id || '',
                environment: ev.environment || '', expiration_at_ms: expiresMs || null,
                price_in_purchased_currency: ev.price_in_purchased_currency ?? null,
                currency: ev.currency || '', status: 'rc_event',
                createdAt: admin.firestore.FieldValue.serverTimestamp(),
            });
        });

        await syncKvEntitlement(uid).catch(e => console.warn('[revenuecat] KV sync failed:',e.message));

        return res.status(200).json({ ok: true });
    } catch (e) {
        console.error('[webhooks/revenuecat]', e);
        return res.status(500).json({ error: 'internal' });
    }
}

// ════════════════════════════════════════
// 라우터
// ════════════════════════════════════════
export default async function handler(req, res) {
    if (req.method !== 'POST') return res.status(405).end();

    const rawBody = await readRawBody(req);
    const source = req.query.source;

    if (source === 'toss') {
        return handleTossWebhook(req, res, rawBody);
    }
    if (source === 'revenuecat') {
        let body;
        try { body = JSON.parse(rawBody); } catch {
            return res.status(400).json({ error: 'invalid_json' });
        }
        return handleRevenueCatWebhook(req, res, body);
    }
    return res.status(404).end();
}
