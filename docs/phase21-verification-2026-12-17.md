# NeoGen Phase 2.1 — 출시 전 미결 항목 종결 보고서

**작성일**: 2026-12-17
**베이스라인**: Phase 2 최종 검증 (동일일 완료)
**Staging 작업만 승인**: Production 배포 및 판매 활성화 별도 승인 보류

---

## 범례

| 기호 | 의미 |
|------|------|
| ✅ PASS | 코드/설정 검증 또는 자동화 테스트 통과 |
| 🔴 IMPL | 이번 작업에서 신규 구현 완료 |
| ⚠️ PASS with NOTE | 통과하나 주의사항 존재 |
| 🔲 NOT TESTED | 환경 접근 필요 — 미수행 (베라 직접 액션 필요) |
| ❌ UNIMPLEMENTED | 실제 미구현 기능 |

**검증 방법 구분**
`[CODE]` 소스코드 정적 분석 · `[BUILD]` TypeScript dry-run · `[REGR]` 자동화 회귀 테스트

---

## 항목 1 — 영수증 분석 API 월간 사용량 제한 🔴 IMPL

### 1.1 적용된 정책 (기존 명시 한도만 사용)

| 플랜 | 한도 | 근거 |
|------|------|------|
| Pro | 50회/월 (Staging: 5회) | `wrangler.toml: SCAN_PRO_MONTHLY = "50"` |
| Free | **한도 없음** | `SCAN_FREE_MONTHLY` 미정의 (기존 상품 정책, 임의 설정 금지) |

> **NOTE**: Free 사용자의 월간 스캔 비용 노출이 존재하지만, 기존 Apple §3.1.1 정책("앱내 무료 기능 보호") 및 대표자 미승인 상태 유지. 운영비 위험은 별도 승인 후 `SCAN_FREE_MONTHLY` 추가로 해결 가능.

### 1.2 구현 내용 `[CODE]` `[BUILD]`

| 컴포넌트 | 변경 내용 | 커밋 |
|----------|-----------|------|
| **DO RateLimiter `/check-scan`** | 월간 카운터 `scan_count_{YYYY-MM}` (UTC), blockConcurrencyWhile 원자적 처리 | `094c407` |
| **`checkScanLimit()`** | checkRateLimit과 동일한 fail-closed 패턴, DO 오류 시 count=-1 반환 | `094c407` |
| **`/v1/analyze-receipt`** | checkEntitlement → Pro 시 checkScanLimit → 한도 초과 429 | `094c407` |

**월간 초기화 방식**: 키 형식 `scan_count_YYYY-MM` (UTC) → 월 경계 자연 초기화, 별도 alarm 불필요.

**동시 요청 보안**: `blockConcurrencyWhile()` — DO 단일 직렬화. 복수 탭/기기 동시 요청 모두 동일 DO 인스턴스 직렬 처리.

**중복 요청 보호**: 멱등적 카운터 (PUT monthKey). 동일 요청 중복 도달 시 각각 카운트 증가 (클라이언트 재시도는 카운트 소진).

**권한 변경 시**: `checkEntitlement()`에서 `proExpiresMs > Date.now()` 실시간 평가. 플랜 다운그레이드 직후 다음 요청부터 Free 경로(한도 없음) 전환.

**fail-closed 체계**:
```
DO 미결합 (source: no_do) → 503
DO 통신 오류 (source: do_error) → 503
checkScanLimit 반환 count=-1 → 503
한도 초과 → 429 { error: 'scan_limit_reached', limit }
AI API는 모든 체크 통과 후에만 호출
```

**빌드 검증**: `npx wrangler deploy --dry-run` → 에러 없음, 93.47 KiB

### 1.3 Web/iOS/Android 적용 범위

| 플랫폼 | 경로 | Worker 한도 적용 여부 |
|--------|------|----------------------|
| Web | 직접 Worker 호출 | ✅ 적용 |
| iOS (Expo) | Worker `/v1/analyze-receipt` 호출 | ✅ 적용 |
| Android (Expo) | Worker `/v1/analyze-receipt` 호출 | ✅ 적용 |

> Worker 단일 진입점이므로 클라이언트 플랫폼 구분 없이 동일 한도 적용됨.

### 1.4 Staging 배포 (베라 승인 필요)

```bash
cd ~/neogenworld/api && npx wrangler deploy --env staging
# → 스테이징에서 SCAN_PRO_MONTHLY=5 적용 → ST-14 토큰 기반 테스트 가능
```

