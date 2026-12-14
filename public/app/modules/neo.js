// === NeoGen: Neo Module ===

// 스마트 네오 시스템
let neoContext = {
    userActions: [],
    currentTab: 'dashboard',
    lastInteraction: Date.now(),
    helpLevel: 'beginner' // beginner, intermediate, advanced
};

// 네오 초기 인사 - 개선된 버전
function initNeo() {
    // 자동완성 기능 초기화
    initNeoSearchAutocomplete();
    bindNeoQuestionForm();


    setTimeout(() => {
        const welcomeMessages = [
            i18n.t('neo.welcome.0'),
            i18n.t('neo.welcome.1'),
            i18n.t('neo.welcome.2')
        ];
        const message = welcomeMessages[Math.floor(Math.random() * welcomeMessages.length)];
        showNeoBubble(message, 4000);
    }, 2000);

    // 사용량 기반 맞춤 도움말
    setTimeout(() => {
        if (neoContext.userActions.length === 0) {
            showNeoBubble(i18n.t('neo.idle_tip'), 5000);
        }
    }, 300000); // 5분

    // 주기적 도움말 (10분마다)
    setInterval(() => {
        if (neoContext.userActions.length > 0 && Math.random() < 0.3) { // 30% 확률
            const helpfulTips = [
                i18n.t('neo.guide.0'),
                i18n.t('neo.guide.1'),
                i18n.t('neo.guide.2'),
                i18n.t('neo.guide.3')
            ];
            const tip = helpfulTips[Math.floor(Math.random() * helpfulTips.length)];
            showNeoBubble(tip, 3000);
        }
    }, 600000); // 10분
}

// 네오 말풍선 제어
function showNeoBubble(message, duration = 5000) {
    const bubble = document.getElementById('neoBubble');
    if (document.body.classList.contains('neo-panel-open')) return;
    if (bubble) {
        bubble.innerHTML = message;
        bubble.classList.add('show');

        if (duration > 0) {
            setTimeout(() => {
                bubble.classList.remove('show');
            }, duration);
        }
    }
}

function toggleNeoBubble() {
    const bubble = document.getElementById('neoBubble');
    if (bubble) {
        if (bubble.classList.contains('show')) {
            bubble.classList.remove('show');
        } else {
            const contextualMessage = getContextualNeoMessage();
            showNeoBubble(contextualMessage, 5000);
        }
    }
}

// 상황별 맞춤 네오 메시지 시스템
function getContextualNeoMessage() {
    const currentTab = neoContext.currentTab;
    const userLevel = neoContext.helpLevel;
    const actionCount = neoContext.userActions.length;

    // 초보자를 위한 단계별 가이드
    if (userLevel === 'beginner' && actionCount < 3) {
        return getBeginnerGuideMessage(currentTab);
    }

    // 탭별 맞춤 메시지
    switch (currentTab) {
        case 'smart-input':
            return getSmartInputTips();
        case 'journal':
            return getJournalTips();
        case 'accounts':
            return getAccountsTips();
        case 'ledger':
            return getLedgerTips();
        case 'reports':
            return getReportsTips();
        case 'annual':
            return getAnnualTips();
        default:
            return getGeneralTips();
    }
}

function getBeginnerGuideMessage(currentTab) {
    const beginnerMessages = {
        'dashboard': i18n.t('neo.guide.4'),
        'smart-input': i18n.t('neo.guide.5'),
        'journal': i18n.t('neo.guide.6'),
        'accounts': i18n.t('neo.guide.7'),
        'ledger': i18n.t('neo.guide.8'),
        'reports': i18n.t('neo.guide.9'),
        'annual': i18n.t('neo.guide.10')
    };

    return beginnerMessages[currentTab] || beginnerMessages['dashboard'];
}

function getSmartInputTips() {
    const tips = [
        i18n.t('neo.guide.11'),
        i18n.t('neo.guide.12'),
        i18n.t('neo.guide.13'),
        i18n.t('neo.guide.14')
    ];
    return tips[Math.floor(Math.random() * tips.length)];
}

