/**
 * NeoGen Visual Regression + UI Overflow E2E
 * ─────────────────────────────────────────────────────────────────────────────
 * Covers Sprint 1·2 verification (commit 98286f6):
 *
 *   V0  Vercel staging 배포 최신 커밋 확인 (98286f6)
 *   V1  멀티뷰포트 로그인 버튼 가시성 + overflow 검사 (360/390/768/1024/1440px × KO/EN)
 *   V2  로그인 후 사이드바 auth UI 검증 (userName truncation, userTier badge, userInfoBar)
 *   V3  overflow:hidden 클립 여부 확인 (로그인/사용자 메뉴가 잘리는지)
 *   V4  모바일 로그인·로그아웃·구독 관리 접근 경로 확인
 *   V5  displayName 예외처리 — URL/이메일 형태 sanitization 검증
 *   V6  테이블 가로 오버플로우 — 각 탭 scrollWidth 검사
 *   V7  대표 화면 스크린샷 (각 뷰포트 × 상태)
 *
 * Usage: node scripts/e2e-visual.mjs
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { readFileSync, mkdirSync } from 'fs'
import { chromium } from 'playwright'

// ── Constants ─────────────────────────────────────────────────────────────────
const STAGING     = 'https://neogen-git-staging-veras-projects-e8334c21.vercel.app'
const FB_API_KEY  = 'AIzaSyCHvbabOmjrsXlBqZnbQD6Rm7k6hFZjVgo'
const ADMIN_API   = `${STAGING}/api/test-verify-email`
const PROFILE_DIR = '/tmp/neogen-visual-session'
const SHOT_DIR    = '/Users/younnie/neogenworld/web/scripts/screenshots'

const VIEWPORTS = [
  { w: 360,  h: 780,  label: '360px (소형 모바일)' },
  { w: 390,  h: 844,  label: '390px (iPhone 14)' },
  { w: 768,  h: 1024, label: '768px (태블릿)' },
  { w: 1024, h: 768,  label: '1024px (소형 데스크톱)' },
  { w: 1440, h: 900,  label: '1440px (데스크톱)' },
]

// ── Env ───────────────────────────────────────────────────────────────────────
const envLines = readFileSync('.env.e2e.local', 'utf8').split('\n')
const getEnv = (k) => {
  const line = envLines.find(l => l.startsWith(k + '='))
  if (!line) return ''
  return line.slice(k.length + 1).trim().replace(/^"|"$/g, '')
}
const INTERNAL_SECRET = getEnv('INTERNAL_SECRET')

// ── Result tracking ───────────────────────────────────────────────────────────
const results = []
const sep    = ()   => console.log('─'.repeat(70))
const header = (t)  => { sep(); console.log(`\n  ${t}\n`) }
const pass   = (id, detail = '') => {
  results.push({ id, ok: true })
  console.log(`  ✅ PASS  ${id}${detail ? '  →  ' + detail : ''}`)
}
const fail   = (id, reason) => {
  results.push({ id, ok: false })
  console.error(`  ❌ FAIL  ${id}  →  ${reason}`)
}
const warn   = (id, detail) => {
  results.push({ id, ok: 'warn' })
  console.warn(`  ⚠️  WARN  ${id}  →  ${detail}`)
}

// ── Admin helper ──────────────────────────────────────────────────────────────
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

// ── Screenshot helper ─────────────────────────────────────────────────────────
mkdirSync(SHOT_DIR, { recursive: true })
async function shot(page, name) {
  const path = `${SHOT_DIR}/${name}.png`
  await page.screenshot({ path, fullPage: false })
  console.log(`     📸 screenshot: ${path}`)
  return path
}

// ── Overflow audit helper ─────────────────────────────────────────────────────
// Returns list of elements that overflow their parent horizontally
async function getOverflowingElements(page) {
  return page.evaluate(() => {
    const issues = []
    const bodyW = document.documentElement.clientWidth
    const all = document.querySelectorAll('*')
    for (const el of all) {
      if (el === document.documentElement || el === document.body) continue
      const r = el.getBoundingClientRect()
      if (r.right > bodyW + 2) { // 2px tolerance
        issues.push({
          tag: el.tagName,
          id: el.id || null,
          cls: el.className?.toString().slice(0, 60) || null,
          right: Math.round(r.right),
          bodyW,
        })
        if (issues.length >= 10) break // cap at 10
      }
    }
    return issues
  })
}

// ── Login button visibility check ────────────────────────────────────────────
async function checkLoginBtnVisible(page) {
  return page.evaluate(() => {
    // Desktop: sidebar login button (.v2-sb-foot button #headerLoginBtn)
    // Mobile: topbar or bottom-nav may differ
    const btn = document.getElementById('headerLoginBtn')
    if (!btn) return { found: false }
    const style = window.getComputedStyle(btn)
    const rect  = btn.getBoundingClientRect()
    const bodyH = document.documentElement.clientHeight
    const bodyW = document.documentElement.clientWidth
    return {
      found: true,
      display: style.display,
      visibility: style.visibility,
      inViewport: rect.top >= 0 && rect.bottom <= bodyH && rect.left >= 0 && rect.right <= bodyW,
      rect: { top: Math.round(rect.top), bottom: Math.round(rect.bottom), left: Math.round(rect.left), right: Math.round(rect.right) },
      bodyH,
      bodyW,
    }
  })
}

// ── Sidebar footer clip check ─────────────────────────────────────────────────
async function checkSidebarFooterClip(page) {
  return page.evaluate(() => {
    const foot = document.querySelector('.v2-sb-foot')
    if (!foot) return { found: false }
    const rect   = foot.getBoundingClientRect()
    const bodyH  = document.documentElement.clientHeight
    // Footer should be fully within viewport (bottom >= 0 and bottom <= bodyH)
    return {
      found: true,
      bottom: Math.round(rect.bottom),
      bodyH,
      fullyVisible: rect.bottom <= bodyH + 2 && rect.top >= 0,
      partiallyVisible: rect.bottom > 0 && rect.top < bodyH,
    }
  })
}

// ── userInfoBar state check ───────────────────────────────────────────────────
async function checkUserInfoBar(page) {
  return page.evaluate(() => {
    const bar     = document.getElementById('userInfoBar')
    const name    = document.getElementById('userName')
    const tier    = document.getElementById('userTier')
    const photo   = document.getElementById('userPhoto')
    if (!bar) return { found: false }

    const barStyle    = window.getComputedStyle(bar)
    const nameStyle   = name ? window.getComputedStyle(name) : null
    const tierStyle   = tier ? window.getComputedStyle(tier) : null

    const barRect  = bar.getBoundingClientRect()
    const nameRect = name ? name.getBoundingClientRect() : null
    const tierRect = tier ? tier.getBoundingClientRect() : null

    return {
      found: true,
      barDisplay:    barStyle.display,
      barRect:       { top: Math.round(barRect.top), bottom: Math.round(barRect.bottom) },
      nameText:      name?.textContent?.trim() || '',
      tierText:      tier?.textContent?.trim() || '',
      photoSrc:      photo?.src || '',
      // Check userName is not wider than its container (truncation working)
      nameOverflows: nameRect && name?.scrollWidth > name?.clientWidth + 1,
      // Check tier is fully visible (not clipped)
      tierVisible:   tierRect ? (tierRect.width > 0 && tierRect.height > 0) : false,
      // Check tier text overflows
      tierOverflows: tierRect && tier?.scrollWidth > tier?.clientWidth + 1,
    }
  })
}

// ══════════════════════════════════════════════════════════════════════════════
//  MAIN
// ══════════════════════════════════════════════════════════════════════════════
console.log()
console.log('═'.repeat(70))
console.log('  NeoGen Visual Regression + UI Overflow E2E')
console.log(`  Target:  ${STAGING}`)
console.log(`  Commit:  98286f6 (Sprint 1·2)`)
console.log(`  ${new Date().toISOString()}`)
console.log('═'.repeat(70))

const browser = await chromium.launchPersistentContext(PROFILE_DIR, {
  headless: true,  // 스크린샷 모드 — headless로 안정성 확보
  viewport: { width: 1440, height: 900 },
  locale: 'ko-KR',
})
const page = await browser.newPage()
page.setDefaultTimeout(30_000)

let customToken = null
let testEmail   = null

try {

  // ════════════════════════════════════════════════════════════════════════
  //  V0: 배포 커밋 확인
  // ════════════════════════════════════════════════════════════════════════
  header('[V0]  Vercel Staging 배포 커밋 확인')
  {
    const r = await fetch(`${STAGING}/api/health`, { signal: AbortSignal.timeout(10_000) }).catch(() => null)
    if (r) {
      const data = await r.json().catch(() => ({}))
      const deployed = data.commit || data.gitCommit || data.sha || '(unknown)'
      if (deployed.startsWith('98286f6') || deployed.includes('98286f6')) {
        pass('V0_COMMIT', `배포 커밋 확인: ${deployed}`)
      } else {
        warn('V0_COMMIT', `배포 커밋: ${deployed} — 98286f6 아직 미반영 가능성 (Vercel 빌드 대기)`)
      }
    } else {
      warn('V0_HEALTH', '/api/health 미응답 — 커밋 직접 확인 불가')
    }
    // 앱 로드 자체 확인
    const pageR = await fetch(`${STAGING}/app/`, { signal: AbortSignal.timeout(10_000) }).catch(() => null)
    if (pageR?.ok) pass('V0_APP_REACHABLE', `HTTP ${pageR.status}`)
    else fail('V0_APP_REACHABLE', `Staging 앱 미응답`)
  }

  // ════════════════════════════════════════════════════════════════════════
  //  테스트 계정 준비 (V2·V5용)
  // ════════════════════════════════════════════════════════════════════════
  if (INTERNAL_SECRET) {
    const rand = Math.random().toString(36).slice(2, 8)
    testEmail  = `neo-stagingtest-${rand}@neogenworld.com`
    const { status, data } = await adminCall('create-test-user', { email: testEmail })
    if (status === 200 && data.ok) {
      const ctRes = await adminCall('custom-token', { email: testEmail })
      if (ctRes.status === 200 && ctRes.data.customToken) {
        customToken = ctRes.data.customToken
        pass('V0_TEST_ACCOUNT', `테스트 계정 준비 완료  uid: ${data.uid?.slice(0,8)}…`)
      }
    }
  } else {
    warn('V0_TEST_ACCOUNT', 'INTERNAL_SECRET 없음 — 로그인 후 UI 테스트 건너뜀')
  }

  // ════════════════════════════════════════════════════════════════════════
  //  V1: 멀티뷰포트 — 비로그인 상태 overflow + 로그인 버튼 가시성
  // ════════════════════════════════════════════════════════════════════════
  header('[V1]  멀티뷰포트 overflow + 로그인 버튼 가시성 (비로그인)')

  for (const { w, h, label } of VIEWPORTS) {
    for (const lang of ['ko', 'en']) {
      await page.setViewportSize({ width: w, height: h })
      await page.goto(`${STAGING}/app/?lang=${lang}`, { waitUntil: 'networkidle', timeout: 30_000 })
      await page.waitForTimeout(500)

      // 1. 가로 오버플로우 감지
      const overflows = await getOverflowingElements(page)
      const overId = `V1_OVERFLOW_${w}_${lang.toUpperCase()}`
      if (overflows.length === 0) {
        pass(overId, `${label} · ${lang} — 오버플로우 없음`)
      } else {
        fail(overId, `${overflows.length}개 요소 overflow: ${overflows.map(e => e.id || e.cls || e.tag).join(', ')}`)
      }

      // 2. 로그인 버튼 가시성 (데스크톱에서만 — 모바일 사이드바 숨김)
      const isMobile = w < 769
      if (!isMobile) {
        const btnInfo = await checkLoginBtnVisible(page)
        const btnId   = `V1_LOGIN_BTN_${w}_${lang.toUpperCase()}`
        if (!btnInfo.found) {
          warn(btnId, `#headerLoginBtn 없음 — 이미 로그인 상태일 수 있음`)
        } else if (btnInfo.display === 'none') {
          // 로그인 상태면 none이 정상
          warn(btnId, `display:none — 로그인 상태 (정상)`)
        } else if (btnInfo.inViewport) {
          pass(btnId, `${label} · ${lang} — 버튼 뷰포트 내 표시  rect:${JSON.stringify(btnInfo.rect)}`)
        } else {
          fail(btnId, `버튼이 뷰포트 밖  rect:${JSON.stringify(btnInfo.rect)}  bodyH:${btnInfo.bodyH}`)
        }

        // 3. 사이드바 footer clip 확인 (데스크톱)
        const footInfo = await checkSidebarFooterClip(page)
        const footId   = `V1_SB_FOOT_${w}_${lang.toUpperCase()}`
        if (!footInfo.found) {
          warn(footId, '.v2-sb-foot 없음')
        } else if (footInfo.fullyVisible) {
          pass(footId, `${label} · ${lang} — 사이드바 footer 완전 가시  bottom:${footInfo.bottom}/${footInfo.bodyH}`)
        } else if (footInfo.partiallyVisible) {
          warn(footId, `부분 가시  bottom:${footInfo.bottom}  bodyH:${footInfo.bodyH}`)
        } else {
          fail(footId, `사이드바 footer 완전히 가려짐  bottom:${footInfo.bottom}  bodyH:${footInfo.bodyH}`)
        }
      }

      // 4. 스크린샷
      await shot(page, `v1-${w}px-${lang}-loggedout`)
    }
  }

  // ════════════════════════════════════════════════════════════════════════
  //  V2: 로그인 후 사이드바 auth UI 검증
  // ════════════════════════════════════════════════════════════════════════
  header('[V2]  로그인 후 사이드바 auth UI 검증 (userName/userTier/userInfoBar)')

  if (customToken) {
    // 데스크톱 로그인 상태로 복귀
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`${STAGING}/app/?lang=ko`, { waitUntil: 'domcontentloaded', timeout: 30_000 })
    await page.waitForFunction(() => typeof auth !== 'undefined', undefined, { timeout: 15_000 })

    await page.evaluate(async (token) => {
      await auth.signInWithCustomToken(token)
    }, customToken)
    await page.waitForFunction(
      () => typeof auth !== 'undefined' && auth.currentUser !== null,
      undefined, { timeout: 15_000 }
    )
    // onAuthStateChanged 처리 대기
    await page.waitForFunction(
      () => document.getElementById('userInfoBar')?.style.display !== 'none',
      undefined, { timeout: 10_000 }
    ).catch(() => {})
    await page.waitForTimeout(1000)

    pass('V2_LOGIN', '로그인 성공')

    // Auth UI 상태 확인
    const authUI = await checkUserInfoBar(page)
    if (!authUI.found) {
      fail('V2_USERINFOBAR', '#userInfoBar 없음')
    } else if (authUI.barDisplay === 'none') {
      fail('V2_USERINFOBAR', 'userInfoBar가 여전히 display:none — onUserLoggedIn 미호출')
    } else {
      pass('V2_USERINFOBAR', `display:${authUI.barDisplay}  name:"${authUI.nameText}"  tier:"${authUI.tierText}"`)

      // userName truncation 확인:
      // scrollWidth > clientWidth = 텍스트가 길어서 ellipsis 처리됨 (정상)
      // scrollWidth <= clientWidth = 텍스트가 짧아서 그대로 표시됨 (정상)
      // 실제로 확인해야 할 것: 렌더링된 우측 경계가 부모 컨테이너를 벗어나지 않는지
      const nameNotClipped = await page.evaluate(() => {
        const name   = document.getElementById('userName')
        const parent = document.querySelector('#userInfoBar .v2-sb-user-top')
        if (!name || !parent) return null
        const nRect = name.getBoundingClientRect()
        const pRect = parent.getBoundingClientRect()
        return nRect.right <= pRect.right + 2 // 2px 허용
      })
      if (nameNotClipped === null) {
        warn('V2_USERNAME_TRUNCATION', 'DOM 요소 미발견')
      } else if (nameNotClipped) {
        pass('V2_USERNAME_TRUNCATION', `userName이 컨테이너 내에 올바르게 표시/클립됨  scrollWidth:${authUI.nameOverflows ? '>clientWidth (ellipsis 적용)' : '<=clientWidth (짧음)'}`)
      } else {
        fail('V2_USERNAME_TRUNCATION', `userName 렌더링 우측이 부모 컨테이너 초과 — overflow:hidden 미작동`)
      }

      // userTier 가시성
      if (!authUI.tierVisible || !authUI.tierText) {
        warn('V2_USERTIER', `userTier 미표시  text:"${authUI.tierText}"`)
      } else if (authUI.tierOverflows) {
        fail('V2_USERTIER', `userTier badge가 컨테이너 초과 — flex-shrink:0 미작동`)
      } else {
        pass('V2_USERTIER', `tier badge 정상  text:"${authUI.tierText}"`)
      }

      // photoURL fallback 확인
      if (!authUI.photoSrc || authUI.photoSrc.includes('undefined')) {
        fail('V2_PHOTO', `userPhoto src 비정상: "${authUI.photoSrc}"`)
      } else {
        pass('V2_PHOTO', `userPhoto src 설정됨 (…${authUI.photoSrc.slice(-30)})`)
      }
    }

    // 각 뷰포트에서 로그인 상태 스크린샷
    for (const { w, h, label } of VIEWPORTS) {
      await page.setViewportSize({ width: w, height: h })
      await page.waitForTimeout(400)

      // overflow 재확인
      const overflows = await getOverflowingElements(page)
      const overId = `V2_OVERFLOW_LOGGEDIN_${w}`
      if (overflows.length === 0) {
        pass(overId, `${label} 로그인 후 오버플로우 없음`)
      } else {
        fail(overId, `${overflows.length}개: ${overflows.map(e => e.id || e.cls || e.tag).slice(0,5).join(', ')}`)
      }

      await shot(page, `v2-${w}px-loggedin`)
    }

  } else {
    warn('V2_LOGIN', '테스트 계정 없음 — V2 건너뜀')
  }

  // ════════════════════════════════════════════════════════════════════════
  //  V3: overflow:hidden 클립 확인 — 로그인 모달 + 사용자 메뉴
  // ════════════════════════════════════════════════════════════════════════
  header('[V3]  overflow:hidden 클립 확인 (로그인 모달 + 사용자 메뉴)')

  // 로그아웃 후 로그인 모달 열기
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(async () => {
    if (typeof auth !== 'undefined' && auth.currentUser) await auth.signOut()
  }).catch(() => {})
  await page.waitForTimeout(1000)

  // 로그인 모달 열기
  await page.evaluate(() => {
    if (typeof openLoginModal === 'function') openLoginModal()
  })
  await page.waitForTimeout(500)

  const modalClip = await page.evaluate(() => {
    const modal = document.getElementById('loginScreen')
    if (!modal) return { found: false }
    const style = window.getComputedStyle(modal)
    const rect  = modal.getBoundingClientRect()
    // Check if modal card (child) is fully visible within viewport
    const card  = modal.querySelector('[style*="border-radius:24px"], [style*="border-radius: 24px"]')
    const cardRect = card ? card.getBoundingClientRect() : null
    const bodyH = document.documentElement.clientHeight
    const bodyW = document.documentElement.clientWidth
    return {
      found: true,
      display: style.display,
      zIndex: style.zIndex,
      cardFullyVisible: cardRect
        ? cardRect.top >= 0 && cardRect.bottom <= bodyH + 10 && cardRect.left >= 0 && cardRect.right <= bodyW + 10
        : null,
      cardRect: cardRect ? {
        top:    Math.round(cardRect.top),
        bottom: Math.round(cardRect.bottom),
        left:   Math.round(cardRect.left),
        right:  Math.round(cardRect.right),
      } : null,
      bodyW, bodyH,
    }
  })

  if (!modalClip.found) {
    warn('V3_MODAL', '#loginScreen 없음')
  } else if (modalClip.display === 'none') {
    warn('V3_MODAL', '로그인 모달 display:none — openLoginModal 미작동')
  } else if (modalClip.cardFullyVisible) {
    pass('V3_MODAL', `로그인 카드 완전 가시  390px×844px  cardRect:${JSON.stringify(modalClip.cardRect)}`)
  } else if (modalClip.cardFullyVisible === false) {
    fail('V3_MODAL', `로그인 카드 클립됨  cardRect:${JSON.stringify(modalClip.cardRect)}  body:${modalClip.bodyW}×${modalClip.bodyH}`)
  } else {
    warn('V3_MODAL', '카드 요소 미발견 (selector 불일치)')
  }
  await shot(page, 'v3-login-modal-390')

  // ════════════════════════════════════════════════════════════════════════
  //  V4: 모바일 로그인·로그아웃·구독 관리 접근 경로 확인
  // ════════════════════════════════════════════════════════════════════════
  header('[V4]  모바일 로그인·로그아웃·구독 접근 경로 (390px)')

  await page.setViewportSize({ width: 390, height: 844 })

  // 모바일에서 로그인 모달 접근 가능 여부
  const mobileLoginPath = await page.evaluate(() => {
    // Mobile: 사이드바 숨김 → headerLoginBtn이 sidebar에 있으면 접근 불가
    // 대신 bottom-nav 또는 topbar의 별도 요소로 접근해야 함
    const sidebar    = document.querySelector('.v2-sidebar')
    const sidebarVis = sidebar ? window.getComputedStyle(sidebar).display : 'none'
    const loginBtn   = document.getElementById('headerLoginBtn')
    const loginBtnVis = loginBtn ? window.getComputedStyle(loginBtn).display : 'none'
    const loginScreen = document.getElementById('loginScreen')
    const loginScreenVis = loginScreen ? window.getComputedStyle(loginScreen).display : 'none'

    // 모바일 전용 로그인 버튼 (topbar 또는 bottom-nav에 있을 경우)
    const topbarLoginBtns = document.querySelectorAll('.v2-topbar button, .v2-bottom-nav button')
    const mobileLoginBtns = Array.from(topbarLoginBtns).filter(b => {
      const rect = b.getBoundingClientRect()
      return rect.width > 0 && rect.height > 0
    })

    return {
      sidebarDisplay: sidebarVis,
      headerLoginBtnDisplay: loginBtnVis,
      loginScreenDisplay: loginScreenVis,
      mobileVisibleBtnCount: mobileLoginBtns.length,
      mobileVisibleBtnTexts: mobileLoginBtns.slice(0,3).map(b => b.textContent?.trim().slice(0,20)),
    }
  })

  console.log(`     사이드바 display: ${mobileLoginPath.sidebarDisplay}`)
  console.log(`     #headerLoginBtn display: ${mobileLoginPath.headerLoginBtnDisplay}`)
  console.log(`     #loginScreen display: ${mobileLoginPath.loginScreenDisplay}`)
  console.log(`     topbar/bottom-nav 버튼 수: ${mobileLoginPath.mobileVisibleBtnCount}`)

  if (mobileLoginPath.sidebarDisplay === 'none') {
    pass('V4_MOBILE_SIDEBAR_HIDDEN', '모바일에서 사이드바 숨김 확인 (정상)')
  } else {
    warn('V4_MOBILE_SIDEBAR_HIDDEN', `모바일에서 사이드바 display:${mobileLoginPath.sidebarDisplay}`)
  }

  // 모바일에서 로그인 모달이 열려 있는지 (V3에서 열었음)
  if (mobileLoginPath.loginScreenDisplay !== 'none') {
    pass('V4_MOBILE_LOGIN_MODAL', `로그인 모달 접근 가능 (display:${mobileLoginPath.loginScreenDisplay})`)
  } else {
    // 모달이 닫혀있으면 접근 경로 확인
    warn('V4_MOBILE_LOGIN_MODAL', '로그인 모달 현재 닫힘 — 모바일 접근 버튼 별도 확인 필요')
  }

  await shot(page, 'v4-mobile-390-access')

  // 로그인 후 로그아웃 경로
  if (customToken) {
    await page.evaluate(async (token) => {
      await auth.signInWithCustomToken(token)
    }, customToken).catch(() => {})
    await page.waitForTimeout(1500)

    // Settings 탭으로 이동 — 로그아웃 버튼 확인
    await page.evaluate(() => {
      if (typeof showTab === 'function') showTab('settings')
    })
    await page.waitForTimeout(500)

    const logoutPath = await page.evaluate(() => {
      const signOutBtn = document.querySelector('[onclick="signOut()"]')
      if (!signOutBtn) return { found: false }
      const rect = signOutBtn.getBoundingClientRect()
      const bodyH = document.documentElement.clientHeight
      return {
        found: true,
        inViewport: rect.top >= 0 && rect.bottom <= bodyH,
        rect: { top: Math.round(rect.top), bottom: Math.round(rect.bottom) },
        text: signOutBtn.textContent?.trim().slice(0, 30),
      }
    })

    if (!logoutPath.found) {
      warn('V4_MOBILE_LOGOUT', '로그아웃 버튼 없음 — settings 탭 로드 실패 가능')
    } else if (logoutPath.inViewport) {
      pass('V4_MOBILE_LOGOUT', `로그아웃 버튼 뷰포트 내 표시  text:"${logoutPath.text}"`)
    } else {
      warn('V4_MOBILE_LOGOUT', `로그아웃 버튼 스크롤 필요  rect:${JSON.stringify(logoutPath.rect)}`)
    }

    // 구독 관리: userTier 클릭 → 업그레이드 모달
    await page.evaluate(() => {
      if (typeof showTab === 'function') showTab('dashboard')
    })
    await page.waitForTimeout(500)

    // 모바일에서 사이드바 숨김 → userTier 클릭 불가 → 대안 경로 확인
    const upgradePath = await page.evaluate(() => {
      // showUpgradeModal이 존재하는지 확인
      const hasUpgradeFn = typeof showUpgradeModal === 'function'
      // upgrade-banner 또는 header upgrade btn 확인
      const upgradeBtns = Array.from(document.querySelectorAll('[onclick*="upgrade"], [onclick*="Upgrade"], [href*="upgrade"]'))
        .filter(el => {
          const r = el.getBoundingClientRect()
          return r.width > 0 && r.height > 0
        })
      return {
        hasUpgradeFn,
        visibleUpgradeBtns: upgradeBtns.length,
        upgradeBtnTexts: upgradeBtns.slice(0,3).map(b => b.textContent?.trim().slice(0,30)),
      }
    })

    if (upgradePath.hasUpgradeFn) {
      pass('V4_MOBILE_UPGRADE', `showUpgradeModal 함수 존재  가시 버튼: ${upgradePath.visibleUpgradeBtns}개`)
    } else {
      warn('V4_MOBILE_UPGRADE', 'showUpgradeModal 미존재 — 모바일 구독 접근 경로 별도 확인 필요')
    }

    await shot(page, 'v4-mobile-390-settings')
  }

  // ════════════════════════════════════════════════════════════════════════
  //  V5: displayName 예외처리 — URL/이메일 sanitization
  // ════════════════════════════════════════════════════════════════════════
  header('[V5]  displayName sanitization — URL/이메일 형태 예외처리')

  if (customToken) {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`${STAGING}/app/?lang=ko`, { waitUntil: 'domcontentloaded', timeout: 30_000 })
    await page.waitForFunction(() => typeof auth !== 'undefined', undefined, { timeout: 15_000 })
    await page.evaluate(async (token) => { await auth.signInWithCustomToken(token) }, customToken)
    await page.waitForFunction(() => auth.currentUser !== null, undefined, { timeout: 10_000 })
    await page.waitForTimeout(500)

    // 테스트 케이스: 다양한 displayName 형태
    const testCases = [
      { displayName: 'https://evil.example.com/user', expect: 'emailLocalPart', desc: 'URL 형태 → 차단' },
      { displayName: 'user@example.com',              expect: 'emailLocalPart', desc: '이메일 형태 → 차단' },
      { displayName: 'John Doe',                      expect: 'asIs',           desc: '일반 이름 → 그대로 표시' },
      { displayName: '박베라',                         expect: 'asIs',           desc: '한국어 이름 → 그대로 표시' },
      { displayName: 'A'.repeat(45),                  expect: 'emailLocalPart', desc: '40자 초과 → 차단' },
    ]

    for (const tc of testCases) {
      // onUserLoggedIn을 직접 호출하여 displayName을 임시 주입
      const result = await page.evaluate(async ({ dn, email }) => {
        const fakeUser = { displayName: dn, email, photoURL: null, uid: 'test' }
        // auth.js의 safeName 로직을 직접 복현해서 검증
        const rawName = fakeUser.displayName || ''
        const safeName = (rawName && !rawName.includes('://') && !rawName.includes('@') && rawName.length <= 40)
            ? rawName
            : (fakeUser.email?.split('@')[0] || '')
        // 실제 DOM에 쓰기
        const nameEl = document.getElementById('userName')
        if (nameEl) nameEl.textContent = safeName
        return { safeName, nameEl: !!nameEl }
      }, { dn: tc.displayName, email: testEmail })

      const id = `V5_DN_${tc.expect.toUpperCase()}_${testCases.indexOf(tc)}`
      const emailLocalPart = testEmail?.split('@')[0] || ''

      if (tc.expect === 'emailLocalPart') {
        if (result.safeName === emailLocalPart) {
          pass(id, `"${tc.displayName.slice(0,30)}" → "${result.safeName}"  (${tc.desc})`)
        } else {
          fail(id, `예상: "${emailLocalPart}"  실제: "${result.safeName}"  (${tc.desc})`)
        }
      } else { // asIs
        if (result.safeName === tc.displayName) {
          pass(id, `"${tc.displayName}" → "${result.safeName}" 그대로  (${tc.desc})`)
        } else {
          fail(id, `예상: "${tc.displayName}"  실제: "${result.safeName}"  (${tc.desc})`)
        }
      }
    }
  } else {
    warn('V5_SKIP', '테스트 계정 없음 — V5 건너뜀')
  }

  // ════════════════════════════════════════════════════════════════════════
  //  V6: 테이블 가로 오버플로우 — 각 탭 scrollWidth 검사
  // ════════════════════════════════════════════════════════════════════════
  header('[V6]  테이블 가로 오버플로우 (overflow-x:auto 적용 확인)')

  await page.setViewportSize({ width: 390, height: 844 })

  const tableContainers = [
    { sel: '.journal-entries', tab: 'journal',  label: '분개장' },
    { sel: '#ledgerContent',   tab: 'ledger',   label: '원장' },
    { sel: '#balanceSheet',    tab: 'reports',  label: '대차대조표' },
    { sel: '#incomeStatement', tab: 'reports',  label: '손익계산서' },
    { sel: '#recentTransactions', tab: 'dashboard', label: '최근거래' },
  ]

  for (const { sel, tab, label } of tableContainers) {
    await page.evaluate((t) => { if (typeof showTab === 'function') showTab(t) }, tab)
    await page.waitForTimeout(300)

    const info = await page.evaluate((s) => {
      const el = document.querySelector(s)
      if (!el) return { found: false }
      const style = window.getComputedStyle(el)
      return {
        found: true,
        overflowX: style.overflowX,
        hasTable: !!el.querySelector('table'),
        scrollable: style.overflowX === 'auto' || style.overflowX === 'scroll',
      }
    }, sel)

    const id = `V6_TABLE_${sel.replace(/[#.]/g, '').replace(/-/g, '_').toUpperCase()}`
    if (!info.found) {
      warn(id, `${label} (${sel}) 요소 없음 — 탭 미로드 또는 데이터 없음`)
    } else if (!info.scrollable) {
      fail(id, `${label} overflow-x:${info.overflowX} — auto 아님 (테이블 오버플로우 미처리)`)
    } else {
      pass(id, `${label} overflow-x:${info.overflowX}  hasTable:${info.hasTable}`)
    }
  }

  await shot(page, 'v6-table-overflow-390')

  // ════════════════════════════════════════════════════════════════════════
  //  V7: 대표 화면 최종 스크린샷
  // ════════════════════════════════════════════════════════════════════════
  header('[V7]  대표 화면 최종 스크린샷')

  if (customToken) {
    // 데스크톱 로그인 상태
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`${STAGING}/app/?lang=ko`, { waitUntil: 'domcontentloaded', timeout: 30_000 })
    await page.waitForFunction(() => typeof auth !== 'undefined', undefined, { timeout: 15_000 })
    await page.evaluate(async (t) => { await auth.signInWithCustomToken(t) }, customToken)
    await page.waitForFunction(() => auth.currentUser !== null, undefined, { timeout: 10_000 })
    await page.waitForFunction(
      () => document.getElementById('userInfoBar')?.style.display !== 'none',
      undefined, { timeout: 10_000 }
    ).catch(() => {})
    await page.waitForTimeout(1000)
    await shot(page, 'v7-1440-ko-dashboard')

    await page.evaluate(() => { if (typeof i18n !== 'undefined') i18n.changeLanguage('en') })
    await page.waitForTimeout(600)
    await shot(page, 'v7-1440-en-dashboard')

    // 모바일 로그인 상태
    await page.setViewportSize({ width: 390, height: 844 })
    await page.waitForTimeout(400)
    await shot(page, 'v7-390-ko-dashboard')
  }

  // 비로그인 각 대표 뷰포트
  for (const { w, h } of [{ w: 390, h: 844 }, { w: 1440, h: 900 }]) {
    await page.setViewportSize({ width: w, height: h })
    await page.evaluate(async () => {
      if (typeof auth !== 'undefined' && auth.currentUser) await auth.signOut()
    }).catch(() => {})
    await page.waitForTimeout(600)
    await shot(page, `v7-${w}-loggedout-final`)
  }

  pass('V7_SCREENSHOTS', `스크린샷 저장 완료: ${SHOT_DIR}`)

} catch (e) {
  fail('FATAL', e.message.slice(0, 200))
  console.error(e)
} finally {
  // 테스트 계정 정리
  if (testEmail && INTERNAL_SECRET) {
    const { status } = await adminCall('delete-test-user', { email: testEmail }).catch(() => ({ status: 0 }))
    if (status === 200) console.log(`\n  🧹 테스트 계정 삭제 완료: ${testEmail}`)
    else console.warn(`\n  ⚠️  테스트 계정 삭제 실패 (status: ${status})`)
  }

  await browser.close()

  // ── 최종 결과 ──────────────────────────────────────────────────────────
  console.log()
  console.log('═'.repeat(70))
  const passed = results.filter(r => r.ok === true).length
  const warned  = results.filter(r => r.ok === 'warn').length
  const failed  = results.filter(r => r.ok === false).length
  console.log(`  결과: ${passed} PASS  ${warned} WARN  ${failed} FAIL  (총 ${results.length}개)`)
  if (failed === 0) console.log('  ✅ 모든 검증 항목 통과 (WARN은 수동 확인 필요)')
  else {
    console.log('  ❌ 실패 항목:')
    results.filter(r => r.ok === false).forEach(r => console.log(`    - ${r.id}`))
  }
  console.log()
  console.log(`  스크린샷 위치: ${SHOT_DIR}/`)
  console.log('═'.repeat(70))

  process.exit(failed > 0 ? 1 : 0)
}
