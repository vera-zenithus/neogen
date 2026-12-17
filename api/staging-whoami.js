// STAGING ONLY: 현재 로그인 UID 반환 (Vercel Preview 전용, 사용 후 제거)
import { applyCors, requireUser } from './_lib/firebaseAdmin.js';
export default async function handler(req, res) {
    applyCors(req, res);
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (process.env.VERCEL_ENV !== 'preview') return res.status(403).json({ error: 'staging_only' });
    const user = await requireUser(req);
    if (!user) return res.status(401).json({ error: 'unauthenticated' });
    return res.status(200).json({ uid: user.uid, email: user.email });
}
