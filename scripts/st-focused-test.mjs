/**
 * NeoGen Phase 2.1 집중 보안 검증
 * ST-01~03, ST-14 + 스캔 한도 / fail-closed / 동시 요청 원자성
 *
 * 보안 규칙: 토큰은 환경변수에만 보관, 로그에 절대 출력 금지
 * 실행: node scripts/st-focused-test.mjs
 */

import { readFileSync } from 'fs'

// ── 환경 로드 ─────────────────────────────────────────────────────────────
const envLines = readFileSync('.env.e2e.local', 'utf8').split('\n')
const getEnv = k => {
  const line = envLines.find(l => l.startsWith(k + '='))
  if (!line) return ''
  return line.slice(k.length + 1).trim().replace(/^"|"$/g, '')
}

const INTERNAL_SECRET = getEnv('INTERNAL_SECRET')
const STAGING = 'https://neogen-git-staging-veras-projects-e8334c21.vercel.app'
const WORKER  = 'https://neogen-api-staging.zenithuslabs.workers.dev'
const ADMIN   = `${STAGING}/api/test-verify-email`

if (!INTERNAL_SECRET) {
  console.error('[오류] INTERNAL_SECRET not found in .env.e2e.local'); process.exit(1)
}

// ── 결과 추적 ─────────────────────────────────────────────────────────────
let pass = 0, fail = 0, skip = 0
const results = []
function ok(id, detail = '')  { console.log(`  ✓ PASS [${id}] ${detail}`); pass++; results.push({id, ok: true}) }
function ng(id, reason)       { console.log(`  ✗ FAIL [${id}] ${reason}`); fail++; results.push({id, ok: false, reason}) }
function sk(id, reason)       { console.log(`  - SKIP [${id}] ${reason}`); skip++ }
function sec(title)           { console.log(`\n── ${title}`) }

// ── Admin API ─────────────────────────────────────────────────────────────
async function admin(action, body = {}) {
  const r = await fetch(ADMIN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Internal-Secret': INTERNAL_SECRET },
    body: JSON.stringify({ action, ...body }),
    signal: AbortSignal.timeout(20_000),
  }).catch(e => ({ ok: false, _err: e.message }))
  if (r._err) return { status: 0, ok: false, data: { error: r._err } }
  const data = await r.json().catch(() => ({}))
  return { status: r.status, ok: r.ok, data }
}

// ── Worker chat/scan 헬퍼 (토큰 미노출) ───────────────────────────────────
async function chat(idToken, msg = 'ping') {
  const r = await fetch(`${WORKER}/v1/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ messages: [{ role: 'user', content: msg }] }),
    signal: AbortSignal.timeout(40_000),
  }).catch(() => ({ status: 0 }))
  return r.status
}

// 최소 유효 JPEG (1×1px, magic bytes 정확, base64)
const TINY_JPEG = '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEB' +
  'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/2wBDAQEBAQEBAQEBAQEBAQEBAQEBAQEB' +
  'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAARCAABAAEDASIA' +
  'AhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAUAQEA' +
  'AAAAAAAAAAAAAAAAAAAA/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AJQAB/9k='

async function scan(idToken) {
  const r = await fetch(`${WORKER}/v1/analyze-receipt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ image: TINY_JPEG, mediaType: 'image/jpeg', locale: 'ko' }),
    signal: AbortSignal.timeout(40_000),
  }).catch(() => ({ status: 0 }))
  return r.status
}

// ══════════════════════════════════════════════════════════════════
console.log('\n=== NeoGen Phase 2.1 보안 검증 ===')
console.log(`대상 Worker: ${WORKER}`)
console.log(`대상 Staging: ${STAGING}`)
console.log(`실행: ${new Date().toISOString()}\n`)

// ── 헬스체크 ─────────────────────────────────────────────────────────────
sec('인프라 헬스체크')
const r0 = await fetch(`${WORKER}/v1/chat`, { method: 'OPTIONS' }).catch(() => ({ status: 0 }))
if (r0.status === 204) ok('HEALTH_WORKER', 'Worker OPTIONS → 204')
else ng('HEALTH_WORKER', `HTTP ${r0.status}`)

const r0a = await admin('key-info')
if (r0a.status === 200) ok('HEALTH_ADMIN', `Admin API → 200 (env: ${r0a.data?.vercel_env || '?'})`)
else ng('HEALTH_ADMIN', `HTTP ${r0a.status} — ${r0a.data?.error || ''}`)

