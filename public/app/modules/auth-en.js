// === NeoGen: Auth Module (English) ===

let currentUser = null;

// Auth state listener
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
        <h3 style="margin:0 0 12px;">📧 Please verify your email</h3>
        <p style="margin:0 0 20px;font-size:14px;line-height:1.7;color:rgba(255,255,255,.75);">We sent a verification email to <b>${esc(user.email)}</b>. Click the link in that email, then press <b>Done</b> below.<br><span style="opacity:.6;font-size:12px">Please check your spam folder if you do not see it.</span></p>
        <div id="verifyMsg" style="min-height:18px;font-size:12px;color:#fcd34d;margin-bottom:10px;"></div>
        <button id="verifyDone" style="width:100%;padding:13px;border-radius:12px;border:none;background:#06b6d4;color:#0a1628;font-weight:700;cursor:pointer;font-family:inherit;margin-bottom:8px;">Done</button>
        <button id="verifyResend" style="width:100%;padding:11px;border-radius:12px;border:1px solid rgba(255,255,255,.15);background:transparent;color:#fff;cursor:pointer;font-family:inherit;margin-bottom:8px;">Resend email</button>
        <button id="verifyOut" style="background:none;border:none;color:rgba(255,255,255,.4);cursor:pointer;font-family:inherit;font-size:13px;">Use another account</button>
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
                msg('Not verified yet. Please click the link in the email first.');
            }
        } catch (e) { msg('Please try again in a moment.'); }
    };
    m.querySelector('#verifyResend').onclick = async () => {
        try { await user.sendEmailVerification(); msg('Verification email sent again.'); }
        catch (e) { msg('Please try again in a moment.'); }
    };
    m.querySelector('#verifyOut').onclick = async () => { m.remove(); await auth.signOut(); openLoginModal(); };
}


function openLoginModal() {
    const modal = document.getElementById('loginScreen');
    if (modal) modal.style.display = 'flex';
}

function closeLoginModal() {
    const modal = document.getElementById('loginScreen');
    if (modal) modal.style.display = 'none';
}

async function onUserLoggedIn(user) {
    closeLoginModal();

    const userNameEl  = document.getElementById('userName');
    const userPhotoEl = document.getElementById('userPhoto');

    if (userNameEl)  userNameEl.textContent = user.displayName || user.email?.split('@')[0] || '';
    if (userPhotoEl) userPhotoEl.src = user.photoURL || 'neo-character.png';

    await checkUserPlan(user.uid);
    await loadUserDataFromFirestore(user.uid);

    updateHeaderAuthState(true);
    if (typeof updateAllPages === 'function') updateAllPages();

    const name = user.displayName?.split(' ')[0] || '';
    if (typeof showNeoBubble === 'function') {
        showNeoBubble(`Welcome back, ${name}! I'm Neo! 👋`, 3000);
    }
}

function onUserLoggedOut() {
    updateHeaderAuthState(false);
}

async function signInWithGoogle() {
    try {
        setLoginLoading(true);
        await auth.signInWithPopup(googleProvider);
    } catch (error) {
        console.error('Google sign-in error:', error);
        showLoginError(getAuthErrorMessage(error.code));
        setLoginLoading(false);
    }
}

async function signInWithEmail() {
    const email    = document.getElementById('loginEmail')?.value?.trim();
    const password = document.getElementById('loginPassword')?.value;

    if (!email || !password) {
        showLoginError('Please enter your email and password.');
        return;
    }

    try {
        setLoginLoading(true);
        await auth.signInWithEmailAndPassword(email, password);
    } catch (error) {
        console.error('Email sign-in error:', error);
        showLoginError(getAuthErrorMessage(error.code));
        setLoginLoading(false);
    }
}

async function signUpWithEmail() {
    const email    = document.getElementById('loginEmail')?.value?.trim();
    const password = document.getElementById('loginPassword')?.value;

    if (!email || !password) {
        showLoginError('Please enter your email and password.');
        return;
    }
    if (password.length < 6) {
        showLoginError('Password must be at least 6 characters.');
        return;
    }

    try {
        setLoginLoading(true);
        const cred = await auth.createUserWithEmailAndPassword(email, password);
        try { await cred.user.sendEmailVerification(); } catch (e) { console.error('verification email error:', e); }
        setLoginLoading(false);
        showVerifyEmailModal(cred.user);
    } catch (error) {
        console.error('Sign-up error:', error);
        showLoginError(getAuthErrorMessage(error.code));
        setLoginLoading(false);
    }
}

async function signOut() {
    if (!confirm('Are you sure you want to sign out?')) return;
    try {
        await auth.signOut();
    } catch (error) {
        console.error('Sign-out error:', error);
    }
}

async function deleteAccount() {
    const user = auth.currentUser;
    if (!user) return;

    const confirmed = confirm(
        '⚠️ Delete your account?\n\n' +
        'This will permanently delete all your data (journal entries, chart of accounts, financial reports, etc.) and cannot be undone.\n\n' +
        'Press OK to confirm account deletion.'
    );
    if (!confirmed) return;

    try {
        await db.collection('userData').doc(user.uid).delete();
        await db.collection('users').doc(user.uid).delete();
    } catch (error) {
        console.error('Firestore data deletion error:', error);
    }

    try {
        await user.delete();
        alert('Your account has been deleted. Thank you for using NeoGen.');
    } catch (error) {
        if (error.code === 'auth/requires-recent-login') {
            alert('For security, account deletion requires a recent login.\nPlease sign out, sign in again, and then delete your account.');
            await auth.signOut();
        } else {
            console.error('Account deletion error:', error);
            alert('An error occurred while deleting your account. Please try again.');
        }
    }
}

