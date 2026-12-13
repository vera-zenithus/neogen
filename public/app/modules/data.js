// === NeoGen: Data Module ===

// 전역 변수
let accounts = [];
let journalEntries = [];
let currentJournalId = 1;

// 데이터 저장 키
const STORAGE_KEYS = {
    ACCOUNTS: 'zenithus_accounts',
    JOURNAL_ENTRIES: 'zenithus_journal_entries',
    CURRENT_JOURNAL_ID: 'zenithus_current_journal_id',
    LEARNED_PATTERNS: 'zenithus_learned_patterns'
};

// AI 분류를 위한 학습 패턴
let learnedPatterns = [];
let currentRecommendation = null;

// 기본 계정과목 템플릿 (다국어 지원)
const DEFAULT_ACCOUNTS = [
    // 자산
    { code: '101', name: '현금', nameEn: 'Cash', type: 'asset', balance: 0 },
    { code: '102', name: '보통예금', nameEn: 'Bank Deposits', type: 'asset', balance: 0 },
    { code: '103', name: '매출채권', nameEn: 'Accounts Receivable', type: 'asset', balance: 0 },
    { code: '104', name: '재고자산', nameEn: 'Inventory', type: 'asset', balance: 0 },
    { code: '105', name: '건물', nameEn: 'Buildings', type: 'asset', balance: 0 },
    { code: '106', name: '장비', nameEn: 'Equipment', type: 'asset', balance: 0 },

    // 부채
    { code: '201', name: '매입채무', nameEn: 'Accounts Payable', type: 'liability', balance: 0 },
    { code: '202', name: '단기차입금', nameEn: 'Short-term Loans', type: 'liability', balance: 0 },
    { code: '203', name: '미지급금', nameEn: 'Accrued Expenses', type: 'liability', balance: 0 },
    { code: '204', name: '장기차입금', nameEn: 'Long-term Loans', type: 'liability', balance: 0 },

    // 자본
    { code: '301', name: '자본금', nameEn: 'Share Capital', type: 'equity', balance: 0 },
    { code: '302', name: '이익잉여금', nameEn: 'Retained Earnings', type: 'equity', balance: 0 },
    { code: '303', name: '당기순이익', nameEn: 'Net Income', type: 'equity', balance: 0 },

    // 수익
    { code: '401', name: '매출', nameEn: 'Sales Revenue', type: 'revenue', balance: 0 },
    { code: '402', name: '기타수익', nameEn: 'Other Revenue', type: 'revenue', balance: 0 },
    { code: '403', name: '이자수익', nameEn: 'Interest Income', type: 'revenue', balance: 0 },

    // 비용
    { code: '501', name: '매출원가', nameEn: 'Cost of Goods Sold', type: 'expense', balance: 0 },
    { code: '502', name: '급여', nameEn: 'Salaries & Wages', type: 'expense', balance: 0 },
    { code: '503', name: '임차료', nameEn: 'Rent Expense', type: 'expense', balance: 0 },
    { code: '504', name: '사무용품비', nameEn: 'Office Supplies', type: 'expense', balance: 0 },
    { code: '505', name: '통신비', nameEn: 'Communication Expense', type: 'expense', balance: 0 },
    { code: '506', name: '이자비용', nameEn: 'Interest Expense', type: 'expense', balance: 0 }
];