function getJournalTips() {
    const tips = [
        i18n.t('neo.guide.15'),
        i18n.t('neo.guide.16'),
        i18n.t('neo.guide.17')
    ];
    return tips[Math.floor(Math.random() * tips.length)];
}

function getAccountsTips() {
    const tips = [
        i18n.t('neo.guide.18'),
        i18n.t('neo.guide.19'),
        i18n.t('neo.guide.20')
    ];
    return tips[Math.floor(Math.random() * tips.length)];
}

function getLedgerTips() {
    const tips = [
        i18n.t('neo.guide.21'),
        i18n.t('neo.guide.22'),
        i18n.t('neo.guide.23')
    ];
    return tips[Math.floor(Math.random() * tips.length)];
}

function getReportsTips() {
    const reportCount = journalEntries.length;
    if (reportCount === 0) {
        return i18n.t('neo.guide.24');
    }

    const tips = [
        i18n.t('neo.guide.25'),
        i18n.t('neo.guide.26'),
        i18n.t('neo.report_count').replace('{n}', String(reportCount))
    ];
    return tips[Math.floor(Math.random() * tips.length)];
}

function getAnnualTips() {
    const tips = [
        i18n.t('neo.guide.27'),
        i18n.t('neo.guide.28'),
        i18n.t('neo.guide.29')
    ];
    return tips[Math.floor(Math.random() * tips.length)];
}

function getGeneralTips() {
    const tips = [
        i18n.t('neo.guide.30'),
        i18n.t('neo.guide.31'),
        i18n.t('neo.guide.32'),
        i18n.t('neo.guide.33')
    ];
    return tips[Math.floor(Math.random() * tips.length)];
}

// 커밍순 기능
function showComingSoon(feature) {
    const featureNames = {
        'tutorial': i18n.t('neo.guide.34')
    };

    showNeoBubble(i18n.t('neo.coming_soon_msg').replace('{feature}', featureNames[feature] || feature), 4000);

    // 네오 캐릭터 진동 효과
    const neoHelper = document.getElementById('neoHelper');
    if (neoHelper) {
        neoHelper.style.animation = 'shake 0.5s ease-in-out';
        setTimeout(() => {
            neoHelper.style.animation = '';
        }, 500);
    }
}

// 네오 AI 검색 기능 (베라의 아이디어) - 개선된 버전
function handleNeoSearch(event) {
    if (event.key === 'Enter' && !event.isComposing && event.keyCode !== 229) {
        event.preventDefault();
        submitNeoQuestion();
    }
}

function submitNeoQuestion() {
    // #neoQuestionForm 범위로 한정 — smart-input 탭의 disabled 동명 입력창을 읽지 않음
    const query = document.querySelector('#neoQuestionForm #neoSearchInput')?.value.trim();
    if (query) void searchWithNeo(query);
}

// 네오 검색 자동완성 기능
function initNeoSearchAutocomplete() {
    const searchInput = document.querySelector('#neoQuestionForm #neoSearchInput');
    if (!searchInput) return;

    searchInput.addEventListener('input', function() {
        const suggestions = Array.from({length: 12}, (_, i) => i18n.t('neo.suggest.' + i));
        const value = this.value.toLowerCase();
        if (value.length > 1) {
            const matches = suggestions.filter(s => s.toLowerCase().includes(value));
            showSearchSuggestions(matches);
        } else {
            hideSearchSuggestions();
        }
    });
}

function showSearchSuggestions(suggestions) {
    let suggestionBox = document.getElementById('neoSearchSuggestions');
    if (!suggestionBox) {
        suggestionBox = document.createElement('div');
        suggestionBox.id = 'neoSearchSuggestions';
        suggestionBox.className = 'neo-search-suggestions';
        document.querySelector('#neoQuestionForm #neoSearchInput').parentNode.appendChild(suggestionBox);
    }

    if (suggestions.length > 0) {
        suggestionBox.innerHTML = suggestions.slice(0, 5).map(s =>
            `<div class="suggestion-item" onclick="selectSuggestion('${s}')">${s}</div>`
        ).join('');
        suggestionBox.style.display = 'block';
    } else {
        suggestionBox.style.display = 'none';
    }
}

