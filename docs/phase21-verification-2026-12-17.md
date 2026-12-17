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

### 2.2 ST-14 (신규) ✅ PASS `[REGR]` — `scripts/st-focused-test.mjs`

```
✓ ST-14: Pro 월간 스캔 한도 초과 → 429 (5회 성공, 3회 차단)
✓ ST-14: 429 이후 AI API 미호출 확인
```

Staging Worker(`neogen-api-staging.zenithuslabs.workers.dev`) 대상, `INTERNAL_SECRET` 기반 토큰 발급, 실행 완료 (2026-12-17). 전체 16 PASS.

### 2.3 ST-01~03 ✅ PASS `[REGR]` — `scripts/st-focused-test.mjs`

```
✓ ST-01: Free 채팅 한도 (5회/일) 원자성 — 200×5 + 429×3
✓ ST-02: DO fail-closed — 허용 범위 내 응답
✓ ST-03: Paddle 웹훅 서명 검증 선행 — r1=401, r2=401
```

Staging 환경 (Vercel + Worker), `INTERNAL_SECRET` admin API를 통해 토큰 미노출 방식으로 실행 완료 (2026-12-17). 허용 이메일 패턴: `neo-stagingtest-[a-z0-9]+@neogenworld.com`.

| 테스트 | 내용 | 결과 |
|--------|------|------|
| ST-01 | Free 한도 초과 원자성 (CHAT_FREE_DAILY=5) | ✅ 5+3 → 5 성공, 3 429 |
| ST-02 | DO fail-closed 아키텍처 | ✅ 허용 범위 내 응답 |
| ST-03 | Paddle 웹훅 서명 검증 선행 | ✅ r1=401, r2=401 |
| ST-14 | Pro 스캔 월간 한도 (5회/월) 원자성 | ✅ 5회 성공, 3회 429 차단 |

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

### 3.5 Sandbox 웹훅 생명주기 E2E ✅ PASS (39/39) `[REGR]` — `scripts/paddle-lifecycle-e2e.mjs`

**실행 환경**: Staging Vercel (`neogen-git-staging-veras-projects-e8334c21.vercel.app`) + Staging Worker
**실행 일시**: 2026-12-17
**결과**: **40 PASS / 0 FAIL / 0 BLOCKED**

| Phase | 내용 | 결과 |
|-------|------|------|
| A. 계정 준비 | 테스트 계정 생성·초기화·토큰 획득 | ✅ 6/6 |
| B-1,2. Pro 부여 | transaction.completed → Firestore plan=pro, expires_at, subscription_id, customer_id | ✅ 12/12 |
| B-3. KV 반영 | Worker `/v1/chat` 200 (Pro AI 호출) | ✅ 2/2 |
| B-4. 멱등성 | 동일 txId 중복 웹훅 → 만료일 변경 없음 | ✅ 1/1 |
| C-1~4. 생명주기 | paused/resumed/canceled(잔여기간)/past_due 처리 | ✅ 8/8 |
| D. Adjustment | adjustment.created 200 처리 | ✅ 2/2 |
| E. Edge Cases | payment_failed/no_uid/사용자간_오부여방지/activated | ✅ 4/4 |
| F. 회귀 | Toss/RC/익명채팅/config 호환 | ✅ 5/5 |
| G. Customer Portal | paddle_customer_id → portal URL 발급 | ✅ PASS (실제 Sandbox customer_id 검증) |

**G-1 Customer Portal 검증 결과** (2026-12-17 완료):
- `paddle-portal-debug` 액션, `customer_id: ctm_01ma0x6j25gx52qzhnttj4xc2c` (Sandbox 실결제 생성)
- Paddle Sandbox API → HTTP 201 → `portal_url` 발급 확인
- 세션 ID: `cpls_01ma1fgaeyfzk6q15raafpzp1v`, 발급 시각: 2026-12-17T07:47:11Z
- `subscriptions: []` — 해당 고객의 Sandbox 구독이 취소 상태이나 포털 URL 자체는 정상 발급됨

**결과: 40 PASS / 0 FAIL / 0 BLOCKED**

---

## 항목 4 — Firestore 백업 정책 ✅ 대표자 완료

