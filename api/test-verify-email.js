// === STAGING ONLY — 임시 테스트 헬퍼 ===
// 목적: 테스트 계정 이메일 인증 처리 (Vercel Preview 환경에서만 작동)
// 보안: INTERNAL_SECRET + 운영 환경 차단 + 허용 이메일 패턴 제한
// 제거 예정: 검증 완료 후 즉시 삭제

import { adminAuth, db, admin } from './_lib/firebaseAdmin.js';

const ALLOWED_EMAIL_PATTERN = /^neo-stagingtest-\d+@neogenworld\.com$/;

export default async function handler(req, res) {
    // 운영 환경 차단 (최우선)
    if (process.env.VERCEL_ENV === 'production') {
        return res.status(404).end();
    }

    if (req.method !== 'POST') return res.status(405).end();

    // INTERNAL_SECRET 검증
    const secret = process.env.INTERNAL_SECRET || '';
    if (!secret || req.headers['x-internal-secret'] !== secret) {
        return res.status(401).json({ error: 'forbidden' });
    }

    const { email, action } = req.body || {};
    if (!email || !ALLOWED_EMAIL_PATTERN.test(email)) {
        return res.status(400).json({ error: 'invalid_email' });
    }

    try {
        const userRecord = await adminAuth.getUserByEmail(email);
        const uid = userRecord.uid;

        if (action === 'set-pro') {
            // Pro entitlement 직접 설정 (결제 E2E 검증용 — 테스트 전용)
            const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30일
            const userRef = db.collection('users').doc(uid);
            await userRef.set({
                plan: 'pro',
                plan_expires_at: admin.firestore.Timestamp.fromDate(expires),
                web_entitlement: {
                    status: 'active',
                    plan: 'pro',
                    expires_at: admin.firestore.Timestamp.fromDate(expires),
                    payment_provider: 'test',
                    updated_at: admin.firestore.FieldValue.serverTimestamp(),
                },
            }, { merge: true });
            return res.status(200).json({ ok: true, uid, action: 'set-pro', expires: expires.toISOString() });
        }

        // 기본 action: verify email
        await adminAuth.updateUser(uid, { emailVerified: true });
        return res.status(200).json({
            ok: true,
            uid,
            emailVerified: true,
            project: process.env.FIREBASE_PROJECT_ID || 'unknown',
        });
    } catch (err) {
        return res.status(500).json({ error: err.message });
    }
}
