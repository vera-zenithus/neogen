// === NeoGen: Paddle Billing Webhook ===
// 공식 문서: https://developer.paddle.com/webhooks/signature-verification
// Paddle 대시보드 > Notifications > Destinations
//   URL: https://neogenworld.com/api/paddle-webhook
//   Events: transaction.completed, subscription.created, subscription.activated,
//           subscription.updated, subscription.canceled, subscription.paused,
//           subscription.resumed, subscription.past_due,
//           adjustment.created, adjustment.updated, transaction.payment_failed
//
// 보안 모델:
//   - Pro 부여 근거: checkout_sessions/{sessionId} (서버 생성, uid/plan 서버 검증)
//   - 클라이언트 custom_data.uid/plan 신뢰 금지
//   - allowedPriceIds 미설정 시 모든 거래 차단 (fail-closed)
//   - customer_id/subscription_id는 거래 검증 성공 시에만 원자적으로 저장
//
// 멱등성:
//   - notification_id 기반 원자적 선점 (Firestore transaction claim)
//   - 처리 상태: processing → done | failed
//   - 실패 후 Paddle 재시도 허용 (failed 상태 재처리 가능)
//   - do_synced: DO 권한 동기화 완료 여부 (done과 별도 — sync 실패 추적)
//     do_synced=false → sync-entitlement 관리자 액션으로 재동기화 가능
//
// 이벤트 순서:
//   - paddle_last_subscription_event_at (users 루트 필드) 기반 역전 방지

export const config = { api: { bodyParser: false } };

import {verifyPaddleSignature,validPaddleEventId,validPaddleItems,validPendingSession} from './_lib/paddleWebhookPolicy.js';
import { db, admin, applyPaidOrder, addCalendarPeriod } from './_lib/firebaseAdmin.js';
import { syncKvEntitlement } from './_lib/kvHelper.js';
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

function parseEventMs(occurred_at) {
    if (!occurred_at) return null;
    const ms = new Date(occurred_at).getTime();
    return isNaN(ms) ? null : ms;
}

// ── event_id 원자적 선점 ──────────────────────────────────────
// TOCTOU 경쟁 방지: Firestore 트랜잭션으로 'processing' 상태를 원자적으로 선점.
// 처리 완료 후 → 'done' / 처리 실패 후 → 'failed' (Paddle 재시도 허용)
//
// 멱등성 키: event_id 우선 (Paddle 재전송 시 동일 event_id, 다른 notification_id)
//           event_id 없을 경우 notification_id 폴백 (레거시/테스트)
// 완료 기록: event_id + notification_id 모두 저장 (어떤 delivery가 처리했는지 추적)
async function claimNotification(notifRef, event_type, eventOccurredAt, eventId, notificationId) {
    if (!notifRef) return { claimed: true };
    try {
        await db.runTransaction(async (tx) => {
            const snap = await tx.get(notifRef);
            if (snap.exists) {
                const d = snap.data();
                if (d.status === 'done') {
                    throw Object.assign(new Error('SKIP'), { code: 'DUPLICATE' });
                }
                if (d.status === 'processing') {
                    // 10분 이내 처리 중 → 중복 거부 (동시 요청 제어)
                    const startedMs = d.started_at?.toMillis?.() ?? 0;
                    if (Date.now() - startedMs < 10 * 60 * 1000) {
                        throw Object.assign(new Error('SKIP'), { code: 'IN_PROGRESS' });
                    }
                    // 10분 초과 → 처리 실패로 간주, 재시도 허용 (fall through)
                }
                // status === 'failed' or stale 'processing' → 재처리 허용
            }
            tx.set(notifRef, {
                status: 'processing',
                event_type,
                event_id: eventId || null,
                notification_id: notificationId || null,
                occurred_at: eventOccurredAt,
                started_at: admin.firestore.FieldValue.serverTimestamp(),
            });
        });
        return { claimed: true };
    } catch (e) {
        if (e.code === 'DUPLICATE')    return { claimed: false, reason: 'duplicate' };
        if (e.code === 'IN_PROGRESS')  return { claimed: false, reason: 'in_progress' };
        console.warn('[paddle-webhook] event claim error:', e.message);
        return { claimed: false, reason: 'claim_failed' };
    }
}