function hideSearchSuggestions() {
    const suggestionBox = document.getElementById('neoSearchSuggestions');
    if (suggestionBox) {
        suggestionBox.style.display = 'none';
    }
}

function selectSuggestion(suggestion) {
    const inp = document.querySelector('#neoQuestionForm #neoSearchInput');
    if (inp) inp.value = suggestion;
    hideSearchSuggestions();
    searchWithNeo(suggestion);
}

let neoRequestPending = false;
async function searchWithNeo(query) {
    const result = document.getElementById('neoSearchResult');
    const input = document.querySelector('#neoQuestionForm #neoSearchInput');
    const button = document.getElementById('neoSendBtn');
    if (!result || !input || neoRequestPending || !query.trim()) return;
    hideSearchSuggestions();
    result.style.setProperty('display', 'block', 'important');
    const user = typeof auth !== 'undefined' ? auth.currentUser : null;
    if (!user) {
        result.textContent = i18n.t('neo.login_required');
        if (typeof openLoginModal === 'function') openLoginModal();
        return;
    }
    neoRequestPending = true;
    if (button) button.disabled = true;
    result.textContent = i18n.t('neo.searching');
    console.info('[Neo AI] request started');
    const lang = i18n.currentLanguage;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);
    try {
        const token = await user.getIdToken();
        console.info('[Neo AI] token acquired');
        if (auth.currentUser?.uid !== user.uid) return;
        const response = await fetch('/api/neo-chat', {
            method: 'POST',
            headers: {'Content-Type':'application/json','Authorization':'Bearer '+token},
            body: JSON.stringify({messages:[{role:'user',content:query}],system:lang==='en'?'You are Neo, an accounting assistant. Answer in English.':'You are Neo, an accounting assistant. Answer in Korean.',max_tokens:1024}),
            signal: controller.signal
        });
        if (auth.currentUser?.uid !== user.uid) return;
        console.info('[Neo AI] HTTP', response.status);
        if (!response.ok) {
            result.textContent = i18n.t(response.status===429?'neo.limit_error':response.status===401||response.status===403?'neo.login_required':'neo.request_error');
            return;
        }
        const data = await response.json();
        if (auth.currentUser?.uid !== user.uid) return;
        const answer = Array.isArray(data.content) ? data.content.filter(x=>x.type==='text' && typeof x.text==='string').map(x=>x.text).join('\n') : '';
        if (!answer.trim()) throw new Error('empty response');
        result.textContent = answer;
        input.value = '';
    } catch (error) {
        console.warn('[Neo AI] request failed', error?.name || 'Error');
        if (auth.currentUser?.uid === user.uid) result.textContent = i18n.t('neo.request_error');
    } finally {
        clearTimeout(timeout);
        if (auth.currentUser?.uid !== user.uid) {result.textContent='';result.style.setProperty('display','none','important');}
        neoRequestPending = false;
        if (button) button.disabled = false;
    }
}

