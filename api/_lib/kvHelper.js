// === NeoGen: Cloudflare KV REST API 헬퍼 ===
// 결제 완료/웹훅 후 Worker가 구독 상태를 KV에서 읽을 수 있도록 엔타이틀먼트를 기록한다.
//
// KV 스키마 (Worker checkEntitlement와 반드시 일치):
//   key:   ent:{uid}
//   value: "pro:{expiresMs}"  — Pro 활성 구독만 기록
//   TTL:   120초 (ENT_CACHE_TTL_S) — Worker와 동일
//
// Free 사용자 및 만료된 구독: 키 삭제 (값 "free" 기록 없음)
//
// 필요 Vercel 환경변수:
//   CF_ACCOUNT_ID       — Cloudflare 계정 ID
//   CF_KV_NAMESPACE_ID  — CHAT_RATE_KV 네임스페이스 ID (wrangler.toml의 id와 동일)
//   CF_API_TOKEN        — Workers KV Edit 권한 API 토큰

const ENT_CACHE_TTL_S = 120  // Worker checkEntitlement ENT_CACHE_TTL_S와 동일

function kvBaseUrl() {
    const { CF_ACCOUNT_ID, CF_KV_NAMESPACE_ID } = process.env
    return `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/storage/kv/namespaces/${CF_KV_NAMESPACE_ID}/values`
}

function kvEnvOk() {
    return !!(process.env.CF_ACCOUNT_ID && process.env.CF_KV_NAMESPACE_ID && process.env.CF_API_TOKEN)
}

// KV에 ent:{uid} = "pro:{expiresMs}" 기록 (ENT_CACHE_TTL_S TTL)
// plan: 'pro' — expiresAt: Date 객체 or ms 숫자
// plan !== 'pro' — 키 삭제
export async function writeKvPlan(uid, plan, expiresAt) {
    if (!kvEnvOk()) return
    if (plan !== 'pro') return deleteKvEntitlement(uid)

    const expiresMs = expiresAt instanceof Date ? expiresAt.getTime() : Number(expiresAt)
    const remaining = Math.floor((expiresMs - Date.now()) / 1000)
    // 만료 60초 미만 — 기존 Pro 권한 연장 불필요, 키 삭제
    if (!Number.isFinite(remaining) || remaining < 60) return deleteKvEntitlement(uid)

    const ttl = Math.min(ENT_CACHE_TTL_S, remaining)
    const url = `${kvBaseUrl()}/${encodeURIComponent('ent:' + uid)}?expiration_ttl=${ttl}`
    const response = await fetch(url, {
        method: 'PUT',
        headers: {
            Authorization: `Bearer ${process.env.CF_API_TOKEN}`,
            'Content-Type': 'text/plain',
        },
        body: `pro:${expiresMs}`,
    })
    if (!response.ok) throw new Error('KV write failed: ' + response.status)
}

// ent:{uid} 키 삭제 (만료/취소 — Free 사용자는 KV에 기록하지 않음)
export async function deleteKvEntitlement(uid) {
    if (!kvEnvOk()) return
    const response = await fetch(
        `${kvBaseUrl()}/${encodeURIComponent('ent:' + uid)}`,
        { method: 'DELETE', headers: { Authorization: `Bearer ${process.env.CF_API_TOKEN}` } },
    )
    if (!response.ok && response.status !== 404) throw new Error('KV delete failed: ' + response.status)
}

export async function clearKvPlan(uid) {
    return deleteKvEntitlement(uid)
}

export async function invalidateKvPlan(uid) {
    return deleteKvEntitlement(uid)
}

// 구독 이벤트(결제/웹훅) 후 호출: Firestore에서 최신 상태를 읽어 KV에 반영
export async function syncKvEntitlement(uid) {
    const { verifyEntitlement } = await import('./entitlement.js')
    const result = await verifyEntitlement(uid)
    if (!result.ok) return deleteKvEntitlement(uid)
    return writeKvPlan(uid, 'pro', new Date(result.expiresMs))
}
