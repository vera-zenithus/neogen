// === STAGING ONLY — 임시 테스트 헬퍼 ===
import { adminAuth, db, admin } from './_lib/firebaseAdmin.js';
const ALLOWED = /^neo-stagingtest-\d+@neogenworld\.com$/;
export default async function handler(req, res) {
    if (process.env.VERCEL_ENV === 'production') return res.status(404).end();
    if (req.method !== 'POST') return res.status(405).end();
    const secret = process.env.INTERNAL_SECRET || '';
    if (!secret || req.headers['x-internal-secret'] !== secret) return res.status(401).json({ error: 'forbidden' });
    const { email, action } = req.body || {};

    // test-toss-connection: email 없이 호출 가능 (Toss API 연결 테스트)
    if (action === 'test-toss-connection') {
        const tossKey = process.env.TOSS_SECRET_KEY || '';
        if (!tossKey) return res.status(503).json({ error: 'TOSS_SECRET_KEY_NOT_SET' });
        const basic = Buffer.from(`${tossKey}:`).toString('base64');
        try {
            const r = await fetch('https://api.tosspayments.com/v1/payments?limit=1', {
                headers: { Authorization: `Basic ${basic}` },
            });
            const text = await r.text();
            let body;
            try { body = JSON.parse(text); } catch { body = text; }
            return res.status(200).json({ ok: r.ok, status: r.status, body });
        } catch (err) {
            return res.status(502).json({ error: err.message });
        }
    }

    if (!email || !ALLOWED.test(email)) return res.status(400).json({ error: 'invalid_email' });
    try {
        const userRecord = await adminAuth.getUserByEmail(email);
        const uid = userRecord.uid;
        if (action === 'set-pro') {
            const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
            await db.collection('users').doc(uid).set({
                plan: 'pro',
                plan_expires_at: admin.firestore.Timestamp.fromDate(expires),
                web_entitlement: { status: 'active', plan: 'pro', expires_at: admin.firestore.Timestamp.fromDate(expires), payment_provider: 'test', updated_at: admin.firestore.FieldValue.serverTimestamp() },
            }, { merge: true });
            return res.status(200).json({ ok: true, uid, action: 'set-pro', expires: expires.toISOString() });
        }
        if (action === 'custom-token') {
            const customToken = await adminAuth.createCustomToken(uid);
            return res.status(200).json({ ok: true, uid, customToken });
        }
        await adminAuth.updateUser(uid, { emailVerified: true });
        return res.status(200).json({ ok: true, uid, emailVerified: true, project: process.env.FIREBASE_PROJECT_ID || 'unknown' });
    } catch (err) {
        return res.status(500).json({ error: err.message });
    }
}