async function resetPassword() {
    const email = document.getElementById('loginEmail')?.value?.trim();
    if (!email) {
        showLoginError('Enter your email first, then click this button.');
        return;
    }
    try {
        await auth.sendPasswordResetEmail(email);
        showLoginError('Reset email sent! Check your inbox.');
    } catch (error) {
        showLoginError(getAuthErrorMessage(error.code));
    }
}

async function checkUserPlan(uid) {
    try {
        const doc = await db.collection('users').doc(uid).get();
        if (doc.exists) {
            window.userPlan = doc.data().plan || 'free';
            const exp = doc.data().plan_expires_at;
            window.userPlanExpiresAt = exp && exp.toDate ? exp.toDate() : null;
        } else {
            await db.collection('users').doc(uid).set({
                plan: 'free',
                createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                email: auth.currentUser?.email || ''
            });
            window.userPlan = 'free';
        }
    } catch (error) {
        console.error('Plan check error:', error);
        window.userPlan = 'free';
    }
}

async function loadUserDataFromFirestore(uid) {
    try {
        const doc = await db.collection('userData').doc(uid).get();
        if (doc.exists) {
            const data = doc.data();
            if (data.accounts)           accounts           = data.accounts;
            if (data.journalEntries)     journalEntries     = data.journalEntries;
            if (data.currentJournalId)   currentJournalId   = data.currentJournalId;
            if (data.learnedPatterns)    learnedPatterns    = data.learnedPatterns;
            console.log('Loaded data from Firestore');
        } else {
            loadData();
            if (accounts.length > 0 || journalEntries.length > 0) {
                await saveDataToFirestore(uid);
            }
        }
    } catch (error) {
        console.error('Data load error:', error);
        loadData();
    }
}

async function saveDataToFirestore(uid) {
    try {
        await db.collection('userData').doc(uid).set({
            accounts,
            journalEntries,
            currentJournalId,
            learnedPatterns,
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
    } catch (error) {
        console.error('Firestore save error:', error);
    }
}

// Override saveData to also sync to Firestore
const _origSaveData = typeof saveData === 'function' ? saveData : null;
function saveData() {
    localStorage.setItem(STORAGE_KEYS.ACCOUNTS,            JSON.stringify(accounts));
    localStorage.setItem(STORAGE_KEYS.JOURNAL_ENTRIES,     JSON.stringify(journalEntries));
    localStorage.setItem(STORAGE_KEYS.CURRENT_JOURNAL_ID,  currentJournalId.toString());
    localStorage.setItem(STORAGE_KEYS.LEARNED_PATTERNS,    JSON.stringify(learnedPatterns));

    if (currentUser) {
        saveDataToFirestore(currentUser.uid);
    }
}

function isPremium() {
    const paid = window.userPlan === 'pro' || window.userPlan === 'organization';
    if (!paid) return false;
    if (window.userPlanExpiresAt && window.userPlanExpiresAt.getTime() < Date.now()) return false;
    return true;
}

// ── Free plan: 30 journal entries per month (same rule as the Korean app) ──
const FREE_MONTHLY_JOURNAL_LIMIT = 30;
const UPGRADE_URL = '/app/?upgrade=pro_monthly';

function showUpgradeNotice(text) {
    showNeoBubble(`${text}<br><a href="${UPGRADE_URL}" style="color:#06b6d4;font-weight:700;">Upgrade to Pro →</a>`, 7000);
}

function countJournalEntriesInMonth(dateStr) {
    const month = String(dateStr || new Date().toISOString()).slice(0, 7);
    return (journalEntries || []).filter(e => String(e.date || '').slice(0, 7) === month).length;
}

function canAddJournalEntry(dateStr, silent = false) {
    if (isPremium()) return true;
    if (countJournalEntriesInMonth(dateStr) < FREE_MONTHLY_JOURNAL_LIMIT) return true;
    if (!silent) showUpgradeNotice(`📊 The Free plan allows ${FREE_MONTHLY_JOURNAL_LIMIT} journal entries per month.`);
    return false;
}

function requirePremium(featureName) {
    if (isPremium()) return true;
    showUpgradeNotice(`⚡ "${featureName}" is a Pro feature.`);
    return false;
}

function updateHeaderAuthState(isLoggedIn) {
    const userInfoBar = document.getElementById('userInfoBar');
    const loginBtn    = document.getElementById('headerLoginBtn');

    if (isLoggedIn) {
        if (userInfoBar) userInfoBar.style.display = 'flex';
        if (loginBtn)    loginBtn.style.display    = 'none';
    } else {
        if (userInfoBar) userInfoBar.style.display = 'none';
        if (loginBtn)    loginBtn.style.display    = 'flex';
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
    const signupMode = document.getElementById('signupMode');
    const loginMode  = document.getElementById('loginMode');
    const errorEl    = document.getElementById('loginError');
    if (errorEl) errorEl.style.display = 'none';
    if (signupMode && loginMode) {
        const isSignup = signupMode.style.display !== 'none';
        signupMode.style.display = isSignup ? 'none'  : 'block';
        loginMode.style.display  = isSignup ? 'block' : 'none';
    }
}

function getAuthErrorMessage(code) {
    const messages = {
        'auth/user-not-found':         'No account found with this email.',
        'auth/wrong-password':         'Incorrect password.',
        'auth/email-already-in-use':   'This email is already registered.',
        'auth/invalid-email':          'Please enter a valid email address.',
        'auth/weak-password':          'Password is too weak. (min. 6 characters)',
        'auth/popup-closed-by-user':   'Sign-in window was closed. Please try again.',
        'auth/network-request-failed': 'Network error. Please check your connection.',
    };
    return messages[code] || 'An error occurred. Please try again.';
}
