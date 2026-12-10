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
// unit: 'month' | 'year' — 달력상 1개월/1년 (31일/365일 고정 금지)
export const PLANS = {
    pro_monthly: { amount: 20000,  unit: 'month', count: 1, orderName: 'NeoGen Pro 1개월 이용권' },
    pro_yearly:  { amount: 140000, unit: 'year',  count: 1, orderName: 'NeoGen Pro 1년 이용권' },
};

// 달력 기준 기간 덧셈
// - 1월31일 + 1개월 = 2월28/29일 (월말 처리 JS 기본 동작)
// - 2월29일(윤년) + 1년 = 2월28일 (다음해가 평년이면 자동)
export function addCalendarPeriod(baseDate, unit, count) {
    const d = new Date(baseDate);
    const day = d.getDate();
    if (unit === 'month') {
        d.setDate(1);
        d.setMonth(d.getMonth() + count);
    } else if (unit === 'year') {
        d.setDate(1);
        d.setFullYear(d.getFullYear() + count);
    }
    // 월말 클램프: 원래 일(day)이 대상 월의 최대 일수를 초과하면 말일로 조정
    // 예: Jan 31 + 1개월 → Feb 28, Feb 29(윤년) + 1년 → Feb 28
    const maxDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, maxDay));
    return d;
}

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

// Pro 구독 서버 검증 — entitlement 분리 구조 기준 (platform 미지정 = 전체)
// platform: 'web' | 'ios' | 'android' | undefined
export async function verifySubscription(uid, platform) {
    const { verifyEntitlement } = await import('./entitlement.js');
    return verifyEntitlement(uid, platform);
}

// Pro 엔드포인트용 통합 미들웨어 (requireUser + verifySubscription)
// 반환값: { user, sub } | null (null이면 이미 res에 에러 응답 완료)
export async function requirePro(req, res, platform) {
    const user = await requireUser(req);
    if (!user) {
        res.status(401).json({ error: 'Unauthorized' });
        return null;
    }
    const sub = await verifySubscription(user.uid, platform);
    if (!sub.ok) {
        res.status(403).json({ error: 'subscription_required', reason: sub.reason });
        return null;
    }
    return { user, sub };
}

// 결제 확인된 주문을 사용자 이용권에 반영한다 (트랜잭션 안에서 호출).
// 웹 구독 잔여기간에 이어 붙인다 (iOS/Android 만료일은 별도).
export async function applyPaidOrder(tx, { uid, plan, orderRef, provider, extra = {} }) {
    const { applyWebEntitlementInTx } = await import('./entitlement.js');
    const userRef = db.collection('users').doc(uid);
    const u = await tx.get(userRef);
    const now = Date.now();

    // 웹 구독 잔여기간만 기준으로 사용 (iOS/Android 만료일 혼용 방지)
    const webEnt = u.exists ? u.data().web_entitlement : null;
    const curWebExp = webEnt?.expires_at?.toDate?.()?.getTime?.() ?? 0;
    const base = curWebExp && curWebExp > now ? new Date(curWebExp) : new Date(now);

    const { unit, count } = PLANS[plan];
    const expires = addCalendarPeriod(base, unit, count);

    applyWebEntitlementInTx(tx, userRef, { plan, expiresDate: expires, orderId: orderRef.id, provider });
    tx.update(orderRef, {
        status: 'done',
        paidAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        source: 'web',
        ...extra,
    });
    return expires;
}
