// === NeoGen: 토스페이먼츠 Webhook ===
// 공식 문서: https://docs.tosspayments.com/guides/v2/webhook
// 토스 대시보드 > 개발 연동 > 웹훅
//   URL: https://neogenworld.com/api/toss-webhook
//   이벤트: PAYMENT_STATUS_CHANGED, DEPOSIT_CALLBACK
//
// 서명 검증: tosspayments-webhook-signature 헤더 (공식 명칭)
//   알고리즘: HMAC-SHA256({PAYLOAD}:{transmission-time}) → Base64 → v1: 접두사 비교
// 환경변수: TOSS_WEBHOOK_SECRET (토스 대시보드에서 발급)

// Vercel 자동 JSON 파싱 비활성화 — 서명 검증은 원본 요청 본문(raw bytes) 대상
export const config = { api: { bodyParser: false } };

import crypto from 'crypto';
import { db, admin } from './_lib/firebaseAdmin.js';
import { clearKvPlan } from './_lib/kvHelper.js';
import { recalcPlanFromOrders, updateWebEntitlement } from './_lib/entitlement.js';

// 원본 요청 본문 읽기 (bodyParser: false 설정 시 req는 ReadableStream)
async function readRawBody(req) {
    const chunks = [];
    for await (const chunk of req) {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
}

// 공식 서명 검증
// - sigHeader: 'v1:BASE64,v1:BASE64,...' (여러 서명 가능)
// - body: 요청 JSON 문자열 (raw — 재직렬화 아님)
// - transmissionTime: tosspayments-webhook-transmission-time 헤더
function verifyTossSignature(sigHeader, body, transmissionTime) {
    const secret = process.env.TOSS_WEBHOOK_SECRET || '';
    // TOSS_WEBHOOK_SECRET 미설정 시 모든 웹훅 차단 (안전 기본값).
    // 테스트 웹훅과 운영 웹훅의 격리: 토스 대시보드에서 테스트/라이브 모드마다
    // 별도 웹훅 시크릿을 발급받아, 운영 Vercel에는 라이브 모드 시크릿만 등록한다.
    // 테스트 웹훅은 테스트 시크릿으로 서명되어 라이브 시크릿과 불일치 → 자동 차단.
    if (!secret) return false;

    // 서명 대상: {BODY}:{TRANSMISSION_TIME}
    const signingInput = `${body}:${transmissionTime}`;
    const computedHash = crypto
        .createHmac('sha256', secret)
        .update(signingInput)
        .digest(); // Buffer

    // sigHeader = "v1:BASE64,v1:BASE64,..."
    const sigs = String(sigHeader || '').split(',').map((s) => s.trim());
    return sigs.some((s) => {
        if (!s.startsWith('v1:')) return false;
        try {
            const decoded = Buffer.from(s.slice(3), 'base64');
            if (decoded.length !== computedHash.length) return false;
            return crypto.timingSafeEqual(decoded, computedHash);
        } catch {
            return false;
        }
    });
}

// 전송 시각 허용 범위 (5분)
function isTransmissionFresh(transmissionTime) {
    if (!transmissionTime) return false;
    const diff = Math.abs(Date.now() - new Date(transmissionTime).getTime());
    return diff <= 5 * 60 * 1000;
}

// 토스 결제 조회 API 교차 검증 (서버 → 토스 직접 조회)
// orderId, 금액, 결제 상태를 웹훅 페이로드에 의존하지 않고 독립 검증한다.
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
    } catch {
        return false;
    }
}

// 취소 후 남은 유효 주문으로 Pro 만료일 재산정
// 목적: 환불 1건만으로 전체 Pro를 회수하지 않기 위함
async function recalcWebProAfterCancel(uid) {
    const q = await db.collection('orders')
        .where('uid', '==', uid)
        .where('source', '==', 'web')
        .where('status', '==', 'done')
        .get();

    if (q.empty) {
        await updateWebEntitlement(uid, { status: 'expired' });
        await clearKvPlan(uid);
        return;
    }

    const now = Date.now();
    let maxExpires = 0;
    for (const doc of q.docs) {
        const exp = doc.data().plan_expires_at?.toDate?.()?.getTime?.() || 0;
        if (exp > maxExpires) maxExpires = exp;
    }

    if (maxExpires > now) {
        await updateWebEntitlement(uid, {
            status: 'active',
            expires_at: admin.firestore.Timestamp.fromMillis(maxExpires),
        });
    } else {
        await updateWebEntitlement(uid, { status: 'expired' });
        await clearKvPlan(uid);
    }
}

