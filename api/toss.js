// === NeoGen: Toss 결제 — 주문 생성 + 결제 승인 (통합) ===
// /api/toss-create-order → /api/toss?action=create-order  (vercel.json rewrite)
// /api/toss-confirm      → /api/toss?action=confirm       (vercel.json rewrite)

import crypto from 'crypto';
import { db, admin, PLANS, applyCors, requireUser, addCalendarPeriod } from './_lib/firebaseAdmin.js';
import { isSalesEnabled } from './_lib/salesControl.js';
import { writeKvPlan } from './_lib/kvHelper.js';
import { applyWebEntitlementInTx, recalcPlanFromOrders } from './_lib/entitlement.js';

const TOSS_CONFIRM_URL = 'https://api.tosspayments.com/v1/payments/confirm';

// ── 주문 생성 (구: toss-create-order) ──────────────────────────────
async function handleCreateOrder(req, res) {
    if (req.method !== 'POST') return res.status(405).end();

    if (!(await isSalesEnabled())) {
        return res.status(503).json({ error: 'sales_disabled' });
    }

    const user = await requireUser(req);
    if (!user) return res.status(401).json({ error: '로그인이 필요합니다.' });

    const plan = req.body?.plan;
    const price = PLANS[plan];
    if (!price) return res.status(400).json({ error: '알 수 없는 요금제입니다.' });

    const orderId = `NG-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;

    await db.collection('orders').doc(orderId).set({
        uid: user.uid,
        email: user.email || '',
        plan,
        amount: price.amount,
        status: 'pending',
        provider: 'toss',
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return res.status(200).json({
        orderId,
        amount: price.amount,
        orderName: price.orderName,
    });
}

// ── 결제 승인 (구: toss-confirm) ──────────────────────────────
async function handleConfirm(req, res) {
    if (req.method !== 'POST') return res.status(405).end();

    const user = await requireUser(req);
    if (!user) return res.status(401).json({ error: '로그인이 필요합니다.' });

    const { paymentKey, orderId } = req.body || {};
    const amount = Number(req.body?.amount);
    if (!paymentKey || !orderId || !Number.isFinite(amount)) {
        return res.status(400).json({ error: '결제 정보가 올바르지 않습니다.' });
    }

    const orderRef = db.collection('orders').doc(orderId);

    let order;
    try {
        order = await db.runTransaction(async (tx) => {
            const snap = await tx.get(orderRef);
            if (!snap.exists) throw new Error('ORDER_NOT_FOUND');
            const o = snap.data();
            if (o.uid !== user.uid) throw new Error('ORDER_OWNER_MISMATCH');
            if (o.status === 'done') throw new Error('ALREADY_DONE');
            if (o.status !== 'pending') throw new Error('ORDER_IN_PROGRESS');
            if (o.amount !== amount) throw new Error('AMOUNT_MISMATCH');
            tx.update(orderRef, { status: 'confirming', paymentKey });
            return o;
        });
    } catch (e) {
        if (e.message === 'ALREADY_DONE') return res.status(200).json({ ok: true, already: true });
        const map = {
            ORDER_NOT_FOUND: [404, '주문을 찾을 수 없습니다.'],
            ORDER_OWNER_MISMATCH: [403, '본인 주문이 아닙니다.'],
            ORDER_IN_PROGRESS: [409, '이미 처리 중인 주문입니다.'],
            AMOUNT_MISMATCH: [400, '결제 금액이 주문 금액과 다릅니다.'],
        };
        const [code, msg] = map[e.message] || [500, '주문 확인 중 오류가 발생했습니다.'];
        return res.status(code).json({ error: msg });
    }

    const secretKey = process.env.TOSS_SECRET_KEY;
    if (!secretKey) {
        await orderRef.update({ status: 'pending' });
        return res.status(500).json({ error: '결제 서버 설정이 완료되지 않았습니다.' });
    }
    const basic = Buffer.from(`${secretKey}:`).toString('base64');

    let toss;
    let tossOk = false;
    try {
        const r = await fetch(TOSS_CONFIRM_URL, {
            method: 'POST',
            headers: {
                Authorization: `Basic ${basic}`,
                'Content-Type': 'application/json',
                'Idempotency-Key': orderId,
            },
            body: JSON.stringify({ paymentKey, orderId, amount }),
        });
        toss = await r.json();
        tossOk = r.ok && toss.status === 'DONE' && Number(toss.totalAmount) === order.amount;
    } catch (e) {
        toss = { code: 'NETWORK_ERROR', message: String(e) };
    }

    if (!tossOk) {
        await orderRef.update({
            status: 'failed',
            failCode: toss?.code || 'UNKNOWN',
            failMessage: toss?.message || '',
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        return res.status(400).json({ error: toss?.message || '결제 승인에 실패했어요.', code: toss?.code });
    }

    const userRef = db.collection('users').doc(user.uid);
    const { unit, count } = PLANS[order.plan];
    const proExpires = await db.runTransaction(async (tx) => {
        const u = await tx.get(userRef);
        const now = Date.now();
        const webEnt = u.exists ? u.data().web_entitlement : null;
        const curWebExp = webEnt?.expires_at?.toDate?.()?.getTime?.() ?? 0;
        const base = curWebExp && curWebExp > now ? new Date(curWebExp) : new Date(now);
        const expires = addCalendarPeriod(base, unit, count);

        applyWebEntitlementInTx(tx, userRef, {
            plan: order.plan,
            expiresDate: expires,
            orderId,
            provider: 'toss',
        });
        tx.set(userRef, {
            last_payment_key: paymentKey,
            source: 'web',
        }, { merge: true });
        tx.update(orderRef, {
            status: 'done',
            source: 'web',
            approvedAt: toss.approvedAt || null,
            method: toss.method || null,
            receiptUrl: toss.receipt?.url || null,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        return expires;
    });
    await recalcPlanFromOrders(user.uid).catch(() => {});
    await writeKvPlan(user.uid, 'pro', proExpires).catch(() => {});

    return res.status(200).json({ ok: true, receiptUrl: toss.receipt?.url || null });
}

// ── 라우터 ──────────────────────────────
export default async function handler(req, res) {
    applyCors(req, res);
    if (req.method === 'OPTIONS') return res.status(204).end();

    const action = req.query.action;
    if (action === 'create-order') return handleCreateOrder(req, res);
    if (action === 'confirm')       return handleConfirm(req, res);
    return res.status(404).end();
}
