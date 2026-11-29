// === NeoGen: 토스 결제 승인 ===
// 결제창 성공 후 받은 paymentKey/orderId/amount 를 서버 주문과 대조한 뒤 토스 승인 API 를 호출한다.
// 승인이 끝나야만 users/{uid} 의 plan 을 pro 로 바꾼다 (클라이언트는 이 필드를 쓸 수 없음: firestore.rules).
import { db, admin, PLANS, applyCors, requireUser } from './_lib/firebaseAdmin.js';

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

    // 3) 이용 기간 반영: 남은 기간이 있으면 그 뒤에 이어 붙인다
    const userRef = db.collection('users').doc(user.uid);
    const days = PLANS[order.plan].days;
    await db.runTransaction(async (tx) => {
        const u = await tx.get(userRef);
        const now = Date.now();
        const cur = u.exists ? u.data().plan_expires_at?.toDate?.()?.getTime() : 0;
        const base = cur && cur > now ? cur : now;
        const expires = new Date(base + days * 24 * 60 * 60 * 1000);
        tx.set(userRef, {
            plan: 'pro',
            status: 'active',
            payment_provider: 'toss',
            plan_expires_at: admin.firestore.Timestamp.fromDate(expires),
            last_order_id: orderId,
            last_payment_key: paymentKey,
        }, { merge: true });
        tx.update(orderRef, {
            status: 'done',
            approvedAt: toss.approvedAt || null,
            method: toss.method || null,
            receiptUrl: toss.receipt?.url || null,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
    });

    return res.status(200).json({ ok: true, receiptUrl: toss.receipt?.url || null });
}