function getNeoAnswer(query) {
    const lowerQuery = query.toLowerCase();
    if (i18n.currentLanguage === 'en') {
        const topics = [
            [/double.entry|accounting principles|복식부기/, '<strong>Double-entry bookkeeping</strong> records each transaction with equal total debits and credits. At least two accounts are affected.'],
            [/journal|분개/, '<strong>Journal entries</strong> record transactions by date, account, debit and credit. Identify the affected accounts, check the amounts and confirm that debits equal credits.'],
            [/balance sheet|대차대조표|재무상태표/, '<strong>Balance sheet</strong> reports assets, liabilities and equity at a particular date. Assets = liabilities + equity.'],
            [/income statement|손익계산서/, '<strong>Income statement</strong> reports revenue, expenses and net income over a period.'],
            [/debit|차변/, '<strong>Debit</strong> is the left side of an account. Debits generally increase assets and expenses, and decrease liabilities, equity and revenue.'],
            [/credit|대변/, '<strong>Credit</strong> is the right side of an account. Credits generally increase liabilities, equity and revenue, and decrease assets and expenses.'],
            [/account|asset|liabilit|revenue|expense|계정|자산|부채|수익|비용/, '<strong>Accounts</strong> classify transactions into assets, liabilities, equity, revenue and expenses. Use the appropriate account code and review each entry.'],
            [/financial statement|재무제표/, '<strong>Financial statements</strong> summarize financial position and performance. Review the balance sheet and income statement together.']
        ];
        for (const [pattern, answer] of topics) if (pattern.test(lowerQuery)) return answer;
        if (/how|method|방법/.test(lowerQuery)) return 'Enter transaction details in AI Smart Input, review the suggested entry, save it and check your reports.';
        return 'No matching accounting term found. Try double-entry bookkeeping, journal entry, accounts, debit, credit or financial statements.';
    }

    // 회계 용어 사전
    const answers = {
        '복식부기': `<strong>복식부기</strong>는 모든 거래를 <strong>차변(借方)</strong>과 <strong>대변(貸方)</strong> 두 측면에서 기록하는 회계 방법입니다.<br><br>
        📊 <strong>핵심 원리:</strong><br>
        • 차변 합계 = 대변 합계 (항상 균형)<br>
        • 모든 거래는 최소 2개 계정에 영향<br>
        • 자산 증가 = 차변, 부채·자본 증가 = 대변<br><br>
        💡 <strong>예시:</strong> 현금 10만원으로 사무용품 구입<br>
        차변: 사무용품비 100,000원<br>
        대변: 현금 100,000원`,

        '분개': `<strong>분개(分介)</strong>는 발생한 거래를 복식부기 원리에 따라 차변과 대변으로 나누어 기록하는 것입니다.<br><br>
        📝 <strong>분개 순서:</strong><br>
        1. 거래 내용 파악<br>
        2. 영향받는 계정 식별<br>
        3. 계정별 증감 판단<br>
        4. 차변/대변 배치<br><br>
        🎯 <strong>네오젠 팁:</strong> AI 스마트 입력을 사용하면 자동으로 분개를 추천해드려요!`,

        '계정과목': `<strong>계정과목</strong>은 거래를 분류하기 위한 회계상의 계정 항목입니다.<br><br>
        📋 <strong>5가지 기본 분류:</strong><br>
        🏦 <strong>자산</strong>: 현금, 매출채권, 재고자산 등<br>
        💳 <strong>부채</strong>: 매입채무, 대출금 등<br>
        💰 <strong>자본</strong>: 자본금, 이익잉여금 등<br>
        📈 <strong>수익</strong>: 매출액, 이자수익 등<br>
        📉 <strong>비용</strong>: 매출원가, 판관비 등<br><br>
        💡 각 계정마다 고유 번호(계정코드)를 부여해서 관리해요!`,

        '차변': `<strong>차변(借方, Debit)</strong>은 복식부기에서 왼쪽에 기록하는 부분입니다.<br><br>
        📊 <strong>차변에 기록되는 경우:</strong><br>
        • 자산의 증가<br>
        • 부채의 감소<br>
        • 자본의 감소<br>
        • 비용의 발생<br>
        • 수익의 감소<br><br>
        🎯 <strong>기억법:</strong> "자산↑, 비용↑ = 차변"`,

        '대변': `<strong>대변(貸方, Credit)</strong>은 복식부기에서 오른쪽에 기록하는 부분입니다.<br><br>
        📊 <strong>대변에 기록되는 경우:</strong><br>
        • 자산의 감소<br>
        • 부채의 증가<br>
        • 자본의 증가<br>
        • 수익의 발생<br>
        • 비용의 감소<br><br>
        🎯 <strong>기억법:</strong> "부채↑, 자본↑, 수익↑ = 대변"`,

        '재무제표': `<strong>재무제표</strong>는 기업의 재무 상태와 경영 성과를 나타내는 회계 보고서입니다.<br><br>
        📋 <strong>주요 재무제표:</strong><br>
        📊 <strong>재무상태표</strong>: 자산, 부채, 자본의 현황<br>
        📈 <strong>손익계산서</strong>: 수익과 비용, 순이익<br>
        💸 <strong>현금흐름표</strong>: 현금의 유입과 유출<br>
        💰 <strong>자본변동표</strong>: 자본의 변동 내역<br><br>
        🚀 <strong>네오젠에서는</strong> 입력된 데이터로 자동으로 재무제표를 생성해드려요!`
    };

    // 키워드 매칭
    for (const [keyword, answer] of Object.entries(answers)) {
        if (lowerQuery.includes(keyword)) {
            return answer;
        }
    }

    // 일반적인 질문 패턴 매칭
    if (lowerQuery.includes('무엇') || lowerQuery.includes('뭐')) {
        return `🤔 좀 더 구체적인 회계 용어로 질문해주세요!<br><br>
        📚 <strong>추천 검색어:</strong><br>
        • 복식부기<br>
        • 분개<br>
        • 계정과목<br>
        • 차변<br>
        • 대변<br>
        • 재무제표<br><br>
        💡 예시: "복식부기란 무엇인가요?"`;
    }

    if (lowerQuery.includes('어떻게') || lowerQuery.includes('방법')) {
        return `📖 <strong>네오젠 사용법:</strong><br><br>
        1️⃣ <strong>AI 스마트 입력</strong>에서 거래 내용 입력<br>
        2️⃣ AI가 자동으로 분개 추천<br>
        3️⃣ 추천 분개 확인 후 저장<br>
        4️⃣ 재무제표에서 결과 확인<br><br>
        🎯 <strong>핵심:</strong> 거래 내용을 구체적으로 입력할수록 더 정확한 분개를 받을 수 있어요!`;
    }

    // 기본 답변
    return `해당 검색어에 대한 정보를 찾지 못했어요. 😅<br><br>
    🔍 <strong>다른 키워드로 검색해보세요:</strong><br>
    • 복식부기, 분개, 계정과목<br>
    • 차변, 대변, 재무제표<br>
    • 자산, 부채, 자본, 수익, 비용<br><br>
    💬 또는 피드백 섹션에서 질문을 남겨주시면 더 자세히 답변드릴게요!`;
}

