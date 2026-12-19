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
    const epoch = selectLedgerOwner(user.uid);
    window.userPlan = 'free';
    window.userPlanExpiresAt = null;
    window.userSubscriptionStatus = null;
    window.userPlanLoaded = false;
    updateAllPages();
    closeLoginModal();

    // 유저 정보 표시
    const userNameEl  = document.getElementById('userName');
    const userPhotoEl = document.getElementById('userPhoto');
    const userTierEl  = document.getElementById('userTier');

    // displayName이 URL(://포함) 또는 이메일(@포함) 형태이면 무시하고 이메일 로컬파트만 표시
    const rawName = user.displayName || '';
    const safeName = (rawName && !rawName.includes('://') && !rawName.includes('@') && rawName.length <= 40)
        ? rawName
        : (user.email?.split('@')[0] || '');
    if (userNameEl)  userNameEl.textContent  = safeName;
    if (userPhotoEl) userPhotoEl.src          = user.photoURL || 'neo-character.png';
    if (userTierEl)  userTierEl.textContent   = '🌱 Free';

    // 설정 탭 유저 정보 업데이트
    updateSettingsInfo(user);

    // Firestore에서 유저 플랜 확인
    await checkUserPlan(user.uid, epoch);
    if (ledgerEpoch !== epoch || currentUser?.uid !== user.uid) return;

    // 데이터 로드 (Firestore → localStorage fallback)
    await loadUserData(user.uid, epoch);
    if (ledgerEpoch !== epoch || currentUser?.uid !== user.uid) return;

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
    selectLedgerOwner(null);
    loadData();
    updateAllPages();
    window.userPlan = 'free';
    window.userPlanExpiresAt = null;
    window.userSubscriptionStatus = null;
    window.userPlanLoaded = true;
    updateSubscriptionUI();
    updateHeaderAuthState(false);
    // 민감 클라이언트 캐시 초기화 (서버 데이터 삭제 아님)
    const neoResult = document.getElementById('neoSearchResult');
    if (neoResult) { neoResult.textContent = ''; neoResult.style.setProperty('display', 'none', 'important'); }
    if (typeof neoContext !== 'undefined') neoContext.userActions = [];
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
    const lang = (typeof i18n !== 'undefined') ? i18n.currentLanguage : 'ko';
    const isEn = lang === 'en';
    try {
        await auth.signOut();
        // replace()로 앱 페이지를 히스토리에서 제거 — 뒤로가기로 돌아올 수 없음
        window.location.replace('/?loggedout=1&lang=' + encodeURIComponent(lang));
    } catch (error) {
        console.error('로그아웃 오류:', error);
        // 실패 시 화면에 재시도 안내 표시
        showNeoBubble(
            isEn ? 'Sign-out failed. Please try again.' : '로그아웃에 실패했습니다. 다시 시도해 주세요.',
            6000
        );
    }
}