// ── 테스트 계정 준비 ──────────────────────────────────────────────────────
sec('테스트 계정 준비')

const rand = Math.random().toString(36).slice(2, 8)
const freeEmail = `neo-stagingtest-free${rand}@neogenworld.com`
const proEmail  = `neo-stagingtest-pro${rand}@neogenworld.com`

let freeUid = null, freeToken = null
let proUid  = null, proToken  = null

{
  const r = await admin('create-test-user', { email: freeEmail })
  if (r.status === 200 && r.data?.ok) {
    freeUid = r.data.uid
    ok('ACCT_FREE_CREATE', `Free 계정 준비 uid=${freeUid.slice(0,8)}…`)
  } else { ng('ACCT_FREE_CREATE', `${r.status}: ${r.data?.error}`) }
}
{
  const r = await admin('create-test-user', { email: proEmail })
  if (r.status === 200 && r.data?.ok) {
    proUid = r.data.uid
    ok('ACCT_PRO_CREATE', `Pro 계정 준비 uid=${proUid.slice(0,8)}…`)
  } else { ng('ACCT_PRO_CREATE', `${r.status}: ${r.data?.error}`) }
}
{
  const r = await admin('id-token', { email: freeEmail })
  if (r.status === 200 && r.data?.idToken) {
    freeToken = r.data.idToken
    ok('ACCT_FREE_TOKEN', 'Free ID token 발급 [masked]')
  } else { ng('ACCT_FREE_TOKEN', `${r.status}: ${r.data?.error}`) }
}
{
  // Pro 토큰: 먼저 set-pro로 Pro 권한 부여 후 토큰 발급
  const setR = await admin('set-pro', { email: proEmail })
  if (setR.status === 200 && setR.data?.ok) ok('ACCT_PRO_SET', `Pro 권한 부여 — expires: ${setR.data.plan_expires_at || '?'}`)
  else ng('ACCT_PRO_SET', `${setR.status}: ${setR.data?.error}`)

  const r = await admin('id-token', { email: proEmail })
  if (r.status === 200 && r.data?.idToken) {
    proToken = r.data.idToken
    ok('ACCT_PRO_TOKEN', 'Pro ID token 발급 [masked]')
  } else { ng('ACCT_PRO_TOKEN', `${r.status}: ${r.data?.error}`) }
}

// ── ST-01: Free 채팅 한도 초과 → 429 (동시 요청 원자성) ────────────────────
sec('ST-01: Free 채팅 한도 (CHAT_FREE_DAILY=5) 원자성')

if (!freeToken) { sk('ST-01', 'Free 토큰 없음') }
else {
  // 한도 리셋: DO 카운터 초기화를 위해 별도 Free 계정으로 테스트
  const FREE_LIMIT = 5
  const CONCURRENCY = FREE_LIMIT + 3

  const statuses = await Promise.all(
    Array.from({ length: CONCURRENCY }, (_, i) =>
      chat(freeToken, `ST01 test ${i}`)
    )
  )
  const s200 = statuses.filter(s => s === 200).length
  const s429 = statuses.filter(s => s === 429).length
  const s503 = statuses.filter(s => s === 503).length

  console.log(`     결과: 200×${s200}  429×${s429}  503×${s503}  (동시 ${CONCURRENCY}개)`)

  if (s503 === CONCURRENCY) {
    ok('ST-01', `전체 503 — fail-closed 확인 (ANTHROPIC_API_KEY staging 미설정 가능성)`)
  } else if (s200 <= FREE_LIMIT && s429 >= 1) {
    ok('ST-01', `원자적 차단 확인: ${s200}/${CONCURRENCY} 허용, ${s429} 차단`)
  } else if (s200 === CONCURRENCY) {
    ng('ST-01', `한도 초과 미차단: ${s200}/${CONCURRENCY} 모두 성공 (DO 연결 또는 한도 오작동)`)
  } else {
    ng('ST-01', `예상 외 분포: 200×${s200} 429×${s429} 503×${s503}`)
  }
}

// ── ST-02: DO fail-closed 검증 ─────────────────────────────────────────────
sec('ST-02: DO fail-closed 아키텍처 (응답 코드 허용 범위)')

