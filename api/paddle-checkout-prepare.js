// === NeoGen: Paddle Checkout Session 준비 ===
// 클라이언트 custom_data.uid/plan을 웹훅 처리 근거로 사용하지 않는다.
// 대신 서버에서 인증된 uid를 세션 문서에 기록하고, 세션 ID만 클라이언트에 돌려준다.
//
// 흐름:
//   1. 클라이언트 → POST /api/paddle-checkout-prepare  { plan }
//   2. 서버: Firebase 토큰 검증 → uid 확인
//   3. 서버: checkout_sessions/{sessionId} 생성 (uid, plan, priceId, 30분 TTL)
//   4. 클라이언트: Paddle.Checkout.open({ customData: { session_id: sessionId } })
//   5. 웹훅: session_id → checkout_sessions 조회 → 서버 검증 uid/plan 사용
//
// 보안:
//   - uid는 서버 측 Firebase 토큰 검증으로만 확인 — 클라이언트 전달 uid 신뢰 금지
//   - priceId는 서버 환경변수에서 — 클라이언트 전달 priceId 신뢰 금지
//   - 세션 TTL 30분 (만료 세션은 웹훅에서 거부)
//   - 세션은 단일 사용 (웹훅 처리 시 'used'로 마킹)
//   - checkout_sessions 컬렉션은 Firestore 규칙으로 클라이언트 접근 금지

import crypto from 'crypto';
import { db, admin, applyCors, requireUser } from './_lib/firebaseAdmin.js';
import { isSalesEnabled } from './_lib/salesControl.js';

export default async function handler(req, res) {
    applyCors(req, res);
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method !== 'POST') return res.status(405).end();

    // 판매 활성화 확인 (env + Firestore 킬스위치)
    if (!(await isSalesEnabled())) {
        return res.status(503).json({ error: 'sales_disabled' });
    }

    const user = await requireUser(req);
    if (!user) return res.status(401).json({ error: '로그인이 필요합니다.' });

    const plan = req.body?.plan;
    if (plan !== 'pro_monthly' && plan !== 'pro_yearly') {
        return res.status(400).json({ error: '알 수 없는 요금제입니다.' });
    }

    // 가격 ID: 서버 환경변수에서만 (클라이언트 전달 priceId 신뢰 금지)
    const priceId = plan === 'pro_yearly'
        ? (process.env.PADDLE_PRICE_PRO_YEARLY  || '')
        : (process.env.PADDLE_PRICE_PRO_MONTHLY || '');

    if (!priceId) {
        return res.status(503).json({ error: 'paddle_not_configured' });
    }

    // 사용자별 중복 세션 방지: 동일 uid+plan의 유효한 pending 세션이 있으면 재사용
    // 새 세션이 필요할 때마다 Checkout을 열 수 있도록 허용하되, 불필요한 세션 중복 생성 차단
    try {
        const existing = await db.collection('checkout_sessions')
            .where('uid',    '==', user.uid)
            .where('plan',   '==', plan)
            .where('status', '==', 'pending')
            .where('priceId','==', priceId)
            .orderBy('created_at', 'desc')
            .limit(1)
            .get();
        if (!existing.empty) {
            const doc = existing.docs[0];
            const expMs = doc.data().expires_at?.toDate?.()?.getTime?.() ?? 0;
            if (expMs > Date.now()) {
                // 유효한 세션 재사용 (Checkout 중복 열기 방지)
                return res.status(200).json({ sessionId: doc.id, priceId });
            }
        }
    } catch {
        // 쿼리 실패 (인덱스 없음 등) → 신규 세션 생성으로 폴백
    }

    // 세션 ID: 128비트 엔트로피
    const sessionId = crypto.randomBytes(16).toString('hex');
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000); // 30분

    await db.collection('checkout_sessions').doc(sessionId).set({
        uid:        user.uid,
        plan,
        priceId,
        status:     'pending',
        created_at: admin.firestore.FieldValue.serverTimestamp(),
        expires_at: admin.firestore.Timestamp.fromDate(expiresAt),
    });

    return res.status(200).json({ sessionId, priceId });
}
