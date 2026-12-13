# NeoGen v2 — Design Specification

**Branch:** `design/ui-v2`
**Status:** Phase 1 — Pending Design Approval
**Last updated:** 2026-12-11

---

## 0. Direction

**"Intelligent Accounting, Effortlessly."**

v1은 AI 기능의 존재를 강조하기 위해 사이버펑크 다크 테마를 사용했다.
v2는 도구 자체가 사라지고 사용자의 작업만 보이는 경험을 목표로 한다.

- 현재: 어두운 화면, 네온 글로우, 사이버펑크 미학 → AI가 중심
- v2 목표: 밝고 깨끗한 캔버스, 절제된 타이포그래피 → 회계 데이터가 중심

---

## 1. Design System

### 1.1 Colors

| Token | Value | Usage |
|-------|-------|-------|
| `--canvas` | `#F7F8FA` | 페이지 배경 |
| `--surface` | `#FFFFFF` | 카드, 패널 배경 |
| `--surface-inset` | `#F0F2F5` | 카드 내 함몰 영역 |
| `--accent` | `#087F8C` | 브랜드 색상 (teal) |
| `--accent-hover` | `#065F6B` | 호버 상태 |
| `--accent-light` | `#E6F4F5` | 선택된 nav 아이템, AI 결과 헤더 |
| `--text-primary` | `#111827` | 주요 텍스트 |
| `--text-secondary` | `#374151` | 보조 텍스트 |
| `--text-muted` | `#6B7280` | 힌트, 메타 정보 |
| `--border` | `#E5E7EB` | 기본 구분선 |
| `--success` | `#059669` | 수입, 양수 금액 |
| `--danger` | `#DC2626` | 지출, 음수 금액 |

**원칙:**
- 그라디언트 없음 — 모든 배경은 단색
- 글로우 효과 없음 — box-shadow는 elevation만 표현
- 색상은 의미를 전달할 때만 사용 (장식용 색상 없음)

### 1.2 Typography

| 사용 | 폰트 | 크기 | 굵기 |
|------|------|------|------|
| 본문 (한국어) | Pretendard Variable | 14px | 400 |
| 페이지 제목 | Pretendard | 24px | 700 |
| 섹션 제목 | Pretendard | 16px | 600 |
| 카드 제목 | Pretendard | 14px | 600 |
| 레이블 | Pretendard | 11px uppercase | 600 |
| 금융 숫자 | Inter | tabular-nums | 700 |

**원칙:**
- 네비게이션 아이템에 이모지 없음
- 금융 데이터는 항상 `font-variant-numeric: tabular-nums`
- Pretendard CDN: `cdn.jsdelivr.net/gh/orioncactus/pretendard`

### 1.3 Spacing

4 / 8 / 12 / 16 / 24 / 32 / 48px (4px 그리드 기반)

### 1.4 Border Radius

| Token | Value | 사용처 |
|-------|-------|--------|
| `--radius-sm` | 6px | 버튼, 작은 요소 |
| `--radius` | 8px | 입력 필드, 소형 카드 |
| `--radius-lg` | 12px | 대형 카드, 패널 |
| `--radius-full` | 999px | 배지, 아바타 |

### 1.5 Buttons

| 종류 | 배경 | 용도 |
|------|------|------|
| Primary | `#087F8C` flat | 주요 액션 1개/화면 |
| Secondary | white + border | 보조 액션 |
| Ghost | 투명 | 비파괴적 액션 |

그라디언트, 글로우, 외부 그림자 없음.

---

## 2. Information Architecture

### 2.1 Desktop — Left Sidebar (220px)

```
[N] NeoGen
─────────────────
WORKSPACE
  대시보드
  스마트입력
  파일가져오기
─────────────────
ACCOUNTING
  계정과목
  분개장
  원장
  재무제표
  연말공시
─────────────────
SUPPORT
  회계배우기
  FAQ
  설정
─────────────────
[User avatar + email + plan badge]
```

### 2.2 Mobile — Bottom Navigation (5탭)

대시보드 / 스마트입력 / 장부 / 보고서 / 설정

전체 탭 목록은 모달 또는 스와이프 메뉴로 접근.

### 2.3 Topbar (56px)

좌: 현재 페이지 제목 + 브레드크럼
우: 미저장 경고 배너 (필요 시) / 내보내기 / Neo AI 열기

---

## 3. Phase 1 Screens

1. **앱 셸 + 사이드바 네비게이션** — 전체 레이아웃 구조
2. **대시보드** — KPI 4개 + 최근 거래 테이블 + 빠른 시작
3. **스마트입력** — 입력 폼 + AI 추천 결과 패널
4. **Neo AI 패널** — 슬라이드인 패널 (FAB → 패널 열림)

---