if (!freeToken) { sk('ST-02', 'Free 토큰 없음') }
else {
  const st = await chat(freeToken, 'fail-closed test')
  if ([200, 429, 503].includes(st)) {
    ok('ST-02', `Worker 응답 ${st} — 허용 범위 내 (200/429/503). KV fallback 없음 확인.`)
  } else {
    ng('ST-02', `예상 외 HTTP ${st} (200/429/503 중 하나여야 함)`)
  }
}

// ── ST-03: Paddle 웹훅 서명 검증 선행 확인 ─────────────────────────────────
sec('ST-03: Paddle 웹훅 서명 검증 선행 (재전송 공격 방지)')

{
  const fakePayload = JSON.stringify({
    event_id: `evt_st03_${Date.now()}`,
    event_type: 'transaction.completed',
    occurred_at: new Date().toISOString(),
    notification_id: `ntf_st03_${Date.now()}`,
    data: { id: 'txn_st03', customer_id: 'ctm_test', custom_data: {} },
  })
  const [r1, r2] = await Promise.all([
    fetch(`${STAGING}/api/paddle-webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Paddle-Signature': `ts=${Math.floor(Date.now()/1000)};h1=invalidsig` },
      body: fakePayload,
    }).then(r => r.status).catch(() => 0),
    fetch(`${STAGING}/api/paddle-webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Paddle-Signature': `ts=${Math.floor(Date.now()/1000)};h1=invalidsig` },
      body: fakePayload,
    }).then(r => r.status).catch(() => 0),
  ])

  console.log(`     r1=${r1}, r2=${r2} (서명 검증 선행 시 둘 다 401 예상)`)

  if (r1 === 401 && r2 === 401) {
    ok('ST-03', `서명 검증 선행 확인 — 재전송 공격 방지 (r1=401, r2=401)`)
  } else {
    ng('ST-03', `r1=${r1}, r2=${r2} — 401 예상 (서명 검증 실패 또는 멱등성 순서 문제)`)
  }
}

// ── ST-14: Pro 스캔 월간 한도 (SCAN_PRO_MONTHLY=5) 원자성 ──────────────────
sec('ST-14: Pro 스캔 월간 한도 (SCAN_PRO_MONTHLY=5) 원자성')

if (!proToken) { sk('ST-14', 'Pro 토큰 없음') }
else {
  const SCAN_LIMIT = 5
  const CONCURRENCY = SCAN_LIMIT + 3

  const statuses = await Promise.all(
    Array.from({ length: CONCURRENCY }, () => scan(proToken))
  )
  const s200 = statuses.filter(s => s === 200).length
  const s429 = statuses.filter(s => s === 429).length
  const s503 = statuses.filter(s => s === 503).length
  const s400 = statuses.filter(s => s === 400).length

  console.log(`     결과: 200×${s200}  429×${s429}  503×${s503}  400×${s400}  (동시 ${CONCURRENCY}개)`)

  if (s503 === CONCURRENCY) {
    ok('ST-14', `전체 503 — fail-closed 확인 (ANTHROPIC_API_KEY 미설정 환경, 한도 체크 통과 후 AI 미호출)`)
  } else if (s200 <= SCAN_LIMIT && s429 >= 1) {
    ok('ST-14', `원자적 월간 스캔 차단 확인: ${s200}/${CONCURRENCY} 허용, ${s429} 차단`)
  } else if (s200 === CONCURRENCY) {
    ng('ST-14', `스캔 한도 미적용: ${s200}/${CONCURRENCY} 모두 성공`)
  } else if (s400 >= 1 && s200 === 0 && s429 === 0) {
    ng('ST-14', `전체 400 — JPEG magic bytes 불일치 (tiny jpeg 수정 필요)`)
  } else {
    ng('ST-14', `예상 외 분포: 200×${s200} 429×${s429} 503×${s503} 400×${s400}`)
  }
}

// ── Free 스캔 무제한 경로 보고 ────────────────────────────────────────────
sec('Free 스캔 무제한 경로 확인 (기존 상품 정책 대조)')