---

## 항목 2 — Staging 인증 기반 ST-01~03 테스트

### 2.1 ST-13 (신규) ✅ PASS `[REGR]`

```
✓ PASS [ST-13] 미인증 /v1/analyze-receipt → 401 반환
```

토큰 없이 운영 Worker 대상 실행 완료 (2026-12-17). 커밋 `3e31ef3`.

### 2.2 ST-14 (신규) 🔲 NOT TESTED

**사유**: Staging Firebase Pro 계정 토큰(`TEST_PRO_ID_TOKEN`) 미설정.
**전제 조건**: Staging 배포(항목 1.4) + Staging Firebase Pro 계정 활성화 필요.

```bash
# Staging 배포 후:
export TEST_PRO_ID_TOKEN="<staging-firebase-pro-id-token>"
export WORKER_URL="https://neogen-api-staging.zenithuslabs.workers.dev"
node tests/security-regression.mjs
# ST-14: 5+3 동시 요청 → 5회 성공, 3회 429 예상
```

### 2.3 ST-01~03 🔲 NOT TESTED

**사유**: Staging Firebase 토큰(`TEST_ID_TOKEN`) 미설정.

**안전한 토큰 생성 방법** (토큰을 코드/채팅에 절대 노출 금지):

```bash
# 1. Firebase Auth REST API로 테스트 계정 로그인
curl -s -X POST \
  "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=<STAGING_FIREBASE_WEB_API_KEY>" \
  -H "Content-Type: application/json" \
  -d '{"email":"test@neogenworld.com","password":"<PASSWORD>","returnSecureToken":true}' \
  | jq -r '.idToken'

# 2. 환경변수에만 저장 (파일 저장 금지)
export TEST_ID_TOKEN="<above-token>"
export STAGING_URL="https://neogen-git-staging-veras-projects-e8334c21.vercel.app"
export WORKER_URL="https://neogen-api-staging.zenithuslabs.workers.dev"
export BYPASS_TOKEN="<vercel-bypass-token>"

# 3. 실행
cd ~/neogenworld/web && node tests/security-regression.mjs
```

| 테스트 | 내용 | 예상 결과 |
|--------|------|-----------|
| ST-01 | Free 한도 초과 원자성 (CHAT_FREE_DAILY=5) | 5+3 → 5 성공, 3 429 |
| ST-02 | DO fail-closed 아키텍처 | 200/429/503 중 하나 |
| ST-03 | Paddle 웹훅 서명 검증 선행 | r1=401, r2=401 |

---

## 항목 3 — Paddle Sandbox 갱신·해지 E2E 코드 검증 `[CODE]`

Sandbox 실제 E2E는 Paddle 대시보드 접근 필요 (베라 직접 수행). 코드 경로 정적 분석으로 검증.

### 3.1 갱신 시 권한 연장 ✅ PASS

| 경로 | 코드 | 판정 |
|------|------|------|
| 자동갱신 `transaction.completed` 수신 | `resolveTransactionContext()` → subscription_id → orders → uid 조회 (line 157) | ✅ |
| uid 확인 후 Pro 연장 | `applyPaidOrder()` → `addCalendarPeriod(base, unit, 1)` | ✅ |
| **중복 거래 차단** | `orderSnap.exists → return` (line 371) → 같은 txn 재처리 불가 | ✅ |
| **기존 잔여기간 보존** | `curWebExp > now → base = curWebExp` → 갱신 시 현재 만료일 기준 연장 | ✅ |
| 갱신 후 DO 동기화 | `syncKvEntitlement(uid)` | ✅ |

### 3.2 해지 시 잔여 이용 기간 보장 ✅ PASS

| 시나리오 | 코드 | 판정 |
|----------|------|------|
| `subscription.canceled` + 잔여 기간 존재 | `hasRemainingTime && isActiveStatus` → `cancel_scheduled` 상태 (line 481) | ✅ |
| `cancel_scheduled` → 만료일까지 Pro 유지 | `checkEntitlement`: `proExpiresMs > Date.now()` → isPro=true | ✅ |
| 잔여 기간 없이 취소 | `expireAppEntitlementInTx()` 즉시 호출 | ✅ |

### 3.3 기간 종료 후 권한 만료 ✅ PASS