## 4. Phase 1 Audit — 기존 화면 및 CSS 충돌 목록

### 4.1 기존 CSS 파일 구조

```
public/app/styles/
  base.css        — CSS vars, body, animations, typography
  layout.css      — header, nav-tabs, global layout
  components.css  — card, btn, modal, neo-character, tables
  tabs.css        — tab content, dashboard, smart-input, accounts, journal, reports

public/app/index.html  — App shell, login modal, upgrade modal, all modals
public/app/tabs/       — 11개 탭 HTML (동적 로드)

(참고) styles.css      — HTML line 20에서 참조되지만 파일 없음 → silent 404
```

### 4.2 색상/테마 충돌

| 기존 CSS var | 기존 값 | v2 값 | 영향 범위 |
|---|---|---|---|
| `--bg-page` | `#0a0f1e` (dark navy) | `#F7F8FA` (canvas) | 전체 배경 |
| `--bg-card` | `#111827` | `#FFFFFF` | 모든 카드 |
| `--bg-subtle` | `rgba(255,255,255,0.03)` | `#F0F2F5` | 함몰 영역 |
| `--text-primary` | `#f1f5f9` (light) | `#111827` (dark) | 모든 본문 |
| `--text-secondary` | `#94a3b8` | `#374151` | 보조 텍스트 |
| `--text-muted` | `#64748b` | `#6B7280` | 힌트 |
| `--border` | `rgba(255,255,255,0.08)` | `#E5E7EB` | 모든 구분선 |
| `--neo-cyan` | `#06b6d4` | `#087F8C` | 액센트 전체 |
| `--neo-blue` | `#06b6d4` | `#087F8C` | 금융 수치, 계정코드 |
| `--neo-navy` | `#0a0f1e` | `#111827` (dark text) | statement header, step number |
| `--neo-navy-mid` | 미정의 (undefined!) | `#1F2937` | footer 배경 |
| `--accent-gradient` | 미정의 (undefined!) | `#087F8C` | tab-btn::after |

**심각도 높음:**
- `--neo-navy-mid`: footer에서 사용하지만 base.css에 정의 없음 → 현재도 undefined
- `--accent-gradient`: layout.css에서 `.tab-btn::after`에 사용하지만 정의 없음 → 현재도 undefined

### 4.3 레이아웃 구조 충돌 (가장 큰 변화)

| 항목 | 현재 (v1) | v2 목표 | 변경 범위 |
|---|---|---|---|
| 메인 레이아웃 | 상단 헤더 + 수평 탭 nav | 좌측 사이드바 220px | `index.html` 구조 변경 |
| 탭 네비게이션 | `.nav-tabs` 수평 스크롤 | `.sidebar-nav` 세로 그룹 | layout.css 전면 개편 |
| 모바일 nav | 없음 (스크롤) | `.bottom-nav` fixed 56px | 신규 추가 |
| 헤더 | `.header` radial-gradient glow | `.topbar` 56px white | 교체 |
| Neo AI 패널 | fixed bottom-right 보라색 그라디언트 | 슬라이드인 패널 (우측) | 교체 |

### 4.4 인라인 스타일 집중 구간

다음 영역은 인라인 스타일이 무겁게 적용되어 있어 v2 구현 시 별도 클래스로 분리 필요:

1. **Login modal** (`#loginScreen`) — 배경, 카드, 버튼 전부 inline
2. **Footer** — 모든 텍스트/여백 inline
3. **smart-input.html** — `<small>` 태그 inline, `#neoAnalyzing` 분석 중 div
4. **Upgrade modal** (`#upgradeModal`) — 가격 카드 inline 중심

### 4.5 이모지 사용 현황 (v2에서 제거 대상)

| 위치 | 이모지 | 처리 |
|---|---|---|
| nav tab btn | `🤖 스마트입력`, `📂 파일가져오기`, `🌐 연말공시`, `📚 회계배우기`, `💬 FAQ & 지원`, `⚙️ 설정` | v2 사이드바로 교체 시 텍스트만 |
| `smart-input.html` h3 | `🤖 AI 스마트 입력` | 제거 |
| `smart-input.html` label | `🔍 거래 내용 설명` | 제거 |
| `smart-input.html` button | `🔍 AI 분석 및 분개 추천`, `✅ 이 분개 적용`, `✏️ 수정하기`, `🗑️ 다시 입력` | 제거 |
| `dashboard.html` h3 | `📊 재무현황`, `📈 최근 거래` | 제거 |
| `editJournalModal` h3 | `🔧 분개 수정` | 제거 |
| `editJournalForm` button | `💾 수정 저장` | 제거 |

**단, 본문 콘텐츠(학습 패턴, 힌트 텍스트 등) 이모지는 별도 판단.**

