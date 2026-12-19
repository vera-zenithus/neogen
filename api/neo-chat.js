// Same-origin relay. Never forwards requests to an arbitrary URL.
// Production 활성화: 2026-12-19 (대표자 승인, Phase 2 P0-3 검증 경로 개통)
export default async function handler(req,res) {
    res.setHeader('Cache-Control','no-store');
    if (req.method !== 'POST') return res.status(405).json({error:'method_not_allowed'});
    const token = req.headers.authorization;
    if (typeof token !== 'string' || !/^Bearer [A-Za-z0-9._-]+$/.test(token) || token.length>8192) return res.status(401).json({error:'Unauthorized'});
    const workerUrl = process.env.WORKER_INTERNAL_URL;
    if (!workerUrl) return res.status(503).json({error:'service_unavailable'});
    const messages = req.body?.messages;
    if (!Array.isArray(messages) || messages.length !== 1 || messages[0]?.role !== 'user' || typeof messages[0]?.content !== 'string' || !messages[0].content.trim() || messages[0].content.length>2000) return res.status(400).json({error:'invalid_request'});
    try {
        const response = await fetch(`${workerUrl}/v1/chat`,{
            method:'POST',
            headers:{'Content-Type':'application/json','Authorization':token},
            body:JSON.stringify({messages,system:req.body.system==='You are Neo, an accounting assistant. Answer in English.'?'You are Neo, an accounting assistant. Answer in English.':'You are Neo, an accounting assistant. Answer in Korean.',max_tokens:1024}),
            signal:AbortSignal.timeout(40000)
        });
        const data=await response.json();
        if (!response.ok) return res.status(response.status).json({error:response.status===429?'daily_limit_reached':response.status===401?'Unauthorized':'service_unavailable'});
        // X-Entitlement-Source 헤더 전달 (P0-3 검증용: 클라이언트 DevTools에서 확인 가능)
        const entSource = response.headers.get('X-Entitlement-Source');
        if (entSource) res.setHeader('X-Entitlement-Source', entSource);
        return res.status(200).json({content:data.content});
    } catch {return res.status(503).json({error:'service_unavailable'});}
}
