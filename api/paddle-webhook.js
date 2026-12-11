// === NeoGen: Paddle Billing Webhook ===
// 공식 문서: https://developer.paddle.com/webhooks/signature-verification
// Paddle 대시보드 > Notifications > Destinations
//   URL: https://neogenworld.com/api/paddle-webhook
//   Events: transaction.completed, subscription.created, subscription.activated,
//           subscription.updated, subscription.canceled, subscription.paused,
//           subscription.resumed, subscription.past_due,
//           adjustment.created, adjustment.updated, transaction.payment_failed
//
// 서명 형식: Paddle-Signature: ts={unix};h1={hex}
//   서명 대상: "{ts}:{rawBody}"
//   알고리즘: HMAC-SHA256 → hex
// 환경변수: PADDLE_WEBHOOK_SECRET, PADDLE_ENVIRONMENT
//
// Pro 권한 부여: transaction.completed 이벤트만 (클라이언트 checkout.completed 이벤트 단독 금지)
// 멱등성: notification_id 기반 (Read-first / Write-after 처리 완료 후 기록)
// 이벤트 순서: paddle_last_subscription_event_at 기반 (오래된 이벤트 역전 방지)
// custom_data.uid 검증: Firestore 저장 paddle_customer_id 교차확인

export const config = { api: { bodyParser: false } };

import crypto from 'crypto';
import { db, admin, applyPaidOrder, addCalendarPeriod } from './_lib/firebaseAdmin.js';
import { writeKvPlan, clearKvPlan } from './_lib/kvHelper.js';
import { expireAppEntitlementInTx, isActiveStatus } from './_lib/entitlement.js';

// ── 헬퍼 ──────────────────────────────────────────────

function validateWebhookEnv() {
    const env = process.env.PADDLE_ENVIRONMENT || '';
    if (env !== 'sandbox' && env !== 'production') return false;
    const vercelEnv = process.env.VERCEL_ENV || '';
    if (vercelEnv === 'preview' && env === 'production') return false;
    return true;
}

async function readRawBody(req) {
    const chunks = [];
    for await (const chunk of req) {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
}

function verifyPaddleSignature(sigHeader, rawBody) {
    const secret = process.env.PADDLE_WEBHOOK_SECRET || '';
    if (!secret) return false;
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

// occurred_at 문자열 → 밀리초 (파싱 실패 시 null)
function parseEventMs(occurred_at) {
    if (!occurred_at) return null;
    const ms = new Date(occurred_at).getTime();
    return isNaN(ms) ? null : ms;
}

// uid 역조회: custom_data.uid 우선 → 없으면 paddle_subscription_id로 Firestore 조회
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
        return null;
    }
}

// adjustment용 uid 역조회: transaction_id → orders/{PAD-txId} → uid
async function resolveUidFromTransactionId(transactionId) {
    if (!transactionId) return null;
    try {
        const snap = await db.collection('orders').doc(`PAD-${transactionId}`).get();
        return snap.exists ? (snap.data()?.uid ?? null) : null;
    } catch {
        return null;
    }
}

function resolvePlanExpiry(data, plan) {
    const endsAt = data?.billing_period?.ends_at;
    if (endsAt) {
        const d = new Date(endsAt);
        if (!isNaN(d.getTime())) return d;
    }
    const unit  = plan === 'pro_yearly' ? 'year' : 'month';
    return addCalendarPeriod(new Date(), unit, 1);
}

// ── 환불/차지백 처리 ──────────────────────────────────────────────