// ── 거래 컨텍스트 조회 ──────────────────────────────
// transaction.completed uid 확인 우선순위:
//   1순위: checkout_sessions/{session_id} — 서버 생성·검증된 uid/plan/priceId
//   2순위: subscription_id → orders — 자동갱신 처리
//   3순위: custom_data.uid — 레거시 (pre-session, staging 한정)
async function resolveTransactionContext(data,occurredMs) {
    const sessionId = data?.custom_data?.session_id;
    const subId     = data?.subscription_id;

    const txId = data?.id;

    if (sessionId) {
        const sessionRef  = db.collection('checkout_sessions').doc(sessionId);
        const sessionSnap = await sessionRef.get();
        if (sessionSnap.exists) {
            const session = sessionSnap.data();
            if (session.status === 'used') {
                // 웹훅 재전송(retry): 동일 transaction의 재시도 허용
                // 다른 transaction + 동일 session_id: Paddle은 갱신 transaction.completed에도
                // 최초 거래의 custom_data(session_id)를 그대로 전달함 → 자동갱신 경로 허용
                if (session.used_for_txn_id && session.used_for_txn_id !== txId) {
                    if (subId) {
                        const uid = await resolveUidFromSubscription(subId);
                        if (uid) return { uid, plan: null, priceId: null, sessionRef: null };
                    }
                    console.error('[paddle-webhook] session reuse blocked — different txn, no known subscription',
                        { sessionId, expected: session.used_for_txn_id, got: txId });
                    return null;
                }
                // 같은 txn 재시도 → uid 반환 (세션 재마킹 없음)
                return { uid: session.uid, plan: session.plan, priceId: session.priceId, sessionRef: null };
            }
            const expMs = session.expires_at?.toDate?.()?.getTime?.() ?? 0;
            if (occurredMs > expMs) {
                // 세션 만료 — 자동갱신(subscription_id)이 있으면 허용, 없으면 거부
                if (subId) {
                    const uid = await resolveUidFromSubscription(subId);
                    if (uid) return { uid, plan: null, priceId: null, sessionRef: null };
                }
                console.error('[paddle-webhook] session expired and no known subscription', sessionId);
                return null;
            }
            // paddle_txn_id 사전 연결 검증: checkout-prepare가 Paddle 트랜잭션을 사전 발급한 경우
            // 서버가 발급한 txn_id와 반드시 일치해야 함 — 불일치 시 위변조 의심
            if (!validPendingSession(session,txId,process.env.PADDLE_ENVIRONMENT,occurredMs)) {
                console.error('[paddle-webhook] paddle_txn_id mismatch',
                    { sessionId, expected: session.paddle_txn_id, got: txId });
                return null;
            }
            return { uid: session.uid, plan: session.plan, priceId: session.priceId, sessionRef };
        }
        // session_id가 있으나 Firestore에 없음 → 갱신 거래 가능성, subscription_id 조회
    }

    // 자동갱신: subscription_id → orders 컬렉션에서 uid 조회
    if (subId) {
        const uid = await resolveUidFromSubscription(subId);
        if (uid) return { uid, plan: null, priceId: null, sessionRef: null };
    }

    // 레거시: custom_data.uid — Production에서 명시적 차단 (사전 세션 없는 거래 허용 금지)
    const legacyUid = data?.custom_data?.uid;
    if (legacyUid) {
        if (process.env.PADDLE_ENVIRONMENT === 'production') {
            console.error('[paddle-webhook] BLOCKED: custom_data.uid rejected in production', txId);
            return null;
        }
        // staging/sandbox 한정: 레거시 경로 허용 (Section [9] 회귀 테스트용)
        console.warn('[paddle-webhook] LEGACY uid from custom_data — staging only:', legacyUid);
        return { uid: legacyUid, plan: data?.custom_data?.plan || null, priceId: null, sessionRef: null };
    }

    return null;
}

