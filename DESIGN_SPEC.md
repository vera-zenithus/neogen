# NeoGen UI v2 — 디자인 명세 대기 중

## 브랜치
- 기준: `main` @ `31273bf` (v1.0.0-rc1)
- 브랜치: `design/ui-v2`

## 변경 금지 범위 (로직 불변)
- `api/` — 결제·인증·구독·AI 처리 API 전체
- `api/_lib/` — Firebase Admin, 권한, Paddle 환경 라이브러리
- `src/` 내 비즈니스 로직 (AI 처리, 구독 상태, 인증 흐름)
- `public/app/modules/payment.js` — 결제 모듈
- `firestore.rules` — 보안 규칙
- `vercel.json` — 라우팅

## 변경 허용 범위 (UI/스타일만)
- `src/components/*.tsx` — UI 컴포넌트 (스타일, 레이아웃)
- `src/*.css`, `tailwind.config.*`
- `public/app/*.html` — 앱 셸 HTML
- `public/app/styles/` — 앱 스타일시트
- 정적 에셋 (이미지, 아이콘, 폰트)

## 착수 조건
- Vera의 별도 디자인 명세 승인 후 착수
- 이 파일을 제거하고 작업 시작
