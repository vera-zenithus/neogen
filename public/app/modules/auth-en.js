// === NeoGen: Auth Module (English) ===

let currentUser = null;

// Auth state listener
auth.onAuthStateChanged(async (user) => {
    if (user) {
        currentUser = user;
        await onUserLoggedIn(user);
    } else {
        currentUser = null;
        onUserLoggedOut();
    }
});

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

    if (userNameEl)  userNameEl.textContent = user.displayName || user.email;
    if (userPhotoEl && user.photoURL) userPhotoEl.src = user.photoURL;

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
        await auth.createUserWithEmailAndPassword(email, password);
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
    return window.userPlan === 'pro' || window.userPlan === 'organization';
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
