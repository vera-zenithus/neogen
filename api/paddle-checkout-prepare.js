// === NeoGen: Paddle Checkout Session 준비 ===
// 클라이언트 custom_data.uid/plan을 웹훅 처리 근거로 사용하지 않는다.
// 대신 서버에서 인증된 uid를 세션 문서에 기록하고, 세션 ID만 클라이언트에 돌려준다.
//
// 흐름:
//   1. 클라이언트 → POST /api/paddle-checkout-prepare  { plan }
//   2. 서버: Firebase 토큰 검증 → uid 확인
//   3. 서버: Paddle POST /transactions API로 트랜잭션 사전 발급 (paddle_txn_id)
//   4. 서버: checkout_sessions/{sessionId} 생성 (uid, plan, priceId, paddle_txn_id, 30분 TTL)
//   5. 클라이언트: Paddle.Checkout.open({ transactionId: paddleTxnId })
//      (transaction:write 권한 없을 경우 폴백: customData: { session_id: sessionId })
//   6. 웹훅: session_id/txn_id → checkout_sessions 조회 → 서버 검증 uid/plan 사용
//
// 보안:
//   - uid는 서버 측 Firebase 토큰 검증으로만 확인 — 클라이언트 전달 uid 신뢰 금지
//   - priceId는 서버 환경변수에서 — 클라이언트 전달 priceId 신뢰 금지
//   - paddle_txn_id: 서버가 Paddle API로 발급한 txn_id — 웹훅에서 교차 검증
//   - 세션 TTL 30분 (만료 세션은 웹훅에서 거부)
//   - 세션은 단일 사용 (웹훅 처리 시 'used'로 마킹)
//   - checkout_sessions 컬렉션은 Firestore 규칙으로 클라이언트 접근 금지

