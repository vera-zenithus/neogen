// === NeoGen: Auth Module ===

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
    m.innerHTML = `
      <div style="background:#0f1f3d;border:1px solid rgba(6,182,212,.25);border-radius:22px;padding:30px 24px;max-width:380px;width:100%;color:#fff;text-align:center;">
        <h3 style="margin:0 0 12px;">📧 이메일 인증이 필요해요</h3>
        <p style="margin:0 0 20px;font-size:14px;line-height:1.7;color:rgba(255,255,255,.75);"><b>${esc(user.email)}</b>에게 인증 메일을 보냈어요.<br>메일의 링크를 누른 뒤 아래 <b>인증 완료</b>를 눌러 주세요.<br><span style="opacity:.6;font-size:12px">메일이 안 보이면 스팸함을 확인해 주세요.</span></p>
        <div id="verifyMsg" style="min-height:18px;font-size:12px;color:#fcd34d;margin-bottom:10px;"></div>
        <button id="verifyDone" style="width:100%;padding:13px;border-radius:12px;border:none;background:#06b6d4;color:#0a1628;font-weight:700;cursor:pointer;font-family:inherit;margin-bottom:8px;">인증 완료</button>
        <button id="verifyResend" style="width:100%;padding:11px;border-radius:12px;border:1px solid rgba(255,255,255,.15);background:transparent;color:#fff;cursor:pointer;font-family:inherit;margin-bottom:8px;">메일 다시 보내기</button>
        <button id="verifyOut" style="background:none;border:none;color:rgba(255,255,255,.4);cursor:pointer;font-family:inherit;font-size:13px;">다른 계정으로 로그인</button>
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
                msg('아직 인증이 확인되지 않았어요. 메일의 링크를 먼저 눌러 주세요.');
            }
        } catch (e) { msg('잠시 후 다시 시도해 주세요.'); }
    };
    m.querySelector('#verifyResend').onclick = async () => {
        try { await user.sendEmailVerification(); msg('인증 메일을 다시 보냈어요.'); }
        catch (e) { msg('잠시 후 다시 시도해 주세요.'); }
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

    // Firestore에서 유저 플랜 확인
    await checkUserPlan(user.uid);

    // 데이터 로드 (Firestore → localStorage fallback)
    await loadUserData(user.uid);

    // 헤더 상태 업데이트
    updateHeaderAuthState(true);

    // 데이터 동기화 후 UI 갱신
    updateAllPages();

    showNeoBubble(`안녕하세요, ${user.displayName?.split(' ')[0] || ''}! 👋 네오예요!`, 3000);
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
        showLoginError('이메일과 비밀번호를 입력해주세요.');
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
        showLoginError('이메일과 비밀번호를 입력해주세요.');
        return;
    }
    if (password.length < 6) {
        showLoginError('비밀번호는 6자 이상이어야 합니다.');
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
    if (!confirm('로그아웃 하시겠습니까?')) return;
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

    const confirmed = confirm(
        '⚠️ 계정을 삭제하시겠습니까?\n\n' +
        '계정을 삭제하면 모든 데이터(분개장, 계정과목, 재무제표 등)가 영구적으로 삭제되며 복구할 수 없습니다.\n\n' +
        '정말로 삭제하시려면 확인을 눌러주세요.'
    );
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
        alert('계정이 삭제되었습니다. 그동안 네오젠을 이용해주셔서 감사합니다.');
    } catch (error) {
        if (error.code === 'auth/requires-recent-login') {
            alert('보안을 위해 계정 삭제는 최근 로그인이 필요합니다.\n로그아웃 후 다시 로그인하고 계정 삭제를 시도해주세요.');
            await auth.signOut();
        } else {
            console.error('계정 삭제 오류:', error);
            alert('계정 삭제 중 오류가 발생했습니다. 다시 시도해주세요.');
        }
    }
}

// ── 비밀번호 재설정 ──────────────────────────────
async function resetPassword() {
    const email = document.getElementById('loginEmail')?.value?.trim();
    if (!email) {
        showLoginError('이메일을 입력 후 클릭해주세요.');
        return;
    }
    try {
        await auth.sendPasswordResetEmail(email);
        showLoginError('✅ 재설정 이메일을 보냈어요! 메일함을 확인해주세요.');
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
        showNeoBubble(`📊 Free 플랜은 한 달에 분개 ${FREE_MONTHLY_JOURNAL_LIMIT}건까지 기록할 수 있어요.<br>Pro로 업그레이드하면 무제한이에요!`, 5000);
        showUpgradeModal();
    }
    return false;
}

function requirePremium(featureName) {
    if (!isPremium()) {
        showNeoBubble(`⚡ "${featureName}"은 Pro 플랜 기능이에요!<br>업그레이드하면 네오 AI를 제한 없이 사용할 수 있어요!`, 4000);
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

// ── 에러 메시지 한국어화 ──────────────────────────────
function getAuthErrorMessage(code) {
    const messages = {
        'auth/user-not-found':       '등록되지 않은 이메일이에요.',
        'auth/wrong-password':       '비밀번호가 틀렸어요.',
        'auth/email-already-in-use': '이미 사용 중인 이메일이에요.',
        'auth/invalid-email':        '올바른 이메일 형식이 아니에요.',
        'auth/weak-password':        '비밀번호가 너무 약해요. (6자 이상)',
        'auth/popup-closed-by-user': '로그인 창이 닫혔어요. 다시 시도해주세요.',
        'auth/network-request-failed': '네트워크 오류예요. 인터넷 연결을 확인해주세요.',
    };
    return messages[code] || '오류가 발생했어요. 다시 시도해주세요.';
}
