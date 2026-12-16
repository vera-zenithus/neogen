// === STAGING ONLY: 테스트 환경 초기화 ===
// Preview(staging) 배포에서만 작동. Production에서 호출 시 403.
// 용도: config/sales 활성화, 테스트 계정 A/B 생성, PADDLE_TEST_UIDS 반환.
// 사용 후 staging 브랜치에서 제거할 것.
import { db, adminAuth, applyCors } from './_lib/firebaseAdmin.js';

const TEST_EMAIL_A = 'test-allow@neogen-staging.test';
const TEST_EMAIL_B = 'test-block@neogen-staging.test';
const TEST_PASSWORD = 'NeoStag2026!!';

export default async function handler(req, res) {
    applyCors(req, res);
    if (req.method === 'OPTIONS') return res.status(204).end();

    // staging(Preview)에서만 작동
    if (process.env.VERCEL_ENV !== 'preview') {
        return res.status(403).json({ error: 'staging_only' });
    }

    try {
        // 1. config/sales {enabled:true} 설정
        await db.collection('config').doc('sales').set({ enabled: true }, { merge: true });

        // 2. 계정 A 생성 (또는 기존 계정 조회)
        let uidA, uidB;
        try {
            const userA = await adminAuth.getUserByEmail(TEST_EMAIL_A);
            uidA = userA.uid;
        } catch {
            const created = await adminAuth.createUser({
                email: TEST_EMAIL_A,
                password: TEST_PASSWORD,
                displayName: 'Test Allow Account A',
                emailVerified: true,
            });
            uidA = created.uid;
        }

        // 3. 계정 B 생성 (또는 기존 계정 조회)
        try {
            const userB = await adminAuth.getUserByEmail(TEST_EMAIL_B);
            uidB = userB.uid;
        } catch {
            const created = await adminAuth.createUser({
                email: TEST_EMAIL_B,
                password: TEST_PASSWORD,
                displayName: 'Test Block Account B',
                emailVerified: true,
            });
            uidB = created.uid;
        }

        return res.status(200).json({
            ok: true,
            uid_a: uidA,
            uid_b: uidB,
            email_a: TEST_EMAIL_A,
            email_b: TEST_EMAIL_B,
            password: TEST_PASSWORD,
            note: 'Set PADDLE_TEST_UIDS=uid_a only. uid_b is for block test.',
        });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
}
