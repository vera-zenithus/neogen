// === NeoGen: Worker Internal API — 구독 권한 동기화 ===
// 결제/웹훅 완료 후 Vercel이 Staging Worker의 내부 API를 호출하여
// DO(Durable Object)에 구독 상태를 기록한다.
//
// 아키텍처:
//   Vercel API → POST Worker /internal/entitlement → DO subscription state
//   Worker /v1/chat → GET DO /subscription → isPro 확인 (전파 지연 없음)
//
// DO 격리: Staging Worker는 Staging DO에만, Production Worker는 Production DO에만 접근.
// Worker KV Binding 경유 → Namespace 임의 지정 불가.
//
// 필요 Vercel 환경변수:
//   WORKER_INTERNAL_URL  — Worker URL (예: https://neogen-api-staging.zenithuslabs.workers.dev)
//   INTERNAL_SECRET      — 내부 인증 비밀 (Worker INTERNAL_SECRET과 동일)
//
// 기존 구독 이벤트 호출자 (인터페이스 유지):
//   toss.js          → writeKvPlan(uid, 'pro', expiresAt)
//   paddle-webhook.js → syncKvEntitlement(uid)
//   admin-orders.js  → writeKvPlan(uid, 'pro', expiresAt)
//   test-verify-email.js → syncKvEntitlement(uid)

function workerEnvOk() {
    return !!(process.env.WORKER_INTERNAL_URL && process.env.INTERNAL_SECRET)
}

// Worker /internal/entitlement 호출 (인증 포함)
// action: 'grant' — Pro 권한 부여 (expiresMs 필수)
// action: 'revoke' — Pro 권한 회수 (expiresMs=0)
async function callWorkerEntitlement(uid, action, expiresMs) {
    const eventTs = Date.now()
    const body = { uid, action, expiresMs: expiresMs || 0, eventTs }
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

// Pro KV 엔트리 기록 (grant) 또는 삭제 (revoke)
// plan: 'pro' → grant, plan !== 'pro' → revoke
export async function writeKvPlan(uid, plan, expiresAt) {
    if (!workerEnvOk()) return
    if (plan !== 'pro') return deleteKvEntitlement(uid)

    const expiresMs = expiresAt instanceof Date ? expiresAt.getTime() : Number(expiresAt)
    const remaining = Math.floor((expiresMs - Date.now()) / 1000)
    // 만료 60초 미만 — 의미 없는 grant, revoke로 처리
    if (!Number.isFinite(remaining) || remaining < 60) return deleteKvEntitlement(uid)

    await callWorkerEntitlement(uid, 'grant', expiresMs)
}

// Pro 권한 회수 (만료/취소/환불)
export async function deleteKvEntitlement(uid) {
    if (!workerEnvOk()) return
    await callWorkerEntitlement(uid, 'revoke', 0)
}

export async function clearKvPlan(uid) {
    return deleteKvEntitlement(uid)
}

export async function invalidateKvPlan(uid) {
    return deleteKvEntitlement(uid)
}

// 구독 이벤트(결제/웹훅) 후 호출: Firestore에서 최신 상태를 읽어 Worker DO에 반영
export async function syncKvEntitlement(uid) {
    const { verifyEntitlement } = await import('./entitlement.js')
    const result = await verifyEntitlement(uid)
    if (!result.ok) return deleteKvEntitlement(uid)
    return writeKvPlan(uid, 'pro', new Date(result.expiresMs))
}