// 전액 환불 승인: 현재 결제 기간의 주문이면 Pro 회수, 과거 기간이면 로그만
async function handleApprovedFullRefund(uid, transactionId) {
    const userRef = db.collection('users').doc(uid);
    await db.runTransaction(async (tx) => {
        const snap = await tx.get(userRef);
        if (!snap.exists) return;
        const currentData = snap.data();

        // 환불 대상 거래가 현재 구독 기간의 주문인지 확인
        const lastOrderId   = currentData?.web_entitlement?.last_order_id;
        const refundOrderId = transactionId ? `PAD-${transactionId}` : null;

        if (refundOrderId && lastOrderId && refundOrderId !== lastOrderId) {
            // 과거 거래 환불 — 현재 유효한 구독 권한 유지
            console.info('[paddle-webhook] past-period full refund, subscription preserved', uid, transactionId);
            return;
        }

        // 현재 기간 환불 또는 거래 ID 미상 → Pro 회수
        expireAppEntitlementInTx(tx, userRef, { provider: 'web', currentData });
        tx.set(userRef, {
            paddle_subscription_status: 'refunded',
            updated_at: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
    });
    await clearKvPlan(uid).catch(() => {});
}

// 차지백 승인: 기간 무관 즉시 Pro 회수
async function handleApprovedChargeback(uid) {
    const userRef = db.collection('users').doc(uid);
    await db.runTransaction(async (tx) => {
        const snap = await tx.get(userRef);
        if (!snap.exists) return;
        const currentData = snap.data();
        expireAppEntitlementInTx(tx, userRef, { provider: 'web', currentData });
        tx.set(userRef, {
            paddle_subscription_status: 'chargeback',
            updated_at: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
    });
    await clearKvPlan(uid).catch(() => {});
}

// ── 메인 핸들러 ──────────────────────────────────────────────────

export default async function handler(req, res) {
    if (req.method !== 'POST') return res.status(405).end();

    if (!validateWebhookEnv()) {
        console.error('[paddle-webhook] PADDLE_ENVIRONMENT 미설정 — 처리 거부');
        return res.status(503).json({ error: 'paddle_env_not_configured' });
    }

    const rawBody = await readRawBody(req);
    if (!verifyPaddleSignature(req.headers['paddle-signature'] || '', rawBody)) {
        return res.status(401).json({ error: 'invalid_signature' });
    }

    let event;
    try { event = JSON.parse(rawBody); } catch {
        return res.status(400).json({ error: 'invalid_json' });
    }

    const { event_type, data } = event || {};
    if (!event_type || !data) return res.status(400).json({ error: 'bad_payload' });

    // Sandbox 이벤트가 운영 권한에 영향 금지
    if (process.env.NODE_ENV === 'production' && process.env.PADDLE_ENVIRONMENT !== 'sandbox'
        && event?.origin === 'sandbox') {
        return res.status(200).json({ ok: true, skipped: 'sandbox_in_production' });
    }

    // notification_id 멱등성: READ FIRST, WRITE AFTER (선점 기록 금지)
    // 처리 완료 전 기록하면 Paddle 재시도가 "중복"으로 오인되어 정상 처리가 누락된다.
    const notificationId   = event?.notification_id;
    const eventOccurredAt  = event?.occurred_at || null;
    let notifRef = null;
    if (notificationId) {
        notifRef = db.collection('paddle_notification_log').doc(notificationId);
        try {
            if ((await notifRef.get()).exists) {
                return res.status(200).json({ ok: true, skipped: 'duplicate_notification' });
            }
        } catch { /* Firestore 오류 — 중복 체크 실패 시에도 처리 계속 */ }
    }

    try {
        // ── transaction.completed ── Pro 권한 부여 (최초 결제 + 자동 갱신)
        if (event_type === 'transaction.completed') {
            const uid = await resolveUid(data);
            if (!uid) {
                console.warn('[paddle-webhook] no uid for transaction', data?.id);
                return res.status(200).json({ ok: true, skipped: 'no_uid' });
            }

            const plan = data?.custom_data?.plan || 'pro_monthly';
            const txId = data?.id;
            if (!txId) return res.status(200).json({ ok: true, skipped: 'no_txn_id' });

            // 허용된 가격 ID (서버 환경변수 기준 — 클라이언트 전달값 신뢰 금지)
            const allowedPriceIds = [
                process.env.PADDLE_PRICE_PRO_MONTHLY || '',
                process.env.PADDLE_PRICE_PRO_YEARLY  || '',
            ].filter(Boolean);

            const userRef  = db.collection('users').doc(uid);
            const orderRef = db.collection('orders').doc(`PAD-${txId}`);
            let proExpires;

            await db.runTransaction(async (tx) => {
                // 모든 Read는 Write 이전에 수행
                const [orderSnap, userSnap] = await Promise.all([
                    tx.get(orderRef),
                    tx.get(userRef),
                ]);
                if (orderSnap.exists) return; // 중복 수신 방지

                // ── 서버 측 가격 ID + 수량 검증 ──
                // quantity:1 하드코딩은 클라이언트 제한일 뿐 — 서버에서 Paddle이 반환한
                // 실제 거래 items를 기준으로 검증한다.
                if (allowedPriceIds.length > 0) {
                    const txItems = data?.items || [];
                    const hasValidItem = txItems.some((item) =>
                        allowedPriceIds.includes(item?.price?.id) &&
                        Number(item?.quantity) === 1
                    );
                    if (!hasValidItem) {
                        console.error('[paddle-webhook] transaction items invalid, skipping', txId,
                            txItems.map((i) => ({ price: i?.price?.id, qty: i?.quantity })));
                        return; // 트랜잭션 중단 — Pro 미부여
                    }
                }

                // ── paddle_customer_id 교차 검증 (custom_data.uid 위변조 방지) ──
                // 이미 구독 이력이 있는 사용자의 경우 Firestore에 저장된 paddle_customer_id와
                // 웹훅 customer_id가 반드시 일치해야 한다.
                if (data?.customer_id && userSnap.exists) {
                    const storedCid = userSnap.data()?.paddle_customer_id;
                    if (storedCid && storedCid !== data.customer_id) {
                        console.error('[paddle-webhook] customer_id mismatch, refusing Pro grant',
                            { uid, stored: storedCid, webhook: data.customer_id });
                        return; // 트랜잭션 중단
                    }
                }

                tx.set(orderRef, {
                    uid,
                    provider:               'paddle',
                    plan,
                    paddle_subscription_id: data.subscription_id || null,
                    paddle_customer_id:     data.customer_id || null,
                    paddle_transaction_id:  txId,
                    amount:   Number(data.details?.totals?.total || 0),
                    currency_code: data.currency_code || '',
                    status: 'pending',
                    createdAt: admin.firestore.FieldValue.serverTimestamp(),
                });

                proExpires = resolvePlanExpiry(data, plan);
                await applyPaidOrder(tx, {
                    uid, plan, orderRef, provider: 'paddle',
                    cachedUserSnap: userSnap,
                    extra: {
                        paddleSubscriptionId: data.subscription_id || null,
                        paddleCustomerId:     data.customer_id || null,
                        paddleTransactionId:  txId,
                        paidAt: admin.firestore.FieldValue.serverTimestamp(),
                    },
                });
            });

            const userExtra = {};
            if (data.customer_id)     userExtra.paddle_customer_id    = data.customer_id;
            if (data.subscription_id) userExtra.paddle_subscription_id = data.subscription_id;
            if (Object.keys(userExtra).length) {
                await db.collection('users').doc(uid).set(
                    { ...userExtra, updated_at: admin.firestore.FieldValue.serverTimestamp() },
                    { merge: true },
                ).catch(() => {});
            }
            if (proExpires) await writeKvPlan(uid, 'pro', proExpires).catch(() => {});
        }

        // ── subscription.activated ──
        else if (event_type === 'subscription.activated') {
            const uid = await resolveUid(data);
            if (uid && data.id) {
                await db.collection('users').doc(uid).set(
                    { paddle_subscription_id: data.id,
                      updated_at: admin.firestore.FieldValue.serverTimestamp() },
                    { merge: true },
                ).catch(() => {});
            }
        }

        // ── subscription.canceled ──
        // 잔여 결제기간 보장: 취소 예약 후 expires_at 도래까지 cancel_scheduled(=active)
        else if (event_type === 'subscription.canceled') {
            const uid = await resolveUid(data);
            if (!uid) return res.status(200).json({ ok: true, skipped: 'no_uid' });

            const eventMs = parseEventMs(eventOccurredAt);
            const userRef = db.collection('users').doc(uid);
            await db.runTransaction(async (tx) => {
                const snap = await tx.get(userRef);
                if (!snap.exists) return;
                const currentData = snap.data();

                // occurred_at 역전 방지
                const lastMs = currentData?.paddle_last_subscription_event_at
                    ?.toDate?.()?.getTime?.() ?? 0;
                if (eventMs && eventMs < lastMs) {
                    console.warn('[paddle-webhook] stale subscription.canceled skipped', eventOccurredAt);
                    return;
                }

                const webEnt = currentData?.web_entitlement;
                const expiresMs = webEnt?.expires_at?.toDate?.()?.getTime?.()
                    ?? (webEnt?.expires_at ? Number(webEnt.expires_at) : 0);
                const hasRemainingTime = expiresMs > Date.now();

                if (hasRemainingTime && isActiveStatus(webEnt?.status)) {
                    tx.set(userRef, {
                        web_entitlement: {
                            ...webEnt,
                            status: 'cancel_scheduled',
                            last_subscription_event_at: eventMs
                                ? admin.firestore.Timestamp.fromMillis(eventMs)
                                : admin.firestore.FieldValue.serverTimestamp(),
                            updated_at: admin.firestore.FieldValue.serverTimestamp(),
                        },
                        paddle_subscription_status: 'canceled',
                        paddle_last_subscription_event_at: eventMs
                            ? admin.firestore.Timestamp.fromMillis(eventMs)
                            : admin.firestore.FieldValue.serverTimestamp(),
                        updated_at: admin.firestore.FieldValue.serverTimestamp(),
                    }, { merge: true });
                } else {
                    expireAppEntitlementInTx(tx, userRef, { provider: 'web', currentData });
                    tx.set(userRef, {
                        paddle_subscription_status: 'canceled',
                        paddle_last_subscription_event_at: eventMs
                            ? admin.firestore.Timestamp.fromMillis(eventMs)
                            : admin.firestore.FieldValue.serverTimestamp(),
                        updated_at: admin.firestore.FieldValue.serverTimestamp(),
                    }, { merge: true });
                    await clearKvPlan(uid).catch(() => {});
                }
            });
        }

        // ── subscription.paused ── 결제 실패로 일시정지 → Pro 회수
        else if (event_type === 'subscription.paused') {
            const uid = await resolveUid(data);
            if (!uid) return res.status(200).json({ ok: true, skipped: 'no_uid' });

            const eventMs = parseEventMs(eventOccurredAt);
            const userRef = db.collection('users').doc(uid);
            await db.runTransaction(async (tx) => {
                const snap = await tx.get(userRef);
                if (!snap.exists) return;
                const currentData = snap.data();

                const lastMs = currentData?.paddle_last_subscription_event_at
                    ?.toDate?.()?.getTime?.() ?? 0;
                if (eventMs && eventMs < lastMs) {
                    console.warn('[paddle-webhook] stale subscription.paused skipped', eventOccurredAt);
                    return;
                }

                expireAppEntitlementInTx(tx, userRef, { provider: 'web', currentData });
                tx.set(userRef, {
                    paddle_subscription_status: 'paused',
                    paddle_last_subscription_event_at: eventMs
                        ? admin.firestore.Timestamp.fromMillis(eventMs)
                        : admin.firestore.FieldValue.serverTimestamp(),
                    updated_at: admin.firestore.FieldValue.serverTimestamp(),
                }, { merge: true });
            });
            await clearKvPlan(uid).catch(() => {});
        }

        // ── subscription.resumed ── 재개 (갱신 transaction.completed와 함께 발생)
        else if (event_type === 'subscription.resumed') {
            const uid = await resolveUid(data);
            if (uid) {
                const eventMs = parseEventMs(eventOccurredAt);
                await db.collection('users').doc(uid).set({
                    paddle_subscription_status: 'active',
                    ...(eventMs ? { paddle_last_subscription_event_at: admin.firestore.Timestamp.fromMillis(eventMs) } : {}),
                    updated_at: admin.firestore.FieldValue.serverTimestamp(),
                }, { merge: true }).catch(() => {});
            }
        }

        // ── subscription.past_due ── 연체 → Pro 회수
        else if (event_type === 'subscription.past_due') {
            const uid = await resolveUid(data);
            if (!uid) return res.status(200).json({ ok: true, skipped: 'no_uid' });

            const eventMs = parseEventMs(eventOccurredAt);
            const userRef = db.collection('users').doc(uid);
            await db.runTransaction(async (tx) => {
                const snap = await tx.get(userRef);
                if (!snap.exists) return;
                const currentData = snap.data();

                const lastMs = currentData?.paddle_last_subscription_event_at
                    ?.toDate?.()?.getTime?.() ?? 0;
                if (eventMs && eventMs < lastMs) {
                    console.warn('[paddle-webhook] stale subscription.past_due skipped', eventOccurredAt);
                    return;
                }

                expireAppEntitlementInTx(tx, userRef, { provider: 'web', currentData });
                tx.set(userRef, {
                    paddle_subscription_status: 'past_due',
                    paddle_last_subscription_event_at: eventMs
                        ? admin.firestore.Timestamp.fromMillis(eventMs)
                        : admin.firestore.FieldValue.serverTimestamp(),
                    updated_at: admin.firestore.FieldValue.serverTimestamp(),
                }, { merge: true });
            });
            await clearKvPlan(uid).catch(() => {});
        }

        // ── subscription.updated ── 취소 예약 해제 / 플랜 변경 등
        else if (event_type === 'subscription.updated') {
            const uid = await resolveUid(data);
            if (uid) {
                const eventMs = parseEventMs(eventOccurredAt);
                const userRef = db.collection('users').doc(uid);
                await db.runTransaction(async (tx) => {
                    const snap = await tx.get(userRef);
                    if (!snap.exists) return;
                    const currentData = snap.data();

                    const lastMs = currentData?.paddle_last_subscription_event_at
                        ?.toDate?.()?.getTime?.() ?? 0;
                    if (eventMs && eventMs < lastMs) {
                        console.warn('[paddle-webhook] stale subscription.updated skipped', eventOccurredAt);
                        return;
                    }

                    const webEnt = currentData?.web_entitlement;
                    // 취소 예약 해제: cancel_scheduled → active
                    if (data?.status === 'active' && data?.scheduled_change === null
                        && webEnt?.status === 'cancel_scheduled') {
                        tx.set(userRef, {
                            web_entitlement: {
                                ...webEnt,
                                status: 'active',
                                last_subscription_event_at: eventMs
                                    ? admin.firestore.Timestamp.fromMillis(eventMs)
                                    : admin.firestore.FieldValue.serverTimestamp(),
                                updated_at: admin.firestore.FieldValue.serverTimestamp(),
                            },
                            paddle_subscription_status: 'active',
                            paddle_last_subscription_event_at: eventMs
                                ? admin.firestore.Timestamp.fromMillis(eventMs)
                                : admin.firestore.FieldValue.serverTimestamp(),
                            updated_at: admin.firestore.FieldValue.serverTimestamp(),
                        }, { merge: true });
                    } else {
                        // 상태 동기화 로그
                        tx.set(userRef, {
                            paddle_subscription_status: data?.status || null,
                            paddle_last_subscription_event_at: eventMs
                                ? admin.firestore.Timestamp.fromMillis(eventMs)
                                : admin.firestore.FieldValue.serverTimestamp(),
                            updated_at: admin.firestore.FieldValue.serverTimestamp(),
                        }, { merge: true });
                    }
                });
            }
        }

        // ── adjustment.created / adjustment.updated ──
        // Paddle adjustment 스키마:
        //   action: 'refund' | 'credit' | 'chargeback' | 'chargeback_warning' | 'chargeback_reverse'
        //   status: 'pending_approval' | 'approved' | 'rejected'
        //   type:   'full' | 'partial'  (refund/credit에만 적용)
        //   transaction_id: 환불 대상 거래 ID
        else if (event_type === 'adjustment.created' || event_type === 'adjustment.updated') {
            const adjId     = data?.id || null;
            const action    = data?.action   || null;  // 환불 종류
            const adjStatus = data?.status   || null;  // 처리 상태
            const adjType   = data?.type     || null;  // 'full' | 'partial'
            const txnId     = data?.transaction_id || null;

            // uid: transaction_id → orders 조회 우선, 없으면 subscription/custom_data 조회
            const uid = txnId
                ? (await resolveUidFromTransactionId(txnId)) || (await resolveUid(data))
                : await resolveUid(data);

            if (uid && adjId) {
                await db.collection('orders').doc(`PAD-ADJ-${adjId}`).set({
                    uid,
                    provider:             'paddle',
                    event_type,
                    paddle_adjustment_id: adjId,
                    action,
                    adjustment_status:    adjStatus,
                    adjustment_type:      adjType,
                    transaction_id:       txnId || null,
                    createdAt: admin.firestore.FieldValue.serverTimestamp(),
                }, { merge: true }).catch(() => {});

                // 승인된 이벤트만 권한 처리
                if (adjStatus === 'approved') {
                    if (action === 'refund') {
                        if (adjType === 'full') {
                            // 전액 환불: 현재 기간 주문이면 Pro 회수, 과거 기간이면 유지
                            await handleApprovedFullRefund(uid, txnId);
                        }
                        // 부분 환불: 구독 권한 변경 없음 (로그만)
                    } else if (action === 'chargeback') {
                        // 차지백 승인: 기간 무관 즉시 Pro 회수
                        await handleApprovedChargeback(uid);
                    }
                    // chargeback_warning: 로그만 (아직 확정되지 않음)
                    // chargeback_reverse: 차지백 취소 → 별도 복구 로직 추가 시 구현
                    // credit: 로그만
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

        // 처리 완료 후 notification_id 기록 (Paddle 재시도 중복 방지)
        // 처리 성공 이후에만 기록하여 처리 실패 시 Paddle의 정상 재시도를 허용한다.
        if (notifRef) {
            notifRef.set({
                event_type,
                occurred_at: eventOccurredAt,
                processed_at: admin.firestore.FieldValue.serverTimestamp(),
            }).catch(() => {});
        }

        return res.status(200).json({ ok: true });
    } catch (e) {
        console.error('[paddle-webhook]', e);
        return res.status(500).json({ error: 'internal' }); // Paddle이 재시도
    }
}
