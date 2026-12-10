// === NeoGen: Paddle 환경 검증 — 공유 모듈 ===
// PADDLE_ENVIRONMENT 가 명시적으로 'sandbox' 또는 'production' 이어야 함.
// 미설정·잘못된 값은 결제 차단 (silent fallback 없음).
// Preview(Vercel) 배포에서는 'production' 환경 차단.

/**
 * Paddle 연결 설정 반환.
 * 성공: { env, apiKey, base, portalBase }
 * 실패: { error: string }
 */
export function resolvePaddleConfig() {
    const env       = process.env.PADDLE_ENVIRONMENT || '';
    const vercelEnv = process.env.VERCEL_ENV || '';

    // 명시적 값만 허용
    if (env !== 'sandbox' && env !== 'production') {
        return { error: `PADDLE_ENVIRONMENT 미설정 또는 허용되지 않은 값: "${env}"` };
    }

    // Preview 배포에서 production 환경 차단
    if (vercelEnv === 'preview' && env === 'production') {
        return { error: 'Preview 배포에서 production 환경은 허용되지 않습니다.' };
    }

    // Sandbox: PADDLE_API_KEY_2 전용 — Live 키(PADDLE_API_KEY) 로 폴백 없음
    const apiKey = env === 'sandbox'
        ? (process.env.PADDLE_API_KEY_2 || '')
        : (process.env.PADDLE_API_KEY  || '');

    if (!apiKey) {
        const name = env === 'sandbox' ? 'PADDLE_API_KEY_2' : 'PADDLE_API_KEY';
        return { error: `${name} 환경변수가 설정되지 않았습니다.` };
    }

    return {
        env,
        apiKey,
        base:       env === 'sandbox' ? 'https://sandbox-api.paddle.com' : 'https://api.paddle.com',
        portalBase: env === 'sandbox' ? 'https://sandbox-customer.paddle.com' : 'https://customer.paddle.com',
    };
}
