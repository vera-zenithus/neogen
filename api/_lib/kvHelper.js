// === NeoGen: Worker Internal API — 구독 권한 동기화 ===
// 결제/웹훅 완료 후 Vercel이 Worker의 내부 API를 호출하여
// DO(Durable Object)에 구독 상태를 기록한다.
//
// 아키텍처:
//   Vercel API → POST Worker /internal/entitlement → DO subscription state
//   Worker /v1/chat → GET DO /subscription → isPro 확인 (전파 지연 없음)
//
// DO 격리: Staging Worker는 Staging DO에만, Production Worker는 Production DO에만 접근.
// Worker KV Binding 경유 → Namespace 임의 지정 불가.
//
// P0-1: stateVersion (Firebase updated_at 기반) → DO 이벤트 순서 보장
//   - grant/revoke 모두 stateVersion 비교 → 역순·중복 이벤트 무시
//   - Date.now() 단독으로 원본 이벤트 순서 판정 금지
//
// P0-2: 환경변수 미설정 시 명시적 오류 (silent return 아님)
//   - WORKER_INTERNAL_URL/INTERNAL_SECRET 미설정 → throw Error (호출자 추적 가능)
//
// 필요 Vercel 환경변수:
//   WORKER_INTERNAL_URL  — Worker URL (예: https://neogen-api-staging.zenithuslabs.workers.dev)
//   INTERNAL_SECRET      — 내부 인증 비밀 (Worker INTERNAL_SECRET과 동일)
//
// 기존 구독 이벤트 호출자 (인터페이스 유지):
//   toss.js           → writeKvPlan(uid, 'pro', expiresAt)
//   paddle-webhook.js → syncKvEntitlement(uid)
//   admin-orders.js   → writeKvPlan(uid, 'pro', expiresAt)
//   test-verify-email.js → syncKvEntitlement(uid)

// Worker /internal/entitlement 호출 (인증 포함)
// stateVersion: Firebase updated_at 기반 이벤트 버전 (DO 역순·중복 이벤트 방지)
// action: 'grant' — Pro 권한 부여 (expiresMs 필수)
// action: 'revoke' — Pro 권한 회수 (expiresMs=0)
// 환경변수 미설정 시 명시적 throw — silent return 금지 (P0-2)
async function callWorkerEntitlement(uid, action, expiresMs, stateVersion) {
    if (!process.env.WORKER_INTERNAL_URL || !process.env.INTERNAL_SECRET) {
        throw new Error('worker_env_not_configured: WORKER_INTERNAL_URL and INTERNAL_SECRET required')
    }
    const eventTs = Date.now()
    const body = { uid, action, expiresMs: expiresMs || 0, eventTs, stateVersion }
    const response = await fetch(`${process.env.WORKER_INTERNAL_URL}/internal/entitlement`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-Internal-Secret': process.env.INTERNAL_SECRET,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) {
        const text = await response.text().catch(() => '')
        throw new Error(`Worker entitlement call failed: ${response.status} ${text.slice(0, 80)}`)
    }
    return response.json()
}

// 구독 이벤트(결제/웹훅) 후 호출: Firestore에서 최신 상태를 읽어 Worker DO에 반영
// stateVersion: Firebase updated_at → DO가 역순·중복 이벤트 무시 (P0-1)
// 환경변수 미설정 시 callWorkerEntitlement에서 명시적 throw (P0-2)
export async function syncKvEntitlement(uid) {
    const { verifyEntitlement } = await import('./entitlement.js')
    const result = await verifyEntitlement(uid)
    const stateVersion = result.stateVersion

    if (!result.ok) {
        return callWorkerEntitlement(uid, 'revoke', 0, stateVersion)
    }

    const remaining = Math.floor((result.expiresMs - Date.now()) / 1000)
    if (!Number.isFinite(remaining) || remaining < 0) {
        // 이미 만료됨 → revoke
        return callWorkerEntitlement(uid, 'revoke', 0, stateVersion)
    }
    if (remaining < 60) {
        // 60초 미만 남음: grant 불가 (Worker expiresMs > now+60s 검증 → 400),
        // 아직 유효하므로 revoke도 금지 — 조기 권한 회수 방지 (P0 아이템 1).
        // DO가 proExpiresMs 도달 시 자연 만료 처리.
        return
    }

    return callWorkerEntitlement(uid, 'grant', result.expiresMs, stateVersion)
}

// 기존 구독 이벤트 호출자 인터페이스 유지
// Firebase에서 최신 상태를 읽어 stateVersion 포함 동기화 (P0-1 준수)
// plan/expiresAt 파라미터는 무시 — Firebase가 단일 진실 원천 (source of truth)
export async function writeKvPlan(uid, _plan, _expiresAt) {
    return syncKvEntitlement(uid)
}

export async function deleteKvEntitlement(uid) {
    return syncKvEntitlement(uid)
}

export async function clearKvPlan(uid) {
    return syncKvEntitlement(uid)
}

export async function invalidateKvPlan(uid) {
    return syncKvEntitlement(uid)
}
