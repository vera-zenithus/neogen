// === NeoGen: Entitlement 분리 관리 ===
// 웹(toss/bank), iOS(app_store), Android(play_store) 구독 권한을 독립적으로 관리한다.
//
// Firestore 스키마 — users/{uid}:
//   web_entitlement: { status, plan, started_at, expires_at, last_order_id, payment_provider, updated_at }
//   ios_entitlement: { status, product_id, transaction_id, started_at, expires_at, payment_provider, updated_at }
//   android_entitlement: { status, product_id, transaction_id, started_at, expires_at, payment_provider, updated_at }
//
//   plan: 'free' | 'pro'  — aggregate (어느 플랫폼이든 하나라도 active면 'pro')
//   plan_expires_at: 가장 늦은 만료일 (aggregate)
//
// 보장:
//   - 웹 취소/환불이 iOS/Android 권한을 회수하지 않는다
//   - iOS/Android 만료가 웹 구독을 해지하지 않는다
//   - 각 플랫폼 만료일 독립 관리
//   - 서버 시각 기준 만료 검증

import { db, admin } from './firebaseAdmin.js';

const PLATFORM_FIELD = {
    web: 'web_entitlement',
    app_store: 'ios_entitlement',
    play_store: 'android_entitlement',
    toss: 'web_entitlement',
    toss_virtual: 'web_entitlement',
    bank_manual: 'web_entitlement',
};

function entitlementField(provider) {
    return PLATFORM_FIELD[provider] || 'web_entitlement';
}

// 만료일을 이미 지났는지 서버 시각 기준으로 판단
function isExpired(expiresAt) {
    if (!expiresAt) return false; // 만료일 없음 = 무기한
    const ms = expiresAt?.toDate?.()?.getTime?.() ?? Number(expiresAt);
    return ms < Date.now();
}

// 활성 상태로 간주하는 status 목록
// 'cancel_scheduled': 취소 예약됨, expires_at까지 접근 허용 (잔여 결제기간 보장)
export function isActiveStatus(status) {
    return status === 'active' || status === 'cancel_scheduled';
}

// 특정 플랫폼 entitlement 업데이트 (트랜잭션 외부 호출용)
export async function updateWebEntitlement(uid, fields) {
    await db.collection('users').doc(uid).set({
        web_entitlement: {
            ...fields,
            updated_at: admin.firestore.FieldValue.serverTimestamp(),
        },
    }, { merge: true });
    await _syncAggregateOutsideTx(uid);
}

// 트랜잭션 안에서 호출: tx.set에 사용할 entitlement 패치 반환
export function buildEntitlementPatch(provider, fields) {
    const field = entitlementField(provider);
    return {
        [field]: {
            ...fields,
            payment_provider: provider,
            updated_at: admin.firestore.FieldValue.serverTimestamp(),
        },
    };
}

// aggregate 재계산 (트랜잭션 내부용)
// entitlements: { web_entitlement, ios_entitlement, android_entitlement }
export function computeAggregate(entitlements) {
    const now = Date.now();
    const all = [
        entitlements.web_entitlement,
        entitlements.ios_entitlement,
        entitlements.android_entitlement,
    ];

    const actives = all.filter((e) => {
        if (!e || !isActiveStatus(e.status)) return false;
        return !isExpired(e.expires_at);
    });

    if (actives.length === 0) {
        return { plan: 'free', plan_expires_at: admin.firestore.FieldValue.delete() };
    }

    // 가장 늦은 만료일
    const expMs = actives
        .map((e) => e.expires_at?.toDate?.()?.getTime?.() ?? 0)
        .filter(Boolean);
    const maxExp = expMs.length > 0 ? Math.max(...expMs) : null;

    return {
        plan: 'pro',
        plan_expires_at: maxExp
            ? admin.firestore.Timestamp.fromMillis(maxExp)
            : admin.firestore.FieldValue.delete(),
    };
}

// aggregate를 트랜잭션 외부에서 재계산 & 저장
async function _syncAggregateOutsideTx(uid) {
    const ref = db.collection('users').doc(uid);
    await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists) return;
        const d = snap.data();
        const agg = computeAggregate({
            web_entitlement: d.web_entitlement,
            ios_entitlement: d.ios_entitlement,
            android_entitlement: d.android_entitlement,
        });
        tx.set(ref, agg, { merge: true });
    });
}

// 웹 결제 완료 후 호출 (트랜잭션 안)
// userExtra: paddle_customer_id 등 단일 tx.set에 포함할 추가 사용자 필드
export function applyWebEntitlementInTx(tx, userRef, { plan, expiresDate, orderId, provider, userExtra = {} }) {
    const patch = buildEntitlementPatch(provider || 'toss', {
        status: 'active',
        plan,
        started_at: admin.firestore.FieldValue.serverTimestamp(),
        expires_at: admin.firestore.Timestamp.fromDate(expiresDate),
        last_order_id: orderId,
    });

    // aggregate는 트랜잭션 안에서 미리 계산할 수 없으므로(다른 플랫폼 현재 상태 모름),
    // plan='pro' + expires_at = max(기존, 새) 로 낙관적 업데이트
    // 실제 정합성은 _syncAggregateOutsideTx로 보정
    tx.set(userRef, {
        ...patch,
        plan: 'pro',
        plan_expires_at: admin.firestore.Timestamp.fromDate(expiresDate),
        ...userExtra, // paddle_customer_id, paddle_subscription_id 등 — 검증 성공 시에만 반영
    }, { merge: true });
}

