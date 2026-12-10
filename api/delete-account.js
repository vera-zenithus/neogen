// === NeoGen: 회원탈퇴 처리 ===
// 전자상거래법 시행령 제6조 거래기록 보존:
//   - 계약/청약철회: 5년
//   - 대금결제/재화공급: 5년
//   - 소비자불만/분쟁처리: 3년
//
// 삭제 대상(개인식별정보): email, displayName, photoURL, Firebase Auth 계정
// 보존 대상(익명화 후 유지): orders 컬렉션 전체, users/{uid} 결제·구독 필드
// 즉시 삭제 대상: userData(분개장), users 개인정보 필드

import { db, admin, applyCors, requireUser } from './_lib/firebaseAdmin.js';

const RETAIN_YEARS = 5;

export default async function handler(req, res) {
    applyCors(req, res);
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method !== 'POST') return res.status(405).end();

    const user = await requireUser(req);
    if (!user) return res.status(401).json({ error: '로그인이 필요합니다.' });

    const uid = user.uid;
    const userRef = db.collection('users').doc(uid);
    const dataRef = db.collection('userData').doc(uid);

    try {
        // 1) 결제 기록 존재 여부 확인
        const ordersSnap = await db.collection('orders')
            .where('uid', '==', uid)
            .where('status', '==', 'done')
            .limit(1)
            .get();
        const hasOrders = !ordersSnap.empty;

        await db.runTransaction(async (tx) => {
            // 2) 사용자 데이터(분개장) 삭제
            tx.delete(dataRef);

            if (hasOrders) {
                // 3) 결제 기록 있음 → users 문서 개인정보 익명화 후 보존
                const retainUntil = new Date();
                retainUntil.setFullYear(retainUntil.getFullYear() + RETAIN_YEARS);
                tx.set(userRef, {
                    // 개인식별정보 제거
                    email: admin.firestore.FieldValue.delete(),
                    displayName: admin.firestore.FieldValue.delete(),
                    photoURL: admin.firestore.FieldValue.delete(),
                    // 탈퇴 처리 기록
                    deleted: true,
                    deletedAt: admin.firestore.FieldValue.serverTimestamp(),
                    retainUntil: admin.firestore.Timestamp.fromDate(retainUntil),
                    // plan/결제 필드는 보존 (서비스 오남용 방지, 세법 준수)
                }, { merge: true });
            } else {
                // 4) 결제 기록 없음 → users 문서 완전 삭제
                tx.delete(userRef);
            }
        });

        // 5) Firebase Auth 계정 삭제 (서버에서 직접)
        try {
            await admin.auth().deleteUser(uid);
        } catch (e) {
            // Auth 삭제 실패해도 Firestore 처리는 완료됨 — 로그만
            console.error('[delete-account] Firebase Auth 삭제 실패:', e?.message);
        }

        return res.status(200).json({ ok: true, retained: hasOrders });
    } catch (e) {
        console.error('[delete-account]', e);
        return res.status(500).json({ error: '탈퇴 처리 중 오류가 발생했습니다.' });
    }
}
