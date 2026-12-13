// === NeoGen: Auth Module (unified KO/EN) ===
// 모든 UI 문자열은 i18n.t(key)를 통해 현재 언어에 맞게 반환된다.
// 언어 변경 시 translatePage()가 data-i18n 요소를 갱신하고,
// 동적으로 생성되는 모달(verifyEmailModal 등)은 _t()를 통해 현재 언어를 반영한다.

function _t(key) {
    return (typeof i18n !== 'undefined') ? i18n.t(key) : key;
}

let currentUser = null;

// ── 인증 상태 감지 ──────────────────────────────
// 이메일/비밀번호로 가입한 계정은 이메일 인증을 마쳐야 클라우드 저장·결제를 쓸 수 있다 (봇 가입 차단).
function needsEmailVerification(user) {
    return !!user && !user.emailVerified &&
        (user.providerData || []).some((p) => p.providerId === 'password');
}

auth.onAuthStateChanged(async (user) => {
    if (user && needsEmailVerification(user)) {
        currentUser = null;
        onUserLoggedOut();
        showVerifyEmailModal(user);
        return;
    }
    document.getElementById('verifyEmailModal')?.remove();
    if (user) {
        currentUser = user;
        await onUserLoggedIn(user);
    } else {
        currentUser = null;
        onUserLoggedOut();
    }
});

function showVerifyEmailModal(user) {
    closeLoginModal();
    document.getElementById('verifyEmailModal')?.remove();
    const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
    const m = document.createElement('div');
    m.id = 'verifyEmailModal';
    m.style.cssText = 'position:fixed;inset:0;z-index:9500;background:rgba(5,10,30,.85);backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;padding:20px;';
    const isEn = (typeof i18n !== 'undefined') && i18n.currentLanguage === 'en';
    const verifyBody = isEn
        ? `We sent a verification email to <b>${esc(user.email)}</b>. Click the link in that email, then press <b>Done</b> below.<br><span style="opacity:.6;font-size:12px">Please check your spam folder if you do not see it.</span>`
        : `<b>${esc(user.email)}</b>에게 인증 메일을 보냈어요.<br>메일의 링크를 누른 뒤 아래 <b>인증 완료</b>를 눌러 주세요.<br><span style="opacity:.6;font-size:12px">메일이 안 보이면 스팸함을 확인해 주세요.</span>`;
    m.innerHTML = `
      <div style="background:#0f1f3d;border:1px solid rgba(6,182,212,.25);border-radius:22px;padding:30px 24px;max-width:380px;width:100%;color:#fff;text-align:center;">
        <h3 style="margin:0 0 12px;">${_t('auth.verify.title')}</h3>
        <p style="margin:0 0 20px;font-size:14px;line-height:1.7;color:rgba(255,255,255,.75);">${verifyBody}</p>
        <div id="verifyMsg" style="min-height:18px;font-size:12px;color:#fcd34d;margin-bottom:10px;"></div>
        <button id="verifyDone" style="width:100%;padding:13px;border-radius:12px;border:none;background:#06b6d4;color:#0a1628;font-weight:700;cursor:pointer;font-family:inherit;margin-bottom:8px;">${_t('auth.verify.done')}</button>
        <button id="verifyResend" style="width:100%;padding:11px;border-radius:12px;border:1px solid rgba(255,255,255,.15);background:transparent;color:#fff;cursor:pointer;font-family:inherit;margin-bottom:8px;">${_t('auth.verify.resend')}</button>
        <button id="verifyOut" style="background:none;border:none;color:rgba(255,255,255,.4);cursor:pointer;font-family:inherit;font-size:13px;">${_t('auth.verify.other')}</button>
      </div>`;
    document.body.appendChild(m);
    const msg = (t) => { m.querySelector('#verifyMsg').textContent = t; };
    m.querySelector('#verifyDone').onclick = async () => {
        try {
            await user.reload();
            const fresh = auth.currentUser;
            if (fresh && fresh.emailVerified) {
                await fresh.getIdToken(true); // 서버·보안규칙이 인증 상태를 알도록 토큰 갱신
                m.remove();
                currentUser = fresh;
                await onUserLoggedIn(fresh);
            } else {
                msg(_t('auth.verify.not_yet'));
            }
        } catch (e) { msg(_t('auth.verify.retry')); }
    };
    m.querySelector('#verifyResend').onclick = async () => {
        try { await user.sendEmailVerification(); msg(_t('auth.verify.resent')); }
        catch (e) { msg(_t('auth.verify.retry')); }
    };
    m.querySelector('#verifyOut').onclick = async () => { m.remove(); await auth.signOut(); openLoginModal(); };
}


