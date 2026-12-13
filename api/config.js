// === NeoGen: 클라이언트 공개 설정 조회 ===
// public/ 디렉터리는 Vite 빌드 변환 없이 그대로 배포되므로 import.meta.env 사용 불가.
// payment.js 등 정적 JS가 이 엔드포인트를 통해 공개 설정을 받아간다.
//
// 반환 값은 모두 공개 가능한 값만 포함 — API Key / Webhook Secret 절대 포함 금지.
// 환경변수:
//   PADDLE_CLIENT_TOKEN  — cli_live_... / cli_sandbox_... (공개 가능)
//   PADDLE_ENVIRONMENT   — 'sandbox' | 'production'
//   PADDLE_PRICE_PRO_MONTHLY / PADDLE_PRICE_PRO_YEARLY — Price ID (공개 가능)
//   TOSS_CLIENT_KEY      — test_ck_... / live_ck_... (공개 가능, Toss 보존용)

import { applyCors } from './_lib/firebaseAdmin.js';
import { isSalesEnabled } from './_lib/salesControl.js';

export default async function handler(req, res) {
    applyCors(req, res);
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method !== 'GET') return res.status(405).end();

    const paddleToken     = process.env.PADDLE_CLIENT_TOKEN || '';
    const paddleEnv       = process.env.PADDLE_ENVIRONMENT  || '';
    const paddleMonthlyId = process.env.PADDLE_PRICE_PRO_MONTHLY || '';
    const paddleYearlyId  = process.env.PADDLE_PRICE_PRO_YEARLY  || '';
    const tossClientKey   = process.env.TOSS_CLIENT_KEY || '';

    // 서버 측 판매 활성화 스위치 — 기본값 false(fail-closed).
    // 명시적으로 SALES_ENABLED=true 를 설정해야만 판매 활성화.
    // 런타임 즉시 중단은 Firestore config/sales.enabled=false 사용 (salesControl.js).
    const salesEnabled = await isSalesEnabled();

    // 발신 국가 코드 (Vercel 헤더) — Paddle PricePreview용
    const countryCode = req.headers['x-vercel-ip-country'] || '';

    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({
        // 판매 활성화 여부 (서버 제어 — 클라이언트 SALES_OPEN과 AND 조건)
        sales_enabled: salesEnabled,
        // Paddle (주 결제 수단)
        paddle_client_token:  paddleToken,
        paddle_environment:   paddleEnv,
        paddle_price_monthly: paddleMonthlyId,
        paddle_price_yearly:  paddleYearlyId,
        paddle_ready: salesEnabled && paddleToken.length > 0 && ['sandbox','production'].includes(paddleEnv)
                      && paddleMonthlyId.length > 0 && paddleYearlyId.length > 0,
        // 국가 코드 (Paddle PricePreview용 — 없으면 빈 문자열)
        country_code: countryCode,
        // Toss (보존 — 비활성화 가능 상태)
        toss_client_key: tossClientKey,
        toss_ready: salesEnabled && tossClientKey.length > 0 && !tossClientKey.includes('REPLACE_ME'),
    });
}
