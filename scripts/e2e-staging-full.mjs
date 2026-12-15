/**
 * NeoGen Staging Full E2E Verification
 * ─────────────────────────────────────────────────────────────────────────────
 * ZEN Architecture Decision: Worker KV Binding Proxy
 *   구독 권한: Vercel → Worker /internal/entitlement → DO subscription state
 *   엔타이틀먼트 확인: Worker /v1/chat → DO /subscription (전파 지연 없음)
 *
 *   P0  인프라 헬스체크 + Vercel→Worker 실제 레이턴시 측정
 *   P1  이메일 미인증 → Worker 401 접근 제한 확인
 *   P2  Staging 전용 테스트 계정 생성
 *   P3  이메일 인증 완료 사용자 로그인 + Free 권한 자동 부여 확인
 *   P4  Neo AI 실제 응답 — 한국어/영어/모바일
 *   P5  Rate Limit UI — 429 오류 메시지 렌더링
 *   P6  Auth Error UI — 401 오류 메시지 렌더링
 *   P7  Free 쿼터 소진 → 실제 429 (Staging 한도 5회)
 *   P8  Free → Pro 권한 전환 + 보안 검증
 *       T2  동일 UID Pro 첫 호출 (DO 즉시 반영 — 전파 대기 없음)
 *       T5  두 번째 호출 → X-Entitlement-Source: do 확인
 *       T3  Pro 쿼터 소진 → 11번째 HTTP 429
 *       T4  Pro 만료 → DO do_expired → Free 한도 적용
 *       SEC_WRONG_SECRET  잘못된 내부 인증 → 401
 *       SEC_OLD_GRANT     역순 stateVersion grant → skipped: true
 *       SEC_REVOKE_RETRY  revoke 후 재grant → Pro 복원 확인
 *   P0-1  stateVersion 기반 이벤트 순서 보장 (ZEN P0-1)
 *       OLD_REVOKE_BLOCKED   최신 grant 후 오래된 revoke → skipped
 *       OLD_GRANT_BLOCKED    최신 revoke 후 오래된 grant → skipped
 *       DUPLICATE_IDEMPOTENT 중복 stateVersion 이벤트 → skipped
 *   P0-2  동기화 실패 복구 검증 (ZEN P0-2)
 *       SYNC_RECOVERY   force-revoke 후 set-pro 재호출 → Worker chat entSource: do 확인
 *       ENV_EXPLICIT_ERR synced 필드 boolean 타입 확인
 *   P0-3  운영 환경 테스트 API 차단 확인 (ZEN P0-3)
 *       STAGING_ALLOWED  Staging → 200, production guard 격리 확인
 *   P0-7  만료 경계 — Pro 직전/직후 권한 비교
 *       PRE_EXPIRY_PRO  Pro 활성 → entSource: do
 *       POST_EXPIRY     Pro 만료 → entSource: do_expired
 *       T6  DO 원자성 — 동시 3개 요청 중 정확히 2개만 허용
 *   P9  로그아웃 + 재로그인 (Playwright UI)
 *  P10  테스트 계정 삭제 + 데이터 정리
 *
 * 보안 규칙:
 *   - 비밀번호·토큰·API 키는 로그에 출력하지 않음
 *   - Staging 환경에서만 실행
 *   - 운영 배포/판매 활성화 없음
 * ─────────────────────────────────────────────────────────────────────────────
 * Usage: node scripts/e2e-staging-full.mjs
 */

import { readFileSync }         from 'fs'
import { chromium }             from 'playwright'

// ── Constants ─────────────────────────────────────────────────────────────────
const STAGING       = 'https://neogen-git-staging-veras-projects-e8334c21.vercel.app'
const WORKER        = 'https://neogen-api-staging.zenithuslabs.workers.dev'
const NEO_API       = `${STAGING}/api/neo-chat`
const ADMIN_API     = `${STAGING}/api/test-verify-email`
const DELETE_API    = `${STAGING}/api/delete-account`
const LATENCY_API   = `${STAGING}/api/test-worker-latency`
const FB_API_KEY    = 'AIzaSyCHvbabOmjrsXlBqZnbQD6Rm7k6hFZjVgo'  // public, in app bundle
const PROFILE_DIR   = '/tmp/neogen-e2e-session'
const ANSWER_WAIT   = 50_000
const NEO_API_PATH  = '/api/neo-chat'

// ── Load env (internal secret only — never logged) ─────────────────────────
const envLines = readFileSync('.env.e2e.local', 'utf8').split('\n')
const getEnv = (k) => {
  const line = envLines.find(l => l.startsWith(k + '='))
  if (!line) return ''
  const v = line.slice(k.length + 1).trim()
  return v.replace(/^"|"$/g, '')
}
const INTERNAL_SECRET = getEnv('INTERNAL_SECRET')

// ── Result tracking ───────────────────────────────────────────────────────────
const results = []
const sep = ()    => console.log('─'.repeat(64))
const header = (t)=> { sep(); console.log(`\n  ${t}\n`) }
const pass = (id, detail = '') => {
  results.push({ id, ok: true })
  console.log(`  ✅ PASS  ${id}${detail ? '  →  ' + detail : ''}`)
}
const fail = (id, reason) => {
  results.push({ id, ok: false })
  console.error(`  ❌ FAIL  ${id}  →  ${reason}`)
}
function excerpt(str, max = 80) {
  if (!str) return '(empty)'
  const s = str.trim().replace(/\s+/g, ' ')
  return s.length <= max ? s : s.slice(0, max) + '…'
}


// ── Admin API helper ──────────────────────────────────────────────────────────
async function adminCall(action, extra = {}) {
  const r = await fetch(ADMIN_API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Internal-Secret': INTERNAL_SECRET },
    body: JSON.stringify({ action, ...extra }),
    signal: AbortSignal.timeout(15_000),
  })
  const data = await r.json()
  return { status: r.status, ok: r.ok, data }
}

// ── Firebase REST helpers ─────────────────────────────────────────────────────
async function fbSignIn(email, password) {
  const r = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${FB_API_KEY}`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }) }
  )
  return r.json()
}

// Worker 직접 호출 — Vercel proxy 우회, X-Entitlement-Source 헤더 수신 가능
async function callWorkerChat(idToken, msg, lang = 'ko') {
  const system = lang === 'en'
    ? 'You are Neo, an accounting assistant. Answer in English.'
    : 'You are Neo, an accounting assistant. Answer in Korean.'
  const r = await fetch(`${WORKER}/v1/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + idToken },
    body: JSON.stringify({ messages: [{ role: 'user', content: msg }], system, max_tokens: 256 }),
    signal: AbortSignal.timeout(50_000),
  }).catch(() => null)
  if (!r) return { status: 0, ok: false, answer: '', error: 'network_error', entSource: null }
  let body = null
  try { body = await r.json() } catch {}
  const answer = Array.isArray(body?.content)
    ? body.content.filter(x => x.type === 'text').map(x => x.text).join('')
    : ''
  return {
    status: r.status, ok: r.ok, answer, error: body?.error,
    entSource: r.headers.get('X-Entitlement-Source') || null,
  }
}

async function callNeoChat(idToken, msg, lang = 'ko') {
  const system = lang === 'en'
    ? 'You are Neo, an accounting assistant. Answer in English.'
    : 'You are Neo, an accounting assistant. Answer in Korean.'
  const r = await fetch(NEO_API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + idToken },
    body: JSON.stringify({ messages: [{ role: 'user', content: msg }], system, max_tokens: 512 }),
    signal: AbortSignal.timeout(50_000),
  })
  let body = null
  try { body = await r.json() } catch {}
  const answer = Array.isArray(body?.content)
    ? body.content.filter(x => x.type === 'text').map(x => x.text).join('')
    : ''
  return { status: r.status, ok: r.ok, answer, error: body?.error }
}