// ── 로그인 모달 열기/닫기 ──────────────────────────────
function openLoginModal() {
    const modal = document.getElementById('loginScreen');
    if (modal) modal.style.display = 'flex';
}

function closeLoginModal() {
    const modal = document.getElementById('loginScreen');
    if (modal) modal.style.display = 'none';
}

// ── 설정 탭 유저 정보 업데이트 ──────────────────────────────
function updateSettingsInfo(user) {
    const nameEl  = document.getElementById('settingsUserName');
    const emailEl = document.getElementById('settingsUserEmail');
    const photoEl = document.getElementById('settingsUserPhoto');
    if (nameEl)  nameEl.textContent  = user.displayName || user.email;
    if (emailEl) emailEl.textContent = user.email;
    if (photoEl) photoEl.src         = user.photoURL || 'neo-character.png';
}

// ── 로그인 후 처리 ──────────────────────────────
async function onUserLoggedIn(user) {
    closeLoginModal();

    // 유저 정보 표시
    const userNameEl  = document.getElementById('userName');
    const userPhotoEl = document.getElementById('userPhoto');
    const userTierEl  = document.getElementById('userTier');

    if (userNameEl)  userNameEl.textContent  = user.displayName || user.email;
    if (userPhotoEl) userPhotoEl.src          = user.photoURL || 'neo-character.png';
    if (userTierEl)  userTierEl.textContent   = '🌱 Free';

    // 설정 탭 유저 정보 업데이트
    updateSettingsInfo(user);

    // Firestore에서 유저 플랜 확인
    await checkUserPlan(user.uid);

    // 데이터 로드 (Firestore → localStorage fallback)
    await loadUserData(user.uid);

    // 헤더 상태 업데이트
    updateHeaderAuthState(true);

    // 데이터 동기화 후 UI 갱신
    updateAllPages();

    const firstName = user.displayName?.split(' ')[0] || '';
    const welcomeMsg = (typeof i18n !== 'undefined' && i18n.currentLanguage === 'en')
        ? `Welcome back, ${firstName}! I'm Neo! 👋`
        : `안녕하세요, ${firstName}! 👋 네오예요!`;
    showNeoBubble(welcomeMsg, 3000);
}

// ── 로그아웃 후 처리 ──────────────────────────────
function onUserLoggedOut() {
    updateHeaderAuthState(false);
}

// ── Google 로그인 ──────────────────────────────
async function signInWithGoogle() {
    try {
        setLoginLoading(true);
        await auth.signInWithPopup(googleProvider);
    } catch (error) {
        console.error('Google 로그인 오류:', error);
        showLoginError(getAuthErrorMessage(error.code));
        setLoginLoading(false);
    }
}

// ── 이메일 로그인 ──────────────────────────────
async function signInWithEmail() {
    const email    = document.getElementById('loginEmail')?.value?.trim();
    const password = document.getElementById('loginPassword')?.value;

    if (!email || !password) {
        showLoginError(_t('auth.err.empty'));
        return;
    }

    try {
        setLoginLoading(true);
        await auth.signInWithEmailAndPassword(email, password);
    } catch (error) {
        console.error('이메일 로그인 오류:', error);
        showLoginError(getAuthErrorMessage(error.code));
        setLoginLoading(false);
    }
}

