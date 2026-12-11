// === NeoGen: 판매 활성화 제어 ===
// 환경변수(SALES_ENABLED=true)와 Firestore config/sales 문서 모두 활성이어야 판매 허용.
// 기본값 false(fail-closed) — 명시적 SALES_ENABLED=true 에서만 판매 활성화.
//
// Firestore config/sales 문서 스키마: { enabled: true | false }
//   - enabled: true  → 판매 허용
//   - enabled: false → 즉시 판매 중단 (재배포 불필요)
//   - 문서 없음      → fail-closed (판매 차단) — 명시적 활성화 필수
//   - Firestore 조회 오류 → fail-closed (가용성 희생, 보안 우선)
//
// 범위 주의:
//   - 60초 캐시: 킬스위치 설정 후 최대 60초 후 적용됨
//   - 이미 열린 Paddle Checkout overlay: 취소 불가 (클라이언트 측 세션이 이미 전달됨)
//   - 갱신 웹훅 및 기존 구독 처리: 판매 제어 미적용 (paddle-webhook.js는 isSalesEnabled 미호출)
//
// 사용: import { isSalesEnabled } from './_lib/salesControl.js';
//       if (!(await isSalesEnabled())) return res.status(503).json({ error: 'sales_disabled' });

import { db } from './firebaseAdmin.js';

let _cached = null;
let _cachedAt = 0;
// SALES_CACHE_TTL_MS: 스테이징 테스트용 오버라이드 가능 (기본 60초)
// 운영: 미설정 → 60초. 스테이징: SALES_CACHE_TTL_MS=1000 → 1초 (킬스위치 E2E 테스트용)
const CACHE_TTL_MS = parseInt(process.env.SALES_CACHE_TTL_MS ?? '60000', 10);

export async function isSalesEnabled() {
    // 1단계: 환경변수 (fail-closed — 명시적 'true' 없으면 즉시 false)
    if (process.env.SALES_ENABLED !== 'true') return false;

    // 2단계: Firestore 런타임 킬스위치
    const now = Date.now();
    if (_cached !== null && now - _cachedAt < CACHE_TTL_MS) return _cached;
    try {
        const snap = await db.collection('config').doc('sales').get();
        // fail-closed: 문서 없음 또는 enabled !== true → 판매 차단
        // 최초 활성화 시 { enabled: true } 문서를 반드시 생성해야 함
        const result = snap.exists && snap.data()?.enabled === true;
        _cached = result;
        _cachedAt = now;
        return result;
    } catch (e) {
        // Firestore 조회 실패 → fail-closed (보안 우선, 판매 차단)
        console.warn('[salesControl] Firestore read failed — fail-closed:', e?.message);
        return false;
    }
}

// 테스트/캐시 갱신용 (emulator 테스트에서 사용)
export function resetSalesCache() {
    _cached = null;
    _cachedAt = 0;
}