### 4.6 보존해야 할 DOM ID 목록

구현 시 JS 로직이 이 ID에 의존하므로 절대 변경 금지:

**탭 컨테이너 (11개):**
`#smart-input`, `#file-import`, `#dashboard`, `#accounts`, `#journal`, `#ledger`, `#reports`, `#annual-report`, `#tutorial`, `#faq`, `#settings`

**모달:**
`#loginScreen`, `#upgradeModal`, `#accountModal`, `#journalModal`, `#editJournalModal`

**헤더/사용자 영역:**
`#headerLoginBtn`, `#userInfoBar`, `#userEmailDisplay`, `#planBadge`

**대시보드:**
`#totalAssets`, `#totalLiabilities`, `#totalEquity`, `#netIncome`, `#recentTransactions`

**스마트입력:**
`#smartDate`, `#smartDescription`, `#smartAmount`, `#transactionType`
`#neoAnalyzing`, `#aiRecommendation`, `#recommendedEntry`, `#confidenceScore`
`#learnedPatterns`, `#neoSearchInput`, `#neoSearchResult`

**Neo AI:**
`#neoSearchPanel`, `#neoSearchQuery`, `#neoHelper`, `#neoBubble`

**분개:**
`#journalEntries`, `#debitTotal`, `#creditTotal`, `#balanceStatus`
`#editJournalEntries`, `#editDebitTotal`, `#editCreditTotal`, `#editBalanceStatus`

### 4.7 CSS 충돌 위험도 요약

| 위험도 | 항목 | 처리 방법 |
|---|---|---|
| 높음 | 전체 색상 반전 (다크→라이트) | `base.css` CSS var 전면 교체 |
| 높음 | 레이아웃 구조 (상단nav→사이드바) | `index.html` + `layout.css` 재작성 |
| 높음 | inline 스타일 — login/upgrade modal | 인라인 제거 후 클래스 분리 |
| 중간 | `.header::before` radial-gradient glow | `display: none` 처리 |
| 중간 | `.btn-primary` gradient + glow | 평면 배경으로 교체 |
| 중간 | Neo AI 패널 보라색 그라디언트 | 새 패널 컴포넌트로 교체 |
| 낮음 | 이모지 in nav/button | 텍스트만으로 변경 |
| 낮음 | undefined `--neo-navy-mid`, `--accent-gradient` | `tokens.css`에서 정의 |
| 낮음 | 존재하지 않는 `styles.css` | HTML에서 참조 제거 |

---

## 5. 구현 금지 사항 (Phase 1)

다음은 디자인 승인 전 절대 수정 금지:

- 결제 / 구독 / Paddle 로직 (`payment.js`, `paddle-*.js`)
- Firebase 인증 / 사용자 관리 (`auth.js`)
- AI 분개 추천 로직 (`ai.js`, `smartInput.js`)
- 데이터 저장/불러오기 (`data.js`)
- 기존 이벤트 핸들러 (`onclick=`, `onsubmit=` 등)
- 기존 DOM ID (4.6 목록)
- Production / 스테이징 환경 (`main`, `staging` 브랜치)
- Vercel 환경변수, Paddle 웹훅

---

## 6. 환경 격리

| 환경 | 목적 | Paddle |
|---|---|---|
| `design/ui-v2` Preview | 디자인 검토 | Sandbox env vars only |
| `staging` | QA / E2E | Sandbox |
| `main` / Production | 운영 | Live (SALES_ENABLED=false) |

---

## 7. Phase 1 체크리스트

- [x] 기존 화면 CSS 감사 완료 (`base.css`, `layout.css`, `components.css`, `tabs.css`)
- [x] `index.html` 전체 감사 (인라인 스타일, DOM 구조, ID 목록)
- [x] 11개 탭 HTML 감사 (`tabs/*.html`)
- [x] CSS 충돌 목록 작성 (Section 4)
- [x] 디자인 토큰 정의 (`design/tokens.css`)
- [x] Phase 1 HTML 목업 제작 (`design/mockup-phase1.html`)
- [ ] **VERA + ZEN 디자인 승인**
- [ ] 승인 후 구현 착수

---

## 8. 승인 후 구현 순서 (참고)

1. `base.css` — CSS var 교체 (tokens.css 적용)
2. `layout.css` — header 제거, sidebar + topbar + bottom-nav 추가
3. `index.html` — 구조 개편 (sidebar, main, topbar, 로그인 모달 inline 정리)
4. `components.css` — btn, card, modal 토큰 반영
5. `tabs.css` — 탭 콘텐츠 토큰 반영
6. 각 `tabs/*.html` — 이모지 제거, 인라인 스타일 클래스화
7. 회귀 테스트 — 기존 JS 기능 전체 동작 확인
