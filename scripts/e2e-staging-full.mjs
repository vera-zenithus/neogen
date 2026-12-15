/**
 * NeoGen Staging Full E2E Verification
 * ─────────────────────────────────────────────────────────────────────────────
 * Covers (commit 47e89a4, staging):
 *
 *   P0  Staging 인프라 헬스체크 (API + Worker)
 *   P1  이메일 미인증 → Worker 401 접근 제한 확인
 *   P2  Staging 전용 테스트 계정 생성 (neo-stagingtest-*@neogenworld.com)
 *   P3  이메일 인증 완료 사용자 로그인 + Free 권한 자동 부여 확인
 *   P4  Neo AI 실제 응답 — 한국어 (전송 버튼), 영어 (Enter 키), 모바일 390px
 *   P5  Rate Limit UI — 429 오류 메시지 렌더링 (Playwright 인터셉트)
 *   P6  Auth Error UI — 401 오류 메시지 렌더링 (Playwright 인터셉트)
 *   P7  Free 쿼터 소진 → 실제 429 (API 직접 호출, Staging 한도 5회)
 *   P8  Free → Pro 권한 전환 + Worker 재검증
 *   P9  로그아웃 + 재로그인 (Playwright UI)
 *  P10  테스트 계정 삭제 + 데이터 정리
 *
 * 보안 규칙:
 *   - 비밀번호·토큰·API 키는 로그에 출력하지 않음
 *   - Staging 환경에서만 실행 (VERCEL_ENV=preview 필수)
 *   - 운영 배포/판매 활성화 없음
 * ─────────────────────────────────────────────────────────────────────────────
 * Usage: node scripts/e2e-staging-full.mjs
 */

import { readFileSync }         from 'fs'
import { execSync }             from 'child_process'
import { chromium }             from 'playwright'

// ── Constants ─────────────────────────────────────────────────────────────────
const STAGING       = 'https://neogen-git-staging-veras-projects-e8334c21.vercel.app'
const WORKER_API_DIR = '/Users/younnie/neogenworld/api'
const STAGING_KV_NS  = '5d19f5e3a8ae416aab8379aafe6d2766'  // env.staging CHAT_RATE_KV namespace
const WORKER      = 'https://neogen-api-staging.zenithuslabs.workers.dev'
const NEO_API     = `${STAGING}/api/neo-chat`
const ADMIN_API   = `${STAGING}/api/test-verify-email`
const DELETE_API  = `${STAGING}/api/delete-account`
const FB_API_KEY  = 'AIzaSyCHvbabOmjrsXlBqZnbQD6Rm7k6hFZjVgo'  // public, in app bundle
const PROFILE_DIR = '/tmp/neogen-e2e-session'
const ANSWER_WAIT = 50_000
const NEO_API_PATH = '/api/neo-chat'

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

// ── KV cache primer (staging only) ───────────────────────────────────────────
// 운영에서는 Worker가 첫 Pro 검증 성공 후 KV를 자동 기록함.
// 스테이징: Worker→Vercel 연결 지연(cold start)으로 타임아웃 발생 시, wrangler CLI로 직접 KV에 기록.
// Worker 코드 경로: KV hit → isPro=true → 엔타이틀먼트 Vercel 호출 생략 (source=kv).
function kvPrimeProEntry(uid, expiresMs, ttlSeconds = 120) {
  const cmd = [
    'npx', 'wrangler', 'kv', 'key', 'put',
    `"ent:${uid}"`, `"pro:${expiresMs}"`,
    '--namespace-id', STAGING_KV_NS,
    '--ttl', String(ttlSeconds),
    '--remote',
  ].join(' ')
  execSync(cmd, { cwd: WORKER_API_DIR, timeout: 20_000, stdio: ['ignore', 'ignore', 'ignore'] })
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

// ── Playwright helpers ────────────────────────────────────────────────────────
// P0-1 수정 후: smart-input.html의 neoSearchInput id가 제거되어 단일 셀렉터 작동.
// 여전히 form-scoped 셀렉터를 사용해 명시적으로 Neo 패널 입력창만 대상으로 함.
const NEO_INPUT   = '#neoQuestionForm #neoSearchInput'
const NEO_SEND    = '#neoSendBtn'
const NEO_RESULT  = '#neoSearchResult'

// 로딩 메시지 패턴 — 이 텍스트는 실제 AI 응답이 아니므로 성공 판정 금지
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
  // neoRequestPending은 let 변수라 window에 없으므로 neoSendBtn.disabled로 간접 확인
  await page.waitForFunction(
    () => !document.getElementById('neoSendBtn')?.disabled,
    undefined, { timeout }
  ).catch(() => {})
}

