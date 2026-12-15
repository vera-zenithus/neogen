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
import { activeExpiry, resolveEntitlement, isActiveStatus } from './entitlementPolicy.js';
export { isActiveStatus };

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
    const result = resolveEntitlement(entitlements);
    return {
        plan: result.plan,
        plan_expires_at: result.expiresMs
            ? admin.firestore.Timestamp.fromMillis(result.expiresMs)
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
export function applyWebEntitlementInTx(tx, userRef, { plan, expiresDate, orderId, provider, userExtra = {}, currentData = {} }) {
    const patch = buildEntitlementPatch(provider || 'toss', {
        status: 'active',
        plan,
        started_at: admin.firestore.FieldValue.serverTimestamp(),
        expires_at: admin.firestore.Timestamp.fromDate(expiresDate),
        last_order_id: orderId,
    });

    tx.set(userRef, {
        ...patch,
        ...computeAggregate({...currentData, ...patch}),
        ...userExtra,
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

    const patch = {
        [field]: {
            status: 'active',
            product_id: productId || '',
            transaction_id: transactionId || '',
            started_at: admin.firestore.FieldValue.serverTimestamp(),
            expires_at: expiresAt,
            payment_provider: provider,
            updated_at: admin.firestore.FieldValue.serverTimestamp(),
        },
    };
    tx.set(userRef, {...patch, ...computeAggregate({...currentData, ...patch})}, {merge:true});
}

// 앱/웹 구독 만료/취소 반영 (트랜잭션 안)
// - 웹 만료 시: iOS/Android 활성 여부로 plan 유지 결정 (웹 자신은 이미 만료)
// - 앱 만료 시: 웹 활성 여부로 plan 유지 결정
export function expireAppEntitlementInTx(tx, userRef, { provider, currentData }) {
    const field = entitlementField(provider);

    const patch = {
        [field]: {
            status: 'expired',
            updated_at: admin.firestore.FieldValue.serverTimestamp(),
        },
    };
    tx.set(userRef, {...patch, ...computeAggregate({...currentData, ...patch})}, {merge:true});
}

// 모든 완료된 웹 주문에서 최대 만료일 재산정 (환불 후 재계산용)
export async function recalcPlanFromOrders(uid) {
    await _syncAggregateOutsideTx(uid);
}

// verifySubscription 대체 — 플랫폼별 or 전체 체크
// platform: 'web' | 'ios' | 'android' | undefined(전체)
// 반환: { ok, expiresMs?, stateVersion, reason? }
//   stateVersion: 세 플랫폼 중 가장 최신 updated_at.toMillis() — DO 이벤트 순서 보장용
//   Firebase 서버 타임스탬프 기반 → Date.now() 단독 순서 판정 금지 (P0-1)
export async function verifyEntitlement(uid, platform) {
    const snap = await db.collection('users').doc(uid).get();
    if (!snap.exists) return { ok: false, reason: 'no_user', stateVersion: Date.now() };
    const d = snap.data();

    const fields = {web:'web_entitlement',ios:'ios_entitlement',android:'android_entitlement'};
    if (platform && !Object.hasOwn(fields,platform)) return {ok:false,reason:'invalid_platform',stateVersion:Date.now()};
    const expiresMs = platform ? activeExpiry(d[fields[platform]]) : resolveEntitlement(d).expiresMs;

    // 세 플랫폼의 updated_at 중 최댓값 — Firebase 서버 타임스탬프 (ms)
    // 동일 밀리초 충돌 안전성: grant 경로(result.ok=true)는 항상 Firebase timestamp를 사용.
    // Date.now() 폴백은 result.ok=false(revoke 경로)에서만 발생하므로
    // grant와 revoke가 같은 stateVersion을 공유하는 충돌이 현실적으로 불가능하다.
    const maxUpdatedAt = Math.max(
        d.web_entitlement?.updated_at?.toMillis?.() ?? 0,
        d.ios_entitlement?.updated_at?.toMillis?.() ?? 0,
        d.android_entitlement?.updated_at?.toMillis?.() ?? 0,
    )
    const stateVersion = maxUpdatedAt > 0 ? maxUpdatedAt : Date.now()

    return expiresMs
        ? { ok: true, expiresMs, stateVersion }
        : { ok: false, reason: 'no_active_entitlement', stateVersion };
}