// ── 이메일 회원가입 ──────────────────────────────
async function signUpWithEmail() {
    const email    = document.getElementById('loginEmail')?.value?.trim();
    const password = document.getElementById('loginPassword')?.value;

    if (!email || !password) {
        showLoginError(_t('auth.err.empty'));
        return;
    }
    if (password.length < 6) {
        showLoginError(_t('auth.err.short_pw'));
        return;
    }

    try {
        setLoginLoading(true);
        const cred = await auth.createUserWithEmailAndPassword(email, password);
        try { await cred.user.sendEmailVerification(); } catch (e) { console.error('verification email error:', e); }
        setLoginLoading(false);
        showVerifyEmailModal(cred.user);
    } catch (error) {
        console.error('회원가입 오류:', error);
        showLoginError(getAuthErrorMessage(error.code));
        setLoginLoading(false);
    }
}

// ── 로그아웃 ──────────────────────────────
async function signOut() {
    if (!confirm(_t('auth.signout_confirm'))) return;
    try {
        await auth.signOut();
    } catch (error) {
        console.error('로그아웃 오류:', error);
    }
}

// ── 계정 삭제 ──────────────────────────────
async function deleteAccount() {
    const user = auth.currentUser;
    if (!user) return;

    const isEn = (typeof i18n !== 'undefined') && i18n.currentLanguage === 'en';
    const confirmMsg = isEn
        ? '⚠️ Delete your account?\n\nThis will permanently delete all your data (journal entries, chart of accounts, financial reports, etc.) and cannot be undone.\n\nPress OK to confirm.'
        : '⚠️ 계정을 삭제하시겠습니까?\n\n계정을 삭제하면 모든 데이터(분개장, 계정과목, 재무제표 등)가 영구적으로 삭제되며 복구할 수 없습니다.\n\n정말로 삭제하시려면 확인을 눌러주세요.';
    const confirmed = confirm(confirmMsg);
    if (!confirmed) return;

    try {
        // Firestore 데이터 삭제
        await db.collection('userData').doc(user.uid).delete();
        await db.collection('users').doc(user.uid).delete();
    } catch (error) {
        console.error('Firestore 데이터 삭제 오류:', error);
        // 데이터 삭제 실패해도 계정 삭제는 계속 진행
    }

    try {
        await user.delete();
        alert(isEn
            ? 'Your account has been deleted. Thank you for using NeoGen.'
            : '계정이 삭제되었습니다. 그동안 네오젠을 이용해주셔서 감사합니다.');
    } catch (error) {
        if (error.code === 'auth/requires-recent-login') {
            alert(isEn
                ? 'For security, account deletion requires a recent login.\nPlease sign out, sign in again, and then delete your account.'
                : '보안을 위해 계정 삭제는 최근 로그인이 필요합니다.\n로그아웃 후 다시 로그인하고 계정 삭제를 시도해주세요.');
            await auth.signOut();
        } else {
            console.error('계정 삭제 오류:', error);
            alert(isEn
                ? 'An error occurred while deleting your account. Please try again.'
                : '계정 삭제 중 오류가 발생했습니다. 다시 시도해주세요.');
        }
    }
}

// ── 비밀번호 재설정 ──────────────────────────────
async function resetPassword() {
    const email = document.getElementById('loginEmail')?.value?.trim();
    if (!email) {
        showLoginError(_t('auth.err.no_email'));
        return;
    }
    try {
        await auth.sendPasswordResetEmail(email);
        showLoginError(_t('auth.reset_sent'));
    } catch (error) {
        showLoginError(getAuthErrorMessage(error.code));
    }
}

