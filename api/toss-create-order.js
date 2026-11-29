// === NeoGen: 토스 결제 주문 생성 ===
// 로그인 사용자만 호출 가능. 금액은 서버 요금표에서 정하고 Firestore orders/{orderId} 에 기록한다.
import crypto from 'crypto';
import { db, admin, PLANS, applyCors, requireUser } from './_lib/firebaseAdmin.js';

export default async function handler(req, res) {
    applyCors(req, res);
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method !== 'POST') return res.status(405).end();

    const user = await requireUser(req);
    if (!user) return res.status(401).json({ error: '로그인이 필요합니다.' });

    const plan = req.body?.plan;
    const price = PLANS[plan];
    if (!price) return res.status(400).json({ error: '알 수 없는 요금제입니다.' });

    // 토스 orderId 규칙: 6~64자, 영문·숫자·-·_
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