// ── 계정 삭제 ──────────────────────────────
let deletionInProgress = false;
async function deleteAccount() {
    const user=auth.currentUser;
    if(!user || deletionInProgress) return;
    const en=i18n.currentLanguage==='en';
    if(!confirm(en?'Permanently delete your account and ledger? Export a backup first. Required billing records may be retained.':'계정과 회계 데이터를 영구 삭제하시겠습니까? 먼저 백업해 주세요. 보존이 필요한 결제 기록은 남을 수 있습니다.')) return;
    deletionInProgress=true;
    const epoch=ledgerEpoch;
    try {
        const token=await user.getIdToken(true);
        if(auth.currentUser?.uid!==user.uid || ledgerEpoch!==epoch) return;
        const res=await fetch('/api/delete-account',{method:'POST',headers:{Authorization:'Bearer '+token}});
        const result=await res.json();
        if(!res.ok || result.ok!==true) {
            const messages={
                recent_login_required:en?'Sign out and sign in again before deleting your account.':'로그아웃 후 다시 로그인하여 탈퇴를 진행해 주세요.',
                subscription_active:en?'A subscription may still be active. Manage it with the billing provider before requesting deletion.':'유효하거나 갱신 가능한 구독이 있습니다. 결제 플랫폼에서 구독을 확인한 후 탈퇴를 요청해 주세요.',
                deletion_pending:en?'Ledger deletion was processed, but account cleanup is pending. Please retry.':'회계 데이터 삭제는 처리되었으나 계정 정리가 완료되지 않았습니다. 다시 시도해 주세요.'
            };
            if(result.error==='deletion_pending' && ledgerEpoch===epoch) {
                ledgerReady=false;resetLedgerMemory();updateAllPages();
                const neoResult=document.getElementById('neoSearchResult');
                if(neoResult){neoResult.textContent='';neoResult.style.setProperty('display','none','important');}
                if(typeof neoContext!=='undefined') neoContext.userActions=[];
                try{await auth.signOut();}catch(e){console.error('signOut on pending:',e);}
                deletionInProgress=false;
                window.location.replace('/account-deleted?status=pending&lang='+encodeURIComponent(en?'en':'ko'));
                return;
            }
            alert(messages[result.error] || (en?'Account deletion could not be confirmed.':'계정 삭제 완료를 확인하지 못했습니다.'));
            return;
        }
        for(const key of ['snapshot','backup','pending']) localStorage.removeItem(ledgerStorageKey(key,'uid:'+user.uid));
        if(ledgerEpoch===epoch && auth.currentUser?.uid===user.uid) {
            ledgerReady=false;resetLedgerMemory();updateAllPages();
            const neoResult=document.getElementById('neoSearchResult');
            if(neoResult){neoResult.textContent='';neoResult.style.setProperty('display','none','important');}
            if(typeof neoContext!=='undefined') neoContext.userActions=[];
            await auth.signOut();
        }
        deletionInProgress=false;
        window.location.replace('/account-deleted?status=deleted&lang='+encodeURIComponent(en?'en':'ko'));
    } catch(e) {
        alert(en?'Account deletion could not be confirmed.':'계정 삭제 완료를 확인하지 못했습니다.');
    } finally {deletionInProgress=false;}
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
async function checkUserPlan(uid, epoch = ledgerEpoch) {
    try {
        const doc = await db.collection('users').doc(uid).get();
        if (ledgerEpoch !== epoch || currentUser?.uid !== uid) return;
        const userTierEl = document.getElementById('userTier');

        if (doc.exists) {
            const data = doc.data();
            const exp = data.plan_expires_at;
            const expires = exp?.toDate?.();
            const plan = data.plan === 'pro' && Number.isFinite(expires?.getTime()) && expires.getTime() > Date.now() ? 'pro' : 'free';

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
            window.userPlanExpiresAt = plan === 'pro' ? expires : null;
            window.userSubscriptionStatus = data.paddle_subscription_status || null;
            window.userPlanLoaded = true;
            updateSubscriptionUI();
        } else {
            // 신규 유저 → Firestore에 등록
            await db.collection('users').doc(uid).set({
                plan:      'free',
                createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                email:     auth.currentUser?.email || ''
            });
            if (ledgerEpoch !== epoch || currentUser?.uid !== uid) return;
            window.userPlan = 'free';
            window.userPlanExpiresAt = null;
            window.userSubscriptionStatus = null;
            window.userPlanLoaded = true;
            updateSubscriptionUI();
        }
    } catch (error) {
        if (ledgerEpoch !== epoch || currentUser?.uid !== uid) return;
        console.error('플랜 확인 오류:', error);
        window.userPlan = 'free';
        window.userPlanExpiresAt = null;
        window.userSubscriptionStatus = null;
        window.userPlanLoaded = true; // 에러 시에도 로딩 완료 처리
        updateSubscriptionUI();
    }
}

// ── 설정 탭 구독 UI 업데이트 ──────────────────────────────
function updateSubscriptionUI() {
    const badgeEl    = document.getElementById('settingsPlanBadge');
    const statusEl   = document.getElementById('settingsPlanStatus');
    const detailEl   = document.getElementById('settingsPlanDetail');
    const portalBtn  = document.getElementById('settingsPortalBtn');
    const noteEl     = document.getElementById('settingsSubCancelNote');
    if (!badgeEl) return;

    // 플랜 로딩 중: Free 임의 표시 금지
    if (window.userPlanLoaded !== true) {
        badgeEl.textContent      = '...';
        badgeEl.style.background = 'var(--border)';
        badgeEl.style.color      = 'var(--text-secondary)';
        if (statusEl) statusEl.textContent = '';
        if (detailEl) detailEl.textContent = '';
        if (portalBtn) { portalBtn.textContent = '...'; portalBtn.disabled = true; portalBtn.style.opacity = '0.5'; }
        if (noteEl) noteEl.style.display = 'none';
        return;
    }
    if (portalBtn) { portalBtn.disabled = false; portalBtn.style.opacity = '1'; }

    const plan      = window.userPlan || 'free';
    const expiresAt = window.userPlanExpiresAt; // Date or null
    const subStatus = window.userSubscriptionStatus; // 'active'|'canceled'|'past_due'|null
    const isEn      = (typeof i18n !== 'undefined') && i18n.currentLanguage === 'en';

    if (plan === 'pro') {
        badgeEl.textContent   = 'Pro';
        badgeEl.style.background = 'var(--accent, #2563eb)';
        badgeEl.style.color   = '#fff';

        // Status label
        const statusMap = {
            active:   isEn ? _t('settings.sub_active')   : _t('settings.sub_active'),
            canceled: isEn ? _t('settings.sub_canceled') : _t('settings.sub_canceled'),
            past_due: isEn ? _t('settings.sub_past_due') : _t('settings.sub_past_due'),
        };
        statusEl.textContent = statusMap[subStatus] || _t('settings.sub_active');

        // Expiry / renewal date
        if (expiresAt instanceof Date && Number.isFinite(expiresAt.getTime())) {
            const dateStr = expiresAt.toLocaleDateString(isEn ? 'en-US' : 'ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });
            const label   = subStatus === 'canceled' ? _t('settings.sub_expires') : _t('settings.sub_renews');
            detailEl.textContent = `${label}: ${dateStr}`;
        } else {
            detailEl.textContent = '';
        }

        // Portal button
        if (portalBtn) {
            portalBtn.textContent = _t('settings.sub_manage_btn');
            portalBtn.onclick = () => { if (typeof openCustomerPortal === 'function') openCustomerPortal(); };
            portalBtn.style.borderColor = 'var(--border)';
            portalBtn.style.background  = 'var(--bg-subtle)';
            portalBtn.style.color       = 'var(--text-primary)';
        }

        // Show cancel note in danger zone when Pro is active
        if (noteEl) noteEl.style.display = '';
    } else {
        // Free plan
        badgeEl.textContent      = _t('settings.sub_plan_free');
        badgeEl.style.background = 'var(--border)';
        badgeEl.style.color      = 'var(--text-secondary)';
        statusEl.textContent     = '';
        detailEl.textContent     = '';

        if (portalBtn) {
            portalBtn.textContent = _t('settings.sub_upgrade_btn');
            portalBtn.onclick = () => { if (typeof showPaywall === 'function') showPaywall(); };
            portalBtn.style.borderColor = 'var(--accent, #2563eb)';
            portalBtn.style.background  = 'var(--accent, #2563eb)';
            portalBtn.style.color       = '#fff';
        }

        if (noteEl) noteEl.style.display = 'none';
    }
}

// ── Firestore 데이터 로드 ──────────────────────────────
async function loadUserData(uid, epoch = ledgerEpoch) {
    try {
        const doc = await db.collection('userData').doc(uid).get();
        if (ledgerEpoch !== epoch || currentUser?.uid !== uid) return;
        if (doc.exists) {
            const data = doc.data();
            const remote={accounts:data.accounts ?? [],journalEntries:data.journalEntries ?? [],currentJournalId:data.currentJournalId ?? 1,learnedPatterns:data.learnedPatterns ?? []};
            if (hasLedgerConflict(remote)) {
                ledgerReady=false;
                resetLedgerMemory();
                alert(i18n.currentLanguage==='en'?'Unsynced local changes differ from cloud data. Export a recovery copy in Settings before resolving the conflict.':'미동기화 로컬 기록과 클라우드 데이터가 다릅니다. 충돌을 해결하기 전에 설정에서 복구 파일을 내려받으세요.');
                return;
            }
            const pending=localStorage.getItem(ledgerStorageKey('pending'));
            if(pending!==null) acknowledgeLedgerWrite(pending,ledgerOwner);
            applyLedgerSnapshot(remote);
            ledgerReady = true;
            saveLocalLedger();
        } else {
            ledgerReady = true;
            // No implicit migration of guest or legacy records.
            if(localStorage.getItem(ledgerStorageKey('pending'))!==null) {
                ledgerReady=false;
                alert(i18n.currentLanguage==='en'?'Unsynced local data requires recovery. Export a recovery copy in Settings.':'미동기화 데이터의 복구가 필요합니다. 설정에서 복구 파일을 내려받으세요.');
                return;
            }
            loadData();
        }
    } catch (error) {
        if (ledgerEpoch !== epoch || currentUser?.uid !== uid) return;
        console.error('Cloud ledger read failed:',error);
        // Fail closed on a failed cloud read. Do not overwrite remote data.
        resetLedgerMemory();
        ledgerReady = false;
        alert(i18n.currentLanguage === 'en' ? 'Cloud data could not be loaded. Reload before making changes.' : '클라우드 데이터를 불러오지 못했습니다. 변경하기 전에 새로고침해 주세요.');
    }
}

// Serialize writes per account in this browser tab; never send a queued write
// under a different login session. Pending snapshots remain available for recovery.
const ledgerWriteQueues = new Map();
async function saveUserDataToFirestore(uid, snapshot = ledgerSnapshot(), epoch = ledgerEpoch) {
    if (!ledgerReady || ledgerEpoch !== epoch || currentUser?.uid !== uid || ledgerOwner !== 'uid:'+uid) return false;
    const owner='uid:'+uid;
    const raw=pendingLedgerWrite(snapshot,owner);
    const previous=ledgerWriteQueues.get(owner) || Promise.resolve();
    const work=previous.catch(()=>{}).then(async()=>{
        if(!ledgerReady || ledgerEpoch!==epoch || currentUser?.uid!==uid || ledgerOwner!==owner) return false;
        try {
            await db.collection('userData').doc(uid).set({
                ...snapshot,
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            });
            acknowledgeLedgerWrite(raw,owner);
            return true;
        } catch (error) {
            console.error('Cloud ledger write failed:',error?.code || 'unknown');
            if (ledgerEpoch === epoch) alert(i18n.currentLanguage === 'en' ? 'Cloud save failed. Your local copy is retained.' : '클라우드 저장에 실패했습니다. 로컬 사본은 보존됩니다.');
            return false;
        }
    });
    ledgerWriteQueues.set(owner,work);
    try{return await work;}
    finally{if(ledgerWriteQueues.get(owner)===work)ledgerWriteQueues.delete(owner);}
}

function saveData() {
    if (!saveLocalLedger()) return false;
    if (currentUser && ledgerOwner === 'uid:'+currentUser.uid) {
        saveUserDataToFirestore(currentUser.uid, ledgerSnapshot(), ledgerEpoch);
    }
    return true;
}

// ── 프리미엄 기능 체크 ──────────────────────────────
function isPremium() {
    return window.userPlan === 'pro' &&
        window.userPlanExpiresAt instanceof Date &&
        Number.isFinite(window.userPlanExpiresAt.getTime()) &&
        window.userPlanExpiresAt.getTime() > Date.now();
}

// Journal entries are unlimited on all plans. AI and premium feature gates remain separate.
function canAddJournalEntry() {
    return true;
}

function requirePremium(featureName) {
    if (!isPremium()) {
        const proMsg = (typeof i18n !== 'undefined' && i18n.currentLanguage === 'en')
            ? `⚡ "${featureName}" is a Pro feature!<br>Upgrade to unlock this feature.`
            : `⚡ "${featureName}"은 Pro 플랜 기능이에요!<br>업그레이드하면 이 기능을 이용할 수 있어요!`;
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

// ── BFCache 복원 시 인증 재검증 ──────────────────────────────
// 뒤로가기로 BFCache에서 복원된 경우 onAuthStateChanged가 재실행되지 않을 수 있음.
// persisted=true 이면 DOM이 이전 로그인 상태로 복원될 수 있으므로 즉시 초기화 후 재검증.
window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    // DOM 즉시 초기화 — 인증 확인 전 민감 데이터 노출 방지
    onUserLoggedOut();
    // Firebase auth.currentUser는 IndexedDB 기반으로 BFCache와 무관하게 최신 상태를 유지.
    // 로그인 중이면 데이터를 재로드, 로그아웃 상태면 로그인 화면 표시.
    const restored = typeof auth !== 'undefined' ? auth.currentUser : null;
    if (restored) {
        onUserLoggedIn(restored);
    } else {
        openLoginModal();
    }
});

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
