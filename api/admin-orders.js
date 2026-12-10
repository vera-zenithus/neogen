// === NeoGen: 관리자 입금 확인 ===
// GET  : 입금 대기 주문 목록 (최근순)
// POST : { orderId, action: 'confirm' | 'cancel' }
// 관리자(ADMIN_EMAILS에 등록된, 이메일 인증된 계정)만 호출 가능.
import { db, admin, applyCors, requireAdmin, applyPaidOrder } from './_lib/firebaseAdmin.js';
import { writeKvPlan } from './_lib/kvHelper.js';
import { recalcPlanFromOrders } from './_lib/entitlement.js';

export default async function handler(req, res) {
    applyCors(req, res);
    if (req.method === 'OPTIONS') return res.status(204).end();

    const adminUser = await requireAdmin(req);
    if (!adminUser) return res.status(403).json({ error: '관리자만 접근할 수 있습니다.' });

    if (req.method === 'GET') {
        const snap = await db.collection('orders')
            .where('status', '==', 'awaiting_deposit')
            .limit(200)
            .get();
        const orders = snap.docs.map((d) => {
            const o = d.data();
            return {
                orderId: d.id, depositCode: o.depositCode, email: o.email,
                plan: o.plan, amount: o.amount,
                createdAt: o.createdAt?.toDate?.()?.toISOString() || null,
            };
        }).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
        return res.status(200).json({ orders });
    }

    if (req.method !== 'POST') return res.status(405).end();

    const { orderId, action } = req.body || {};
    if (!orderId || !['confirm', 'cancel'].includes(action)) {
        return res.status(400).json({ error: '요청이 올바르지 않습니다.' });
    }
    const orderRef = db.collection('orders').doc(orderId);

    try {
        const result = await db.runTransaction(async (tx) => {
            const snap = await tx.get(orderRef);
            if (!snap.exists) throw new Error('NOT_FOUND');
            const o = snap.data();
            if (o.provider !== 'bank') throw new Error('NOT_BANK');
            if (o.status !== 'awaiting_deposit') throw new Error('NOT_AWAITING');

            if (action === 'cancel') {
                tx.update(orderRef, {
                    status: 'cancelled',
                    cancelledBy: adminUser.email,
                    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                });
                return { status: 'cancelled' };
            }
            const expires = await applyPaidOrder(tx, {
                uid: o.uid, plan: o.plan, orderRef, provider: 'bank_manual',
                extra: { confirmedBy: adminUser.email },
            });
            return { status: 'done', uid: o.uid, expiresAt: expires.toISOString() };
        });
        // KV Pro 플래그 갱신 (실패해도 Firestore는 이미 반영됨)
        if (result.status === 'done') {
            await writeKvPlan(result.uid, 'pro', new Date(result.expiresAt)).catch(() => {});
            await recalcPlanFromOrders(result.uid).catch(() => {});
        }
        return res.status(200).json({ ok: true, ...result });
    } catch (e) {
        const map = {
            NOT_FOUND: [404, '주문을 찾을 수 없습니다.'],
            NOT_BANK: [400, '계좌이체 주문이 아닙니다.'],
            NOT_AWAITING: [409, '이미 처리된 주문입니다.'],
        };
        const [code, msg] = map[e.message] || [500, '처리 중 오류가 발생했습니다.'];
        return res.status(code).json({ error: msg });
    }
}
