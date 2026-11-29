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
        // 이메일/비밀번호 가입자는 이메일 인증을 마쳐야 결제·주문 가능 (봇 가입 차단)
        if (decoded.firebase?.sign_in_provider === 'password' && decoded.email_verified !== true) return null;
        return decoded;
    } catch {
        return null;
    }
}

// 관리자 확인: Vercel 환경변수 ADMIN_EMAILS (쉼표 구분). 설정이 없으면 아무도 관리자가 아니다.
export async function requireAdmin(req) {
    const user = await requireUser(req);
    if (!user || !user.email || user.email_verified !== true) return null;
    const admins = (process.env.ADMIN_EMAILS || '')
        .split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
    return admins.includes(user.email.toLowerCase()) ? user : null;
}

// 결제 확인된 주문을 사용자 이용권에 반영한다 (트랜잭션 안에서 호출).
// 남은 이용 기간이 있으면 그 뒤에 이어 붙인다.
export async function applyPaidOrder(tx, { uid, plan, orderRef, provider, extra = {} }) {
    const userRef = db.collection('users').doc(uid);
    const u = await tx.get(userRef);
    const now = Date.now();
    const cur = u.exists ? u.data().plan_expires_at?.toDate?.()?.getTime() : 0;
    const base = cur && cur > now ? cur : now;
    const expires = new Date(base + PLANS[plan].days * 24 * 60 * 60 * 1000);
    tx.set(userRef, {
        plan: 'pro',
        status: 'active',
        payment_provider: provider,
        plan_expires_at: admin.firestore.Timestamp.fromDate(expires),
        last_order_id: orderRef.id,
    }, { merge: true });
    tx.update(orderRef, {
        status: 'done',
        paidAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        ...extra,
    });
    return expires;
}