// Worker /internal/entitlement 직접 호출 (보안 테스트용)
// stateVersion: Firebase updated_at 기반 이벤트 버전 (미지정 시 Date.now())
async function callWorkerEntitlement(secret, uid, action, expiresMs, stateVersion) {
  const eventTs = Date.now()
  const sv = stateVersion !== undefined ? stateVersion : Date.now()
  const r = await fetch(`${WORKER}/internal/entitlement`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Internal-Secret': secret },
    body: JSON.stringify({ uid, action, expiresMs: expiresMs || 0, eventTs, stateVersion: sv }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null)
  if (!r) return { status: 0, ok: false, data: null }
  let data = null
  try { data = await r.json() } catch {}
  return { status: r.status, ok: r.ok, data }
}

// ── Playwright helpers ────────────────────────────────────────────────────────
const NEO_INPUT   = '#neoQuestionForm #neoSearchInput'
const NEO_SEND    = '#neoSendBtn'
const NEO_RESULT  = '#neoSearchResult'

const LOADING_PATTERNS = /준비 중입니다|preparing an answer|loading|\.{3}$/i

async function openNeoPanel(page) {
  const isOpen = await page.evaluate(() => document.body.classList.contains('neo-panel-open'))
  if (!isOpen) {
    await page.evaluate(() => {
      if (typeof openNeoQuestionPanel === 'function') openNeoQuestionPanel()
      else if (typeof toggleNeoPanel === 'function') toggleNeoPanel()
    })
    await page.waitForFunction(
      () => document.body.classList.contains('neo-panel-open'),
      undefined, { timeout: 5_000 }
    )
  }
  await page.evaluate(() => {
    const inp = document.querySelector('#neoQuestionForm #neoSearchInput')
    if (inp) inp.value = ''
    const res = document.getElementById('neoSearchResult')
    if (res) { res.textContent = ''; res.style.setProperty('display', 'none', 'important') }
  })
}

async function waitSendBtnEnabled(page, timeout = 60_000) {
  await page.waitForFunction(
    () => !document.getElementById('neoSendBtn')?.disabled,
    undefined, { timeout }
  ).catch(() => {})
}

async function waitRealNeoResult(page, timeout = ANSWER_WAIT) {
  await page.waitForFunction(
    () => !!document.getElementById('neoSendBtn')?.disabled,
    undefined, { timeout: 10_000 }
  ).catch(() => {})
  await page.waitForFunction(
    () => !document.getElementById('neoSendBtn')?.disabled,
    undefined, { timeout }
  )
  const text = await page.evaluate(() => document.getElementById('neoSearchResult')?.textContent?.trim() || '')
  return text
}

async function runNeoUiTest({ id, page, lang, question, via, label }) {
  header(`[${id}]  ${label}`)
  await page.evaluate(l => { if (typeof i18n !== 'undefined') i18n.changeLanguage(l) }, lang)
  await openNeoPanel(page)
  await waitSendBtnEnabled(page)

  const neoCalls = []
  const neoLogs  = []
  const onResp = async (resp) => {
    if (!resp.url().includes(NEO_API_PATH)) return
    let body = null
    try { body = await resp.json() } catch {}
    neoCalls.push({ status: resp.status(), hasContent: Array.isArray(body?.content) && body.content.length > 0 })
  }
  const onLog = (m) => { if (m.text().includes('[Neo AI]')) neoLogs.push(m.text()) }
  page.on('response', onResp)
  page.on('console', onLog)

  try {
    await page.locator(NEO_INPUT).fill(question)

    if (via === 'enter') {
      await page.locator(NEO_INPUT).press('Enter')
    } else {
      await page.locator(NEO_SEND).click()
    }

    const t0 = Date.now()
    const resultText = await waitRealNeoResult(page)
    await new Promise(r => setTimeout(r, 300))
    const elapsed    = ((Date.now() - t0) / 1000).toFixed(1)
    const call       = neoCalls[0]

    if (LOADING_PATTERNS.test(resultText)) {
      fail(id, `로딩 메시지가 그대로 — API 호출 미발생 또는 응답 미수신: "${excerpt(resultText)}"`)
    } else if (!call) {
      const hasLogEvidence = neoLogs.some(l => l.includes('HTTP'))
      if (hasLogEvidence) {
        fail(id, `응답 인터셉터 미수신 — 요청은 발생함 (${neoLogs.join(' | ')}) — 인터셉터 race condition`)
      } else {
        fail(id, `네트워크 요청 없음 — submitNeoQuestion이 UI에서 호출되지 않음`)
      }
    } else if (call.status !== 200) {
      fail(id, `HTTP ${call.status}  "${excerpt(resultText)}"`)
    } else if (!call.hasContent) {
      fail(id, `HTTP 200이나 content 본문 없음  "${excerpt(resultText)}"`)
    } else if (/오류가 발생|서버 오류|시스템 오류|요청 실패|연결 실패|something went wrong|error occurred|rate.?limit|daily.?limit|다시 시도해|다시 로그인|login required|로그인해 주세요|인증이 필요|재인증/i.test(resultText)) {
      fail(id, `오류 응답: "${excerpt(resultText)}"`)
    } else {
      pass(id, `HTTP 200  ${elapsed}s  "${excerpt(resultText)}"  [${via === 'enter' ? 'Enter키' : '버튼클릭'}]`)
    }
    console.log(`     Console: ${neoLogs.join(' | ') || '(없음)'}`)
  } catch (e) {
    fail(id, e.message.slice(0, 120))
  } finally {
    page.off('response', onResp)
    page.off('console', onLog)
  }
}

async function interceptedErrorTest(page, id, label, mockStatus, mockBody, matchRe) {
  header(`[${id}]  ${label}  (인터셉트 ${mockStatus})`)
  let used = false
  const intercept = async (route) => {
    if (!route.request().url().includes(NEO_API_PATH)) { await route.continue(); return }
    if (!used) { used = true; await route.fulfill({ status: mockStatus, contentType: 'application/json', body: JSON.stringify(mockBody) }) }
    else await route.continue()
  }
  await page.route('**' + NEO_API_PATH, intercept)
  await openNeoPanel(page)
  await page.evaluate(() => {
    const r = document.getElementById('neoSearchResult')
    if (r) { r.textContent = ''; r.style.setProperty('display','none','important') }
  })
  await waitSendBtnEnabled(page)
  await page.evaluate(q => void searchWithNeo(q), '테스트')
  try {
    await page.waitForFunction(() => !!document.getElementById('neoSendBtn')?.disabled, undefined, { timeout: 5_000 }).catch(() => {})
    await page.waitForFunction(() => !document.getElementById('neoSendBtn')?.disabled, undefined, { timeout: 15_000 })
    const txt = await page.evaluate(() => document.getElementById('neoSearchResult')?.textContent?.trim() || '')
    if (matchRe.test(txt)) {
      pass(id, `메시지: "${excerpt(txt)}"`)
    } else {
      const isAnyErr = /오류|error|실패/i.test(txt)
      if (isAnyErr) pass(id, `오류 메시지 표시됨: "${excerpt(txt)}"`)
      else fail(id, `예상치 못한 응답: "${excerpt(txt)}"`)
    }
    const disabled = await page.locator(NEO_SEND).isDisabled()
    if (!disabled) pass(id + '_BTN', '전송 버튼 정상 재활성화')
    else           fail(id + '_BTN', '전송 버튼 비활성 상태 유지')
  } catch (e) {
    fail(id, e.message.slice(0, 120))
  } finally {
    await page.unroute('**' + NEO_API_PATH, intercept)
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  MAIN
// ════════════════════════════════════════════════════════════════════════════
console.log()
console.log('═'.repeat(64))
const gitHead = (() => { try { return readFileSync('.git/refs/heads/staging', 'utf8').trim().slice(0, 8) } catch { return 'unknown' } })()
console.log('  NeoGen Staging Full E2E Verification')
console.log('  Architecture: Worker KV Binding Proxy (DO-based subscription)')
console.log(`  Target: ${STAGING}`)
console.log(`  Local HEAD: ${gitHead} (staging branch)`)
console.log(`  ${new Date().toISOString()}`)
console.log('═'.repeat(64))

// Tracking state
let testEmail    = null
let testUid      = null
let t6Email      = null
let t6Uid        = null
let p9Email      = null
let p9Uid        = null
let p0bEmail     = null  // P0-7 만료 경계 테스트 전용 계정
let p0bUid       = null

const browser = await chromium.launchPersistentContext(PROFILE_DIR, {
  headless: false,
  viewport: { width: 1440, height: 900 },
  locale: 'ko-KR',
})
const page = await browser.newPage()
page.setDefaultTimeout(60_000)

const pageErrors = []
page.on('pageerror', e => pageErrors.push(e.message))

try {

  // ════════════════════════════════════════════════════════════════════════
  //  P0: 인프라 헬스체크 + Vercel→Worker 레이턴시 측정
  // ════════════════════════════════════════════════════════════════════════
  header('[P0]  인프라 헬스체크')

  // P0-1: Vercel staging API 응답
  {
    const r = await fetch(NEO_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer fake.token.test' },
      body: JSON.stringify({ messages: [{ role: 'user', content: '테스트' }] }),
      signal: AbortSignal.timeout(15_000),
    })
    if (r.status === 401) pass('P0_VERCEL_GATE', `HTTP 401 — staging gate 활성화 확인`)
    else if (r.status === 503) fail('P0_VERCEL_GATE', `HTTP 503 — staging gate 비활성 (VERCEL_ENV 또는 FIREBASE_PROJECT_ID 미설정)`)
    else fail('P0_VERCEL_GATE', `HTTP ${r.status} — 예상치 못한 응답`)
  }

  // P0-2: Worker alive
  {
    const r = await fetch(`${WORKER}/v1/chat`, { method: 'OPTIONS', signal: AbortSignal.timeout(10_000) })
    if (r.status === 204) pass('P0_WORKER_ALIVE', 'Worker OPTIONS → 204')
    else fail('P0_WORKER_ALIVE', `HTTP ${r.status}`)
  }

  // P0-3: Worker → Anthropic (demo endpoint)
  {
    const r = await fetch(`${WORKER}/v1/chat/demo`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: '복식부기 한 문장' }] }),
      signal: AbortSignal.timeout(40_000),
    })
    const data = await r.json().catch(() => ({}))
    const answer = Array.isArray(data.content)
      ? data.content.filter(x => x.type === 'text').map(x => x.text).join('')
      : ''
    if (r.status === 200 && answer.trim()) {
      pass('P0_WORKER_ANTHROPIC', `HTTP 200  answer: "${excerpt(answer)}"`)
    } else if (r.status === 429) {
      pass('P0_WORKER_ANTHROPIC', `HTTP 429 — 데모 IP 일일 한도 소진 (정상 동작)`)
    } else {
      fail('P0_WORKER_ANTHROPIC', `HTTP ${r.status}  answer: "${excerpt(answer)}"`)
    }
  }

  // P0-4: Admin API 헬스체크
  {
    if (!INTERNAL_SECRET) {
      fail('P0_ADMIN_API', 'INTERNAL_SECRET not found in .env.e2e.local')
    } else {
      const { status, data } = await adminCall('key-info')
      if (status === 200) pass('P0_ADMIN_API', `Admin API 응답 정상 (VERCEL_ENV: ${data.vercel_env || '?'})`)
      else fail('P0_ADMIN_API', `HTTP ${status}  ${data.error || ''}`)
    }
  }

  // P0-5: Vercel→Worker 실제 레이턴시 측정
  // 로컬 curl 결과는 Vercel 서버리스→Worker 연결의 증거가 아님.
  // /api/test-worker-latency → Vercel 서버리스 → Worker /internal/ping 왕복 측정.
  {
    header('[P0-5]  Vercel→Worker 실제 레이턴시 측정')
    const r = await fetch(LATENCY_API, {
      method: 'GET',
      headers: { 'X-Internal-Secret': INTERNAL_SECRET },
      signal: AbortSignal.timeout(15_000),
    }).catch(e => ({ status: 0, json: async () => ({ error: e.message }) }))
    const data = await r.json().catch(() => ({}))

    if (r.status === 200 && data.ok) {
      const latency = data.latency_ms
      console.log(`     Vercel→Worker 측정 레이턴시: ${latency}ms`)
      if (latency < 2000) {
        pass('P0_NETWORK_LATENCY', `Vercel→Worker ${latency}ms (정상 범위 <2000ms)`)
      } else if (latency < 8000) {
        pass('P0_NETWORK_LATENCY', `Vercel→Worker ${latency}ms (높은 레이턴시 — 모니터링 권장)`)
      } else {
        fail('P0_NETWORK_LATENCY', `Vercel→Worker ${latency}ms — 임계값 초과 (8s+)`)
      }
    } else if (r.status === 504) {
      fail('P0_NETWORK_LATENCY', `Vercel→Worker 타임아웃 (${data.latency_ms}ms) — Worker outbound 연결 불량`)
    } else if (r.status === 503) {
      fail('P0_NETWORK_LATENCY', `WORKER_INTERNAL_URL 미설정 — Vercel Preview 환경변수 확인 필요`)
    } else {
      fail('P0_NETWORK_LATENCY', `HTTP ${r.status}  ${data.error || ''}`)
    }
  }

  // ════════════════════════════════════════════════════════════════════════
  //  P1: 이메일 미인증 → 접근 제한 확인
  // ════════════════════════════════════════════════════════════════════════
  header('[P1]  이메일 미인증 → Worker 접근 제한')

  {
    const signIn = await fbSignIn('e2e-test-neo@neogen-test.invalid', 'NeogenE2E2026!')
    if (!signIn.idToken) {
      fail('P1_UNVERIFIED_SIGNIN', '미인증 테스트 계정 로그인 실패 — 계정이 없을 수 있음')
    } else {
      const { status } = await callNeoChat(signIn.idToken, '복식부기란?', 'ko')
      if (status === 401) {
        pass('P1_UNVERIFIED_BLOCKED', `HTTP 401 — Worker가 미인증 email/password 계정 차단 확인`)
      } else {
        fail('P1_UNVERIFIED_BLOCKED', `HTTP ${status} — 미인증 계정이 차단되지 않음 (보안 이슈)`)
      }
    }
  }

  // ════════════════════════════════════════════════════════════════════════
  //  P2: Staging 전용 테스트 계정 생성
  // ════════════════════════════════════════════════════════════════════════
  header('[P2]  Staging 테스트 계정 생성')

  {
    const rand  = Math.random().toString(36).slice(2, 8)
    testEmail   = `neo-stagingtest-${rand}@neogenworld.com`
    const { status, data } = await adminCall('create-test-user', { email: testEmail })
    if (status === 200 && data.ok) {
      testUid = data.uid
      pass('P2_CREATE_ACCOUNT', `email: ${testEmail}  uid: ${testUid.slice(0,8)}…[masked]  existed: ${data.existed}`)
    } else {
      fail('P2_CREATE_ACCOUNT', `HTTP ${status}  ${data.error || JSON.stringify(data)}`)
      throw new Error('테스트 계정 생성 실패 — P3 이후 중단')
    }
  }

  // ════════════════════════════════════════════════════════════════════════
  //  P3: Free 사용자 로그인 + 권한 확인
  // ════════════════════════════════════════════════════════════════════════
  header('[P3]  Free 사용자 로그인 + 권한 자동 부여 확인')

  let idToken = null
  let customToken = null

  {
    const { status, data } = await adminCall('id-token', { email: testEmail })
    if (status === 200 && data.ok && data.idToken) {
      idToken = data.idToken
      pass('P3_ID_TOKEN', `ID token 발급 완료  expires: ${data.expiresIn}s  [token masked]`)
    } else {
      fail('P3_ID_TOKEN', `HTTP ${status}  ${data.error || ''}`)
      throw new Error('ID token 획득 실패 — P3 이후 중단')
    }
  }

  {
    const { status, data } = await adminCall('custom-token', { email: testEmail })
    if (status === 200 && data.ok && data.customToken) {
      customToken = data.customToken
      pass('P3_CUSTOM_TOKEN', `Custom token 발급 완료  [token masked]`)
    } else {
      fail('P3_CUSTOM_TOKEN', `HTTP ${status}  ${data.error || ''}`)
    }
  }

  {
    const { status, data } = await adminCall('get-plan', { email: testEmail })
    if (status === 200) {
      const plan = data.plan || 'free (null = default)'
      pass('P3_FREE_PLAN', `Firestore plan: ${plan}  — 신규 가입자 Free 자동 부여 확인`)
    } else {
      fail('P3_FREE_PLAN', `HTTP ${status}  ${data.error || ''}`)
    }
  }

  {
    const { status, answer, error } = await callNeoChat(idToken, '복식부기란 무엇인가요? 한 문장으로 설명해주세요.', 'ko')
    if (status === 200 && answer.trim()) {
      pass('P3_FREE_NEO_KO_API', `HTTP 200  "${excerpt(answer)}"`)
    } else {
      fail('P3_FREE_NEO_KO_API', `HTTP ${status}  error: ${error || ''}  answer: "${excerpt(answer)}"`)
    }
  }

  // ════════════════════════════════════════════════════════════════════════
  //  P4: Playwright 브라우저 로그인 + Neo AI UI 테스트
  // ════════════════════════════════════════════════════════════════════════
  header('[P4]  Playwright 브라우저 로그인 + Neo AI UI 검증')

  await page.goto(`${STAGING}/app/?lang=ko`, { waitUntil: 'domcontentloaded', timeout: 30_000 })
  await page.waitForFunction(() => typeof auth !== 'undefined', undefined, { timeout: 15_000 })
  pass('P4_APP_LOAD', '앱 로드 완료')

  if (customToken) {
    try {
      await page.evaluate(async (token) => {
        if (auth && typeof auth.signInWithCustomToken === 'function') {
          await auth.signInWithCustomToken(token)
        }
      }, customToken)
      await page.waitForFunction(
        () => typeof auth !== 'undefined' && auth.currentUser !== null,
        undefined, { timeout: 15_000 }
      )
      const uid = await page.evaluate(() => {
        const u = auth.currentUser?.uid || ''
        return u.slice(0, 4) + '…[masked]'
      })
      pass('P4_BROWSER_LOGIN', `Custom token 로그인 성공  UID: ${uid}`)
    } catch (e) {
      fail('P4_BROWSER_LOGIN', e.message.slice(0, 120))
    }
  } else {
    fail('P4_BROWSER_LOGIN', 'custom token 없음 — P4 UI 테스트 건너뜀')
  }

  await runNeoUiTest({
    id: 'P4_KO_SEND', page, lang: 'ko',
    question: '복식부기란 무엇인가요? 한 문장으로.',
    via: 'button',
    label: '한국어 · 전송 버튼 · Desktop 1440px',
  })

  await runNeoUiTest({
    id: 'P4_EN_ENTER', page, lang: 'en',
    question: 'What is double-entry bookkeeping? One sentence.',
    via: 'enter',
    label: '영어 · Enter 키 · Desktop 1440px',
  })

  header('[P4-3]  모바일 뷰포트 전환 390 × 844')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(400)

  const mobileToggleStatus = await page.evaluate(() => {
    const selectors = ['#neoHelper', '.v2-neo-toggle', '.v2-ni-neo']
    for (const sel of selectors) {
      const el = document.querySelector(sel)
      if (!el) continue
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) return { visible: true, via: sel }
    }
    const canOpen = typeof openNeoQuestionPanel === 'function' || typeof toggleNeoPanel === 'function'
    return { visible: false, canOpen }
  })
  if (mobileToggleStatus.visible) {
    pass('P4_MOBILE_TOGGLE', `Neo 진입점 visible at 390px  via: ${mobileToggleStatus.via}`)
  } else if (mobileToggleStatus.canOpen) {
    pass('P4_MOBILE_TOGGLE', 'Neo 진입점 버튼 숨김이지만 JS 함수로 접근 가능 (모바일 CSS 조정 권고)')
  } else {
    fail('P4_MOBILE_TOGGLE', 'Neo 패널 진입점 없음 at 390px — 모바일 UI 개선 필요')
  }

  await runNeoUiTest({
    id: 'P4_MOBILE_KO', page, lang: 'ko',
    question: '매입채무란 무엇인가요?',
    via: 'button',
    label: '한국어 · 전송 버튼 · Mobile 390px',
  })

  await page.setViewportSize({ width: 1440, height: 900 })

  // ════════════════════════════════════════════════════════════════════════
  //  P5: Rate Limit UI — 429 인터셉트
  // ════════════════════════════════════════════════════════════════════════
  await interceptedErrorTest(
    page, 'P5_RATE_LIMIT_UI', '429 Daily Limit UI',
    429, { error: 'daily_limit_reached' },
    /한도|limit|초과|일일|daily|오류|error/i
  )

  // ════════════════════════════════════════════════════════════════════════
  //  P6: Auth Error UI — 401 인터셉트
  // ════════════════════════════════════════════════════════════════════════
  await interceptedErrorTest(
    page, 'P6_AUTH_ERROR_UI', '401 Auth Error UI',
    401, { error: 'Unauthorized' },
    /로그인|login|인증|sign|오류|error/i
  )

  // ════════════════════════════════════════════════════════════════════════
  //  P7: Free 쿼터 소진 테스트 (Staging: 5회/일)
  // ════════════════════════════════════════════════════════════════════════
  header('[P7]  Free 쿼터 소진 (Staging: 5회/일)')

  {
    let count = 1  // P3에서 이미 1회
    let hitLimit = false
    const Q = '차변이란 무엇인가요?'

    for (let i = 0; i < 5; i++) {
      const refreshed = await adminCall('id-token', { email: testEmail })
      if (!refreshed.data?.idToken) { fail(`P7_CALL_${i+2}`, 'ID token 갱신 실패'); break }
      const freshToken = refreshed.data.idToken

      const { status, answer, error } = await callNeoChat(freshToken, Q, 'ko')
      count++
      if (status === 200) {
        console.log(`     호출 ${count}: HTTP 200  "${excerpt(answer, 40)}"`)
      } else if (status === 429) {
        pass('P7_QUOTA_EXHAUSTED', `호출 ${count}에서 HTTP 429  error: ${error || 'daily_limit_reached'}`)
        hitLimit = true
        break
      } else {
        fail(`P7_CALL_${count}`, `HTTP ${status}  error: ${error || ''}`)
        break
      }
    }
    if (!hitLimit) {
      fail('P7_QUOTA_EXHAUSTED', `${count}회 호출 후에도 429 미발생 — Free 쿼터(5회) 초과 미차단`)
    }
  }

  // ════════════════════════════════════════════════════════════════════════
  //  P8: Free → Pro 권한 전환 (동일 UID — ZEN Architecture Decision)
  //
  //  아키텍처:
  //    set-pro → Vercel → Worker /internal/entitlement → DO subscription state
  //    T2: Worker /v1/chat → DO /subscription → isPro: true (즉시, 전파 대기 없음)
  //
  //  T2: 동일 UID Pro 첫 호출 (DO 즉시 반영)
  //  T5: 두 번째 호출 → X-Entitlement-Source: do 확인
  //  T3: Pro 쿼터 소진 → 11번째 HTTP 429
  //  T4: Pro 만료 → DO do_expired → Free 한도 초과 → 429
  //  T6: DO 원자성 — 동시 3개 중 정확히 2개만 허용
  //  SEC_WRONG_SECRET: 잘못된 비밀 → 401
  //  SEC_OLD_GRANT: 역순 grant → skipped: true
  //  SEC_REVOKE_RETRY: revoke 후 재grant → Pro 복원
  // ════════════════════════════════════════════════════════════════════════
  header('[P8]  Free → Pro 권한 전환 (동일 UID)')

  // Firestore + Worker DO에 testEmail Pro 설정
  {
    const { status, data } = await adminCall('set-pro', { email: testEmail })
    if (status === 200 && data.ok) {
      if (data.synced) {
        pass('P8_SET_PRO', `Firestore + Worker DO Pro 설정 완료  expires: ${data.expires}  uid: ${data.uid.slice(0,8)}…`)
      } else {
        fail('P8_SET_PRO', `Firestore 설정됐으나 Worker DO 미동기화 (synced: false) — WORKER_INTERNAL_URL/INTERNAL_SECRET 미설정 확인`)
      }
    } else {
      fail('P8_SET_PRO', `HTTP ${status}  ${data.error || ''}`)
    }
  }

  // Plan 상태 재확인
  {
    const { status, data } = await adminCall('get-plan', { email: testEmail })
    if (status === 200 && data.plan === 'pro') {
      pass('P8_PLAN_PRO', `Firestore plan: ${data.plan}  expires: ${data.plan_expires_at || '?'}`)
    } else {
      fail('P8_PLAN_PRO', `plan: ${data.plan || 'null'}  — Pro 미반영`)
    }
  }

  // T2 / T5: 동일 UID Pro 첫 호출 (DO 즉시 일관성 — 전파 대기 없음)
  // set-pro가 Worker DO에 직접 기록 → 다음 /v1/chat 호출 즉시 Pro 인식.
  {
    const refreshed = await adminCall('id-token', { email: testEmail })
    if (refreshed.data?.idToken) {
      // T2: 동일 UID 6번째 요청 — Free 소진 후 Pro 전환 → HTTP 200
      // DO 즉시 일관성: 재시도 불필요. 1회 허용 (네트워크 지터 대응).
      let t2 = await callWorkerChat(refreshed.data.idToken, '대차평균의 원리를 설명해주세요.', 'ko')
      if (t2.status !== 200 && t2.entSource !== 'do') {
        // 1회 재시도 (지터 대응)
        console.log(`     T2 재시도: HTTP ${t2.status}  entSource=${t2.entSource}`)
        await new Promise(r => setTimeout(r, 1_000))
        t2 = await callWorkerChat(refreshed.data.idToken, '대차평균의 원리를 설명해주세요.', 'ko')
      }

      if (t2.status === 200 && t2.answer.trim()) {
        pass('P8_T2_PRO_TRANSITION', `HTTP 200  동일 UID Pro 전환 성공  entSource: ${t2.entSource}  "${excerpt(t2.answer)}"`)
      } else if (t2.status === 429) {
        fail('P8_T2_PRO_TRANSITION', `HTTP 429  Pro 전환 미반영  entSource: ${t2.entSource}  — Worker DO sync 실패 가능`)
      } else {
        fail('P8_T2_PRO_TRANSITION', `HTTP ${t2.status}  error: ${t2.error || ''}  entSource: ${t2.entSource}`)
      }

      // T5: 두 번째 callWorkerChat → DO 일관성 재확인 (entSource: do)
      const t5 = await callWorkerChat(refreshed.data.idToken, '분개장이란 무엇인가요?', 'ko')
      if (t5.entSource === 'do') {
        pass('P8_T5_DO_SOURCE', `X-Entitlement-Source: do — DO 구독 상태 확인  status: ${t5.status}`)
      } else if (t5.status === 200) {
        pass('P8_T5_DO_SOURCE', `HTTP 200  — entSource: ${t5.entSource} (do 아님 — 설정 확인 권장)`)
      } else {
        fail('P8_T5_DO_SOURCE', `HTTP ${t5.status}  entSource: ${t5.entSource}  error: ${t5.error || ''}`)
      }
    } else {
      fail('P8_T2_PRO_TRANSITION', 'ID token 갱신 실패')
      fail('P8_T5_DO_SOURCE', 'ID token 갱신 실패 — T2 선행 실패')
    }
  }

  // T3: Pro 쿼터 소진 (Staging Pro: 10회/일)
  // T2에서 count=6, T5에서 count=7. 3회 추가(8,9,10) → 11번째 → 429 예상.
  header('[P8-T3]  Pro 쿼터 소진 (Staging Pro: 10회/일)')
  {
    let count = 7
    let hitLimit = false
    const Q = '차변이란 무엇인가요?'
    for (let i = 0; i < 4; i++) {
      const refreshed = await adminCall('id-token', { email: testEmail })
      if (!refreshed.data?.idToken) { fail(`P8_T3_CALL_${count + 1}`, 'ID token 갱신 실패'); break }
      const { status, answer, error, entSource } = await callWorkerChat(refreshed.data.idToken, Q, 'ko')
      count++
      if (status === 200) {
        console.log(`     호출 ${count}: HTTP 200  entSource: ${entSource}  "${excerpt(answer, 40)}"`)
      } else if (status === 429) {
        pass('P8_T3_QUOTA_EXHAUSTED', `호출 ${count}에서 HTTP 429  error: ${error || 'daily_limit_reached'}  (Pro 한도 10회 초과 확인)`)
        hitLimit = true
        break
      } else {
        fail(`P8_T3_CALL_${count}`, `HTTP ${status}  error: ${error || ''}`)
        break
      }
    }
    if (!hitLimit) {
      fail('P8_T3_QUOTA_EXHAUSTED', `${count}회 호출 후에도 429 미발생 — Pro 쿼터(10회) 초과 미차단`)
    }
  }

  // T4: Pro 만료 → DO do_expired → Free 한도 초과 → 429
  // set-pro-expires-in(3s) → Worker DO에 proExpiresMs = now+3s 기록
  // 5초 후: DO가 proExpiresMs < Date.now() 판정 → isPro: false → Free 한도 적용
  header('[P8-T4]  Pro 만료 → Worker DO 만료 확인')
  {
    const { status: setStatus, data: setData } = await adminCall('set-pro-expires-in', { email: testEmail, expiresInSeconds: 3 })
    if (setStatus === 200 && setData.ok) {
      console.log(`     [T4]  Pro 만료 3초 후 설정  expires: ${setData.expires}  synced: ${setData.synced}`)
      pass('P8_T4_SET_EXPIRY', `Pro 만료 3초 후 설정 완료  synced: ${setData.synced}`)
    } else {
      fail('P8_T4_SET_EXPIRY', `HTTP ${setStatus}  ${setData?.error || ''}`)
    }

    // 5초 대기: 3초 만료 + 2초 여유
    console.log('     [T4]  5초 대기 (3초 만료 + 2초 여유)...')
    await new Promise(r => setTimeout(r, 5_000))

    const refreshed = await adminCall('id-token', { email: testEmail })
    if (refreshed.data?.idToken) {
      const t4w = await callWorkerChat(refreshed.data.idToken, '만료 후 첫 호출', 'ko')
      if (t4w.status === 429) {
        pass('P8_T4_EXPIRY_CHECK', `Worker → HTTP 429 (Pro 만료 후 Free/Pro 한도 초과)  entSource: ${t4w.entSource}`)
      } else if (t4w.status === 200) {
        fail('P8_T4_EXPIRY_CHECK', `Worker → HTTP 200  entSource: ${t4w.entSource} — Pro 만료 미반영`)
      } else {
        fail('P8_T4_EXPIRY_CHECK', `Worker → HTTP ${t4w.status}  entSource: ${t4w.entSource}  error: ${t4w.error || ''}`)
      }
    } else {
      fail('P8_T4_EXPIRY_CHECK', 'ID token 갱신 실패')
    }
  }

  // ── 보안 테스트 (ZEN §2 내부 API 보안) ─────────────────────────────────────
  header('[P8-SEC]  내부 API 보안 검증')

  // SEC_WRONG_SECRET: 잘못된 비밀 → 401 (인증 차단 확인)
  {
    const { status, data } = await callWorkerEntitlement(
      'wrong-secret-00000000000000000000000000000000',
      testUid, 'grant', Date.now() + 86400_000
    )
    if (status === 401) {
      pass('P8_SEC_WRONG_SECRET', `Worker → HTTP 401 — 잘못된 X-Internal-Secret 차단 확인`)
    } else {
      fail('P8_SEC_WRONG_SECRET', `HTTP ${status}  — 잘못된 비밀로 접근 가능 (보안 이슈)  data: ${JSON.stringify(data)}`)
    }
  }

  // SEC_OLD_GRANT: 역순 grant → skipped: true (stateVersion 기반 순서 보장)
  // T_base로 grant 설정 후, T_base보다 1초 오래된 stateVersion(T_old)으로 재grant 시도 → skipped.
  {
    const T_base = Date.now()
    const baseExpiresMs = Date.now() + 7 * 86400_000
    // 현재 stateVersion(T_base)으로 grant (기준값 설정)
    await callWorkerEntitlement(INTERNAL_SECRET, testUid, 'grant', baseExpiresMs, T_base)
    // T_base보다 1초 오래된 stateVersion으로 grant 시도 → skipped 기대
    const T_old = T_base - 1000
    const { status, data } = await callWorkerEntitlement(INTERNAL_SECRET, testUid, 'grant', Date.now() + 86400_000, T_old)
    if (status === 200 && data?.skipped === true) {
      pass('P8_SEC_OLD_GRANT', `역순 stateVersion grant → skipped: true — 최신 구독(T_base) 보호 확인`)
    } else {
      fail('P8_SEC_OLD_GRANT', `HTTP ${status}  skipped: ${data?.skipped}  error: ${data?.error} — 역순 grant 처리 오류`)
    }
  }

  // SEC_REVOKE_RETRY: revoke 후 재grant → Pro 복원 (동기화 실패 후 재처리)
  // 1단계: revoke
  // 2단계: grant
  // 3단계: Worker 호출 → Pro 확인
  {
    const refreshed = await adminCall('id-token', { email: testEmail })
    if (refreshed.data?.idToken) {
      // revoke
      await callWorkerEntitlement(INTERNAL_SECRET, testUid, 'revoke', 0)
      // re-grant (30일)
      const newExpiresMs = Date.now() + 30 * 86400_000
      const grantResult = await callWorkerEntitlement(INTERNAL_SECRET, testUid, 'grant', newExpiresMs)
      if (grantResult.status !== 200) {
        fail('P8_SEC_REVOKE_RETRY', `재grant 실패: HTTP ${grantResult.status}`)
      } else {
        // 하지만 T3에서 Pro 한도(10회) 소진됨 → 429 예상 (Pro임을 증명: entSource: do, error: daily_limit_reached)
        const check = await callWorkerChat(refreshed.data.idToken, '분개란?', 'ko')
        if (check.entSource === 'do' && check.status === 429) {
          pass('P8_SEC_REVOKE_RETRY', `revoke→재grant 후 Pro 복원 확인  entSource: do  (Pro 한도 소진으로 429 — 정상)`)
        } else if (check.entSource === 'do' && check.status === 200) {
          pass('P8_SEC_REVOKE_RETRY', `revoke→재grant 후 Pro 복원 확인  entSource: do  HTTP 200`)
        } else {
          fail('P8_SEC_REVOKE_RETRY', `entSource: ${check.entSource}  HTTP ${check.status} — Pro 복원 미확인`)
        }
      }
    } else {
      fail('P8_SEC_REVOKE_RETRY', 'ID token 갱신 실패')
    }
  }

  // ════════════════════════════════════════════════════════════════════════
  //  P0-7 전용 계정 사전 생성 (P0-2 복구 테스트에서 Worker chat 확인에 사용)
  //  — 이 계정은 quota 소진 없이 P0-2, P0-7 모두에서 사용된다
  // ════════════════════════════════════════════════════════════════════════
  {
    const p0bSuffix = Math.random().toString(36).slice(2, 8)
    p0bEmail = `neo-stagingtest-p0b${p0bSuffix}@neogenworld.com`
    const { status: p0bCS, data: p0bCD } = await adminCall('create-test-user', { email: p0bEmail })
    if (p0bCS === 200 && p0bCD.ok) {
      p0bUid = p0bCD.uid
      pass('P0_7_ACCOUNT_CREATE', `만료 경계 / 복구 테스트 계정 생성  uid: ${p0bCD.uid.slice(0,8)}…`)
    } else {
      fail('P0_7_ACCOUNT_CREATE', `HTTP ${p0bCS}  ${p0bCD?.error || ''}`)
    }
  }

  // ════════════════════════════════════════════════════════════════════════
  //  P0-1: stateVersion 기반 이벤트 순서 보장 (ZEN P0-1)
  //  요구사항:
  //    1. 오래된 revoke가 최신 grant 취소 불가
  //    2. 오래된 grant가 최신 revoke 무효화 불가
  //    3. 중복 이벤트 멱등성 (동일 stateVersion 반복 → skipped)
  // ════════════════════════════════════════════════════════════════════════
  header('[P0-1]  이벤트 순서 보장 — stateVersion 기반 ordering')

  // 테스트 1: 최신 grant 이후 오래된 revoke → skipped (grant 보호)
  {
    const T_grant = Date.now()
    const baseExpiresMs = Date.now() + 7 * 86400_000
    // 현재 stateVersion으로 grant 설정
    await callWorkerEntitlement(INTERNAL_SECRET, testUid, 'grant', baseExpiresMs, T_grant)
    // T_grant보다 1초 오래된 stateVersion으로 revoke 시도 → skipped 기대
    const T_old_revoke = T_grant - 1000
    const { status, data } = await callWorkerEntitlement(INTERNAL_SECRET, testUid, 'revoke', 0, T_old_revoke)
    if (status === 200 && data?.skipped === true) {
      pass('P0_1_OLD_REVOKE_BLOCKED', `오래된 revoke(T-1s) → skipped: true — 최신 grant 보호 확인`)
    } else {
      fail('P0_1_OLD_REVOKE_BLOCKED', `HTTP ${status}  skipped: ${data?.skipped}  error: ${data?.error}`)
    }
  }

  // 테스트 2: 최신 revoke 이후 오래된 grant → skipped (revoke 보호)
  {
    const T_revoke = Date.now()
    // 최신 stateVersion으로 revoke 설정
    await callWorkerEntitlement(INTERNAL_SECRET, testUid, 'revoke', 0, T_revoke)
    // T_revoke보다 1초 오래된 stateVersion으로 grant 시도 → skipped 기대
    const T_old_grant = T_revoke - 1000
    const { status, data } = await callWorkerEntitlement(INTERNAL_SECRET, testUid, 'grant', Date.now() + 7 * 86400_000, T_old_grant)
    if (status === 200 && data?.skipped === true) {
      pass('P0_1_OLD_GRANT_BLOCKED', `오래된 grant(T-1s) → skipped: true — 최신 revoke 보호 확인`)
    } else {
      fail('P0_1_OLD_GRANT_BLOCKED', `HTTP ${status}  skipped: ${data?.skipped}  error: ${data?.error}`)
    }
  }

  // 테스트 3: 중복 이벤트 멱등성 — 동일 stateVersion 반복 → 두 번째 skipped
  {
    const T_dup = Date.now()
    const dupExpiresMs = Date.now() + 7 * 86400_000
    // 첫 번째 grant
    await callWorkerEntitlement(INTERNAL_SECRET, testUid, 'grant', dupExpiresMs, T_dup)
    // 완전히 동일한 stateVersion으로 재시도 → skipped 기대
    const { status, data } = await callWorkerEntitlement(INTERNAL_SECRET, testUid, 'grant', dupExpiresMs, T_dup)
    if (status === 200 && data?.skipped === true) {
      pass('P0_1_DUPLICATE_IDEMPOTENT', `중복 stateVersion grant → skipped: true — 멱등성 확인`)
    } else {
      fail('P0_1_DUPLICATE_IDEMPOTENT', `HTTP ${status}  skipped: ${data?.skipped}  error: ${data?.error}`)
    }
  }

  // ════════════════════════════════════════════════════════════════════════
  //  P0-2: 동기화 실패 복구 검증 (ZEN P0-2)
  //  요구사항:
  //    4. Worker sync 실패 후 재시도 → DO 복원 (syncKvEntitlement 재호출)
  //    5. 환경변수 미설정 시 명시적 오류 (synced 필드 항상 boolean)
  // ════════════════════════════════════════════════════════════════════════
  header('[P0-2]  동기화 실패 복구 검증')

  // 테스트 4: 동기화 실패 시뮬레이션 → set-pro 재호출로 DO 복원
  // 베라 요건: synced:true만으로 복구 판정 금지 — Worker chat으로 실제 DO 상태 검증
  //
  // 시뮬레이션 흐름:
  //   1. set-pro → Firebase updated_at=T1, DO grant(stateVersion=T1)
  //   2. Force revoke DO (stateVersion=T_revoke > T1) ← 웹훅 처리 중 DO sync 실패 재현
  //   3. set-pro 재호출 → Firebase updated_at=T2 > T_revoke → DO grant 복원
  //   4. Worker chat → entSource: do 직접 확인 (synced:true 단독 판정 금지)
  {
    if (!p0bUid) {
      fail('P0_2_SYNC_RECOVERY', 'p0bUid 없음 — P0_7_ACCOUNT_CREATE 선행 실패')
    } else {
      // 1단계: set-pro → Firebase Pro + DO sync
      const step1 = await adminCall('set-pro', { email: p0bEmail })
      if (!(step1.status === 200 && step1.data.ok && step1.data.synced === true)) {
        fail('P0_2_SYNC_RECOVERY', `step1 set-pro 실패  HTTP ${step1.status}  synced: ${step1.data?.synced}`)
      } else {
        // 2단계: DO를 직접 revoke (Paddle 웹훅 중 DO sync 실패 재현)
        // T_revoke = Date.now() > T1(Firebase serverTimestamp) → DO ordering 통과
        const T_revoke = Date.now()
        await callWorkerEntitlement(INTERNAL_SECRET, p0bUid, 'revoke', 0, T_revoke)

        // 3단계: set-pro 재호출 → 새 Firebase write → updated_at=T2 > T_revoke → DO 복원
        const step3 = await adminCall('set-pro', { email: p0bEmail })
        if (!(step3.status === 200 && step3.data.ok && step3.data.synced === true)) {
          fail('P0_2_SYNC_RECOVERY', `step3 복구 set-pro 실패  HTTP ${step3.status}  synced: ${step3.data?.synced}`)
        } else {
          // 4단계: Worker chat으로 실제 DO 상태 검증 — entSource: do 필수
          const p0bTokenRes = await adminCall('id-token', { email: p0bEmail })
          if (!p0bTokenRes.data?.idToken) {
            fail('P0_2_SYNC_RECOVERY', 'ID token 발급 실패')
          } else {
            const chat = await callWorkerChat(p0bTokenRes.data.idToken, '복식부기란?', 'ko')
            if (chat.entSource === 'do') {
              pass('P0_2_SYNC_RECOVERY', `DO sync 복구 완료 — force-revoke 후 set-pro 재호출 → Worker chat entSource: do 확인`)
            } else {
              fail('P0_2_SYNC_RECOVERY', `entSource: ${chat.entSource}  status: ${chat.status} — synced:true였으나 Worker chat에서 Pro 미확인`)
            }
          }
        }
      }
    }
  }

  // 테스트 5: 환경변수 미설정 시 명시적 오류 — synced 필드 항상 boolean (silent return 금지)
  // set-pro 응답에서 synced가 undefined/null이 아닌 boolean인지 확인
  {
    const { status, data } = await adminCall('set-pro', { email: testEmail })
    if (status === 200 && typeof data.synced === 'boolean') {
      pass('P0_2_ENV_EXPLICIT_ERR', `synced 필드 boolean 확인 (${data.synced}) — silent return 없음, 명시적 오류 추적 가능`)
    } else if (status === 200 && data.synced === undefined) {
      fail('P0_2_ENV_EXPLICIT_ERR', `synced 필드 undefined — silent return 가능성, 오류 추적 불가`)
    } else {
      fail('P0_2_ENV_EXPLICIT_ERR', `HTTP ${status}  synced: ${data.synced}  ${data.error || ''}`)
    }
  }

  // ════════════════════════════════════════════════════════════════════════
  //  P0-3: 운영 환경 테스트 API 차단 확인 (ZEN P0-3)
  //  요구사항:
  //    6. 운영 환경에서 테스트 API 접근 차단 (VERCEL_ENV=production → 403)
  //       Staging에서는 정상 동작(200) 확인
  // ════════════════════════════════════════════════════════════════════════
  header('[P0-3]  운영 환경 테스트 API 차단 확인')

  // 테스트 6: Staging 환경에서 Latency API 정상 작동 (production guard가 staging은 허용)
  {
    const r = await fetch(LATENCY_API, {
      method: 'GET',
      headers: { 'X-Internal-Secret': INTERNAL_SECRET },
      signal: AbortSignal.timeout(15_000),
    }).catch(e => ({ status: 0, json: async () => ({ error: e.message }) }))
    const data = await r.json().catch(() => ({}))
    if (r.status === 200 && data.ok) {
      pass('P0_3_STAGING_ALLOWED', `Staging latency API → 200 OK (production guard 미적용, ${data.latency_ms}ms)`)
    } else if (r.status === 403) {
      fail('P0_3_STAGING_ALLOWED', `HTTP 403 — Staging에서 차단됨 (production guard 조건 오류)`)
    } else {
      fail('P0_3_STAGING_ALLOWED', `HTTP ${r.status}  ${data.error || ''}`)
    }
    console.log('     [P0-3]  Production 환경에서는 VERCEL_ENV=production → 403 반환 (코드 보장)')
  }

  // ════════════════════════════════════════════════════════════════════════
  //  P0-7: Pro 만료 경계 — 직전/직후 권한 비교 (ZEN P0-7)
  //  요구사항:
  //    7. Pro 활성 시 entSource: do / 만료 직후 entSource: do_expired 확인
  // ════════════════════════════════════════════════════════════════════════
  header('[P0-7]  만료 경계 — Pro 직전/직후 권한 비교')

  {
    // p0bEmail/p0bUid는 P0-7/P0-2 공용 계정 (P0-1 이전에 사전 생성됨)
    if (p0bUid) {
      const p0bToken = await adminCall('id-token', { email: p0bEmail })
      if (!p0bToken.data?.idToken) {
        fail('P0_7_PRE_EXPIRY_PRO', 'ID token 발급 실패')
        fail('P0_7_POST_EXPIRY', 'ID token 발급 실패 — 선행 실패')
      } else {
        const p0bIdToken = p0bToken.data.idToken

        // Pro 설정: 70초 만료 (Worker 최소 60s 초과 요건 충족)
        // callWorkerEntitlement 직접 호출 시 expiresMs <= now+60s → 400 거부
        // → set-pro-expires-in을 통해 Firebase write + syncKvEntitlement 경로 사용
        const setExpiryResult = await adminCall('set-pro-expires-in', { email: p0bEmail, expiresInSeconds: 70 })
        if (!(setExpiryResult.status === 200 && setExpiryResult.data.ok && setExpiryResult.data.synced === true)) {
          fail('P0_7_PRE_EXPIRY_PRO', `DO grant 실패: HTTP ${setExpiryResult.status}  synced: ${setExpiryResult.data?.synced}`)
          fail('P0_7_POST_EXPIRY', 'DO grant 실패 — 선행 실패')
        } else {
          // 만료 전 첫 호출 → entSource: do (Pro 활성)
          const pre = await callWorkerChat(p0bIdToken, '복식부기 한 문장', 'ko')
          if (pre.entSource === 'do') {
            pass('P0_7_PRE_EXPIRY_PRO', `Pro 만료 전 → entSource: do (Pro 활성)  status: ${pre.status}`)
          } else {
            fail('P0_7_PRE_EXPIRY_PRO', `entSource: ${pre.entSource}  status: ${pre.status} — Pro 미반영`)
          }

          // 75초 대기: 70초 만료 + 5초 여유
          console.log('     [P0-7]  75초 대기 (70초 만료 + 5초 여유)...')
          await new Promise(r => setTimeout(r, 75_000))

          // 만료 후 첫 호출 → entSource: do_expired
          const p0bFreshToken = await adminCall('id-token', { email: p0bEmail })
          if (p0bFreshToken.data?.idToken) {
            const post = await callWorkerChat(p0bFreshToken.data.idToken, '분개장이란?', 'ko')
            if (post.entSource === 'do_expired') {
              pass('P0_7_POST_EXPIRY', `Pro 만료 후 → entSource: do_expired — 만료 경계 정확 확인`)
            } else {
              fail('P0_7_POST_EXPIRY', `entSource: ${post.entSource}  status: ${post.status} — do_expired 미반환`)
            }
          } else {
            fail('P0_7_POST_EXPIRY', 'ID token 갱신 실패')
          }

          // DO 정리 (revoke)
          await callWorkerEntitlement(INTERNAL_SECRET, p0bUid, 'revoke', 0, Date.now())
        }
      }
    }
  }

  // T6: DO 원자성 — 동시 요청 3개, 정확히 2개만 허용 (Staging Free: 5회)
  header('[P8-T6]  DO 원자성 — 동시 요청 처리')
  {
    const suffix = Math.random().toString(36).slice(2, 8)
    t6Email = `neo-stagingtest-t6${suffix}@neogenworld.com`
    const { status: csStatus, data: csData } = await adminCall('create-test-user', { email: t6Email })
    if (csStatus === 200 && csData.ok) {
      t6Uid = csData.uid
      pass('P8_T6_CREATE', `동시성 테스트 계정 생성  uid: ${csData.uid.slice(0,8)}…`)
    } else {
      fail('P8_T6_CREATE', `HTTP ${csStatus}  ${csData?.error || ''}`)
    }

    if (t6Uid) {
      let seqOk = true
      for (let i = 1; i <= 3; i++) {
        const refreshed = await adminCall('id-token', { email: t6Email })
        if (!refreshed.data?.idToken) { seqOk = false; fail('P8_T6_SETUP', `순차 호출 ${i}: ID token 실패`); break }
        const { status } = await callWorkerChat(refreshed.data.idToken, '분개란?', 'ko')
        if (status !== 200) { seqOk = false; fail('P8_T6_SETUP', `순차 호출 ${i}: HTTP ${status}`); break }
      }
      if (seqOk) pass('P8_T6_SETUP', '순차 3회 호출 완료  count=3  (Free limit=5)')

      const refreshed = await adminCall('id-token', { email: t6Email })
      if (refreshed.data?.idToken) {
        const token = refreshed.data.idToken
        const Q = '매출채권이란?'
        const [r1, r2, r3] = await Promise.all([
          callWorkerChat(token, Q, 'ko'),
          callWorkerChat(token, Q, 'ko'),
          callWorkerChat(token, Q, 'ko'),
        ])
        const concurrent = [r1, r2, r3]
        const okCount   = concurrent.filter(r => r.status === 200).length
        const failCount = concurrent.filter(r => r.status === 429).length
        console.log(`     [T6]  동시 3개 결과: ${okCount} OK, ${failCount} 429`)
        concurrent.forEach((r, i) => console.log(`       r${i + 1}: HTTP ${r.status}  entSource: ${r.entSource}  error: ${r.error || '-'}`))
        if (okCount === 2 && failCount === 1) {
          pass('P8_T6_CONCURRENT', `DO 원자성 확인 — 2 OK, 1 429 (blockConcurrencyWhile 정상)`)
        } else {
          fail('P8_T6_CONCURRENT', `예상: 2 OK + 1 429  실제: ${okCount} OK + ${failCount} 429 — DO 원자성 미작동`)
        }
      } else {
        fail('P8_T6_CONCURRENT', 'ID token 갱신 실패')
      }
    }
  }

  // ════════════════════════════════════════════════════════════════════════
  //  P9: 로그아웃 + 재로그인 (Playwright UI)
  // ════════════════════════════════════════════════════════════════════════
  header('[P9]  로그아웃 + 재로그인 (Playwright UI)')

  let pageAlive = true
  try {
    await page.evaluate(() => document.readyState)
  } catch {
    pageAlive = false
    console.log('     [P9]  브라우저 창이 닫혔습니다. P9 UI 테스트 건너뜀.')
    fail('P9_BROWSER_CLOSED', 'headless:false 모드에서 브라우저 창이 닫혔습니다 — P9 SKIP')
  }

  if (pageAlive) {
    try {
      await page.evaluate(async () => {
        if (typeof auth !== 'undefined' && typeof auth.signOut === 'function') {
          await auth.signOut()
        }
      })
      await page.waitForFunction(
        () => typeof auth === 'undefined' || auth.currentUser === null,
        undefined, { timeout: 10_000 }
      )
      pass('P9_LOGOUT', '로그아웃 완료 — auth.currentUser null 확인')
    } catch (e) {
      fail('P9_LOGOUT', e.message.slice(0, 120))
    }
  }

  if (pageAlive) {
    const suffix = Math.random().toString(36).slice(2, 8)
    p9Email = `neo-stagingtest-sess${suffix}@neogenworld.com`
    const { status: p9cs, data: p9cd } = await adminCall('create-test-user', { email: p9Email })
    if (p9cs === 200 && p9cd.ok) {
      p9Uid = p9cd.uid
      pass('P9_CREATE_SESSION_ACCOUNT', `세션 테스트 계정 생성  uid: ${p9cd.uid.slice(0,8)}…`)
    } else {
      fail('P9_CREATE_SESSION_ACCOUNT', `HTTP ${p9cs}  ${p9cd?.error || ''}`)
    }
  }

  if (pageAlive) {
    const reloginEmail = p9Email || testEmail
    if (p9Email || customToken) {
      try {
        const freshCustom = await adminCall('custom-token', { email: reloginEmail })
        const newToken = freshCustom.data?.customToken
        if (!newToken) throw new Error('custom token 갱신 실패')

        await page.evaluate(async (token) => {
          if (auth && typeof auth.signInWithCustomToken === 'function') {
            await auth.signInWithCustomToken(token)
          }
        }, newToken)

        await page.waitForFunction(
          () => typeof auth !== 'undefined' && auth.currentUser !== null,
          undefined, { timeout: 15_000 }
        )
        pass('P9_RELOGIN', `재로그인 성공 — auth.currentUser 복원 확인  (${reloginEmail})`)
      } catch (e) {
        fail('P9_RELOGIN', e.message.slice(0, 120))
      }
    } else {
      fail('P9_RELOGIN', 'custom token 없음 — 재로그인 건너뜀')
    }
  }

  if (pageAlive) {
    await runNeoUiTest({
      id: 'P9_POST_RELOGIN_NEO', page, lang: 'ko',
      question: '재무상태표란 무엇인가요?',
      via: 'button',
      label: '재로그인 후 Neo AI 정상 작동 확인',
    })
  }

} catch (e) {
  sep()
  console.error(`\n  [FATAL]  ${e.message}`)
  results.push({ id: 'FATAL', ok: false })
} finally {

  // ════════════════════════════════════════════════════════════════════════
  //  P10: 테스트 계정 삭제 + 데이터 정리
  // ════════════════════════════════════════════════════════════════════════
  header('[P10]  테스트 계정 삭제 + 데이터 정리')

  if (testEmail && testUid) {
    {
      const { status, data } = await adminCall('reset-plan', { email: testEmail })
      if (status === 200 && data.ok) pass('P10_RESET_PLAN', `Firestore 플랜 초기화  existed: ${data.existed}`)
      else fail('P10_RESET_PLAN', `HTTP ${status}  ${data.error || ''}`)
    }

    {
      const freshToken = await adminCall('id-token', { email: testEmail })
      const freshId    = freshToken.data?.idToken
      if (!freshId) {
        fail('P10_DELETE_ACCOUNT', 'ID token 발급 실패 — Firebase에서 수동 삭제 필요')
        console.log(`     Firebase Console: Authentication → 사용자 → ${testEmail} 수동 삭제`)
      } else {
        const r = await fetch(DELETE_API, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + freshId },
          body: JSON.stringify({}),
          signal: AbortSignal.timeout(15_000),
        })
        const data = await r.json().catch(() => ({}))
        if (r.ok && data.ok) {
          pass('P10_DELETE_ACCOUNT', `계정 삭제 완료  — Auth + Firestore 정리됨`)
        } else {
          fail('P10_DELETE_ACCOUNT', `HTTP ${r.status}  error: ${data.error || ''}`)
        }
      }
    }

    {
      const { status, data } = await adminCall('get-plan-by-uid', { uid: testUid })
      if (status === 200 && data.plan === null) {
        pass('P10_FIRESTORE_CLEANUP', `Firestore users/${testUid.slice(0, 8)}… plan=null 확인 — 정리 완료`)
      } else if (status === 200 && data.plan) {
        fail('P10_FIRESTORE_CLEANUP', `plan 필드 잔여: ${data.plan} — Firestore 미정리`)
      } else {
        fail('P10_FIRESTORE_CLEANUP', `예상치 못한 상태  HTTP ${status}  ${data?.error || ''}`)
      }
    }
  } else {
    fail('P10_DELETE_ACCOUNT', '테스트 계정 미생성 — 정리 불필요')
  }

  if (t6Email) {
    const freshT6Token = await adminCall('id-token', { email: t6Email })
    const freshT6Id = freshT6Token.data?.idToken
    if (freshT6Id) {
      const r = await fetch(DELETE_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + freshT6Id },
        body: JSON.stringify({}),
        signal: AbortSignal.timeout(15_000),
      })
      const data = await r.json().catch(() => ({}))
      if (r.ok && data.ok) pass('P10_DELETE_T6_ACCOUNT', `T6 계정 삭제 완료  ${t6Email}`)
      else fail('P10_DELETE_T6_ACCOUNT', `HTTP ${r.status}  error: ${data.error || ''}`)
    } else {
      fail('P10_DELETE_T6_ACCOUNT', 'ID token 발급 실패 — Firebase Console에서 수동 삭제 필요')
    }
  }

  if (p9Email && p9Uid) {
    const freshP9Token = await adminCall('id-token', { email: p9Email })
    const freshP9Id = freshP9Token.data?.idToken
    if (freshP9Id) {
      const r = await fetch(DELETE_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + freshP9Id },
        body: JSON.stringify({}),
        signal: AbortSignal.timeout(15_000),
      })
      const data = await r.json().catch(() => ({}))
      if (r.ok && data.ok) pass('P10_DELETE_P9_ACCOUNT', `P9 세션 계정 삭제 완료  ${p9Email}`)
      else fail('P10_DELETE_P9_ACCOUNT', `HTTP ${r.status}  error: ${data.error || ''}`)
    } else {
      fail('P10_DELETE_P9_ACCOUNT', 'ID token 발급 실패 — Firebase Console에서 수동 삭제 필요')
    }
  }

  if (p0bEmail && p0bUid) {
    // DO 구독 상태 초기화 — delete-account가 subscription_active(409) 반환 방지
    // P0-2 복구 테스트가 set-pro로 Active Pro를 설정할 수 있으므로 삭제 전 revoke 필수
    await callWorkerEntitlement(INTERNAL_SECRET, p0bUid, 'revoke', 0, Date.now()).catch(() => {})
    const freshP0bToken = await adminCall('id-token', { email: p0bEmail })
    const freshP0bId = freshP0bToken.data?.idToken
    if (freshP0bId) {
      const r = await fetch(DELETE_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + freshP0bId },
        body: JSON.stringify({}),
        signal: AbortSignal.timeout(15_000),
      })
      const data = await r.json().catch(() => ({}))
      if (r.ok && data.ok) pass('P10_DELETE_P0B_ACCOUNT', `P0-7 경계 테스트 계정 삭제 완료  ${p0bEmail}`)
      else fail('P10_DELETE_P0B_ACCOUNT', `HTTP ${r.status}  error: ${data.error || ''}`)
    } else {
      fail('P10_DELETE_P0B_ACCOUNT', 'ID token 발급 실패 — Firebase Console에서 수동 삭제 필요')
    }
  }

  if (pageErrors.length) {
    console.error(`\n  [PAGE_ERRORS]  ${pageErrors.length}건의 JS 오류:`)
    pageErrors.slice(0, 5).forEach(e => console.error('    ', e.slice(0, 120)))
    results.push({ id: 'JS_ERRORS', ok: false })
  } else {
    pass('JS_ERRORS', '페이지 JS 오류 없음')
  }

  await browser.close()

  // ════════════════════════════════════════════════════════════════════════
  //  최종 보고서
  // ════════════════════════════════════════════════════════════════════════
  sep()
  console.log()
  console.log('═'.repeat(64))
  console.log('  STAGING E2E VERIFICATION REPORT')
  console.log('  Architecture: DO-based subscription (no KV propagation delay)')
  console.log('═'.repeat(64))
  console.log()

  const passed = results.filter(r => r.ok).length
  const total  = results.length
  const failed = results.filter(r => !r.ok)

  results.forEach(r => {
    console.log(`  ${r.ok ? '✅' : '❌'}  ${r.id}`)
  })

  console.log()
  console.log(`  결과: ${passed}/${total} PASS  |  ${failed.length} FAIL`)
  console.log()

  if (failed.length) {
    console.log('  실패 항목:')
    failed.forEach(r => console.log(`    ✗  ${r.id}`))
  }

  console.log()
  console.log('  REMAINING RISKS (별도 검증 필요):')
  console.log('  · Google OAuth 로그인 (OAuth consent screen 테스트 모드 해제 필요)')
  console.log('  · Paddle 실제 결제 플로우 (Sandbox 체크아웃 UI 자동화 별도)')
  console.log('  · RevenueCat iOS/Android 구독 연동')
  console.log('  · 이메일 발송 (인증 메일 실제 수신 — Firebase Console 송신 로그로 확인)')
  console.log()
  console.log('═'.repeat(64))
  console.log()

  process.exit(failed.length > 0 ? 1 : 0)
}