async function resolveUidFromSubscription(subId) {
    if (!subId) return null;
    try {
        // 동일 subscription_id의 모든 주문은 같은 uid — orderBy 불필요 (복합 인덱스 불요)
        const q = await db.collection('orders')
            .where('paddle_subscription_id', '==', subId)
            .where('provider', '==', 'paddle')
            .limit(1)
            .get();
        return q.empty ? null : q.docs[0].data().uid;
    } catch {
        return null;
    }
}

// 구독/adjustment용 uid 역조회
// Production: custom_data.uid 신뢰 금지 — subscription_id → orders 조회만 허용
// Staging/sandbox: custom_data.uid 허용 (테스트 편의)
async function resolveUid(data) {
    const subId = data?.id || data?.subscription_id;
    if (process.env.PADDLE_ENVIRONMENT === 'production') {
        // Production: 반드시 검증된 subscription_id → orders 경로만 사용
        return resolveUidFromSubscription(subId);
    }
    // Staging: custom_data.uid 우선 (레거시/테스트 호환)
    const uid = data?.custom_data?.uid;
    if (uid) return uid;
    return resolveUidFromSubscription(subId);
}

// adjustment용 uid: transaction_id → orders/{PAD-txId}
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
    const unit = plan === 'pro_yearly' ? 'year' : 'month';
    return addCalendarPeriod(new Date(), unit, 1);
}

// ── 환불/차지백 처리 ──────────────────────────────────────────────