// ── 유저 플랜 확인 ──────────────────────────────
async function checkUserPlan(uid) {
    try {
        const doc = await db.collection('users').doc(uid).get();
        const userTierEl = document.getElementById('userTier');

        if (doc.exists) {
            const data = doc.data();
            const plan = data.plan || 'free';

            if (userTierEl) {
                const tierLabels = {
                    free:         '🌱 Free',
                    pro:          '⚡ Pro',
                    organization: '🏢 Organization'
                };
                userTierEl.textContent = tierLabels[plan] || '🌱 Free';
            }

            window.userPlan = plan;
            // 기간제 이용권(토스 결제)의 만료일
            const exp = data.plan_expires_at;
            window.userPlanExpiresAt = exp && exp.toDate ? exp.toDate() : null;
        } else {
            // 신규 유저 → Firestore에 등록
            await db.collection('users').doc(uid).set({
                plan:      'free',
                createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                email:     auth.currentUser?.email || ''
            });
            window.userPlan = 'free';
        }
    } catch (error) {
        console.error('플랜 확인 오류:', error);
        window.userPlan = 'free';
    }
}

// ── Firestore 데이터 로드 ──────────────────────────────
async function loadUserData(uid) {
    try {
        const doc = await db.collection('userData').doc(uid).get();
        if (doc.exists) {
            const data = doc.data();
            if (data.accounts)      accounts      = data.accounts;
            if (data.journalEntries) journalEntries = data.journalEntries;
            if (data.currentJournalId) currentJournalId = data.currentJournalId;
            if (data.learnedPatterns)  learnedPatterns  = data.learnedPatterns;
            console.log('☁️ Firestore에서 데이터 로드 완료');
        } else {
            // 기존 localStorage 데이터 있으면 마이그레이션
            loadData();
            if (accounts.length > 0 || journalEntries.length > 0) {
                await saveUserDataToFirestore(uid);
                console.log('📦 localStorage → Firestore 마이그레이션 완료');
            }
        }
    } catch (error) {
        console.error('데이터 로드 오류:', error);
        loadData(); // fallback to localStorage
    }
}

