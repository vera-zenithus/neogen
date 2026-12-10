// === NeoGen: 클라이언트 공개 설정 조회 ===
// public/ 디렉터리는 Vite 빌드 변환 없이 그대로 배포되므로 import.meta.env 사용 불가.
// payment.js 등 정적 JS가 이 엔드포인트를 통해 공개 설정을 받아간다.
//
// 반환 값은 모두 공개 가능한 값만 포함 — 시크릿 키 절대 포함 금지.
// 환경변수: TOSS_CLIENT_KEY (live_ck_... — 공개 가능)

import { applyCors } from './_lib/firebaseAdmin.js';

export default function handler(req, res) {
    applyCors(req, res);
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method !== 'GET') return res.status(405).end();

    const tossClientKey = process.env.TOSS_CLIENT_KEY || '';

    res.setHeader('Cache-Control', 'public, max-age=300'); // 5분 캐시
    return res.status(200).json({
        toss_client_key: tossClientKey,
        toss_ready: tossClientKey.length > 0 && !tossClientKey.includes('REPLACE_ME'),
    });
}