async function handleApprovedFullRefund(uid, transactionId) {
    const userRef = db.collection('users').doc(uid);
    await db.runTransaction(async (tx) => {
        const snap = await tx.get(userRef);
        if (!snap.exists || snap.data().deleted===true) return;
        const currentData = snap.data();
        const lastOrderId   = currentData?.web_entitlement?.last_order_id;
        const refundOrderId = transactionId ? `PAD-${transactionId}` : null;
        if (refundOrderId && lastOrderId && refundOrderId !== lastOrderId) {
            console.info('[paddle-webhook] past-period full refund, subscription preserved', uid.slice(0,8)+'***', transactionId);
            return;
        }
        expireAppEntitlementInTx(tx, userRef, { provider: 'web', currentData });
        tx.set(userRef, {
            paddle_subscription_status: 'refunded',
            updated_at: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
    });
    let synced = false;
    try { await syncKvEntitlement(uid); synced = true; }
    catch(e) { console.error('[paddle] DO sync failed — resync: admin sync-entitlement action:', e.message); }
    return synced;
}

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
    let synced = false;
    try { await syncKvEntitlement(uid); synced = true; }
    catch(e) { console.error('[paddle] DO sync failed — resync: admin sync-entitlement action:', e.message); }
    return synced;
}

// ── 환불 금액 vs 원거래 금액 비교 — 실질적 전액 환불 판정 ───────────────────
// Paddle의 adjustment.type=partial은 거래 항목별 조정 방식을 나타낼 뿐이며,
// 환불 금액이 원거래 결제 금액 이상이면 실질적 전액 환불로 처리한다.
// 금액 비교 불가(원거래 미존재·금액 미기록·이미 환불됨) → 안전 측으로 false 반환.
async function isEffectiveFullRefund(txnId, adjTotal) {
    if (!txnId || adjTotal == null) return false;
    const adjAmount = Number(adjTotal);
    if (!Number.isFinite(adjAmount) || adjAmount <= 0) return false;
    try {
        const snap = await db.collection('orders').doc(`PAD-${txnId}`).get();
        if (!snap.exists) return false;
        const originalAmount = Number(snap.data().amount ?? 0);
        if (!originalAmount) return false;
        return adjAmount >= originalAmount;
    } catch (e) {
        console.warn('[paddle-webhook] isEffectiveFullRefund lookup failed (fail-safe: false):', e.message);
        return false;
    }
}

// ── 메인 핸들러 ──────────────────────────────────────────────────

export default async function handler(req, res) {
    if (req.method !== 'POST') return res.status(405).end();

    if (!validateWebhookEnv()) {
        console.error('[paddle-webhook] PADDLE_ENVIRONMENT 미설정 — 처리 거부');
        return res.status(503).json({ error: 'paddle_env_not_configured' });
    }

    const rawBody = await readRawBody(req);
    if (!verifyPaddleSignature(req.headers['paddle-signature'] || '', rawBody,process.env.PADDLE_WEBHOOK_SECRET)) {
        return res.status(401).json({ error: 'invalid_signature' });
    }

    let event;
    try { event = JSON.parse(rawBody); } catch {
        return res.status(400).json({ error: 'invalid_json' });
    }

    const { event_type, data } = event || {};
    if (!event_type || !data) return res.status(400).json({ error: 'bad_payload' });

    if (process.env.NODE_ENV === 'production' && process.env.PADDLE_ENVIRONMENT !== 'sandbox'
        && event?.origin === 'sandbox') {
        return res.status(200).json({ ok: true, skipped: 'sandbox_in_production' });
    }

    // event_id 기반 원자적 선점 (TOCTOU 경쟁 방지)
    // event_id: Paddle 이벤트 고유 ID — 재전송 시에도 동일 (notification_id는 delivery마다 다름)
    // 멱등성 키: event_id 우선, 없으면 notification_id 폴백 (레거시/테스트 호환)
    const eventId         = event?.event_id;
    const notificationId  = event?.notification_id;
    const eventOccurredAt = event?.occurred_at || null;
    const idempotencyKey  = eventId || notificationId;
    if (!validPaddleEventId(idempotencyKey) || !parseEventMs(eventOccurredAt)) return res.status(400).json({error:'invalid_event_metadata'});
    let notifRef = null;
    if (idempotencyKey) {
        notifRef = db.collection('paddle_notification_log').doc(idempotencyKey);
        const { claimed, reason } = await claimNotification(notifRef, event_type, eventOccurredAt, eventId, notificationId);
        if (!claimed) {
            if(reason!=='duplicate') return res.status(503).json({error:`event_${reason}`});
            return res.status(200).json({ ok: true, skipped: `event_${reason}` });
        }
    }

    // do_synced: DO 권한 동기화 완료 여부 — 결제 처리 완료(done)와 별도 추적
    // do_synced=false → sync-entitlement 관리자 액션으로 재동기화 가능 (Firebase write 없음)
    let doSynced = false;
    try {
        // ── transaction.completed ── Pro 권한 부여
        if (event_type === 'transaction.completed') {
            const txId = data?.id;
            if (!txId) return res.status(200).json({ ok: true, skipped: 'no_txn_id' });

            // allowedPriceIds 미설정 시 모든 거래 차단 (fail-closed)
            const allowedPriceIds = [
                process.env.PADDLE_PRICE_PRO_MONTHLY || '',
                process.env.PADDLE_PRICE_PRO_YEARLY  || '',
            ].filter(Boolean);
            if (allowedPriceIds.length === 0) {
                console.error('[paddle-webhook] PADDLE_PRICE_PRO_* not configured — blocking all transactions');
                return res.status(200).json({ ok: true, skipped: 'price_ids_not_configured' });
            }

            // 거래 컨텍스트: session_id(신규) → subscription_id(갱신) → legacy uid
            const ctx = await resolveTransactionContext(data,parseEventMs(eventOccurredAt));
            if (!ctx) {
                console.warn('[paddle-webhook] no uid context for transaction', txId);
                return res.status(200).json({ ok: true, skipped: 'no_uid_context' });
            }
            const { uid, plan: ctxPlan, priceId: ctxPriceId, sessionRef } = ctx;

            // 플랜 판별: 세션에서 없으면 items에서 추론
            const yearlyId = process.env.PADDLE_PRICE_PRO_YEARLY || '';
            const resolvedPlan = ctxPlan
                || ((data?.items || []).some(i => i?.price?.id === yearlyId)
                    ? 'pro_yearly' : 'pro_monthly');

            // 아이템 검증: 모든 items가 유효해야 함 (추가 악의적 항목 차단)
            // some → every: 한 항목이라도 허용되지 않은 priceId이면 거래 전체 차단
            const txItems = data?.items || [];
            const hasValidItem = validPaddleItems(txItems,allowedPriceIds,ctxPriceId);
            if (!hasValidItem) {
                console.error('[paddle-webhook] transaction items invalid', txId,
                    txItems.map(i => ({ price: i?.price?.id, qty: i?.quantity })));
                return res.status(200).json({ ok: true, skipped: 'invalid_items' });
            }

            const userRef  = db.collection('users').doc(uid);
            const orderRef = db.collection('orders').doc(`PAD-${txId}`);
            let proExpires;

            await db.runTransaction(async (tx) => {
                // 모든 Read는 Write 이전에
                const reads = [tx.get(orderRef), tx.get(userRef)];
                if (sessionRef) reads.push(tx.get(sessionRef));
                const [orderSnap, userSnap, sessionSnap] = await Promise.all(reads);

                if (orderSnap.exists) return; // 중복 거래 차단
                if(userSnap.exists && userSnap.data().deleted===true) {
                    tx.set(orderRef,{uid,provider:'paddle',status:'manual_review',reason:'deleted_account',paddle_transaction_id:txId,createdAt:admin.firestore.FieldValue.serverTimestamp()});
                    return;
                }

                // 세션 최종 검증 (트랜잭션 안에서 원자적 확인)
                if (sessionRef && sessionSnap) {
                    const session = sessionSnap.data();
                    if (!validPendingSession(session,txId,process.env.PADDLE_ENVIRONMENT,parseEventMs(eventOccurredAt)) || session.uid!==uid || session.priceId!==ctxPriceId || session.plan!==resolvedPlan) {
                        throw new Error('Checkout session changed during transaction');
                    }
                }

                // paddle_customer_id 교차 검증: 기존 구독자는 customer_id가 반드시 일치해야 함
                if (data?.customer_id && userSnap.exists) {
                    const storedCid = userSnap.data()?.paddle_customer_id;
                    if (storedCid && storedCid !== data.customer_id) {
                        console.error('[paddle-webhook] customer_id mismatch', { uid, stored: storedCid, webhook: data.customer_id });
                        return;
                    }
                }

                // Order 문서 생성 (pending → applyPaidOrder가 done으로 업데이트)
                tx.set(orderRef, {
                    uid,
                    provider:               'paddle',
                    plan:                   resolvedPlan,
                    paddle_subscription_id: data.subscription_id || null,
                    paddle_customer_id:     data.customer_id || null,
                    paddle_transaction_id:  txId,
                    amount:   Number(data.details?.totals?.total || 0),
                    currency_code: data.currency_code || '',
                    status: 'pending',
                    createdAt: admin.firestore.FieldValue.serverTimestamp(),
                });

                // 세션 사용 완료 마킹 (Pro 부여와 원자적)
                // used_for_txn_id: 동일 txn 재시도만 허용, 다른 txn의 세션 재사용 차단
                if (sessionRef) {
                    tx.update(sessionRef, {
                        status:          'used',
                        used_for_txn_id: txId,
                        used_at:         admin.firestore.FieldValue.serverTimestamp(),
                    });
                }

                // Pro 부여 + customer_id/subscription_id를 단일 tx.set에서 원자적으로 저장
                // 검증 실패 시 이 블록에 도달하지 않으므로 고객 ID 오염 없음
                proExpires = await applyPaidOrder(tx, {
                    uid,
                    plan: resolvedPlan,
                    orderRef,
                    provider: 'paddle',
                    cachedUserSnap: userSnap,
                    extra: {
                        paddleSubscriptionId: data.subscription_id || null,
                        paddleCustomerId:     data.customer_id || null,
                        paddleTransactionId:  txId,
                        paidAt: admin.firestore.FieldValue.serverTimestamp(),
                    },
                    // userExtra는 applyWebEntitlementInTx를 통해 사용자 문서의 단일 tx.set에 포함
                    userExtra: {
                        ...(data.customer_id     ? { paddle_customer_id:     data.customer_id }     : {}),
                        ...(data.subscription_id ? { paddle_subscription_id: data.subscription_id } : {}),
                        updated_at: admin.firestore.FieldValue.serverTimestamp(),
                    },
                });
            });

            try { await syncKvEntitlement(uid); doSynced = true; }
            catch(e) { console.error('[paddle] DO sync failed — resync: admin sync-entitlement action:', e.message); }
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

        // ── subscription.canceled ── 잔여 결제기간 보장
        else if (event_type === 'subscription.canceled') {
            const uid = await resolveUid(data);
            if (!uid) return res.status(200).json({ ok: true, skipped: 'no_uid' });

            const eventMs = parseEventMs(eventOccurredAt);
            const userRef = db.collection('users').doc(uid);
            await db.runTransaction(async (tx) => {
                const snap = await tx.get(userRef);
                if (!snap.exists || snap.data().deleted===true) return;
                const currentData = snap.data();

                const lastMs = currentData?.paddle_last_subscription_event_at
                    ?.toDate?.()?.getTime?.() ?? 0;
                if (eventMs && eventMs < lastMs) {
                    console.warn('[paddle-webhook] stale subscription.canceled skipped', eventOccurredAt);
                    return;
                }

                const webEnt    = currentData?.web_entitlement;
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
                }
            });
            try { await syncKvEntitlement(uid); doSynced = true; }
            catch(e) { console.error('[paddle] DO sync failed — resync: admin sync-entitlement action:', e.message); }
        }

        // ── subscription.paused ──
        else if (event_type === 'subscription.paused') {
            const uid = await resolveUid(data);
            if (!uid) return res.status(200).json({ ok: true, skipped: 'no_uid' });

            const eventMs = parseEventMs(eventOccurredAt);
            const userRef = db.collection('users').doc(uid);
            await db.runTransaction(async (tx) => {
                const snap = await tx.get(userRef);
                if (!snap.exists || snap.data().deleted===true) return;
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
            try { await syncKvEntitlement(uid); doSynced = true; }
            catch(e) { console.error('[paddle] DO sync failed — resync: admin sync-entitlement action:', e.message); }
        }

        // ── subscription.resumed ──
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

        // ── subscription.past_due ──
        else if (event_type === 'subscription.past_due') {
            const uid = await resolveUid(data);
            if (!uid) return res.status(200).json({ ok: true, skipped: 'no_uid' });

            const eventMs = parseEventMs(eventOccurredAt);
            const userRef = db.collection('users').doc(uid);
            await db.runTransaction(async (tx) => {
                const snap = await tx.get(userRef);
                if (!snap.exists || snap.data().deleted===true) return;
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
            try { await syncKvEntitlement(uid); doSynced = true; }
            catch(e) { console.error('[paddle] DO sync failed — resync: admin sync-entitlement action:', e.message); }
        }

        // ── subscription.updated ──
        else if (event_type === 'subscription.updated') {
            const uid = await resolveUid(data);
            if (uid) {
                const eventMs = parseEventMs(eventOccurredAt);
                const userRef = db.collection('users').doc(uid);
                await db.runTransaction(async (tx) => {
                    const snap = await tx.get(userRef);
                    if (!snap.exists || snap.data().deleted===true) return;
                    const currentData = snap.data();

                    const lastMs = currentData?.paddle_last_subscription_event_at
                        ?.toDate?.()?.getTime?.() ?? 0;
                    if (eventMs && eventMs < lastMs) {
                        console.warn('[paddle-webhook] stale subscription.updated skipped', eventOccurredAt);
                        return;
                    }

                    const webEnt = currentData?.web_entitlement;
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
        else if (event_type === 'adjustment.created' || event_type === 'adjustment.updated') {
            const adjId     = data?.id     || null;
            const action    = data?.action  || null;
            const adjStatus = data?.status  || null;
            const adjType   = data?.type    || null;
            const txnId     = data?.transaction_id || null;

            const uid = txnId
                ? (await resolveUidFromTransactionId(txnId)) || (await resolveUid(data))
                : await resolveUid(data);

            if (uid && adjId) {
                await db.collection('orders').doc(`PAD-ADJ-${adjId}`).set({
                    uid, provider: 'paddle', event_type,
                    paddle_adjustment_id: adjId,
                    action, adjustment_status: adjStatus, adjustment_type: adjType,
                    transaction_id: txnId || null,
                    // 환불 금액 기록: 이후 isEffectiveFullRefund 비교에 활용
                    ...(data?.totals?.total != null ? { adjustment_amount: Number(data.totals.total) } : {}),
                    ...(data?.currency_code        ? { currency_code:      data.currency_code }         : {}),
                    createdAt: admin.firestore.FieldValue.serverTimestamp(),
                }, { merge: true }).catch(() => {});

                if (adjStatus === 'approved') {
                    if (action === 'refund' && adjType === 'full') {
                        doSynced = await handleApprovedFullRefund(uid, txnId);
                    } else if (action === 'chargeback') {
                        doSynced = await handleApprovedChargeback(uid);
                    } else if (action === 'refund') {
                        // type=partial: Paddle 항목별 조정 방식. 환불 금액 vs 원거래 금액 비교로 실질 전액 환불 판단.
                        // 원거래 전액 이상이면 전액 환불로 처리; 미만이면 수동 검토 플래그.
                        const effectiveFull = await isEffectiveFullRefund(txnId, data?.totals?.total);
                        if (effectiveFull) {
                            console.info('[paddle-webhook] type=partial 환불이 원거래 전액과 일치 → 전액 환불 처리',
                                { adjId, txnId, adjTotal: data?.totals?.total });
                            doSynced = await handleApprovedFullRefund(uid, txnId);
                            // 이전 partial_refund 마킹 해제 (merge로 남은 플래그 정리)
                            await db.collection('orders').doc(`PAD-ADJ-${adjId}`)
                                .set({ needsManualReview: false }, { merge: true })
                                .catch(() => {});
                        } else {
                            // 실질 부분 환불 — 엔타이틀먼트 변경 없음, 수동 검토 필요
                            await db.collection('orders').doc(`PAD-ADJ-${adjId}`)
                                .set({ needsManualReview: true, reviewReason: 'partial_refund' }, { merge: true })
                                .catch(() => {});
                        }
                    }
                }
            }
        }

        // ── transaction.payment_failed ──
        else if (event_type === 'transaction.payment_failed') {
            const uid = await resolveUid(data);
            if (uid && data?.id) {
                await db.collection('orders').doc(`PAD-FAIL-${data.id}`).set({
                    uid, provider: 'paddle', status: 'payment_failed',
                    paddle_transaction_id: data.id,
                    createdAt: admin.firestore.FieldValue.serverTimestamp(),
                }).catch(() => {});
            }
        }

        // 처리 완료 — event_id 로그를 'done'으로 업데이트 (영속 완료 기록)
        // notification_id: 이번 delivery를 추적 (어떤 재전송이 실제 처리했는지)
        // await 필수: 함수 종료 전 Firestore 쓰기 완료 보장 (serverless 조기 종료 방지)
        if (notifRef) {
            await notifRef.update({
                status: 'done',
                do_synced: doSynced,
                notification_id: notificationId || null,
                processed_at: admin.firestore.FieldValue.serverTimestamp(),
            }).catch((e) => {
                console.warn('[paddle-webhook] event done update failed (non-fatal):', e?.message,
                    '— Paddle retry will be deduplicated via order/session');
            });
        }

        return res.status(200).json({ ok: true });
    } catch (e) {
        console.error('[paddle-webhook]', e);
        // 처리 실패 — event_id 로그를 'failed'로 마킹 (Paddle 재시도 허용)
        // await 필수: 함수 종료 전 Firestore 쓰기 완료 보장
        if (notifRef) {
            await notifRef.update({
                status: 'failed',
                notification_id: notificationId || null,
                error: String(e?.message || e).slice(0, 200),
                failed_at: admin.firestore.FieldValue.serverTimestamp(),
            }).catch((ne) => {
                console.warn('[paddle-webhook] event failed update error:', ne?.message);
            });
        }
        return res.status(500).json({ error: 'internal' });
    }
}