| 경로 | 코드 | 판정 |
|------|------|------|
| DO `checkEntitlement` 만료 감지 | `data.isPro && data.proExpiresMs <= Date.now()` → `source: 'do_expired'` | ✅ |
| 만료 후 AI 접근 | `/v1/chat`: `isPro=false` → Free 한도(30회/일) 적용 | ✅ |

### 3.4 중복 이벤트 수신 시 중복 연장 방지 ✅ PASS

| 보호 | 메커니즘 | 판정 |
|------|---------|------|
| 동일 거래 중복 `transaction.completed` | `orderSnap.exists → return` (Firestore tx) | ✅ |
| 웹훅 재전송 | `paddle_notification_log` event_id 선점 (`claimNotification`) | ✅ |
| 역순 이벤트 | `paddle_last_subscription_event_at` 비교, 오래된 이벤트 skip | ✅ |

### 3.5 Sandbox 실제 E2E 🔲 NOT TESTED

**사유**: Paddle Sandbox 계정 접근 및 실제 Sandbox 결제 카드 필요.
**베라 수행 절차**:
1. Paddle Sandbox → 구독 생성 (테스트 카드: 4242 4242 4242 4242)
2. 자동갱신 대기 (Sandbox: 보통 수 분~수 시간)
3. Paddle Dashboard → Subscriptions → Cancel → scheduled cancel 확인
4. 잔여 기간 중 `/v1/chat` 호출 → 200 확인
5. 만료 후 `/v1/chat` 호출 → 429 (한도 없음 시 200, Do expired) 확인

---

## 항목 4 — Firestore 백업 정책 🔲 NOT TESTED

**사유**: Firebase Console 직접 접근 필요.

**베라 확인 절차**:
1. Firebase Console → `neogen-bb343` → Firestore Database
2. 좌측 메뉴 "Scheduled backups" (또는 Backups)
3. 백업 주기 확인: 권장 — 일간 1회, 보존 7일

**백업이 미설정된 경우 활성화 방법**:
```bash
# Firebase CLI
npx firebase-tools firestore:backups:schedules:create \
  --project neogen-bb343 \
  --location nam5 \
  --recurrence DAILY \
  --retention 7d
```

**복구 절차** (필요시):
```bash
npx firebase-tools firestore:backups:restores:create \
  --project neogen-bb343 \
  --source-backup <backup-name> \
  --destination-database '(default)'
```

---

## 항목 5 — 비용 모니터링 및 통제

### 5.1 Cloudflare Workers 비용 `[CODE]` ✅ PASS

| 보호 | 현재 상태 | 판정 |
|------|-----------|------|
| 채팅 AI 호출 차단 (Free 30/일, Pro 50/일) | DO checkRateLimit — 한도 초과 시 Anthropic API 미호출 | ✅ |
| 스캔 AI 호출 차단 (Pro 50/월) | DO checkScanLimit (신규 구현) — 한도 초과 시 미호출 | ✅ |
| DO 오류 시 fail-closed | count=-1 → 503 (AI 미호출) | ✅ |
| Kill Switch | SALES_ENABLED=false → 신규 결제 차단 | ✅ |
| Workers 사용량 모니터링 | Cloudflare Dashboard → Workers & Pages → `neogen-api` → Metrics | 🔲 베라 확인 |

**Cloudflare 비용 알림 설정** (권장):
1. Cloudflare Dashboard → Notifications → Add Notification
2. `Workers Usage` → 임계치 설정 (예: 월 100만 요청 초과 시 이메일 알림)

### 5.2 Anthropic API 비용 🔲 NOT TESTED (베라 직접 확인)

**베라 확인 절차**:
1. console.anthropic.com → Workspaces → Usage
2. 현재 월 사용량 및 비용 확인
3. Usage Limits → Spend Limit 설정 (예: $50/월 초과 시 알림)

**현재 비용 최악 케이스 추산**:
- 채팅: Free 30/일 × (Max 사용자수) × claude-haiku-5-5 단가
- 스캔: Pro 50/월 × (Pro 가입자수) × claude-sonnet-4-6 단가
- 현재 SALES_ENABLED 미활성 → 실제 Pro 가입자 없음 (비용 미발생)

---

## 항목 6 — 최종 검증 보고서: 미수행 vs 미구현 구분

### 구현 완료 (커밋 증빙)

