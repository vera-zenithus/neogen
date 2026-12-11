// === NeoGen: 판매 활성화 제어 ===
// 환경변수(SALES_ENABLED=true)와 Firestore config/sales 문서 모두 활성이어야 판매 허용.
// 기본값 false(fail-closed) — 명시적 SALES_ENABLED=true 에서만 판매 활성화.
// Firestore config/sales.enabled = false 로 재배포 없이 즉시 판매 중단 가능.
//
// 사용: import { isSalesEnabled } from './_lib/salesControl.js';
//       if (!(await isSalesEnabled())) return res.status(503).json({ error: 'sales_disabled' });

import { db } from './firebaseAdmin.js';

let _cached = null;
let _cachedAt = 0;
const CACHE_TTL_MS = 60_000; // 60초 (serverless 인스턴스 생존 기간 동안 유효)

export async function isSalesEnabled() {
    // 1단계: 환경변수 (fail-closed — 명시적 'true' 없으면 즉시 false)
    if (process.env.SALES_ENABLED !== 'true') return false;

    // 2단계: Firestore 런타임 킬스위치 (재배포 없이 즉시 판매 중단)
    //   config/sales.enabled = false 로 설정하면 판매 즉시 중단
    //   문서 없음 또는 enabled 필드 없음 → env 기준 허용
    const now = Date.now();
    if (_cached !== null && now - _cachedAt < CACHE_TTL_MS) return _cached;
    try {
        const snap = await db.collection('config').doc('sales').get();
        const result = !snap.exists || snap.data()?.enabled !== false;
        _cached = result;
        _cachedAt = now;
        return result;
    } catch {
        // Firestore 오류 → env만 통과했으면 허용 (Firestore 불가 시 판매 중단 방지)
        return true;
    }
}

// 테스트/캐시 갱신용 (emulator 테스트에서 사용)
export function resetSalesCache() {
    _cached = null;
    _cachedAt = 0;
}