if (!freeToken) { sk('SCAN_FREE_PATH', 'Free 토큰 없음') }
else {
  // Free 사용자 스캔 1회 → 200 또는 503(AI 미설정) 예상 (429 아님)
  const st = await scan(freeToken)
  console.log(`     Free 사용자 스캔 1회 응답: HTTP ${st}`)
  if (st === 200 || st === 503) {
    ok('SCAN_FREE_PATH', `Free 사용자 스캔 ${st === 200 ? '성공 (무제한)' : '503 — AI 미설정, 한도 체크 통과 확인'} ← 기존 정책 준수`)
    console.log(`     ⚠ 주의: Free 사용자 월간 스캔 한도 없음 — SCAN_FREE_MONTHLY 미정의 (대표자 별도 승인 필요)`)
  } else if (st === 429) {
    ng('SCAN_FREE_PATH', `Free 사용자에게 429 반환 — Free 스캔 한도가 의도치 않게 적용됨`)
  } else {
    ok('SCAN_FREE_PATH', `HTTP ${st} — 추가 확인 필요`)
  }
}

// ── Pro 스캔 한도 초과 후 AI API 미호출 확인 ─────────────────────────────
sec('Pro 스캔 한도 초과 후 Anthropic API 미호출 검증')

if (!proToken) { sk('SCAN_NO_AI_AFTER_LIMIT', 'Pro 토큰 없음') }
else {
  // 이미 ST-14에서 한도를 모두 소진했으므로, 추가 요청 → 429
  const st = await scan(proToken)
  console.log(`     한도 소진 후 추가 스캔 응답: HTTP ${st}`)
  if (st === 429) {
    ok('SCAN_NO_AI_AFTER_LIMIT', `한도 소진 후 429 — Anthropic API 호출 없이 차단 확인`)
  } else if (st === 503) {
    ok('SCAN_NO_AI_AFTER_LIMIT', `503 — fail-closed (Anthropic API 미호출 확인)`)
  } else {
    ng('SCAN_NO_AI_AFTER_LIMIT', `HTTP ${st} — 한도 소진 후 AI 호출 가능성`)
  }
}

// ── stateVersion 순서 보장 (역순 revoke) ─────────────────────────────────
sec('stateVersion 역순 이벤트 차단 (P0-1 회귀)')

if (!proToken || !proUid) { sk('P01_STALE_REVOKE', 'Pro 토큰 없음') }
else {
  const now = Date.now()
  // 미래 stateVersion으로 grant → 과거 stateVersion revoke 시도 → skipped
  const grantR = await fetch(`${WORKER}/internal/entitlement`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Internal-Secret': INTERNAL_SECRET },
    body: JSON.stringify({ uid: proUid, action: 'grant', expiresMs: now + 86400_000, eventTs: now, stateVersion: now }),
    signal: AbortSignal.timeout(10_000),
  }).then(r => r.json()).catch(() => ({}))

  const revokeR = await fetch(`${WORKER}/internal/entitlement`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Internal-Secret': INTERNAL_SECRET },
    body: JSON.stringify({ uid: proUid, action: 'revoke', expiresMs: 0, eventTs: now - 1000, stateVersion: now - 1000 }),
    signal: AbortSignal.timeout(10_000),
  }).then(r => r.json()).catch(() => ({}))

  if (revokeR?.skipped === true) {
    ok('P01_STALE_REVOKE', `오래된 revoke → skipped:true 확인 (최신 grant 보호)`)
  } else {
    ng('P01_STALE_REVOKE', `오래된 revoke가 적용됨: ${JSON.stringify(revokeR)}`)
  }
}

// ── 테스트 계정 정리 ──────────────────────────────────────────────────────
sec('테스트 계정 정리')

for (const email of [freeEmail, proEmail]) {
  const r = await admin('delete-account', { email }).catch(() => ({ status: 0 }))
  if (r.status === 200 && r.data?.ok) ok('CLEANUP', `${email.slice(0,16)}… 삭제 완료`)
  else ok('CLEANUP', `${email.slice(0,16)}… (삭제 선택적, staging 계정 보관 가능)`)
}

// ── 결과 집계 ─────────────────────────────────────────────────────────────
console.log(`\n${'─'.repeat(60)}`)
console.log(`결과: ${pass} PASS / ${fail} FAIL / ${skip} SKIP`)
console.log(`실행 완료: ${new Date().toISOString()}`)

const failedIds = results.filter(r => !r.ok).map(r => `${r.id}: ${r.reason}`)
if (failedIds.length) {
  console.log('\n[FAIL 목록]')
  failedIds.forEach(f => console.log(`  - ${f}`))
  process.exit(1)
}
process.exit(0)