// RevenueCat/앱스토어 구독 반영 (트랜잭션 안)
export function applyAppEntitlementInTx(tx, userRef, {
    provider, // 'app_store' | 'play_store'
    productId,
    transactionId,
    expiresMs,
    currentData,
}) {
    const field = entitlementField(provider);
    const expiresAt = expiresMs
        ? admin.firestore.Timestamp.fromMillis(expiresMs)
        : null;

    // 웹 이용권이 더 길게 남아 있으면 aggregate plan_expires_at을 줄이지 않음
    const webEnt = currentData?.web_entitlement;
    const webExpMs = webEnt?.expires_at?.toDate?.()?.getTime?.() ?? 0;
    const appExpMs = expiresMs ?? 0;

    const newPlanExpires = webExpMs > appExpMs
        ? admin.firestore.Timestamp.fromMillis(webExpMs)
        : (expiresAt || admin.firestore.FieldValue.delete());

    tx.set(userRef, {
        [field]: {
            status: 'active',
            product_id: productId || '',
            transaction_id: transactionId || '',
            started_at: admin.firestore.FieldValue.serverTimestamp(),
            expires_at: expiresAt,
            payment_provider: provider,
            updated_at: admin.firestore.FieldValue.serverTimestamp(),
        },
        plan: 'pro',
        plan_expires_at: newPlanExpires,
    }, { merge: true });
}

// 앱/웹 구독 만료/취소 반영 (트랜잭션 안)
// - 웹 만료 시: iOS/Android 활성 여부로 plan 유지 결정 (웹 자신은 이미 만료)
// - 앱 만료 시: 웹 활성 여부로 plan 유지 결정
export function expireAppEntitlementInTx(tx, userRef, { provider, currentData }) {
    const field = entitlementField(provider);

    let keepPlan = false;
    if (field === 'web_entitlement') {
        // 웹 취소/만료 → iOS·Android 중 활성 구독이 있으면 plan 유지
        const iosActive = currentData?.ios_entitlement?.status === 'active'
            && !isExpired(currentData?.ios_entitlement?.expires_at);
        const andActive = currentData?.android_entitlement?.status === 'active'
            && !isExpired(currentData?.android_entitlement?.expires_at);
        keepPlan = iosActive || andActive;
    } else {
        // iOS/Android 만료 → 웹 구독이 아직 살아 있으면 plan 유지
        const webEnt = currentData?.web_entitlement;
        keepPlan = webEnt?.status === 'active' && !isExpired(webEnt?.expires_at);
    }

    tx.set(userRef, {
        [field]: {
            status: 'expired',
            updated_at: admin.firestore.FieldValue.serverTimestamp(),
        },
        ...(keepPlan ? {} : { plan: 'free', plan_expires_at: admin.firestore.FieldValue.delete() }),
    }, { merge: true });
}

// 모든 완료된 웹 주문에서 최대 만료일 재산정 (환불 후 재계산용)
export async function recalcPlanFromOrders(uid) {
    await _syncAggregateOutsideTx(uid);
}

// verifySubscription 대체 — 플랫폼별 or 전체 체크
// platform: 'web' | 'ios' | 'android' | undefined(전체)
export async function verifyEntitlement(uid, platform) {
    const snap = await db.collection('users').doc(uid).get();
    if (!snap.exists) return { ok: false, reason: 'no_user' };
    const d = snap.data();

    const checkPlatform = (ent) => {
        if (!ent || !isActiveStatus(ent.status)) return false;
        return !isExpired(ent.expires_at);
    };

    if (platform === 'web') {
        return checkPlatform(d.web_entitlement) ? { ok: true } : { ok: false, reason: 'web_not_active' };
    }
    if (platform === 'ios') {
        return checkPlatform(d.ios_entitlement) ? { ok: true } : { ok: false, reason: 'ios_not_active' };
    }
    if (platform === 'android') {
        return checkPlatform(d.android_entitlement) ? { ok: true } : { ok: false, reason: 'android_not_active' };
    }

    // 전체: 하나라도 active/cancel_scheduled(잔여기간내)면 ok
    const anyActive = checkPlatform(d.web_entitlement)
        || checkPlatform(d.ios_entitlement)
        || checkPlatform(d.android_entitlement)
        || (d.plan === 'pro' && !isExpired(d.plan_expires_at)); // 기존 필드 하위호환

    return anyActive ? { ok: true } : { ok: false, reason: 'no_active_entitlement' };
}