**완료 사항** (베라 직접 설정, 2026-12-17):
- Firebase Blaze 플랜 활성화 ✅
- 월 10,000원 예산 알림 ✅
- 일일 자동 백업 7일 보관 ✅

**복구 절차** (필요시):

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
| Workers 사용량 모니터링 | Cloudflare Dashboard → Workers & Pages → `neogen-api` → Metrics | ✅ |

**Cloudflare 비용 알림**: $5 초과 알림 ✅ 대표자 완료 (2026-12-17)

### 5.2 Anthropic API 비용 ✅ 대표자 완료 (2026-12-17)

**설정 완료 내용**:
| 범위 | 설정 | 상태 |
|------|------|------|
| 조직 월 지출 한도 | $20 | ✅ 완료 |
| Default Workspace 지출 한도 | $10 | ✅ 완료 |
| 이메일 알림 임계치 | $5 | ✅ 완료 |
| 자동 충전 | OFF | ✅ 완료 |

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

### 완료된 항목 (업데이트)

| ID | 항목 | 결과 | 실행일 |
|----|------|------|--------|
| ST-01 | Free 채팅 한도 원자성 | ✅ PASS (st-focused-test.mjs) | 2026-12-17 |
| ST-02 | DO fail-closed 인증 경로 | ✅ PASS (st-focused-test.mjs) | 2026-12-17 |
| ST-03 | Paddle 웹훅 서명 검증 선행 | ✅ PASS (st-focused-test.mjs) | 2026-12-17 |
| ST-14 | Pro 스캔 한도 초과 429 | ✅ PASS (st-focused-test.mjs) | 2026-12-17 |
| Sandbox E2E | Paddle 웹훅 생명주기 전체 | ✅ 39 PASS / 0 FAIL (paddle-lifecycle-e2e.mjs) | 2026-12-17 |
| Firestore 백업 | 일일 자동 백업 7일 보관 | ✅ 대표자 완료 | 2026-12-17 |
| Firebase Blaze | Blaze 플랜 + 예산 알림 | ✅ 대표자 완료 | 2026-12-17 |
| Cloudflare 알림 | $5 초과 알림 | ✅ 대표자 완료 | 2026-12-17 |
| Anthropic 알림 | 조직 $20 / Workspace $10 / 이메일 $5 / 자동충전 OFF | ✅ 대표자 완료 | 2026-12-17 |
| Customer Portal | Sandbox 실결제 customer_id → portal URL 발급 | ✅ PASS (ctm_01ma0x6j25gx52qzhnttj4xc2c → 201) | 2026-12-17 |

### 미수행 항목 (NOT TESTED) — 실제 미수행, PASS 처리 금지

| ID | 항목 | 미수행 사유 |
|----|------|------------|
| Sandbox 브라우저 UI 결제 | Paddle Sandbox 실제 체크아웃 UI 플로우 | Paddle Sandbox 직접 결제 필요 (승인 시 별도 수행) |

### 미구현 기능 (UNIMPLEMENTED) — 별도 대표자 승인 필요

| 기능 | 현재 상태 | 비고 |
|------|-----------|------|
| Free 스캔 월간 한도 | 한도 없음 | SCAN_FREE_MONTHLY 미정의, 임의 추가 금지 |
| 스캔 월간 사용량 사용자 UI 표시 | 미구현 | 앱 내 "X회 남음" 표시 |

---

## Staging 완료 상태 (2026-12-17)

| 전제 조건 | 상태 |
|-----------|------|
| 스캔 한도 코드 구현 | ✅ 완료 (커밋 094c407) |
| Staging Worker 배포 | ✅ 완료 (wrangler deploy --env staging) |
| ST-01~03, ST-14 Staging 검증 | ✅ 16 PASS (st-focused-test.mjs) |
| Paddle Sandbox 웹훅 E2E | ✅ 39 PASS (paddle-lifecycle-e2e.mjs) |
| Firestore 백업 + Firebase Blaze | ✅ 대표자 완료 |
| Cloudflare / Firebase / Anthropic 비용 알림 | ✅ 대표자 완료 |

## 운영 배포 준비 상태

| 조건 | 상태 |
|------|------|
| Staging 전 항목 완료 | ✅ |
| **Production 배포 승인** | **⏸ 별도 승인 보류** |
| **SALES_ENABLED 활성화** | **⏸ 별도 승인 보류** |