// Guest and authenticated accounts have separate storage namespaces.
// Old unscoped records are retained but never automatically assigned to an account.
let ledgerOwner = 'guest';
let ledgerEpoch = 0;
let ledgerReady = true;
function ledgerStorageKey(key, owner = ledgerOwner) {
    return 'neogen_ledger_v2:' + encodeURIComponent(owner) + ':' + key;
}
function resetLedgerMemory() {
    accounts = DEFAULT_ACCOUNTS.map(account => ({...account}));
    journalEntries = [];
    currentJournalId = 1;
    learnedPatterns = [];
    currentRecommendation = null;
    window.generatedAnnualHTML = '';
}
function selectLedgerOwner(uid) {
    ledgerOwner = uid ? 'uid:' + uid : 'guest';
    ledgerEpoch++;
    ledgerReady = !uid;
    resetLedgerMemory();
    if (typeof clearLedgerInputState === 'function') clearLedgerInputState();
    const frame = document.getElementById('annualFrame'); if (frame) frame.srcdoc = '';
    for (const id of ['journalModal','editJournalModal','accountModal','annualPreview']) {
        const el = document.getElementById(id); if (el) el.style.display = 'none';
    }
    return ledgerEpoch;
}
function ledgerSnapshot() {
    return JSON.parse(JSON.stringify({accounts,journalEntries,currentJournalId,learnedPatterns}));
}
function applyLedgerSnapshot(data) {
    if (!data || !Array.isArray(data.accounts) || !Array.isArray(data.journalEntries) ||
        !Array.isArray(data.learnedPatterns) || !Number.isSafeInteger(data.currentJournalId) || data.currentJournalId < 1) {
        throw new Error('Invalid ledger snapshot');
    }
    const copy = JSON.parse(JSON.stringify(data));
    accounts = copy.accounts;
    journalEntries = copy.journalEntries;
    currentJournalId = copy.currentJournalId;
    learnedPatterns = copy.learnedPatterns;
}
function loadData() {
    if (!ledgerReady) return false;
    const raw = localStorage.getItem(ledgerStorageKey('snapshot'));
    if (!raw) { resetLedgerMemory(); return false; }
    try { applyLedgerSnapshot(JSON.parse(raw)); return true; }
    catch (error) { console.error('Invalid local ledger:',error); ledgerReady=false; return false; }
}
function saveLocalLedger() {
    if (!ledgerReady) return false;
    localStorage.setItem(ledgerStorageKey('snapshot'), JSON.stringify(ledgerSnapshot()));
    return true;
}
function saveData() { return saveLocalLedger(); }

// Recovery is explicit and export-only. Unscoped records must never be assigned
// to a signed-in account without a separate ownership and merge procedure.
function downloadLedgerRecovery() {
    const en = i18n.currentLanguage === 'en';
    const legacy = {};
    for (const key of Object.values(STORAGE_KEYS)) {
        const value=localStorage.getItem(key);
        if(value!==null) legacy[key]=value;
    }
    const owner=ledgerOwner;
    const pending=localStorage.getItem(ledgerStorageKey('pending',owner));
    const snapshot=localStorage.getItem(ledgerStorageKey('snapshot',owner));
    if (!confirm(en ? 'Export locally retained data? Legacy records may belong to another person on this device. Only proceed if authorized. The file contains private financial data.' : '보존된 로컬 데이터를 내보내시겠습니까? 기존 공용 기록은 이 기기의 다른 사용자 소유일 수 있습니다. 권한이 있는 경우에만 진행하세요. 파일에는 민감한 재무정보가 포함됩니다.')) return;
    const payload={schemaVersion:1,exportedAt:new Date().toISOString(),owner,snapshot,pending,legacy:owner==='guest'?legacy:undefined};
    const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
    const link=document.createElement('a');
    link.href=url;link.download='neogen-local-recovery.json';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function pendingLedgerWrite(snapshot,owner=ledgerOwner) {
    const raw=JSON.stringify(snapshot);
    localStorage.setItem(ledgerStorageKey('pending',owner),raw);
    return raw;
}
function acknowledgeLedgerWrite(raw,owner) {
    const key=ledgerStorageKey('pending',owner);
    if(localStorage.getItem(key)===raw) localStorage.removeItem(key);
}
function hasLedgerConflict(remote,owner=ledgerOwner) {
    const pending=localStorage.getItem(ledgerStorageKey('pending',owner));
    if(pending===null) return false;
    try {
        const data=JSON.parse(pending);
        const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
        return JSON.stringify(canonical(data))!==JSON.stringify(canonical(remote));
    } catch {return true;}
}