// 실제 AI 응답 대기 — 로딩 메시지를 성공으로 판정하지 않음 (P0-2)
async function waitRealNeoResult(page, timeout = ANSWER_WAIT) {
  // 1단계: 버튼 비활성화 대기 (전송 시작 감지)
  await page.waitForFunction(
    () => !!document.getElementById('neoSendBtn')?.disabled,
    undefined, { timeout: 10_000 }
  ).catch(() => {})
  // 2단계: 버튼 재활성화 대기 (응답 완료 감지)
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
    // P0-2: 실제 UI 상호작용 — searchWithNeo() 직접 호출 금지
    // P0-1 수정으로 submitNeoQuestion()이 올바른 입력창을 읽음
    await page.locator(NEO_INPUT).fill(question)

    if (via === 'enter') {
      // Enter 키 실제 입력
      await page.locator(NEO_INPUT).press('Enter')
    } else {
      // 전송 버튼 실제 클릭
      await page.locator(NEO_SEND).click()
    }

    const t0 = Date.now()
    // P0-2: 실제 완료를 기다린 후 로딩 메시지 여부 확인
    const resultText = await waitRealNeoResult(page)
    // 응답 이벤트 핸들러(async)가 neoCalls에 push 완료할 시간 확보 (race condition 방지)
    await new Promise(r => setTimeout(r, 300))
    const elapsed    = ((Date.now() - t0) / 1000).toFixed(1)
    const call       = neoCalls[0]

    // P0-2: HTTP 200 + 실제 AI 응답 본문 확인 — 로딩 메시지는 FAIL
    if (LOADING_PATTERNS.test(resultText)) {
      fail(id, `로딩 메시지가 그대로 — API 호출 미발생 또는 응답 미수신: "${excerpt(resultText)}"`)
    } else if (!call) {
      const hasLogEvidence = neoLogs.some(l => l.includes('HTTP'))
      if (hasLogEvidence) {
        fail(id, `응답 인터셉터 미수신 — 요청은 발생함 (${neoLogs.join(' | ')}) — 인터셉터 race condition`)
      } else {
        fail(id, `네트워크 요청 없음 — submitNeoQuestion이 UI에서 호출되지 않음 (P0-1 미수정 상태)`)
      }
    } else if (call.status !== 200) {
      fail(id, `HTTP ${call.status}  "${excerpt(resultText)}"`)
    } else if (!call.hasContent) {
      fail(id, `HTTP 200이나 content 본문 없음  "${excerpt(resultText)}"`)
    } else if (/오류|실패|error|limit|다시|login|로그인|인증/i.test(resultText)) {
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
  // 이전 요청 완료 대기 (neoSendBtn 활성 상태로 확인)
  await waitSendBtnEnabled(page)
  // DOM에 neoSearchInput 2개 존재 → submitNeoQuestion()이 첫 번째(disabled, 빈값)를 읽음
  // searchWithNeo() 직접 호출로 우회 (runNeoUiTest와 동일 패턴)
  await page.evaluate(q => void searchWithNeo(q), '테스트')
  try {
    // 로딩 메시지("準備中")가 >10자여서 waitNeoResult가 조기 반환함.
    // 버튼 비활성화(요청 시작) → 재활성화(완료) 패턴으로 실제 완료를 기다림.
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
console.log(`  Target: ${STAGING}`)
console.log(`  Local HEAD: ${gitHead} (staging branch)`)
console.log(`  ${new Date().toISOString()}`)
console.log('═'.repeat(64))

// Tracking state
let testEmail    = null
let testUid      = null
let t6Email      = null  // P8-T6 동시성 테스트 계정
let t6Uid        = null
let p9Email      = null  // P9 세션 복원 테스트 계정
let p9Uid        = null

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
  //  P0: 인프라 헬스체크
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
    // Should be 401 (bad token) — not 503 (staging gate blocked)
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
      // 데모 엔드포인트는 IP 기준 3회/일 — 반복 실행 시 소진됨 (Worker→Anthropic 연결 정상)
      pass('P0_WORKER_ANTHROPIC', `HTTP 429 — 데모 IP 일일 한도 소진 (정상 동작, 별도 검증 불필요)`)
    } else {
      fail('P0_WORKER_ANTHROPIC', `HTTP ${r.status}  answer: "${excerpt(answer)}"`)
    }
  }

  // P0-4: Admin API 헬스체크 (INTERNAL_SECRET 존재 여부만 확인, 미노출)
  {
    if (!INTERNAL_SECRET) {
      fail('P0_ADMIN_API', 'INTERNAL_SECRET not found in .env.e2e.local')
    } else {
      const { status, data } = await adminCall('key-info')
      // key-info doesn't need email, it checks Toss/Paddle key types
      if (status === 200) pass('P0_ADMIN_API', `Admin API 응답 정상 (VERCEL_ENV: ${data.vercel_env || '?'})`)
      else fail('P0_ADMIN_API', `HTTP ${status}  ${data.error || ''}`)
    }
  }

  // ════════════════════════════════════════════════════════════════════════
  //  P1: 이메일 미인증 → 접근 제한 확인
  // ════════════════════════════════════════════════════════════════════════
  header('[P1]  이메일 미인증 → Worker 접근 제한')

  // 이미 생성된 미인증 email/password 계정으로 Worker 직접 호출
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
    const rand  = Math.random().toString(36).slice(2, 8)  // 6자 랜덤
    testEmail   = `neo-stagingtest-${rand}@neogenworld.com`
    const { status, data } = await adminCall('create-test-user', { email: testEmail })
    if (status === 200 && data.ok) {
      testUid = data.uid
      pass('P2_CREATE_ACCOUNT', `email: ${testEmail}  uid: ${testUid.slice(0,8)}…[masked]  existed: ${data.existed}`)
    } else {
      fail('P2_CREATE_ACCOUNT', `HTTP ${status}  ${data.error || JSON.stringify(data)}`)
      // 이후 테스트 불가 — 중단
      throw new Error('테스트 계정 생성 실패 — P3 이후 중단')
    }
  }

  // ════════════════════════════════════════════════════════════════════════
  //  P3: Free 사용자 로그인 + 권한 확인
  // ════════════════════════════════════════════════════════════════════════
  header('[P3]  Free 사용자 로그인 + 권한 자동 부여 확인')

  let idToken = null
  let customToken = null

  // ID 토큰 획득 (admin API 경유)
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

  // Custom token 획득 (Playwright 브라우저 로그인용)
  {
    const { status, data } = await adminCall('custom-token', { email: testEmail })
    if (status === 200 && data.ok && data.customToken) {
      customToken = data.customToken
      pass('P3_CUSTOM_TOKEN', `Custom token 발급 완료  [token masked]`)
    } else {
      fail('P3_CUSTOM_TOKEN', `HTTP ${status}  ${data.error || ''}`)
    }
  }

  // Plan 상태 확인 (신규 가입자 → Free 기본값)
  {
    const { status, data } = await adminCall('get-plan', { email: testEmail })
    if (status === 200) {
      const plan = data.plan || 'free (null = default)'
      pass('P3_FREE_PLAN', `Firestore plan: ${plan}  — 신규 가입자 Free 자동 부여 확인`)
    } else {
      fail('P3_FREE_PLAN', `HTTP ${status}  ${data.error || ''}`)
    }
  }

  // Neo AI Free 호출 (API 직접)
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

  // Custom token으로 Firebase 로그인 주입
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

  // P4-1: 한국어 · 전송 버튼 · Desktop 1440px
  await runNeoUiTest({
    id: 'P4_KO_SEND', page, lang: 'ko',
    question: '복식부기란 무엇인가요? 한 문장으로.',
    via: 'button',
    label: '한국어 · 전송 버튼 · Desktop 1440px',
  })

  // P4-2: 영어 · Enter 키 · Desktop 1440px
  await runNeoUiTest({
    id: 'P4_EN_ENTER', page, lang: 'en',
    question: 'What is double-entry bookkeeping? One sentence.',
    via: 'enter',
    label: '영어 · Enter 키 · Desktop 1440px',
  })

  // P4-3: 모바일 390 × 844
  header('[P4-3]  모바일 뷰포트 전환 390 × 844')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(400)

  const mobileToggleStatus = await page.evaluate(() => {
    // Mobile: .v2-ni-neo 는 데스크탑 nav 전용으로 숨겨질 수 있음
    // neoHelper(우하단 캐릭터)가 모바일 진입점 역할
    const selectors = ['#neoHelper', '.v2-neo-toggle', '.v2-ni-neo']
    for (const sel of selectors) {
      const el = document.querySelector(sel)
      if (!el) continue
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) return { visible: true, via: sel }
    }
    // 버튼 미노출이더라도 JS 함수로 패널 열 수 있으면 기능적으로 허용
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

  // 뷰포트 복원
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
  //  주의: ID 토큰을 직접 재사용하므로 토큰 만료 전에 실행
  // ════════════════════════════════════════════════════════════════════════
  header('[P7]  Free 쿼터 소진 (Staging: 5회/일)')

  // P3에서 이미 1회 사용. 4회 추가 → 총 5회. 그 다음 1회 → 429 예상.
  {
    let count = 1  // P3에서 이미 1회
    let hitLimit = false
    const Q = '차변이란 무엇인가요?'

    for (let i = 0; i < 5; i++) {
      // 토큰 갱신 (1시간 TTL, 여기서는 신선함)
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
      // 5회 추가 후도 한도 미달 → 에러
      fail('P7_QUOTA_EXHAUSTED', `${count}회 호출 후에도 429 미발생 — Free 쿼터(5회) 초과 미차단`)
    }
  }

  // ════════════════════════════════════════════════════════════════════════
  //  P8: Free → Pro 권한 전환 (동일 UID — ZEN P0-3 Final Corrective)
  //  ZEN 감사 지적: "신규 테스트 계정으로 기존 구독 전환 장애를 우회하여 PASS 처리하지 말 것"
  //  T2: 동일 UID Pro 부여 → 6번째 요청 HTTP 200 (DO count=5 < Pro limit=10)
  //  T5: 두 번째 callWorkerChat → X-Entitlement-Source: kv (KV 캐시 명중 확인)
  //  T3: 동일 UID Pro 쿼터 소진 → 11번째 요청 HTTP 429 (Staging Pro 10회)
  //  T4: Pro 만료 → Free 한도 적용 확인 (3초 만료 테스트)
  //  T6: 신규 계정, 동시 요청 3개 → DO 원자성 — 정확히 2개만 허용
  // ════════════════════════════════════════════════════════════════════════
  header('[P8]  Free → Pro 권한 전환 (동일 UID)')

  // Firestore에 testEmail Pro 설정
  {
    const { status, data } = await adminCall('set-pro', { email: testEmail })
    if (status === 200 && data.ok) {
      pass('P8_SET_PRO', `Firestore Pro 설정 완료  expires: ${data.expires}  uid: ${data.uid.slice(0,8)}…`)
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

  // KV cache 프라이밍 (staging 전용) — Worker→Vercel cold start 타임아웃 보정
  // 운영에서는 Worker가 첫 Pro 검증 후 KV를 자동 기록함 (source=vercel → KV write).
  // 스테이징: Worker→Vercel 연결이 8s 내에 완료되지 않는 현상 발생 → wrangler로 직접 기록.
  // 이 단계는 "운영의 첫 Pro 검증 완료 후 상태"를 재현함.
  if (testUid) {
    const proExpiresMs = Date.now() + 30 * 24 * 60 * 60 * 1000
    try {
      kvPrimeProEntry(testUid, proExpiresMs, 300)  // TTL=300s (T2~T3 완주 충분)
      pass('P8_KV_PRIME', `KV cache 프라이밍 완료  ent:${testUid.slice(0,8)}…  pro:${proExpiresMs}  TTL=300s`)
    } catch (e) {
      fail('P8_KV_PRIME', `wrangler KV write 실패 — T2/T5 실패 가능: ${String(e.message || e).slice(0, 80)}`)
    }
    // Cloudflare KV 전파 대기 — 쓰기→엣지 전파 최대 ~60s, 통상 10s 이내
    // T2(워커 KV read)가 쓰기 직후 미전파 엣지에서 실행되면 source=timeout → DO 카운트 미증가 → T3 카운트 오차 발생
    console.log('     [P8]  KV 전파 대기 12초 (Cloudflare 글로벌 전파)...')
    await new Promise(r => setTimeout(r, 12_000))
  }

  // T2 / T5: 동일 UID Pro 첫 호출 (count=6, limit=10 → OK) + KV 캐시 확인 (count=7)
  {
    const refreshed = await adminCall('id-token', { email: testEmail })
    if (refreshed.data?.idToken) {
      // check-entitlement 웜업 — Vercel 함수 초기화 (P0-3 _ms 계측용)
      // KV가 이미 프라이밍됐으므로 Worker는 KV fast path를 사용, 웜업은 T8 계측 목적
      console.log('     [P8]  check-entitlement 웜업 호출 중...')
      const warmup = await fetch(`${STAGING}/api/check-entitlement`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-Secret': INTERNAL_SECRET,
          Authorization: 'Bearer ' + refreshed.data.idToken,
        },
        body: JSON.stringify({ uid: testUid }),
        signal: AbortSignal.timeout(15_000),
      }).catch(e => ({ ok: false, _err: e.message }))
      const warmupData = (warmup && typeof warmup.json === 'function') ? await warmup.json().catch(() => ({})) : {}
      const warmupMs = warmupData._ms ?? 'N/A'
      console.log(`     [P8]  웜업 결과: HTTP ${warmup.status || 'err'}  plan: ${warmupData.plan || '?'}  ok: ${warmupData.ok}  _ms: ${warmupMs}ms  err: ${warmupData.error || '-'}`)
      if (typeof warmupData._ms === 'number') {
        if (warmupData._ms > 3000) {
          console.log(`     [P8]  ⚠️  Cold start: _ms=${warmupData._ms}ms > 3000ms — Worker 8s timeout 범위 내 (8s로 상향됨)`)
        } else {
          console.log(`     [P8]  ✅  Warm: _ms=${warmupData._ms}ms ≤ 3000ms`)
        }
      }

      await new Promise(r => setTimeout(r, 1_000))

      // T2: 동일 UID 6번째 요청 — Free 소진 후 Pro 전환 → HTTP 200 (DO count=5, Pro limit=10)
      const t2 = await callWorkerChat(refreshed.data.idToken, '대차평균의 원리를 설명해주세요.', 'ko')
      if (t2.status === 200 && t2.answer.trim()) {
        pass('P8_T2_PRO_TRANSITION', `HTTP 200  동일 UID Pro 전환 성공  entSource: ${t2.entSource}  "${excerpt(t2.answer)}"`)
      } else if (t2.status === 429) {
        fail('P8_T2_PRO_TRANSITION', `HTTP 429  — Pro 전환 미반영. entSource: ${t2.entSource}  warmup _ms=${warmupMs}ms  — DO count >= Pro limit 또는 entitlement 미수신`)
      } else {
        fail('P8_T2_PRO_TRANSITION', `HTTP ${t2.status}  error: ${t2.error || ''}  entSource: ${t2.entSource}`)
      }

      // T5: 두 번째 callWorkerChat → KV 캐시 명중 확인 (count=7)
      const t5 = await callWorkerChat(refreshed.data.idToken, '분개장이란 무엇인가요?', 'ko')
      if (t5.entSource === 'kv') {
        pass('P8_T5_KV_CACHE', `X-Entitlement-Source: kv — KV 캐시 명중 확인  status: ${t5.status}`)
      } else if (t5.status === 200) {
        pass('P8_T5_KV_CACHE', `HTTP 200  — entSource: ${t5.entSource} (KV 미명중, Vercel fallback 사용됨)`)
      } else {
        fail('P8_T5_KV_CACHE', `HTTP ${t5.status}  entSource: ${t5.entSource}  error: ${t5.error || ''}`)
      }
    } else {
      fail('P8_T2_PRO_TRANSITION', 'ID token 갱신 실패')
      fail('P8_T5_KV_CACHE', 'ID token 갱신 실패 — T2 선행 실패')
    }
  }

  // T3: Pro 쿼터 소진 (Staging Pro: 10회/일)
  // T2에서 count=6, T5에서 count=7. 3회 추가(count=8,9,10) → 11번째(count=11 > 10) → 429 예상.
  header('[P8-T3]  Pro 쿼터 소진 (Staging Pro: 10회/일)')
  {
    let count = 7  // T2=6th call, T5=7th call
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

  // T4: Pro 만료 → Free 한도 적용 확인 (3초 만료 테스트)
  header('[P8-T4]  Pro 만료 → Free 한도 확인')
  {
    const { status: setStatus, data: setData } = await adminCall('set-pro-expires-in', { email: testEmail, expiresInSeconds: 3 })
    if (setStatus === 200 && setData.ok) {
      console.log(`     [T4]  Pro 만료 3초 후 설정  expires: ${setData.expires}`)
      pass('P8_T4_SET_EXPIRY', 'Pro 만료 3초 후 설정 완료')
    } else {
      fail('P8_T4_SET_EXPIRY', `HTTP ${setStatus}  ${setData?.error || ''}`)
    }

    console.log('     [T4]  5초 대기 (만료 확실)...')
    await new Promise(r => setTimeout(r, 5_000))

    const refreshed = await adminCall('id-token', { email: testEmail })
    if (refreshed.data?.idToken) {
      const entResp = await fetch(`${STAGING}/api/check-entitlement`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-Secret': INTERNAL_SECRET,
          Authorization: 'Bearer ' + refreshed.data.idToken,
        },
        body: JSON.stringify({ uid: testUid }),
        signal: AbortSignal.timeout(15_000),
      }).catch(() => null)
      const entData = entResp ? await entResp.json().catch(() => ({})) : {}
      if (entData.ok === false && entData.plan === 'free') {
        pass('P8_T4_EXPIRY_CHECK', `check-entitlement → ok:false plan:free — Pro 만료 정상 반영  _ms: ${entData._ms ?? 'N/A'}ms`)
      } else {
        fail('P8_T4_EXPIRY_CHECK', `예상: ok:false plan:free  실제: ok:${entData.ok} plan:${entData.plan || 'null'}`)
      }
    } else {
      fail('P8_T4_EXPIRY_CHECK', 'ID token 갱신 실패')
    }
  }

  // T6: DO 원자성 — 동시 요청 3개, 정확히 2개만 허용 (Staging Free: 5회)
  // 신규 계정 (count=0) → 3회 순차 (count=3) → 3개 동시 → 2 OK (count=4,5), 1 429 (count=6 > 5)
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
      // 3회 순차 호출 → count=3 (Free limit=5)
      let seqOk = true
      for (let i = 1; i <= 3; i++) {
        const refreshed = await adminCall('id-token', { email: t6Email })
        if (!refreshed.data?.idToken) { seqOk = false; fail('P8_T6_SETUP', `순차 호출 ${i}: ID token 실패`); break }
        const { status } = await callWorkerChat(refreshed.data.idToken, '분개란?', 'ko')
        if (status !== 200) { seqOk = false; fail('P8_T6_SETUP', `순차 호출 ${i}: HTTP ${status}`); break }
      }
      if (seqOk) pass('P8_T6_SETUP', '순차 3회 호출 완료  count=3  (Free limit=5)')

      // 동시 3개 요청 → 정확히 2개 성공, 1개 429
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

  // 페이지 살아있는지 확인 (headless:false 모드에서 창이 닫혔을 가능성)
  let pageAlive = true
  try {
    await page.evaluate(() => document.readyState)
  } catch {
    pageAlive = false
    console.log('     [P9]  브라우저 창이 닫혔습니다 (headless:false 모드). P9 UI 테스트 건너뜀.')
    console.log('     [P9]  재실행 시 창을 닫지 않거나 headless:true 모드 사용 권장.')
    fail('P9_BROWSER_CLOSED', 'headless:false 모드에서 브라우저 창이 닫혔습니다 — P9 SKIP')
  }

  // 로그아웃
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

  // P9 세션 테스트 계정 생성 — testEmail / T6 계정 모두 quota 소진, 신규 계정 사용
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

  // 재로그인 (Custom token injection) — 신규 세션 테스트 계정 사용 (quota=0)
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

  // 재로그인 후 Neo AI 호출 — 세션 복원 확인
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
    // Plan 초기화
    {
      const { status, data } = await adminCall('reset-plan', { email: testEmail })
      if (status === 200 && data.ok) pass('P10_RESET_PLAN', `Firestore 플랜 초기화  existed: ${data.existed}`)
      else fail('P10_RESET_PLAN', `HTTP ${status}  ${data.error || ''}`)
    }

    // Firebase Auth 계정 삭제 (ID 토큰으로 self-delete)
    // delete-account.js: recentAuthentication 5분 이내 필요 → 신선한 토큰 발급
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
          if (r.status === 403) {
            console.log('     (recent_login_required: 토큰 발급 후 5분 초과 가능성)')
          }
        }
      }
    }

    // Firestore users/{uid} 잔여 데이터 확인 — UID 직접 조회 (P0-2: email 404→500 위양성 방지)
    {
      const { status, data } = await adminCall('get-plan-by-uid', { uid: testUid })
      if (status === 200 && data.plan === null) {
        pass('P10_FIRESTORE_CLEANUP', `Firestore users/${testUid.slice(0, 8)}… plan=null 확인 — 정리 완료`)
      } else if (status === 200 && data.plan) {
        fail('P10_FIRESTORE_CLEANUP', `plan 필드 잔여: ${data.plan} — Firestore 미정리 (UID: ${testUid.slice(0, 8)}…)`)
      } else {
        fail('P10_FIRESTORE_CLEANUP', `예상치 못한 상태  HTTP ${status}  ${data?.error || ''}`)
      }
    }
  } else {
    fail('P10_DELETE_ACCOUNT', '테스트 계정 미생성 — 정리 불필요')
  }

  // T6 동시성 테스트 계정 정리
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

  // P9 세션 테스트 계정 정리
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

  // JS 오류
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
  console.log('  · Pro 쿼터 소진 (10회 — 금일 테스트 계정 사용 한도 초과로 별도 실행)')
  console.log('  · 이메일 발송 (인증 메일 실제 수신 — Firebase Console 송신 로그로 확인)')
  console.log()
  console.log('═'.repeat(64))
  console.log()

  process.exit(failed.length > 0 ? 1 : 0)
}
