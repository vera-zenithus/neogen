// === NeoGen: 토스 결제 승인 ===
// 결제창 성공 후 받은 paymentKey/orderId/amount 를 서버 주문과 대조한 뒤 토스 승인 API 를 호출한다.
// 승인이 끝나야만 users/{uid} 의 plan 을 pro 로 바꾼다 (클라이언트는 이 필드를 쓸 수 없음: firestore.rules).
import { db, admin, PLANS, applyCors, requireUser, addCalendarPeriod } from './_lib/firebaseAdmin.js';
import { writeKvPlan } from './_lib/kvHelper.js';
import { applyWebEntitlementInTx, recalcPlanFromOrders } from './_lib/entitlement.js';

const TOSS_CONFIRM_URL = 'https://api.tosspayments.com/v1/payments/confirm';

export default async function handler(req, res) {
    applyCors(req, res);
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method !== 'POST') return res.status(405).end();

    const user = await requireUser(req);
    if (!user) return res.status(401).json({ error: '로그인이 필요합니다.' });

    const { paymentKey, orderId } = req.body || {};
    const amount = Number(req.body?.amount);
    if (!paymentKey || !orderId || !Number.isFinite(amount)) {
        return res.status(400).json({ error: '결제 정보가 올바르지 않습니다.' });
    }

    const orderRef = db.collection('orders').doc(orderId);

    // 1) 주문 확인 + 중복 승인 방지 (pending → confirming 을 트랜잭션으로)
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

    // 2) 토스 승인 API 호출 (시크릿 키는 서버 환경변수에만)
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
        return res.status(400).json({ error: toss?.message || '결제 승인에 실패했습니다.', code: toss?.code });
    }

    // 3) 이용 기간 반영: 달력상 1개월/1년 기준, 웹 잔여기간에 이어 붙이기
    const userRef = db.collection('users').doc(user.uid);
    const { unit, count } = PLANS[order.plan];
    const proExpires = await db.runTransaction(async (tx) => {
        const u = await tx.get(userRef);
        const now = Date.now();
        // 웹 구독 잔여기간에 이어 붙이기 (iOS/Android 만료일 혼용 방지)
        const webEnt = u.exists ? u.data().web_entitlement : null;
        const curWebExp = webEnt?.expires_at?.toDate?.()?.getTime?.() ?? 0;
        const base = curWebExp && curWebExp > now ? new Date(curWebExp) : new Date(now);
        const expires = addCalendarPeriod(base, unit, count);

        // web_entitlement 업데이트 + plan aggregate (기존 필드 유지)
        applyWebEntitlementInTx(tx, userRef, {
            plan: order.plan,
            expiresDate: expires,
            orderId,
            provider: 'toss',
        });
        // 기존 호환 필드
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
    // aggregate 재계산 (iOS/Android 만료일도 반영)
    await recalcPlanFromOrders(user.uid).catch(() => {});

    // KV Pro 플래그 업데이트 (Worker 구독 체크용 — 실패해도 결제 완료에 영향 없음)
    await writeKvPlan(user.uid, 'pro', proExpires).catch(() => {})

    return res.status(200).json({ ok: true, receiptUrl: toss.receipt?.url || null });
}
