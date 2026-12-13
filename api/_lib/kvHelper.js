// === NeoGen: Cloudflare KV REST API 헬퍼 ===
// 결제 완료/웹훅 후 Worker가 구독 상태를 KV에서 읽을 수 있도록 Pro 플래그를 기록한다.
//
// 필요 Vercel 환경변수:
//   CF_ACCOUNT_ID       — Cloudflare 계정 ID
//   CF_KV_NAMESPACE_ID  — CHAT_RATE_KV 네임스페이스 ID (wrangler.toml의 id와 동일)
//   CF_API_TOKEN        — Workers KV Edit 권한 API 토큰

const BASE = () =>
    `https://api.cloudflare.com/client/v4/accounts/${process.env.CF_ACCOUNT_ID}/storage/kv/namespaces/${process.env.CF_KV_NAMESPACE_ID}/values`

// KV에 plan:{uid} = 'pro' 기록 (만료 시각까지 TTL 자동 설정)
// expiresAt: Date 객체 — 만료 시각. 과거면 'free'로 기록.
export async function writeKvPlan(uid, plan, expiresAt) {
    const accountId = process.env.CF_ACCOUNT_ID
    const namespaceId = process.env.CF_KV_NAMESPACE_ID
    const apiToken = process.env.CF_API_TOKEN
    if (!accountId || !namespaceId || !apiToken) return // 환경변수 미설정 시 조용히 건너뜀

    const key = `plan:${uid}`
    const remaining = Math.floor((expiresAt.getTime() - Date.now()) / 1000);
    // Cloudflare minimum TTL is 60 seconds. Do not extend a nearly expired Pro grant.
    if (plan === 'pro' && (!Number.isFinite(remaining) || remaining < 60)) {
        return invalidateKvPlan(uid);
    }
    const ttlSec = plan === 'pro' ? Math.min(300, remaining) : 60;

    const url = `${BASE()}/${encodeURIComponent(key)}?expiration_ttl=${ttlSec}`
    const response = await fetch(url, {
        method: 'PUT',
        headers: {
            Authorization: `Bearer ${apiToken}`,
            'Content-Type': 'text/plain',
        },
        body: plan,
    });
    if (!response.ok) throw new Error('KV write failed: ' + response.status);
}

// KV plan:{uid} = 'free' (만료/취소 시)
export async function clearKvPlan(uid) {
    await writeKvPlan(uid, 'free', new Date(Date.now() + 60 * 1000))
}

export async function invalidateKvPlan(uid) {
    if (!process.env.CF_ACCOUNT_ID || !process.env.CF_KV_NAMESPACE_ID || !process.env.CF_API_TOKEN) return;
    const response = await fetch(`${BASE()}/${encodeURIComponent('plan:'+uid)}`, {
        method:'DELETE', headers:{Authorization:`Bearer ${process.env.CF_API_TOKEN}`}
    });
    if (!response.ok && response.status !== 404) throw new Error('KV invalidation failed: '+response.status);
}

// Call after a committed entitlement transaction; Firestore remains authoritative.
export async function syncKvEntitlement(uid) {
    const {verifyEntitlement} = await import('./entitlement.js');
    const result = await verifyEntitlement(uid);
    if (!result.ok) return clearKvPlan(uid);
    return writeKvPlan(uid,'pro',new Date(result.expiresMs));
}
