// GET /api/test-worker-latency
// Vercel 서버리스 환경에서 Worker /internal/ping을 호출하여
// 실제 Vercel→Worker 왕복 레이턴시를 측정한다.
//
// E2E 전용 — INTERNAL_SECRET 헤더 인증 필수.
// 운영 환경에서는 WORKER_INTERNAL_URL/INTERNAL_SECRET 미등록으로 503 반환.

export default async function handler(req, res) {
    if (req.method !== 'GET') {
        return res.status(405).json({ error: 'method_not_allowed' })
    }

    // P0-3: E2E 전용 테스트 API 환경 격리
    // production 환경 차단 (VERCEL_ENV: 'production' | 'preview' | 'development')
    if (process.env.VERCEL_ENV === 'production') {
        return res.status(403).json({ error: 'forbidden_in_production' })
    }

    const secret = req.headers['x-internal-secret'] || ''
    const expectedSecret = process.env.INTERNAL_SECRET || ''
    // 미설정 또는 불일치 → 401 (secret 값 미노출)
    if (!expectedSecret || secret !== expectedSecret) {
        return res.status(401).json({ error: 'unauthorized' })
    }

    const workerUrl = process.env.WORKER_INTERNAL_URL
    if (!workerUrl) {
        return res.status(503).json({ error: 'worker_url_not_configured' })
    }

    const start = Date.now()
    try {
        const response = await fetch(`${workerUrl}/internal/ping`, {
            method: 'GET',
            headers: { 'X-Internal-Secret': secret },
            signal: AbortSignal.timeout(10_000),
        })
        const latency_ms = Date.now() - start

        if (!response.ok) {
            return res.status(502).json({
                error: 'worker_error',
                worker_status: response.status,
                latency_ms,
            })
        }

        const data = await response.json()
        // P0-3: 테스트 Firebase 프로젝트 강제 검증 — 운영 Worker 연결 차단
        if (data.projectId && data.projectId !== 'neogen-bb343-test') {
            return res.status(403).json({ error: 'forbidden_non_test_firebase', projectId: data.projectId })
        }
        return res.status(200).json({ ok: true, latency_ms, worker_ts: data.ts, projectId: data.projectId || '' })
    } catch (e) {
        const latency_ms = Date.now() - start
        return res.status(504).json({
            error: 'worker_timeout',
            latency_ms,
            message: e.message.slice(0, 100),
        })
    }
}
