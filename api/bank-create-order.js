// === NeoGen: 계좌이체 주문 생성 ===
// 로그인 사용자에게 입금자명으로 쓸 주문코드를 발급하고, 입금 계좌 정보를 돌려준다.
// 계좌 정보는 Vercel 환경변수(BANK_NAME, BANK_ACCOUNT, BANK_HOLDER)에서만 읽는다.
import crypto from 'crypto';
import { db, admin, PLANS, applyCors, requireUser } from './_lib/firebaseAdmin.js';

// 헷갈리는 글자(0/O, 1/I/L) 제외
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function makeDepositCode() {
    const bytes = crypto.randomBytes(5);
    let code = '';
    for (const b of bytes) code += CODE_CHARS[b % CODE_CHARS.length];
    return `NG${code}`;
}

import { isSalesEnabled } from './_lib/salesControl.js';

export default async function handler(req, res) {
    applyCors(req, res);
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method !== 'POST') return res.status(405).end();

    if (!(await isSalesEnabled())) {
        return res.status(503).json({ error: 'sales_disabled' });
    }

    const user = await requireUser(req);
    if (!user) return res.status(401).json({ error: '로그인이 필요합니다.' });

    const plan = req.body?.plan;
    const price = PLANS[plan];
    if (!price) return res.status(400).json({ error: '알 수 없는 요금제입니다.' });

    const bank = {
        name: process.env.BANK_NAME || '',
        account: process.env.BANK_ACCOUNT || '',
        holder: process.env.BANK_HOLDER || '',
    };
    if (!bank.name || !bank.account || !bank.holder) {
        return res.status(503).json({ error: '계좌이체 결제가 아직 준비되지 않았어요.' });
    }

    // 같은 사용자의 입금 대기 주문이 같은 요금제로 이미 있으면 재사용 (중복 주문 방지)
    const existing = await db.collection('orders')
        .where('uid', '==', user.uid)
        .where('status', '==', 'awaiting_deposit')
        .get();
    const same = existing.docs.find((d) => d.data().plan === plan);
    if (same) {
        const o = same.data();
        return res.status(200).json({
            orderId: same.id, depositCode: o.depositCode, amount: o.amount,
            orderName: price.orderName, bank,
        });
    }

    const depositCode = makeDepositCode();
    const ref = db.collection('orders').doc(`BK-${Date.now()}-${depositCode}`);
    await ref.set({
        uid: user.uid,
        email: user.email || '',
        plan,
        amount: price.amount,
        provider: 'bank',
        source: 'bank_manual',  // toss 가상계좌(source:'toss_virtual')와 구분
        status: 'awaiting_deposit',
        depositCode,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return res.status(200).json({
        orderId: ref.id, depositCode, amount: price.amount,
        orderName: price.orderName, bank,
    });
}