// 탭 변경 감지
function updateNeoContext(tabName) {
    neoContext.currentTab = tabName;
    neoContext.lastInteraction = Date.now();

    // 탭 전환 시 도움말 제공 (초보자만)
    if (neoContext.helpLevel === 'beginner' && neoContext.userActions.length < 5) {
        setTimeout(() => {
            const message = getBeginnerGuideMessage(tabName);
            showNeoBubble(message, 4000);
        }, 1000);
    }
}

// 피드백 섹션으로 스크롤
function scrollToFeedback() {
    const feedbackSection = document.querySelector('section');
    if (feedbackSection) {
        feedbackSection.scrollIntoView({
            behavior: 'smooth',
            block: 'start'
        });

        // 문의 유형을 버그신고로 미리 설정
        setTimeout(() => {
            const typeSelect = document.querySelector('select[name="type"]');
            if (typeSelect) {
                typeSelect.value = '버그신고';
            }
        }, 500);
    }
}

// 특정 기능 버그 리포트
function reportBug(feature) {
    scrollToFeedback();

    setTimeout(() => {
        const typeSelect = document.querySelector('select[name="type"]');
        const messageTextarea = document.querySelector('textarea[name="message"]');

        if (typeSelect) typeSelect.value = '버그신고';
        if (messageTextarea) {
            messageTextarea.value = `[${feature}] 기능에서 문제가 발생했습니다.\n\n문제 상황:\n\n\n사용 환경:\n- 브라우저: \n- 운영체제: \n- 기타:`;
            messageTextarea.focus();
        }
    }, 800);
}

function bindNeoQuestionForm() {
    const form = document.getElementById('neoQuestionForm');
    if (!form || form.dataset.bound) return;
    form.dataset.bound = 'true';
    form.addEventListener('submit', event => {
        event.preventDefault();
        submitNeoQuestion();
    });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindNeoQuestionForm, {once:true});
else bindNeoQuestionForm();
