// === NeoGen: Worker → Vercel Entitlement 역방향 조회 ===
// Worker에서 KV miss 발생 시 Firestore 원본 조회를 위해 호출.
// 인터넷에 직접 노출하지 않는다 — X-Internal-Secret 헤더로 Worker만 호출 가능.
// Firebase ID Token도 함께 검증하여 uid 위조 방지.

import { requireUser } from './_lib/firebaseAdmin.js';
import { verifyEntitlement } from './_lib/entitlement.js';

export default async function handler(req, res) {
    if (req.method !== 'POST') return res.status(405).end();

    // Worker 내부 시크릿 검증
    const internalSecret = process.env.INTERNAL_SECRET || '';
    const got = req.headers['x-internal-secret'] || '';
    if (!internalSecret || got !== internalSecret) {
        return res.status(401).json({ error: 'forbidden' });
    }

    // Firebase ID Token 검증 (uid 위조 방지)
    const user = await requireUser(req);
    if (!user) return res.status(401).json({ error: 'unauthorized' });

    // body의 uid와 token uid 일치 확인
    const { uid } = req.body || {};
    if (uid && uid !== user.uid) {
        return res.status(403).json({ error: 'uid_mismatch' });
    }

    const result = await verifyEntitlement(user.uid);
    if (!result.ok) {
        return res.status(200).json({ ok: false, plan: 'free', reason: result.reason });
    }

    // pro인 경우 만료일도 반환 (Worker KV 캐시 갱신용)
    const { db } = await import('./_lib/firebaseAdmin.js');
    const snap = await db.collection('users').doc(user.uid).get();
    const data = snap.exists ? snap.data() : {};
    const expires_at = data.plan_expires_at?.toDate?.()?.toISOString?.() ?? null;

    return res.status(200).json({ ok: true, plan: 'pro', expires_at });
}
