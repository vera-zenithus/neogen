// === NeoGen: Firebase Admin (서버 전용) ===
// 환경변수 FIREBASE_SERVICE_ACCOUNT 에 서비스 계정 JSON 전체를 넣는다 (Vercel 환경변수).
import admin from 'firebase-admin';

if (!admin.apps.length) {
    admin.initializeApp({
        credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)),
    });
}

export const db = admin.firestore();
export const adminAuth = admin.auth();
export { admin };

// 요금표는 서버에만 둔다. 클라이언트가 보낸 금액은 절대 믿지 않는다.
export const PLANS = {
    pro_monthly: { amount: 20000,  days: 31,  orderName: 'NeoGen Pro 1개월 이용권' },
    pro_yearly:  { amount: 140000, days: 365, orderName: 'NeoGen Pro 1년 이용권' },
};

const ALLOWED_ORIGINS = [
    'https://neogenworld.com',
    'https://www.neogenworld.com',
    'http://localhost:5173',
    'http://localhost:3000',
];

export function applyCors(req, res) {
    if (ALLOWED_ORIGINS.includes(req.headers.origin)) {
        res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
}

// Authorization: Bearer <Firebase ID 토큰> 을 검증해 uid 를 돌려준다.
export async function requireUser(req) {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token) return null;
    try {
        const decoded = await adminAuth.verifyIdToken(token);
        return decoded;
    } catch {
        return null;
    }
}
