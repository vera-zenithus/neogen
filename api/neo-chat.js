// Same-origin relay. Never forwards requests to an arbitrary URL.
export default async function handler(req,res) {
    res.setHeader('Cache-Control','no-store');
    if (req.method !== 'POST') return res.status(405).json({error:'method_not_allowed'});
    const token = req.headers.authorization;
    if (typeof token !== 'string' || !/^Bearer [A-Za-z0-9._-]+$/.test(token) || token.length>8192) return res.status(401).json({error:'Unauthorized'});
    const project = process.env.FIREBASE_PROJECT_ID;
    const staging = process.env.VERCEL_ENV === 'preview' && project === 'neogen-bb343-test';
    // Production relay stays disabled until the hardened production Worker is approved.
    if (!staging) return res.status(503).json({error:'service_unavailable'});
    const messages = req.body?.messages;
    if (!Array.isArray(messages) || messages.length !== 1 || messages[0]?.role !== 'user' || typeof messages[0]?.content !== 'string' || !messages[0].content.trim() || messages[0].content.length>2000) return res.status(400).json({error:'invalid_request'});
    try {
        const response = await fetch('https://neogen-api-staging.zenithuslabs.workers.dev/v1/chat',{
            method:'POST',
            headers:{'Content-Type':'application/json','Authorization':token},
            body:JSON.stringify({messages,system:req.body.system==='You are Neo, an accounting assistant. Answer in English.'?'You are Neo, an accounting assistant. Answer in English.':'You are Neo, an accounting assistant. Answer in Korean.',max_tokens:1024}),
            signal:AbortSignal.timeout(40000)
        });
        const data=await response.json();
        if (!response.ok) return res.status(response.status).json({error:response.status===429?'daily_limit_reached':response.status===401?'Unauthorized':'service_unavailable'});
        return res.status(200).json({content:data.content});
    } catch {return res.status(503).json({error:'service_unavailable'});}
}
