// === NeoGen: Firebase 클라이언트 Config 동적 제공 ===
// vercel.json 리라이트: /app/modules/firebase-config.js → /api/firebase-config
//
// public/ 정적 파일은 Vite 빌드 미적용 → import.meta.env 사용 불가.
// 이 엔드포인트가 환경변수 기반으로 올바른 Firebase 프로젝트 config를 JS로 반환한다.
//
// Production (기본값): neogen-bb343
// Preview / Staging:   FIREBASE_PROJECT_ID=neogen-bb343-test 등 환경변수 주입
//
// 반환 값: application/javascript — firebase.initializeApp() 호출까지 포함.
// 반환 값은 모두 공개 가능한 값 (Firebase 공개 SDK 설정은 클라이언트 노출이 의도된 설계).

export default function handler(req, res) {
    if (req.method !== 'GET') return res.status(405).end();

    // Preview 환경에서 Firebase 설정 누락 시 운영 프로젝트로 폴백하지 않고 오류 반환.
    // VERCEL_ENV: 'production' | 'preview' | 'development' (Vercel 자동 주입).
    const isPreview = process.env.VERCEL_ENV === 'preview';
    if (isPreview && !process.env.FIREBASE_PROJECT_ID) {
        console.error('[firebase-config] Preview env missing FIREBASE_PROJECT_ID — refusing production fallback');
        return res.status(500).json({ error: 'firebase_config_missing', env: 'preview' });
    }

    const cfg = {
        apiKey:            process.env.FIREBASE_API_KEY            || 'AIzaSyATrH_tiqBLr0jp52ZSUqDpLh-iJHwUjHQ',
        authDomain:        process.env.FIREBASE_AUTH_DOMAIN        || 'neogen-bb343.firebaseapp.com',
        projectId:         process.env.FIREBASE_PROJECT_ID        || 'neogen-bb343',
        storageBucket:     process.env.FIREBASE_STORAGE_BUCKET    || 'neogen-bb343.firebasestorage.app',
        messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || '1022712186971',
        appId:             process.env.FIREBASE_APP_ID            || '1:1022712186971:web:3aa9982d9591180300177e',
    };

    // 5분 캐시 (CDN/브라우저). 환경별로 config가 다르므로 Vary: Cookie 추가.
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('Vary', 'Cookie');

    return res.status(200).send(`
// NeoGen Firebase Config — ${cfg.projectId}
const firebaseConfig = ${JSON.stringify(cfg, null, 2)};

firebase.initializeApp(firebaseConfig);

const db   = firebase.firestore();
const auth = firebase.auth();

const googleProvider = new firebase.auth.GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
`.trimStart());
}