// ── Firestore 저장 ──────────────────────────────
async function saveUserDataToFirestore(uid) {
    try {
        await db.collection('userData').doc(uid).set({
            accounts,
            journalEntries,
            currentJournalId,
            learnedPatterns,
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
    } catch (error) {
        console.error('Firestore 저장 오류:', error);
    }
}

// saveData 오버라이드 (localStorage + Firestore 동시 저장)
const _originalSaveData = typeof saveData === 'function' ? saveData : null;
function saveData() {
    // localStorage
    localStorage.setItem(STORAGE_KEYS.ACCOUNTS,          JSON.stringify(accounts));
    localStorage.setItem(STORAGE_KEYS.JOURNAL_ENTRIES,   JSON.stringify(journalEntries));
    localStorage.setItem(STORAGE_KEYS.CURRENT_JOURNAL_ID, currentJournalId.toString());
    localStorage.setItem(STORAGE_KEYS.LEARNED_PATTERNS,  JSON.stringify(learnedPatterns));

    // Firestore (비동기, 로그인 상태일 때만)
    if (currentUser) {
        saveUserDataToFirestore(currentUser.uid);
    }
}

// ── 프리미엄 기능 체크 ──────────────────────────────
function isPremium() {
    const paid = window.userPlan === 'pro' || window.userPlan === 'organization';
    if (!paid) return false;
    // 만료일이 있는 이용권은 기간이 지나면 무료로 취급
    if (window.userPlanExpiresAt && window.userPlanExpiresAt.getTime() < Date.now()) return false;
    return true;
}

// ── Free 플랜: 월 30건 분개 한도 ──────────────────────────────
const FREE_MONTHLY_JOURNAL_LIMIT = 30;

function countJournalEntriesInMonth(dateStr) {
    const month = String(dateStr || new Date().toISOString()).slice(0, 7); // YYYY-MM
    return (journalEntries || []).filter(e => String(e.date || '').slice(0, 7) === month).length;
}

// 분개를 하나 더 추가해도 되는지 확인. 한도 초과 시 업그레이드 안내를 띄우고 false.
function canAddJournalEntry(dateStr, silent = false) {
    if (isPremium()) return true;
    if (countJournalEntriesInMonth(dateStr) < FREE_MONTHLY_JOURNAL_LIMIT) return true;
    if (!silent) {
        const limitMsg = (typeof i18n !== 'undefined' && i18n.currentLanguage === 'en')
            ? `📊 The Free plan allows ${FREE_MONTHLY_JOURNAL_LIMIT} journal entries per month.<br>Upgrade to Pro for unlimited entries!`
            : `📊 Free 플랜은 한 달에 분개 ${FREE_MONTHLY_JOURNAL_LIMIT}건까지 기록할 수 있어요.<br>Pro로 업그레이드하면 무제한이에요!`;
        showNeoBubble(limitMsg, 5000);
        showUpgradeModal();
    }
    return false;
}

function requirePremium(featureName) {
    if (!isPremium()) {
        const proMsg = (typeof i18n !== 'undefined' && i18n.currentLanguage === 'en')
            ? `⚡ "${featureName}" is a Pro feature!<br>Upgrade to use Neo AI without limits!`
            : `⚡ "${featureName}"은 Pro 플랜 기능이에요!<br>업그레이드하면 네오 AI를 제한 없이 사용할 수 있어요!`;
        showNeoBubble(proMsg, 4000);
        showUpgradeModal();
        return false;
    }
    return true;
}

// ── 업그레이드 모달 ──────────────────────────────
function showUpgradeModal() {
    const modal = document.getElementById('upgradeModal');
    if (modal) modal.style.display = 'flex';
}

function closeUpgradeModal() {
    const modal = document.getElementById('upgradeModal');
    if (modal) modal.style.display = 'none';
}

// ── UI 헬퍼 ──────────────────────────────
// ── 헤더 로그인 상태 반영 ──────────────────────────────
function updateHeaderAuthState(isLoggedIn) {
    const userInfoBar  = document.getElementById('userInfoBar');
    const loginBtn     = document.getElementById('headerLoginBtn');

    if (isLoggedIn) {
        if (userInfoBar) userInfoBar.style.display = 'flex';
        if (loginBtn)    loginBtn.style.display    = 'none';
        // 저장 유도 배너 숨기기
        const banner = document.getElementById('saveNudgeBanner');
        if (banner) banner.style.display = 'none';
    } else {
        if (userInfoBar) userInfoBar.style.display = 'none';
        if (loginBtn)    loginBtn.style.display    = 'flex';
        // 저장 유도 배너 표시
        const banner = document.getElementById('saveNudgeBanner');
        if (banner) banner.style.display = 'flex';
    }
}

function showLoginError(message) {
    const el = document.getElementById('loginError');
    if (el) {
        el.textContent = message;
        el.style.display = 'block';
    }
}

function setLoginLoading(loading) {
    const btn = document.getElementById('googleLoginBtn');
    if (btn) btn.disabled = loading;
    const emailBtn = document.getElementById('emailLoginBtn');
    if (emailBtn) emailBtn.disabled = loading;
}

function toggleAuthMode() {
    const signupMode  = document.getElementById('signupMode');
    const loginMode   = document.getElementById('loginMode');
    const errorEl     = document.getElementById('loginError');
    if (errorEl) errorEl.style.display = 'none';
    if (signupMode && loginMode) {
        const isSignup = signupMode.style.display !== 'none';
        signupMode.style.display = isSignup ? 'none'  : 'block';
        loginMode.style.display  = isSignup ? 'block' : 'none';
    }
}

// ── 에러 메시지 (i18n) ──────────────────────────────
function getAuthErrorMessage(code) {
    const keyMap = {
        'auth/user-not-found':         'auth.firebase.user-not-found',
        'auth/wrong-password':         'auth.firebase.wrong-password',
        'auth/invalid-credential':     'auth.firebase.wrong-password',
        'auth/email-already-in-use':   'auth.firebase.email-in-use',
        'auth/invalid-email':          'auth.firebase.invalid-email',
        'auth/weak-password':          'auth.firebase.weak-password',
        'auth/popup-closed-by-user':   'auth.firebase.popup-closed',
        'auth/network-request-failed': 'auth.firebase.network',
    };
    return _t(keyMap[code] || 'auth.firebase.default');
}
