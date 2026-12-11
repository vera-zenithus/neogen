// === NeoGen: Paddle Billing Webhook ===
// 공식 문서: https://developer.paddle.com/webhooks/signature-verification
// Paddle 대시보드 > Notifications > Destinations
//   URL: https://neogenworld.com/api/paddle-webhook
//   Events: transaction.completed, subscription.created, subscription.activated,
//           subscription.updated, subscription.canceled, subscription.paused, subscription.resumed
//
// 서명 형식: Paddle-Signature: ts={unix};h1={hex}
//   서명 대상: "{ts}:{rawBody}"
//   알고리즘: HMAC-SHA256 → hex
// 환경변수: PADDLE_WEBHOOK_SECRET, PADDLE_ENVIRONMENT
//
// Pro 권한 부여: transaction.completed 이벤트 기준 (클라이언트 checkout 완료 이벤트만으로 부여 금지)
// 중복 방지: orders/{PAD-transactionId} 존재 여부 확인
// Firebase UID: data.custom_data.uid (Checkout 시 Paddle.Checkout.open() customData로 전달)

export const config = { api: { bodyParser: false } };

import crypto from 'crypto';
import { db, admin, applyPaidOrder, addCalendarPeriod } from './_lib/firebaseAdmin.js';
import { writeKvPlan, clearKvPlan } from './_lib/kvHelper.js';
import { expireAppEntitlementInTx, isActiveStatus } from './_lib/entitlement.js';

// 환경 검증: PADDLE_ENVIRONMENT 미설정 시 Webhook 처리 거부
function validateWebhookEnv() {
    const env = process.env.PADDLE_ENVIRONMENT || '';
    if (env !== 'sandbox' && env !== 'production') return false;
    const vercelEnv = process.env.VERCEL_ENV || '';
    if (vercelEnv === 'preview' && env === 'production') return false;
    return true;
}

// raw body 읽기 (bodyParser: false)
async function readRawBody(req) {
    const chunks = [];
    for await (const chunk of req) {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
}

// Paddle 서명 검증
// sigHeader: "ts=1668688190;h1=abc123..."
// rawBody: 요청 원본 JSON 문자열
function verifyPaddleSignature(sigHeader, rawBody) {
    const secret = process.env.PADDLE_WEBHOOK_SECRET || '';
    if (!secret) return false;

    // ts=..., h1=... 파싱
    const parts = {};
    for (const part of String(sigHeader || '').split(';')) {
        const idx = part.indexOf('=');
        if (idx > 0) parts[part.slice(0, idx)] = part.slice(idx + 1);
    }
    const ts = parts['ts'];
    const h1 = parts['h1'];
    if (!ts || !h1) return false;

    const payload = `${ts}:${rawBody}`;
    const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
    if (expected.length !== h1.length) return false;
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(h1));
}

// Paddle uid 역조회: custom_data.uid 우선 → 없으면 paddle_subscription_id로 Firestore 조회
async function resolveUid(data) {
    const uid = data?.custom_data?.uid;
    if (uid) return uid;

    const subId = data?.id || data?.subscription_id;
    if (!subId) return null;

    try {
        const q = await db.collection('orders')
            .where('paddle_subscription_id', '==', subId)
            .where('provider', '==', 'paddle')
            .orderBy('createdAt', 'desc')
            .limit(1)
            .get();
        return q.empty ? null : q.docs[0].data().uid;
    } catch {
        // Firestore 복합 인덱스 미생성 등 — uid 없음으로 처리
        return null;
    }
}

// Paddle 구독 만료일 계산
// transaction.completed 이벤트의 billing_period.ends_at 우선
// 없으면 플랜 기준으로 계산
function resolvePlanExpiry(data, plan) {
    const endsAt = data?.billing_period?.ends_at;
    if (endsAt) {
        const d = new Date(endsAt);
        if (!isNaN(d.getTime())) return d;
    }
    // fallback: 현재 시각 기준 1개월/1년
    const unit  = plan === 'pro_yearly' ? 'year'  : 'month';
    const count = 1;
    return addCalendarPeriod(new Date(), unit, count);
}