import crypto from 'crypto';
import { db, admin, applyCors, requireUser } from './_lib/firebaseAdmin.js';
import { isSalesEnabled } from './_lib/salesControl.js';
import { resolvePaddleConfig } from './_lib/paddleEnv.js';
import { deletionBlockReason } from './_lib/accountDeletionPolicy.js';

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

    // ── 테스트 모드 UID 격리 ──────────────────────────────
    // PADDLE_TEST_MODE=true 가 설정된 경우에만 활성화 (판매 개시 전 제한적 Live 테스트용).
    // 이 검사는 신규 체크아웃 세션 생성 경로에만 적용됨 — 웹훅 처리 미영향.
    // fail-closed: 허용 UID 미설정·공백·불일치 시 모든 결제 차단.
    if (process.env.PADDLE_TEST_MODE === 'true') {
        const allowedUids = (process.env.PADDLE_TEST_UIDS || '')
            .split(',').map(s => s.trim()).filter(Boolean);
        if (!allowedUids.includes(user.uid)) {
            return res.status(503).json({ error: 'sales_disabled' });
        }
    }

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

    const cfg = resolvePaddleConfig();
    if (cfg.error) return res.status(503).json({ error: 'paddle_not_configured' });
    const {env:paddleEnv,apiKey:paddleApiKey,base:paddleBase} = cfg;
    const isProduction = paddleEnv === 'production';
    // Do not create checkout sessions for deleted accounts or ongoing subscriptions.
    try {
        const profile = await db.collection('users').doc(user.uid).get();
        const data = profile.exists ? profile.data() : {};
        if (data.deleted === true) return res.status(403).json({error:'account_deleted'});
        if (deletionBlockReason(data)) return res.status(409).json({error:'subscription_active'});
    } catch {
        return res.status(503).json({error:'account_check_failed'});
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
            if (expMs > Date.now() && doc.data().paddle_environment === paddleEnv && /^txn_[a-zA-Z0-9]+$/.test(doc.data().paddle_txn_id || '')) {
                // 유효한 세션 재사용 (Checkout 중복 열기 방지)
                // paddle_txn_id도 함께 반환 — 클라이언트가 transactionId 기반 Checkout을 열 수 있도록
                const existingPaddleTxnId = doc.data().paddle_txn_id || null;
                return res.status(200).json({
                    sessionId: doc.id,
                    priceId,
                    ...(existingPaddleTxnId ? { paddleTxnId: existingPaddleTxnId } : {}),
                });
            }
        }
    } catch {
        // 쿼리 실패 (인덱스 없음 등) → 신규 세션 생성으로 폴백
    }

    // 세션 ID: 128비트 엔트로피
    const sessionId = crypto.randomBytes(16).toString('hex');
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000); // 30분

    // Paddle 트랜잭션 사전 발급: checkout session과 Paddle txn_id 사전 연결
    // 클라이언트는 customData 없이 transactionId만으로 Checkout을 열 수 있음.
    //
    // Production 보안 정책:
    //   - 트랜잭션 생성 실패 시 503 반환 (세션 전용 폴백 금지).
    //     이유: 운영 환경에서 transaction:write 없이 customData만으로 Checkout을 열면
    //           session_id 연결이 보장되지 않아 웹훅 uid 검증이 불가해짐.
    //   - Sandbox / 비운영 환경: 경고 로그 후 세션 전용 모드 폴백 허용.
    let paddleTxnId = null;
    if (paddleApiKey) {
        try {
            // TEMP-TEST: PADDLE_TEST_USD1_UIDS 에 포함된 UID는 Paddle discount 94% 적용 (1회성 테스트 전용)
            // 복구 방법: 이 블록 제거 + PADDLE_TEST_USD1_UIDS, PADDLE_TEST_USD1_DISCOUNT_ID Vercel env 삭제 + redeploy
            const _testUsd1Uids = (process.env.PADDLE_TEST_USD1_UIDS || '').split(',').map(s => s.trim()).filter(Boolean);
            const _testDiscountId = _testUsd1Uids.includes(user.uid) ? (process.env.PADDLE_TEST_USD1_DISCOUNT_ID || null) : null;
            const txCreateR = await fetch(`${paddleBase}/transactions`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${paddleApiKey}`,
                    'Content-Type':  'application/json',
                },
                body: JSON.stringify({
                    items:       [{ price_id: priceId, quantity: 1 }],
                    ...(_testDiscountId ? { discount_id: _testDiscountId } : {}),
                    custom_data: { session_id: sessionId },
                }),
            });
            if (txCreateR.ok) {
                const txData = await txCreateR.json();
                paddleTxnId = txData?.data?.id || null;
                if (!/^txn_[a-zA-Z0-9]+$/.test(paddleTxnId || '')) return res.status(503).json({error:'paddle_txn_creation_failed'});
            } else {
                const errBody = await txCreateR.json().catch(() => ({}));
                const errDetail = errBody?.error?.type || errBody?.error?.detail || '';
                console.warn('[checkout-prepare] Paddle txn creation failed:',
                    txCreateR.status, errDetail);
                // Production: 트랜잭션 생성 실패 → 체크아웃 차단 (세션 전용 폴백 금지)
                if (isProduction) {
                    return res.status(503).json({ error: 'paddle_txn_creation_failed' });
                }
            }
        } catch (e) {
            console.warn('[checkout-prepare] Paddle txn creation error:', e?.message);
            // Production: 트랜잭션 생성 오류 → 체크아웃 차단
            if (isProduction) {
                return res.status(503).json({ error: 'paddle_txn_creation_failed' });
            }
        }
    } else if (isProduction) {
        // Production에서 API 키 없음 → 체크아웃 차단
        return res.status(503).json({ error: 'paddle_not_configured' });
    }

    if (!paddleTxnId) return res.status(503).json({error:'paddle_txn_creation_failed'});
    if (!(await isSalesEnabled())) return res.status(503).json({error:'sales_disabled'});
    await db.collection('checkout_sessions').doc(sessionId).set({
        uid:        user.uid,
        plan,
        priceId,
        ...(paddleTxnId ? { paddle_txn_id: paddleTxnId } : {}),
        paddle_environment: paddleEnv,
        status:     'pending',
        created_at: admin.firestore.FieldValue.serverTimestamp(),
        expires_at: admin.firestore.Timestamp.fromDate(expiresAt),
    });

    return res.status(200).json({ sessionId, priceId, ...(paddleTxnId ? { paddleTxnId } : {}) });
}