| 구현 내용 | 저장소 | 커밋 |
|-----------|--------|------|
| DO `/check-scan` 월간 스캔 카운터 | `api/` (fix/worker-security) | `094c407` |
| `checkScanLimit()` fail-closed 함수 | `api/` | `094c407` |
| `/v1/analyze-receipt` Pro 50회/월 한도 | `api/` | `094c407` |
| ST-13: 미인증 스캔 차단 테스트 추가 | `web/` (staging) | `3e31ef3` |
| ST-14: Pro 스캔 한도 테스트 추가 | `web/` | `3e31ef3` |

### 테스트 실행 증빙

```
# 2026-12-17 실행 결과
WORKER_URL=https://neogen-api.zenithuslabs.workers.dev
node tests/security-regression.mjs

  ✓ PASS [ST-05] 미인증 /v1/chat → 401 반환 (토큰 없음)
  ✓ PASS [ST-06] 위조 JWT → 401 반환 (서명 검증 실패)
  ✓ PASS [ST-09] CORS 미허용 Origin 차단 (ACAO: https://neogenworld.com)
  ✓ PASS [ST-12] 내부 API INTERNAL_SECRET 없이 → 401 차단
  ✓ PASS [ST-13] 미인증 /v1/analyze-receipt → 401 반환
── 결과: 5 PASS / 0 FAIL / 9 SKIP ──
```

**빌드 dry-run**: `npx wrangler deploy --dry-run` → 에러 없음, 93.47 KiB (2026-12-17)

### 미수행 항목 (NOT TESTED) — 실제 미수행, PASS 처리 금지

| ID | 항목 | 미수행 사유 | 필요 조건 |
|----|------|------------|----------|
| ST-01 | Free 채팅 한도 원자성 | TEST_ID_TOKEN 미설정 | Staging Firebase Free 계정 토큰 |
| ST-02 | DO fail-closed 인증 경로 | TEST_ID_TOKEN 미설정 | 동일 |
| ST-03 | Paddle 웹훅 재전송 차단 | STAGING_URL 미설정 | Staging Vercel URL + bypass 토큰 |
| ST-14 | Pro 스캔 한도 초과 429 | TEST_PRO_ID_TOKEN 미설정 | Staging Firebase Pro 계정 토큰 + staging 배포 |
| Sandbox E2E | Paddle 갱신/해지 실사이클 | Paddle Sandbox 접근 필요 | Paddle Sandbox 대시보드 |
| Firestore 백업 | 백업 정책 활성화 여부 | Firebase Console 접근 필요 | Firebase Console |
| Anthropic 알림 | AI 비용 임계치 설정 | console.anthropic.com 접근 필요 | Anthropic Console |

### 미구현 기능 (UNIMPLEMENTED) — 별도 대표자 승인 필요

| 기능 | 현재 상태 | 비고 |
|------|-----------|------|
| Free 스캔 월간 한도 | 한도 없음 | SCAN_FREE_MONTHLY 미정의, 임의 추가 금지 |
| 스캔 월간 사용량 사용자 UI 표시 | 미구현 | 앱 내 "X회 남음" 표시 |
| Cloudflare 비용 알림 자동화 | 미설정 | 대시보드 수동 확인 가능 |

---

## Staging 배포 준비 상태

스캔 한도 코드가 `api/ fix/worker-security` 브랜치에 커밋됨. Staging 배포 승인 시:

```bash
# Staging Worker 배포 (스캔 한도 적용, SCAN_PRO_MONTHLY=5)
cd ~/neogenworld/api && npx wrangler deploy --env staging

# Staging 전체 테스트 (토큰 준비 후)
export TEST_ID_TOKEN="<staging-free-token>"
export TEST_PRO_ID_TOKEN="<staging-pro-token>"
export WORKER_URL="https://neogen-api-staging.zenithuslabs.workers.dev"
export STAGING_URL="https://neogen-git-staging-veras-projects-e8334c21.vercel.app"
export BYPASS_TOKEN="<vercel-bypass>"
cd ~/neogenworld/web && node tests/security-regression.mjs
```

## 운영 배포 준비 상태

| 전제 조건 | 상태 |
|-----------|------|
| 스캔 한도 코드 구현 | ✅ 완료 (커밋 094c407) |
| Staging 배포 + ST-14 검증 | 🔲 미수행 (승인 보류) |
| Firestore 백업 활성화 확인 | 🔲 미확인 |
| **Production 배포 승인** | **별도 승인 보류** |
| **SALES_ENABLED 활성화** | **별도 승인 보류** |