export default async function handler(req, res) {
    if (req.method !== 'POST') return res.status(405).end();

    if (!validateWebhookEnv()) {
        console.error('[paddle-webhook] PADDLE_ENVIRONMENT 미설정 — 처리 거부');
        return res.status(503).json({ error: 'paddle_env_not_configured' });
    }

    const rawBody = await readRawBody(req);
    const sigHeader = req.headers['paddle-signature'] || '';

    if (!verifyPaddleSignature(sigHeader, rawBody)) {
        return res.status(401).json({ error: 'invalid_signature' });
    }

    let event;
    try { event = JSON.parse(rawBody); } catch {
        return res.status(400).json({ error: 'invalid_json' });
    }

    const { event_type, data } = event || {};
    if (!event_type || !data) return res.status(400).json({ error: 'bad_payload' });

    // notification_id 기반 멱등성 처리 (Paddle 재시도 중복 방지)
    // transaction.completed는 별도 Firestore 트랜잭션으로 보호되므로 여기서도 보호됨
    const notificationId = event?.notification_id;
    if (notificationId) {
        const notifRef = db.collection('paddle_notification_log').doc(notificationId);
        try {
            const notifSnap = await notifRef.get();
            if (notifSnap.exists) {
                return res.status(200).json({ ok: true, skipped: 'duplicate_notification' });
            }
            // 처리 시작 시 선점 기록 (실패해도 계속)
            notifRef.set({
                event_type,
                occurred_at: event?.occurred_at || null,
                createdAt: admin.firestore.FieldValue.serverTimestamp(),
            }).catch(() => {});
        } catch { /* Firestore 오류 — 중복 체크 실패해도 처리 계속 */ }
    }

    // Sandbox 이벤트가 운영 권한에 영향 금지
    if (process.env.NODE_ENV === 'production' && process.env.PADDLE_ENVIRONMENT !== 'sandbox'
        && event?.origin === 'sandbox') {
        return res.status(200).json({ ok: true, skipped: 'sandbox_in_production' });
    }

    try {
        // ── transaction.completed ── Pro 권한 부여 (최초 결제 + 갱신)
        if (event_type === 'transaction.completed') {
            const uid = await resolveUid(data);
            if (!uid) {
                console.warn('[paddle-webhook] no uid for transaction', data?.id);
                return res.status(200).json({ ok: true, skipped: 'no_uid' });
            }

            const plan = data?.custom_data?.plan || 'pro_monthly';
            const txId = data?.id;
            if (!txId) return res.status(200).json({ ok: true, skipped: 'no_txn_id' });

            const userRef  = db.collection('users').doc(uid);
            const orderRef = db.collection('orders').doc(`PAD-${txId}`);
            let proExpires;

            await db.runTransaction(async (tx) => {
                // Firestore 규칙: 모든 Read는 Write 이전에 수행 (Read-after-Write 금지)
                const [orderSnap, userSnap] = await Promise.all([
                    tx.get(orderRef),
                    tx.get(userRef),
                ]);
                if (orderSnap.exists) return; // 중복 수신 방지

                // 주문 문서 생성 (applyPaidOrder가 update 호출하므로 set으로 초기화)
                tx.set(orderRef, {
                    uid,
                    provider:              'paddle',
                    plan,
                    paddle_subscription_id: data.subscription_id || null,
                    paddle_customer_id:     data.customer_id || null,
                    paddle_transaction_id:  txId,
                    amount: Number(data.details?.totals?.total || 0),
                    currency_code: data.currency_code || '',
                    status: 'pending',
                    createdAt: admin.firestore.FieldValue.serverTimestamp(),
                });

                proExpires = resolvePlanExpiry(data, plan);
                await applyPaidOrder(tx, {
                    uid,
                    plan,
                    orderRef,
                    provider: 'paddle',
                    cachedUserSnap: userSnap, // pre-read snapshot 전달
                    extra: {
                        paddleSubscriptionId: data.subscription_id || null,
                        paddleCustomerId:     data.customer_id || null,
                        paddleTransactionId:  txId,
                        paidAt: admin.firestore.FieldValue.serverTimestamp(),
                    },
                });
            });

            // paddle_customer_id / paddle_subscription_id Firestore 저장 (Portal 접근용)
            const userExtra = {};
            if (data.customer_id)    userExtra.paddle_customer_id    = data.customer_id;
            if (data.subscription_id) userExtra.paddle_subscription_id = data.subscription_id;
            if (Object.keys(userExtra).length) {
                await db.collection('users').doc(uid).set(
                    { ...userExtra, updated_at: admin.firestore.FieldValue.serverTimestamp() },
                    { merge: true },
                ).catch(() => {});
            }

            // KV 업데이트
            if (proExpires) {
                await writeKvPlan(uid, 'pro', proExpires).catch(() => {});
            }
        }

        // ── subscription.activated ── 구독 활성화 확인 (transaction.completed 보완)
        else if (event_type === 'subscription.activated') {
            // transaction.completed에서 이미 처리되므로 추가 처리 불필요
            // 단, paddle_subscription_id가 없으면 여기서 저장
            const uid = await resolveUid(data);
            if (uid && data.id) {
                await db.collection('users').doc(uid).set(
                    { paddle_subscription_id: data.id,
                      updated_at: admin.firestore.FieldValue.serverTimestamp() },
                    { merge: true },
                ).catch(() => {});
            }
        }

        // ── subscription.canceled ── 구독 취소
        // 잔여 결제기간이 남아 있으면 즉시 회수 금지 (취소 후 기간 만료까지 이용 보장)
        // expires_at 보존 + status = 'cancel_scheduled' → isActiveStatus() 통과
        // expires_at 만료 후 자연스럽게 Free 전환 (별도 Webhook 불필요)
        else if (event_type === 'subscription.canceled') {
            const uid = await resolveUid(data);
            if (!uid) return res.status(200).json({ ok: true, skipped: 'no_uid' });

            const userRef = db.collection('users').doc(uid);
            await db.runTransaction(async (tx) => {
                const snap = await tx.get(userRef);
                if (!snap.exists) return;
                const currentData = snap.data();
                const webEnt = currentData?.web_entitlement;

                // Firestore web_entitlement.expires_at 기준으로 잔여 기간 판단
                const expiresAt = webEnt?.expires_at;
                const expiresMs = expiresAt?.toDate?.()?.getTime?.() ?? (expiresAt ? Number(expiresAt) : 0);
                const hasRemainingTime = expiresMs > Date.now();

                if (hasRemainingTime && isActiveStatus(webEnt?.status)) {
                    // 잔여 기간 보장: cancel_scheduled 상태로 전환 (expires_at 유지)
                    tx.set(userRef, {
                        web_entitlement: {
                            ...webEnt,
                            status: 'cancel_scheduled',
                            updated_at: admin.firestore.FieldValue.serverTimestamp(),
                        },
                        paddle_subscription_status: 'canceled',
                        updated_at: admin.firestore.FieldValue.serverTimestamp(),
                    }, { merge: true });
                    // KV plan 유지 (기존 TTL = expires_at까지 자연 만료)
                } else {
                    // 잔여 기간 없음 → 즉시 회수
                    expireAppEntitlementInTx(tx, userRef, { provider: 'web', currentData });
                    tx.set(userRef, {
                        paddle_subscription_status: 'canceled',
                        updated_at: admin.firestore.FieldValue.serverTimestamp(),
                    }, { merge: true });
                    await clearKvPlan(uid).catch(() => {});
                }
            });
        }

        // ── subscription.paused ── 결제 실패 등으로 일시정지
        else if (event_type === 'subscription.paused') {
            const uid = await resolveUid(data);
            if (!uid) return res.status(200).json({ ok: true, skipped: 'no_uid' });

            const userRef = db.collection('users').doc(uid);
            await db.runTransaction(async (tx) => {
                const snap = await tx.get(userRef);
                if (!snap.exists) return;
                const currentData = snap.data();
                expireAppEntitlementInTx(tx, userRef, { provider: 'web', currentData });
                tx.set(userRef, {
                    paddle_subscription_status: 'paused',
                    updated_at: admin.firestore.FieldValue.serverTimestamp(),
                }, { merge: true });
            });
            await clearKvPlan(uid).catch(() => {});
        }

        // ── subscription.resumed ── 재개 → 갱신 transaction.completed가 함께 발생
        else if (event_type === 'subscription.resumed') {
            const uid = await resolveUid(data);
            if (uid) {
                await db.collection('users').doc(uid).set(
                    { paddle_subscription_status: 'active',
                      updated_at: admin.firestore.FieldValue.serverTimestamp() },
                    { merge: true },
                ).catch(() => {});
            }
        }

        // ── subscription.past_due ── 연체 → Pro 회수 (paused와 동일 처리)
        else if (event_type === 'subscription.past_due') {
            const uid = await resolveUid(data);
            if (!uid) return res.status(200).json({ ok: true, skipped: 'no_uid' });

            const userRef = db.collection('users').doc(uid);
            await db.runTransaction(async (tx) => {
                const snap = await tx.get(userRef);
                if (!snap.exists) return;
                const currentData = snap.data();
                expireAppEntitlementInTx(tx, userRef, { provider: 'web', currentData });
                tx.set(userRef, {
                    paddle_subscription_status: 'past_due',
                    updated_at: admin.firestore.FieldValue.serverTimestamp(),
                }, { merge: true });
            });
            await clearKvPlan(uid).catch(() => {});
        }

        // ── subscription.updated ── 구독 변경 (취소 예약 해제, 플랜 변경 등)
        else if (event_type === 'subscription.updated') {
            const uid = await resolveUid(data);
            if (uid) {
                const userRef = db.collection('users').doc(uid);
                await db.runTransaction(async (tx) => {
                    const snap = await tx.get(userRef);
                    if (!snap.exists) return;
                    const currentData = snap.data();
                    const webEnt = currentData?.web_entitlement;

                    // 취소 예약 해제: cancel_scheduled → active 복원
                    // (사용자가 포털에서 취소 예약을 철회한 경우)
                    if (data?.status === 'active' && data?.scheduled_change === null
                        && webEnt?.status === 'cancel_scheduled') {
                        tx.set(userRef, {
                            web_entitlement: {
                                ...webEnt,
                                status: 'active',
                                updated_at: admin.firestore.FieldValue.serverTimestamp(),
                            },
                            paddle_subscription_status: 'active',
                            updated_at: admin.firestore.FieldValue.serverTimestamp(),
                        }, { merge: true });
                    } else {
                        // 상태 동기화 (로그 목적)
                        tx.set(userRef, {
                            paddle_subscription_status: data?.status || null,
                            updated_at: admin.firestore.FieldValue.serverTimestamp(),
                        }, { merge: true });
                    }
                });
            }
        }

        // ── adjustment.created / adjustment.updated ── 환불 이벤트
        // approved full_refund: Pro 권한 회수
        else if (event_type === 'adjustment.created' || event_type === 'adjustment.updated') {
            const uid = data?.custom_data?.uid || null;
            const adjId = data?.id || null;
            if (uid && adjId) {
                await db.collection('orders').doc(`PAD-ADJ-${adjId}`).set({
                    uid,
                    provider: 'paddle',
                    status: event_type === 'adjustment.created' ? 'adjustment_pending' : 'adjustment_updated',
                    paddle_adjustment_id: adjId,
                    adjustment_type: data?.type || null,
                    adjustment_status: data?.status || null,
                    createdAt: admin.firestore.FieldValue.serverTimestamp(),
                }, { merge: true }).catch(() => {});

                // 전액 환불 승인: Pro 권한 회수
                if (event_type === 'adjustment.updated'
                    && data?.status === 'approved'
                    && data?.type === 'refund') {
                    const userRef = db.collection('users').doc(uid);
                    await db.runTransaction(async (tx) => {
                        const snap = await tx.get(userRef);
                        if (!snap.exists) return;
                        const currentData = snap.data();
                        expireAppEntitlementInTx(tx, userRef, { provider: 'web', currentData });
                        tx.set(userRef, {
                            paddle_subscription_status: 'refunded',
                            updated_at: admin.firestore.FieldValue.serverTimestamp(),
                        }, { merge: true });
                    });
                    await clearKvPlan(uid).catch(() => {});
                }
            }
        }

        // ── transaction.payment_failed ── 결제 실패 로그
        else if (event_type === 'transaction.payment_failed') {
            const uid = await resolveUid(data);
            if (uid && data?.id) {
                await db.collection('orders').doc(`PAD-FAIL-${data.id}`).set({
                    uid,
                    provider: 'paddle',
                    status: 'payment_failed',
                    paddle_transaction_id: data.id,
                    createdAt: admin.firestore.FieldValue.serverTimestamp(),
                }).catch(() => {});
            }
        }

        return res.status(200).json({ ok: true });
    } catch (e) {
        console.error('[paddle-webhook]', e);
        return res.status(500).json({ error: 'internal' }); // Paddle이 재시도
    }
}