export default async function handler(req, res) {
    if (req.method !== 'POST') return res.status(405).end();

    // 원본 요청 본문 (서명 검증 대상 — JSON 재직렬화 없이 raw bytes 그대로 사용)
    const rawBody = await readRawBody(req);

    // JSON 파싱 — 실패 시 400
    let parsedBody;
    try {
        parsedBody = JSON.parse(rawBody);
    } catch {
        return res.status(400).json({ error: 'invalid json' });
    }

    // 헤더 추출
    const sigHeader = req.headers['tosspayments-webhook-signature'] || '';
    const transmissionTime = req.headers['tosspayments-webhook-transmission-time'] || '';

    // 서명 검증 (원본 rawBody 사용)
    if (!verifyTossSignature(sigHeader, rawBody, transmissionTime)) {
        return res.status(401).json({ error: 'invalid signature' });
    }

    // 전송 시각 유효성 (Replay Attack 방지)
    if (process.env.TOSS_WEBHOOK_SECRET && !isTransmissionFresh(transmissionTime)) {
        return res.status(400).json({ error: 'stale transmission' });
    }

    const { eventType, createdAt, data } = parsedBody || {};
    if (!eventType || !data) return res.status(400).json({ error: 'bad payload' });

    try {
        // ── PAYMENT_STATUS_CHANGED ──────────────────────────────
        if (eventType === 'PAYMENT_STATUS_CHANGED') {
            const { paymentKey, orderId, status, totalAmount } = data;

            if (!orderId) return res.status(200).json({ ok: true, skipped: 'no orderId' });

            const orderRef = db.collection('orders').doc(orderId);

            if (status === 'DONE') {
                // 결제 완료 — 카드/간편결제 등 성공 경로
                // toss-confirm.js가 메인 처리. Webhook은 누락 복구용.
                await db.runTransaction(async (tx) => {
                    const snap = await tx.get(orderRef);
                    if (!snap.exists()) return;
                    const o = snap.data();
                    if (o.status === 'done') return;        // 이미 처리됨 — 중복 연장 방지
                    if (o.status === 'confirming') return;  // toss-confirm 처리 중 — 충돌 방지
                    tx.update(orderRef, {
                        status: 'webhook_pending_review',
                        webhookDone: true,
                        webhookAt: admin.firestore.FieldValue.serverTimestamp(),
                        webhookPaymentKey: paymentKey || null,
                        webhookTotalAmount: totalAmount || null,
                    });
                });
            } else if (status === 'CANCELED') {
                // 전체 취소
                await db.runTransaction(async (tx) => {
                    const snap = await tx.get(orderRef);
                    if (!snap.exists()) return;
                    const o = snap.data();
                    if (o.status === 'cancelled') return; // 중복

                    tx.update(orderRef, {
                        status: 'cancelled',
                        cancelledAt: admin.firestore.FieldValue.serverTimestamp(),
                        cancelledByWebhook: true,
                        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                    });
                });

                // Pro 권한 재산정 (다른 유효 주문이 있으면 유지)
                const snap = await orderRef.get();
                if (snap.exists() && snap.data().uid) {
                    await recalcWebProAfterCancel(snap.data().uid);
                    await recalcPlanFromOrders(snap.data().uid);
                }

            } else if (status === 'PARTIAL_CANCELED') {
                // 부분 취소 — 이용권 단위 판매이므로 현재는 비정상 케이스
                // 로그 기록 후 수동 검토 플래그
                await orderRef.set({
                    webhookPartialCancel: true,
                    partialCancelAt: admin.firestore.FieldValue.serverTimestamp(),
                    needsManualReview: true,
                }, { merge: true });
            }
        }

        // ── DEPOSIT_CALLBACK ──────────────────────────────
        // 가상계좌 입금 콜백: orderId + secret + status
        // status=DONE이면 입금 완료 (기존 수동 계좌이체 주문과 구분 주의)
        else if (eventType === 'DEPOSIT_CALLBACK') {
            const { orderId, status, secret: depositSecret } = data;
            if (!orderId) return res.status(200).json({ ok: true, skipped: 'no orderId' });

            const orderRef = db.collection('orders').doc(orderId);
            const snap = await orderRef.get();
            if (!snap.exists()) return res.status(200).json({ ok: true, skipped: 'unknown order' });

            const o = snap.data();

            // 토스 가상계좌 주문인지 확인 (기존 수동 계좌이체: source='bank_manual')
            if (o.source !== 'toss_virtual') {
                // 수동 계좌이체 주문이면 기존 흐름(admin-orders)으로 처리
                return res.status(200).json({ ok: true, skipped: 'manual_order' });
            }

            if (status === 'DONE' && o.status === 'pending') {
                // 가상계좌 입금 완료 — 토스 결제 조회 API로 주문번호·금액·상태 교차 검증
                const verified = await verifyTossPayment(orderId, o.amount);
                if (!verified) {
                    console.error('[toss-webhook] DEPOSIT_CALLBACK cross-validation failed', orderId);
                    // 500 반환 → 토스가 재시도 (최대 7회). 검증 실패는 일시적 오류 가능성 있음.
                    return res.status(500).json({ error: 'cross_validation_failed' });
                }

                // Pro 활성화 (toss-confirm과 동일 로직)
                const { applyPaidOrder } = await import('./_lib/firebaseAdmin.js');
                await db.runTransaction(async (tx) => {
                    const freshSnap = await tx.get(orderRef);
                    if (!freshSnap.exists() || freshSnap.data().status !== 'pending') return;
                    await applyPaidOrder(tx, {
                        uid: o.uid,
                        plan: o.plan,
                        orderRef,
                        provider: 'toss_virtual',
                        extra: { depositSecret },
                    });
                });
            } else if (status === 'CANCELED') {
                await orderRef.update({
                    status: 'cancelled',
                    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                });
            }
        }

        // ── CANCEL_STATUS_CHANGED ──────────────────────────────
        // 취소/환불 상태 변경 (부분 취소 포함). 현재는 로그만.
        else if (eventType === 'CANCEL_STATUS_CHANGED') {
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
        console.error('[toss-webhook]', e);
        return res.status(500).json({ error: 'internal' }); // 토스가 재시도 (최대 7회)
    }
}
