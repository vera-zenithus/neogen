// === NeoGen: Smart Input Module ===

// 파일 업로드용 전역 변수
let uploadedFileData = null;
let importInProgress = false;
let importedRowsInCurrentPreview = new Set();

// 스마트 입력 초기화
function initSmartInput() {
    document.getElementById('smartDate').value = new Date().toISOString().split('T')[0];
    renderLearnedPatterns();
}

// AI 거래 분석
function analyzeTransaction() {
    if (!ledgerReady) return;
    const epoch = ledgerEpoch;
    const description = document.getElementById('smartDescription').value.trim();
    const amount = parseFloat(document.getElementById('smartAmount').value);
    const date = document.getElementById('smartDate').value;
    const transactionType = document.getElementById('transactionType').value;

    if (!description || !amount || !date) {
        alert(i18n.t('si.required_fields'));
        return;
    }

    // 네오 등장! 분석 시작
    showNeoAnalyzing();

    // AI 분석 실행 (약간의 지연으로 네오 등장 효과)
    setTimeout(() => {
        if (epoch !== ledgerEpoch || !ledgerReady) { hideNeoAnalyzing(); return; }
        const recommendation = classifyTransaction(description, amount, transactionType);
        hideNeoAnalyzing();
        displayRecommendation(recommendation);
        showNeoSuccess();
    }, 1500);
}

// 네오 분석 중 표시
function showNeoAnalyzing() {
    const neoDiv = document.getElementById('neoAnalyzing');
    if (neoDiv) {
        neoDiv.style.display = 'block';
        setTimeout(() => {
            neoDiv.classList.add('show');
        }, 100);
    }
}

// 네오 분석 완료 숨김
function hideNeoAnalyzing() {
    const neoDiv = document.getElementById('neoAnalyzing');
    if (neoDiv) {
        neoDiv.classList.remove('show');
        setTimeout(() => {
            neoDiv.style.display = 'none';
        }, 300);
    }
}

// 네오 성공 메시지
function showNeoSuccess() {
    const successMessages = [
        i18n.t('si.success_0'),
        i18n.t('si.success_1'),
        i18n.t('si.success_2'),
        i18n.t('si.success_3')
    ];
    const message = successMessages[Math.floor(Math.random() * successMessages.length)];
    showNeoBubble(message, 3000);

    // 사용자 행동 기록
    trackUserAction('smart_input_success');
}

// 거래 분류 AI 엔진
function classifyTransaction(description, amount, transactionType) {
    const desc = description.toLowerCase();

    // 1. 학습된 패턴 매칭
    const learnedMatch = findLearnedPattern(desc);
    if (learnedMatch) {
        return {
            debitAccount: learnedMatch.debitAccount,
            creditAccount: learnedMatch.creditAccount,
            confidence: Math.min(95, 60 + learnedMatch.count * 10),
            reasoning: i18n.t('si.learned_reason').replace('{n}', String(learnedMatch.count))
        };
    }

    // 2. 룰 기반 분류
    const ruleBasedResult = applyClassificationRules(desc, amount, transactionType);
    return ruleBasedResult;
}

// 학습된 패턴 검색
function findLearnedPattern(description) {
    return learnedPatterns.find(pattern => {
        const keywords = pattern.keywords;
        return keywords.some(keyword => description.includes(keyword));
    });
}

// 분류 규칙 적용
function applyClassificationRules(description, amount, transactionType) {
    const rules = [
        // 수입 관련
        {
            keywords: ['회비', '연회비', '등록비', '참가비', '매출', '수입', '입금'],
            debit: '102', // 보통예금
            credit: '401', // 매출
            confidence: 85,
            reasoning: i18n.t('si.reason_0')
        },

        // 학회 특화 수입
        {
            keywords: ['학회비', '회원비', '논문비', '심사료'],
            debit: '102', // 보통예금
            credit: '401', // 매출
            confidence: 90,
            reasoning: i18n.t('si.reason_1')
        },

        // 사무용품
        {
            keywords: ['사무용품', '문구', '펜', '종이', '복사', '인쇄', '스테이플러'],
            debit: '504', // 사무용품비
            credit: '102', // 보통예금
            confidence: 90,
            reasoning: i18n.t('si.reason_2')
        },

        // 임차료/장소비
        {
            keywords: ['임차료', '임대료', '장소대여', '회의실', '강당', '세미나실', '대회장'],
            debit: '503', // 임차료
            credit: '102', // 보통예금
            confidence: 88,
            reasoning: i18n.t('si.reason_3')
        },

        // 통신비
        {
            keywords: ['통신비', '전화비', '인터넷', '휴대폰', '카톡', '화상회의'],
            debit: '505', // 통신비
            credit: '102', // 보통예금
            confidence: 85,
            reasoning: i18n.t('si.reason_4')
        },

        // 식사/간식
        {
            keywords: ['식사', '간식', '커피', '도시락', '케이터링', '다과'],
            debit: '502', // 급여 (복리후생비 대신)
            credit: '102', // 보통예금
            confidence: 80,
            reasoning: i18n.t('si.reason_5')
        },

        // 교통비
        {
            keywords: ['교통비', '택시', '버스', '지하철', '기차', '항공료', '출장'],
            debit: '502', // 급여 (교통비 대신)
            credit: '102', // 보통예금
            confidence: 85,
            reasoning: i18n.t('si.reason_6')
        },

        // 현금 관련
        {
            keywords: ['현금', '출금', '인출'],
            debit: '101', // 현금
            credit: '102', // 보통예금
            confidence: 95,
            reasoning: i18n.t('si.reason_7')
        }
    ];

    // 거래 유형별 기본 처리
    if (transactionType === 'income') {
        return {
            debitAccount: '102', // 보통예금
            creditAccount: '401', // 매출
            confidence: 75,
            reasoning: i18n.t('si.reason_8')
        };
    }

    if (transactionType === 'transfer') {
        return {
            debitAccount: '101', // 현금
            creditAccount: '102', // 보통예금
            confidence: 80,
            reasoning: i18n.t('si.reason_9')
        };
    }

    // 룰 매칭
    for (const rule of rules) {
        if (rule.keywords.some(keyword => description.includes(keyword))) {
            return {
                debitAccount: rule.debit,
                creditAccount: rule.credit,
                confidence: rule.confidence,
                reasoning: rule.reasoning
            };
        }
    }

    // 기본값 (지출로 가정)
    return {
        debitAccount: '504', // 사무용품비
        creditAccount: '102', // 보통예금
        confidence: 60,
        reasoning: i18n.t('si.reason_10')
    };
}

function classifyTransactionFromDescription(description, isWithdrawal) {
    const desc = description.toLowerCase();

    if (isWithdrawal) {
        // 지급(지출) 거래 - 비용 계정을 차변에 기록

        // 구체적인 비용 분류
        if (desc.includes('사무') || desc.includes('office') || desc.includes('용품') || desc.includes('stationery')) {
            return {
                debitAccount: '601 사무용품비',
                creditAccount: '101 현금'
            };
        } else if (desc.includes('강사') || desc.includes('honorarium') || desc.includes('lecturer') || desc.includes('강의')) {
            return {
                debitAccount: '602 강사료',
                creditAccount: '101 현금'
            };
        } else if (desc.includes('임대') || desc.includes('rent') || desc.includes('사용료') || desc.includes('임차')) {
            return {
                debitAccount: '603 임대료',
                creditAccount: '101 현금'
            };
        } else if (desc.includes('교통') || desc.includes('transport') || desc.includes('차량') || desc.includes('taxi') || desc.includes('버스') || desc.includes('지하철')) {
            return {
                debitAccount: '604 교통비',
                creditAccount: '101 현금'
            };
        } else if (desc.includes('식') || desc.includes('food') || desc.includes('meal') || desc.includes('음식') || desc.includes('식사')) {
            return {
                debitAccount: '605 식비',
                creditAccount: '101 현금'
            };
        } else if (desc.includes('통신') || desc.includes('전화') || desc.includes('인터넷') || desc.includes('phone') || desc.includes('internet')) {
            return {
                debitAccount: '606 통신비',
                creditAccount: '101 현금'
            };
        } else if (desc.includes('수도') || desc.includes('전기') || desc.includes('가스') || desc.includes('utility') || desc.includes('공과금')) {
            return {
                debitAccount: '607 공과금',
                creditAccount: '101 현금'
            };
        } else if (desc.includes('도서') || desc.includes('book') || desc.includes('서적') || desc.includes('자료')) {
            return {
                debitAccount: '608 도서구입비',
                creditAccount: '101 현금'
            };
        } else if (desc.includes('회의') || desc.includes('meeting') || desc.includes('세미나') || desc.includes('워크샵')) {
            return {
                debitAccount: '609 회의비',
                creditAccount: '101 현금'
            };
        }

        // 기본값 (기타 지출)
        return {
            debitAccount: '699 기타비용',
            creditAccount: '101 현금'
        };

    } else {
        // 입금(수입) 거래 - 수익 계정을 대변에 기록

        if (desc.includes('회비') || desc.includes('membership') || desc.includes('fee') || desc.includes('dues')) {
            return {
                debitAccount: '101 현금',
                creditAccount: '401 회비수익'
            };
        } else if (desc.includes('후원') || desc.includes('기부') || desc.includes('donation') || desc.includes('sponsor')) {
            return {
                debitAccount: '101 현금',
                creditAccount: '402 후원금수익'
            };
        } else if (desc.includes('교육') || desc.includes('강의') || desc.includes('교육비') || desc.includes('training') || desc.includes('education')) {
            return {
                debitAccount: '101 현금',
                creditAccount: '403 교육수익'
            };
        } else if (desc.includes('이자') || desc.includes('interest') || desc.includes('예금')) {
            return {
                debitAccount: '101 현금',
                creditAccount: '404 이자수익'
            };
        } else if (desc.includes('판매') || desc.includes('매출') || desc.includes('sales') || desc.includes('revenue')) {
            return {
                debitAccount: '101 현금',
                creditAccount: '405 매출액'
            };
        }

        // 기본값 (기타 수입)
        return {
            debitAccount: '101 현금',
            creditAccount: '499 기타수익'
        };
    }
}

// 추천 결과 표시
function displayRecommendation(recommendation) {
    const aiRecommendation = document.getElementById('aiRecommendation');
    const recommendedEntry = document.getElementById('recommendedEntry');
    const confidenceScore = document.getElementById('confidenceScore');

    const debitAccount = accounts.find(acc => acc.code === recommendation.debitAccount);
    const creditAccount = accounts.find(acc => acc.code === recommendation.creditAccount);
    const amount = parseFloat(document.getElementById('smartAmount').value);

    recommendedEntry.innerHTML = `
        <div class="recommended-entry">
            <div class="entry-line">
                <span class="account-info debit-side">${i18n.t('export.debit')}: ${debitAccount.code} ${debitAccount.name}</span>
                <span class="amount-info debit-side">${formatCurrency(amount)}</span>
            </div>
            <div class="entry-line">
                <span class="account-info credit-side">${i18n.t('export.credit')}: ${creditAccount.code} ${creditAccount.name}</span>
                <span class="amount-info credit-side">${formatCurrency(amount)}</span>
            </div>
        </div>
        <p style="margin-top: 10px; color: #6c757d; font-style: italic;">
            📝 ${i18n.t('si.reason_label')}: ${recommendation.reasoning}
        </p>
    `;

    confidenceScore.textContent = recommendation.confidence;
    confidenceScore.className = getConfidenceClass(recommendation.confidence);

    currentRecommendation = {
        ...recommendation,
        amount: amount,
        date: document.getElementById('smartDate').value,
        description: document.getElementById('smartDescription').value
    };

    console.log('💡 currentRecommendation 설정:', currentRecommendation);

    aiRecommendation.style.display = 'block';
}

// 신뢰도에 따른 CSS 클래스
function getConfidenceClass(confidence) {
    if (confidence >= 80) return 'confidence-high';
    if (confidence >= 60) return 'confidence-medium';
    return 'confidence-low';
}

// 추천 분개 적용
function applyRecommendation() {
    if (!ledgerReady) return;
    if (!currentRecommendation) {
        alert(i18n.t('si.no_recommendation'));
        return;
    }

    const journalEntry = {
        id: currentJournalId++,
        date: currentRecommendation.date,
        description: currentRecommendation.description,
        entries: [
            {
                account: currentRecommendation.debitAccount,
                amount: currentRecommendation.amount,
                debit: true,
                credit: false
            },
            {
                account: currentRecommendation.creditAccount,
                amount: currentRecommendation.amount,
                debit: false,
                credit: true
            }
        ]
    };

    

    // Free 플랜 월 한도 확인


    journalEntries.push(journalEntry);
    updateAccountBalances(journalEntry);

    // 패턴 학습
    learnFromTransaction(currentRecommendation.description, currentRecommendation.debitAccount, currentRecommendation.creditAccount);

    // AI 성능 추적 - 사용자가 추천을 수락했으므로 정확한 것으로 간주
    if (window.aiPerformance && currentRecommendation.confidence) {
        updateAIPerformance(true, currentRecommendation.confidence);
    }

    saveData();

    // 전체 시스템 실시간 업데이트
    updateAllPages();

    // 입력 폼 초기화
    clearSmartInput();

    // 성공 메시지와 함께 학습 알림
    const successMessage = i18n.t('si.saved_all');
    alert(successMessage);

    // 사용자에게 업데이트된 내용 알림
    showDataSyncNotification();
}

// 사용자 행동 추적
function trackUserAction(action) {
    neoContext.userActions.push({
        action: action,
        timestamp: Date.now(),
        tab: neoContext.currentTab
    });

    // 사용자 레벨 자동 조정
    if (neoContext.userActions.length > 10) {
        neoContext.helpLevel = 'intermediate';
    }
    if (neoContext.userActions.length > 50) {
        neoContext.helpLevel = 'advanced';
    }

    // 특정 행동에 따른 맞춤 반응
    reactToUserAction(action);
}

function reactToUserAction(action) {
    switch (action) {
        case 'smart_input_success':
            // 연속 성공 시 격려
            const recentSuccesses = neoContext.userActions.filter(a =>
                a.action === 'smart_input_success' &&
                Date.now() - a.timestamp < 300000 // 5분 이내
            ).length;

            if (recentSuccesses >= 3) {
                setTimeout(() => {
                    showNeoBubble(i18n.t('si.streak_tip'), 4000);
                }, 2000);
            }
            break;

        case 'first_entry':
            setTimeout(() => {
                showNeoBubble(i18n.t('si.first_entry'), 3000);
            }, 1000);
            break;
    }
}

// 패턴 학습
function learnFromTransaction(description, debitAccount, creditAccount) {
    const keywords = extractKeywords(description);

    // 기존 패턴 업데이트 또는 새 패턴 생성
    let existingPattern = learnedPatterns.find(pattern =>
        pattern.debitAccount === debitAccount &&
        pattern.creditAccount === creditAccount &&
        pattern.keywords.some(keyword => keywords.includes(keyword))
    );

    if (existingPattern) {
        existingPattern.count++;
        // 새로운 키워드 추가
        keywords.forEach(keyword => {
            if (!existingPattern.keywords.includes(keyword)) {
                existingPattern.keywords.push(keyword);
            }
        });
    } else {
        learnedPatterns.push({
            keywords: keywords,
            debitAccount: debitAccount,
            creditAccount: creditAccount,
            count: 1,
            createdAt: new Date().toISOString()
        });
    }

    renderLearnedPatterns();
}

// 키워드 추출
function extractKeywords(description) {
    const words = description.toLowerCase()
        .replace(/[^\w\s가-힣]/g, '')
        .split(/\s+/)
        .filter(word => word.length > 1);

    return [...new Set(words)]; // 중복 제거
}

// 추천 수정
function editRecommendation() {
    if (!currentRecommendation) return;

    // 기존 분개장으로 이동하여 수정
    showTab('journal');
    openJournalModal();

    // 추천 데이터로 폼 채우기
    document.getElementById('journalDate').value = currentRecommendation.date;
    document.getElementById('journalDescription').value = currentRecommendation.description;

    // 첫 번째 분개 행에 데이터 설정
    const firstRow = document.querySelector('.journal-entry-row');
    if (firstRow) {
        firstRow.querySelector('.debit-account').value = currentRecommendation.debitAccount;
        firstRow.querySelector('.debit-amount').value = currentRecommendation.amount;
        firstRow.querySelector('.credit-account').value = currentRecommendation.creditAccount;
        firstRow.querySelector('.credit-amount').value = currentRecommendation.amount;
    }

    updateJournalBalance();
}

// 추천 초기화
function clearRecommendation() {
    document.getElementById('aiRecommendation').style.display = 'none';
    currentRecommendation = null;
}

// 스마트 입력 폼 초기화
function clearSmartInput() {
    document.getElementById('smartDescription').value = '';
    document.getElementById('smartAmount').value = '';
    document.getElementById('transactionType').value = '';
    clearRecommendation();
}

// 스마트 분류 업데이트 (거래 유형 변경 시)
function updateSmartClassification() {
    const description = document.getElementById('smartDescription').value.trim();
    const amount = parseFloat(document.getElementById('smartAmount').value);

    if (description && amount) {
        analyzeTransaction();
    }
}

// 드래그 앤 드롭 초기화
function initFileUpload() {
    const uploadArea = document.getElementById('fileUploadArea');
    if (!uploadArea) return;

    // 드래그 이벤트 처리
    uploadArea.addEventListener('dragover', (e) => {
        e.preventDefault();
        uploadArea.style.borderColor = '#2563eb';
        uploadArea.style.backgroundColor = '#eff6ff';
    });

    uploadArea.addEventListener('dragleave', (e) => {
        e.preventDefault();
        uploadArea.style.borderColor = '#e2e8f0';
        uploadArea.style.backgroundColor = '#f8fafc';
    });

    uploadArea.addEventListener('drop', (e) => {
        e.preventDefault();
        uploadArea.style.borderColor = '#e2e8f0';
        uploadArea.style.backgroundColor = '#f8fafc';

        const files = e.dataTransfer.files;
        if (files.length > 0) {
            handleFileUpload(files[0]);
        }
    });
}

function handleFileUpload(fileOrInput) {
    if (!ledgerReady) return;
    const epoch = ledgerEpoch;
    let file;

    // input 요소에서 호출된 경우
    if (fileOrInput.files) {
        file = fileOrInput.files[0];
    } else {
        // 파일 객체가 직접 전달된 경우 (드래그 앤 드롭)
        file = fileOrInput;
    }

    if (!file) {
        alert(i18n.t('si.no_file'));
        return;
    }

    // 파일 크기 확인 (10MB 제한)
    if (file.size > 10 * 1024 * 1024) {
        alert(i18n.t('si.file_too_large'));
        return;
    }

    // 파일 형식 확인
    const validExtensions = ['.csv', '.xlsx', '.xls'];
    const fileExtension = file.name.toLowerCase().slice(file.name.lastIndexOf('.'));
    if (!validExtensions.includes(fileExtension)) {
        alert(i18n.t('si.invalid_format'));
        return;
    }

    console.log('파일 업로드 시작:', file.name, file.size, 'bytes');
    showNeoBubble(i18n.t('si.analyzing_file'), 3000);

    const reader = new FileReader();

    reader.onerror = function() {
        if (epoch !== ledgerEpoch) return;
        alert(i18n.t('si.read_error'));
        console.error('FileReader error');
    };

    if (file.name.endsWith('.csv')) {
        reader.onload = function(e) {
            if (epoch !== ledgerEpoch || !ledgerReady) return;
            try {
                let csvData = e.target.result;
                console.log('원본 CSV 데이터 길이:', csvData.length);

                // BOM 제거 (한글 CSV 파일 처리)
                if (csvData.charCodeAt(0) === 0xFEFF) {
                    csvData = csvData.slice(1);
                    console.log('BOM 제거됨');
                }

                // 줄바꿈 통일
                csvData = csvData.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

                console.log('처리된 CSV 데이터 길이:', csvData.length);
                

                const parsedData = parseCSV(csvData);
                

                if (parsedData.length === 0) {
                    alert(i18n.t('si.csv_no_data'));
                    return;
                }

                displayFilePreview(parsedData, file.name);
            } catch (error) {
                console.error('CSV 파싱 오류:', error);
                alert(i18n.t('si.csv_parse_error') + error.message);
            }
        };

        // UTF-8로 읽기 시도
        reader.readAsText(file, 'UTF-8');
    } else if (file.name.endsWith('.xlsx') || file.name.endsWith('.xls')) {
        reader.onload = function(e) {
            if (epoch !== ledgerEpoch || !ledgerReady) return;
            try {
                console.log('Excel 파일 처리 중...', file.name);

                // XLSX 라이브러리로 실제 엑셀 파일 읽기
                const data = new Uint8Array(e.target.result);
                const workbook = XLSX.read(data, { type: 'array' });

                console.log('워크북 시트 목록:', workbook.SheetNames);

                // 첫 번째 시트 선택
                const sheetName = workbook.SheetNames[0];
                const worksheet = workbook.Sheets[sheetName];

                // JSON 형태로 변환
                const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

                

                if (jsonData.length === 0) {
                    alert(i18n.t('si.excel_no_data'));
                    return;
                }

                // 빈 행 제거
                const filteredData = jsonData.filter(row =>
                    row && row.length > 0 && row.some(cell => cell !== undefined && cell !== '')
                );

                if (filteredData.length < 2) {
                    alert(i18n.t('si.excel_too_few_rows'));
                    return;
                }

                
                displayFilePreview(filteredData, file.name);

            } catch (error) {
                console.error('Excel 파일 처리 오류:', error);
                alert(i18n.t('si.excel_parse_error') + error.message);
            }
        };
        reader.readAsArrayBuffer(file);
    }
}

function parseCSV(csvText) {
    console.log('CSV 파싱 시작...');
    console.log('원본 텍스트 길이:', csvText.length);
    console.log('첫 200자:', csvText.substring(0, 200));

    const lines = csvText.split('\n').filter(line => line.trim().length > 0);
    console.log('총 라인 수:', lines.length);

    // 첫 번째 라인으로 구분자 감지
    const firstLine = lines[0] || '';
    console.log('첫 번째 라인:', firstLine);

    let delimiter = ',';

    // 다양한 구분자 시도
    const delimiters = [',', ';', '\t', '|'];
    let maxColumns = 0;

    for (const testDelimiter of delimiters) {
        const testColumns = firstLine.split(testDelimiter).length;
        console.log(`구분자 "${testDelimiter}": ${testColumns}개 컬럼`);

        if (testColumns > maxColumns) {
            maxColumns = testColumns;
            delimiter = testDelimiter;
        }
    }

    console.log(`선택된 구분자: "${delimiter}" (${maxColumns}개 컬럼)`);

    // 선택된 구분자로 파싱
    const result = lines.map((line, lineIndex) => {
        const columns = [];
        let current = '';
        let inQuotes = false;

        for (let i = 0; i < line.length; i++) {
            const char = line[i];

            if (char === '"') {
                inQuotes = !inQuotes;
                current += char; // 따옴표도 포함
            } else if (char === delimiter && !inQuotes) {
                columns.push(current.trim().replace(/^"|"$/g, '')); // 앞뒤 따옴표 제거
                current = '';
            } else {
                current += char;
            }
        }

        // 마지막 컬럼 추가
        columns.push(current.trim().replace(/^"|"$/g, ''));

        if (lineIndex < 3) {
            console.log(`라인 ${lineIndex + 1}:`, columns);
        }

        return columns;
    }).filter(row => row.some(cell => cell && cell.length > 0));

    console.log('파싱 완료:', `${result.length}행 ${result[0]?.length || 0}컬럼`);
    return result;
}

function escapeImportPreview(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function displayFilePreview(data, fileName) {
    if (importInProgress) return;
    uploadedFileData = data;
    importedRowsInCurrentPreview = new Set();
    document.getElementById('conversionResult').style.display = 'none';

    
    console.log('파일명:', fileName);

    const previewDiv = document.getElementById('previewTable');
    const headers = data[0] || [];

    // 파일 분석 결과 먼저 표시
    let resultHTML = '';

    // 파일 분석 요약
    resultHTML += `
        <div style="background: linear-gradient(135deg, #10b981 0%, #059669 100%); color: white; padding: 20px; border-radius: 12px; margin-bottom: 20px; text-align: center;">
            <h4 style="margin: 0 0 10px 0; color: white;">🎉 ${i18n.t('si.import_done')}</h4>
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 15px; margin-top: 15px;">
                <div>
                    <div style="font-size: 24px; font-weight: 700;">${data.length}</div>
                    <div style="opacity: 0.9; font-size: 14px;">${i18n.t('si.rows')}</div>
                </div>
                <div>
                    <div style="font-size: 24px; font-weight: 700;">${headers.length}</div>
                    <div style="opacity: 0.9; font-size: 14px;">${i18n.t('si.columns')}</div>
                </div>
                <div>
                    <div style="font-size: 24px; font-weight: 700;">${data.length - 1}</div>
                    <div style="opacity: 0.9; font-size: 14px;">${i18n.t('si.data_rows')}</div>
                </div>
            </div>
        </div>
    `;

    // 발견된 컬럼 정보
    if (headers.length > 1) {
        resultHTML += `
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 20px; margin-bottom: 20px;">
                <h5 style="color: #1e293b; margin: 0 0 15px 0; display: flex; align-items: center;">
                    <span style="background: #10b981; color: white; width: 24px; height: 24px; border-radius: 50%; display: flex; align-items: center; justify-content: center; margin-right: 10px; font-size: 12px;">✓</span>
                    ${i18n.t('si.detected_columns').replace('{n}', String(headers.length))}
                </h5>
                <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 10px;">
                    ${headers.map((header, index) =>
                        `<div style="background: white; padding: 12px; border-radius: 6px; border: 1px solid #e2e8f0; display: flex; align-items: center;">
                            <span style="background: #2563eb; color: white; width: 24px; height: 24px; border-radius: 4px; display: flex; align-items: center; justify-content: center; margin-right: 10px; font-size: 12px; font-weight: 600;">${index + 1}</span>
                            <span style="color: #374151; font-weight: 500;">${escapeImportPreview(header || i18n.t('si.empty_col'))}</span>
                        </div>`
                    ).join('')}
                </div>
            </div>
        `;
    } else {
        resultHTML += `
            <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; padding: 20px; margin-bottom: 20px;">
                <h5 style="color: #dc2626; margin: 0 0 10px 0; display: flex; align-items: center;">
                    <span style="margin-right: 10px;">⚠️</span>
                    ${i18n.t('si.column_issue')}
                </h5>
                <p style="color: #7f1d1d; margin: 0; line-height: 1.5;">
                    ${i18n.t('si.column_count').replace('{n}', String(headers.length))}
                    ${i18n.t('si.csv_delimiter')}<br>
                    ${i18n.t('si.csv_save')}
                </p>
            </div>
        `;
    }

    // 미리보기 테이블
    resultHTML += `<h5 style="color: #1e293b; margin: 20px 0 10px 0;">📋 ${i18n.t('si.preview_rows')}</h5>`;
    resultHTML += '<div style="overflow-x: auto; border: 1px solid #e2e8f0; border-radius: 8px; background: white;">';
    resultHTML += '<table style="width: 100%; border-collapse: collapse;">';

    const previewRows = Math.min(data.length, 8);
    for (let i = 0; i < previewRows; i++) {
        const row = data[i];
        resultHTML += '<tr>';

        row.forEach((cell, cellIndex) => {
            const tag = i === 0 ? 'th' : 'td';
            const style = i === 0 ?
                'background: #2563eb; color: white; padding: 12px; text-align: left; font-weight: 600; border-bottom: 1px solid #1e40af;' :
                'padding: 12px; border-bottom: 1px solid #f1f5f9; color: #374151;';

            let cellValue = cell;
            if (cellValue === null || cellValue === undefined) {
                cellValue = '';
            }

            resultHTML += `<${tag} style="${style}">${escapeImportPreview(cellValue)}</${tag}>`;
        });
        resultHTML += '</tr>';
    }
    resultHTML += '</table>';
    resultHTML += '</div>';

    if (data.length > 8) {
        resultHTML += `<p style="text-align: center; color: #64748b; margin: 15px 0; font-style: italic;">${i18n.t('si.more_rows').replace('{n}', String(data.length - 8))}</p>`;
    }

    previewDiv.innerHTML = resultHTML;

    // 컬럼 선택 드롭다운 생성
    populateColumnSelectors(headers);

    // 미리보기 영역 표시
    document.getElementById('filePreview').style.display = 'block';

    // 사용자 친화적 메시지
    if (headers.length > 1) {
        showNeoBubble(i18n.t('si.cols_all_ok').replace('{count}', headers.length), 4000);
    } else {
        showNeoBubble(i18n.t('si.cols_partial').replace('{count}', headers.length), 5000);
    }
}

function populateColumnSelectors(headers) {
    console.log('컬럼 선택기 생성 중...', headers);

    const selectors = ['dateColumn', 'descriptionColumn', 'withdrawalColumn', 'depositColumn'];

    selectors.forEach(selectorId => {
        const select = document.getElementById(selectorId);
        if (!select) {
            console.error(`선택기를 찾을 수 없음: ${selectorId}`);
            return;
        }

        select.innerHTML = `<option value="">${i18n.t('si.select_col')}</option>`;

        headers.forEach((header, index) => {
            const option = document.createElement('option');
            option.value = index;
            option.textContent = `${i18n.t('si.col_label').replace('{n}', index + 1)}: ${header || i18n.t('si.empty_col')}`;
            select.appendChild(option);
        });
    });

    // 우리은행 거래내역 및 일반적인 패턴 자동 매핑
    headers.forEach((header, index) => {
        if (!header) return;

        const lowerHeader = String(header).toLowerCase().trim();
        console.log(`컬럼 ${index + 1}: "${header}" (분석: "${lowerHeader}")`);

        // 날짜 패턴 매핑
        if (lowerHeader.includes('날짜') || lowerHeader.includes('date') ||
            lowerHeader.includes('거래일') || lowerHeader.includes('일자') ||
            lowerHeader.includes('transaction') && lowerHeader.includes('date')) {
            document.getElementById('dateColumn').value = index;
            console.log(`날짜 컬럼으로 매핑: ${index + 1}열`);
        }

        // 거래내용 패턴 매핑
        else if (lowerHeader.includes('내용') || lowerHeader.includes('설명') ||
                 lowerHeader.includes('적요') || lowerHeader.includes('거래내용') ||
                 lowerHeader.includes('description') || lowerHeader.includes('memo') ||
                 lowerHeader.includes('거래처') || lowerHeader.includes('상대방')) {
            document.getElementById('descriptionColumn').value = index;
            console.log(`내용 컬럼으로 매핑: ${index + 1}열`);
        }

        // 지급(출금) 패턴 매핑
        else if (lowerHeader.includes('출금') || lowerHeader.includes('지급') ||
                 lowerHeader.includes('지출') || lowerHeader.includes('차변') ||
                 lowerHeader.includes('withdrawal') || lowerHeader.includes('debit') ||
                 lowerHeader.includes('payment') || lowerHeader.includes('pay')) {
            document.getElementById('withdrawalColumn').value = index;
            console.log(`지급 컬럼으로 매핑: ${index + 1}열`);
        }

        // 입금(수입) 패턴 매핑
        else if (lowerHeader.includes('입금') || lowerHeader.includes('수입') ||
                 lowerHeader.includes('대변') || lowerHeader.includes('deposit') ||
                 lowerHeader.includes('credit') || lowerHeader.includes('income') ||
                 lowerHeader.includes('revenue') || lowerHeader.includes('receive')) {
            document.getElementById('depositColumn').value = index;
            console.log(`입금 컬럼으로 매핑: ${index + 1}열`);
        }
    });

    // 매핑 결과 표시
    setTimeout(() => {
        const mappingResults = [];
        const dateCol = document.getElementById('dateColumn').value;
        const descCol = document.getElementById('descriptionColumn').value;
        const withdrawalCol = document.getElementById('withdrawalColumn').value;
        const depositCol = document.getElementById('depositColumn').value;

        if (dateCol) mappingResults.push(`📅 ${i18n.t('si.map_dateCol')}: ${i18n.t('si.col_label').replace('{n}', String(parseInt(dateCol) + 1))}`);
        if (descCol) mappingResults.push(`📝 ${i18n.t('si.map_descCol')}: ${i18n.t('si.col_label').replace('{n}', String(parseInt(descCol) + 1))}`);
        if (withdrawalCol) mappingResults.push(`💸 ${i18n.t('si.map_withdrawalCol')}: ${i18n.t('si.col_label').replace('{n}', String(parseInt(withdrawalCol) + 1))}`);
        if (depositCol) mappingResults.push(`💰 ${i18n.t('si.map_depositCol')}: ${i18n.t('si.col_label').replace('{n}', String(parseInt(depositCol) + 1))}`);

        if (mappingResults.length >= 2) {
            showNeoBubble(i18n.t('si.auto_mapped').replace('{result}', mappingResults.join(' | ')), 5000);
        } else {
            showNeoBubble(i18n.t('si.required_cols_tip'), 4000);
        }
    }, 500);
}

function convertToDoubleEntry() {
    if (!ledgerReady || importInProgress) return;
    const epoch = ledgerEpoch;
    if (!uploadedFileData) {
        alert(i18n.t('si.no_upload'));
        return;
    }

    const dateCol = document.getElementById('dateColumn').value;
    const descCol = document.getElementById('descriptionColumn').value;
    const withdrawalCol = document.getElementById('withdrawalColumn').value;
    const depositCol = document.getElementById('depositColumn').value;

    if (!dateCol || !descCol) {
        alert(i18n.t('si.required_columns'));
        return;
    }

    if (!withdrawalCol && !depositCol) {
        alert(i18n.t('si.required_amount_col'));
        return;
    }

    const selectedColumns = [dateCol, descCol, withdrawalCol, depositCol].filter(v => v !== '');
    if (new Set(selectedColumns).size !== selectedColumns.length) {
        alert(i18n.t('si.distinct_columns')); return;
    }
    importInProgress = true;
    const sourceRows = uploadedFileData;
    const processedRows = importedRowsInCurrentPreview;
    showNeoAnalyzing();

    setTimeout(() => {
        let successCount = 0;
        let errorCount = 0;
        let skippedCount = 0;
        const failedRows = [];
        try {

        if (epoch !== ledgerEpoch || !ledgerReady) return;
        // 헤더 제외하고 데이터 처리
        for (let i = 1; i < sourceRows.length; i++) {
            if (processedRows.has(i)) { skippedCount++; continue; }
            const row = sourceRows[i];

            try {
                const date = row[dateCol];
                const description = row[descCol];

                // Strict parsing: never turn negative, malformed or ambiguous amounts into positive transactions.
                const withdrawal = parseImportAmount(withdrawalCol === '' ? '' : row[withdrawalCol]);
                const deposit = parseImportAmount(depositCol === '' ? '' : row[depositCol]);
                if (withdrawal > 0 && deposit > 0) throw new Error('Both amount columns populated');
                const amount = withdrawal || deposit;
                const isWithdrawal = withdrawal > 0;
                const normalizedDate = normalizeImportDate(date);
                if (normalizedDate && String(description ?? '').trim() && amount > 0) {
                    // AI 기반 자동 분개 생성
                    const journalEntry = generateJournalEntryFromCSV(normalizedDate, String(description), amount, isWithdrawal);

                    // 분개 저장
                    journalEntries.push(journalEntry);
                    updateAccountBalances(journalEntry);
                    processedRows.add(i);
                    successCount++;
                } else {
                    errorCount++;
                    failedRows.push(i + 1);
                }
            } catch (error) {
                console.warn('Import row rejected:', i + 1, error.message);
                errorCount++;
                failedRows.push(i + 1);
            }
        }

        // 모든 화면 업데이트
        saveData();
        renderJournalEntries();
        renderDashboard();
        renderAccounts();
        generateReports();

        hideNeoAnalyzing();
        showConversionResult(successCount, errorCount);
        const summary = document.getElementById('conversionSummary');
        const details = document.createElement('p');
        details.textContent = i18n.t('si.import_skipped').replace('{n}', String(skippedCount)) + (failedRows.length ? ' ' + i18n.t('si.failed_rows').replace('{rows}', failedRows.join(', ')) : '');
        summary.appendChild(details);
        if (errorCount > 0) alert(i18n.t('si.import_review').replace('{n}', String(errorCount)));

        // 네오 축하 메시지
        showNeoBubble(i18n.t('si.convert_ok').replace('{count}', successCount), 5000);

        // 사용자 행동 추적
        trackUserAction('file_conversion');
        } finally { importInProgress = false; hideNeoAnalyzing(); }

    }, 3000);
}

function parseImportAmount(value) {
    if (value === undefined || value === null || String(value).trim() === '') return 0;
    const text = String(value).trim();
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(text)) throw new Error('Invalid amount');
    const amount = Number(text.replace(/,/g, ''));
    if (!Number.isFinite(amount)) throw new Error('Invalid amount');
    return amount;
}

function normalizeImportDate(value) {
    if (typeof value === 'number' && Number.isFinite(value) && typeof XLSX !== 'undefined') {
        const parts = XLSX.SSF.parse_date_code(value);
        if (!parts) return null;
        value = [parts.y,String(parts.m).padStart(2,'0'),String(parts.d).padStart(2,'0')].join('-');
    }
    const match = String(value ?? '').trim().match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
    if (!match) return null;
    const iso = match[1]+'-'+match[2].padStart(2,'0')+'-'+match[3].padStart(2,'0');
    const date = new Date(iso+'T00:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === iso ? iso : null;
}

// Resolve the suggested account by its meaning, not by a conflicting legacy code.
// Unknown categories require an existing matching account; never silently substitute.
function resolveImportedAccount(suggestion, type) {
    const name = String(suggestion).trim().replace(/^\S+\s+/, '');
    const aliases = {
        '임대료': ['임차료', 'Rent Expense'],
        '사무용품비': ['Office Supplies'],
        '통신비': ['Communication Expense'],
        '현금': ['Cash'],
        '이자수익': ['Interest Income'],
        '매출액': ['매출', 'Sales Revenue'],
        '기타수익': ['Other Revenue']
    };
    const names = [name, ...(aliases[name] || [])];
    const matches = accounts.filter(a => a.type === type &&
        (names.includes(a.name) || names.includes(a.nameEn)));
    if (matches.length !== 1) throw new Error('Unresolved account: ' + name);
    return matches[0].code;
}

function generateJournalEntryFromCSV(date, description, amount, isWithdrawal) {
    // AI 기반 계정 추천 로직 (지급/입금 구분 기반)
    const classification = classifyTransactionFromDescription(String(description), isWithdrawal);
    const debitCode = resolveImportedAccount(classification.debitAccount, isWithdrawal ? 'expense' : 'asset');
    const creditCode = resolveImportedAccount(classification.creditAccount, isWithdrawal ? 'asset' : 'revenue');
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('Invalid import amount');

    const journalEntry = {
        id: currentJournalId++,
        date: date,
        description: description,
        entries: [
            {
                account: debitCode,
                amount: amount,
                debit: true,
                credit: false
            },
            {
                account: creditCode,
                amount: amount,
                debit: false,
                credit: true
            }
        ]
    };

    console.log('🔥 CSV에서 생성된 분개 데이터:', journalEntry);
    return journalEntry;
}

function showConversionResult(successCount, errorCount) {
    const resultDiv = document.getElementById('conversionResult');
    const summaryDiv = document.getElementById('conversionSummary');

    summaryDiv.innerHTML = `
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 20px; text-align: center;">
            <div>
                <div style="font-size: 24px; font-weight: 700; color: var(--success-green);">${successCount}</div>
                <div style="color: var(--neutral-gray);">${i18n.t('si.success_count')}</div>
            </div>
            <div>
                <div style="font-size: 24px; font-weight: 700; color: var(--neutral-gray);">${errorCount}</div>
                <div style="color: var(--neutral-gray);">${i18n.t('si.error_count')}</div>
            </div>
            <div>
                <div style="font-size: 24px; font-weight: 700; color: var(--primary-blue);">${successCount + errorCount}</div>
                <div style="color: var(--neutral-gray);">${i18n.t('si.processed_count')}</div>
            </div>
        </div>
        <div style="margin-top: 15px; text-align: center; color: var(--neutral-gray);">
            🤖 ${i18n.t('si.classified')}
        </div>
    `;

    resultDiv.style.display = 'block';
}

// 테스트용 Excel 파일 생성
function generateTestExcel() {
    try {
        // 테스트 데이터
        const testData = [
            [i18n.t('journal.date'), i18n.t('journal.description'), i18n.t('journal.amount'), i18n.t('si.sample_type')],
            ['2024-01-15', '사무용품 구입', 50000, '비용'],
            ['2024-01-20', '회비 수입', 200000, '수익'],
            ['2024-01-25', '강사료 지급', 150000, '비용'],
            ['2024-02-01', '임대료 지급', 300000, '비용'],
            ['2024-02-05', '교통비', 25000, '비용'],
            ['2024-02-10', '도서구입비', 80000, '비용'],
            ['2024-02-15', '회원 회비', 150000, '수익'],
            ['2024-02-20', '회의비', 45000, '비용']
        ];

        // 워크북과 워크시트 생성
        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.aoa_to_sheet(testData);

        // 컬럼 너비 설정
        ws['!cols'] = [
            { wch: 12 }, // 날짜
            { wch: 20 }, // 내용
            { wch: 15 }, // 금액
            { wch: 10 }  // 유형
        ];

        // 워크시트를 워크북에 추가
        XLSX.utils.book_append_sheet(wb, ws, i18n.t('si.sample_sheet'));

        // 파일 다운로드
        XLSX.writeFile(wb, 'test-accounting-data.xlsx');

        showNeoBubble(i18n.t('si.sample_downloaded'), 4000);

    } catch (error) {
        console.error('Excel 파일 생성 오류:', error);
        alert(i18n.t('si.excel_export_error'));
    }
}

// Clear owner-specific transient import and recommendation data on session changes.
function clearLedgerInputState() {
    uploadedFileData = null;
    importedRowsInCurrentPreview = new Set();
    for (const id of ['previewTable','conversionSummary']) {
        const el = document.getElementById(id); if(el) el.textContent='';
    }
    for (const id of ['smartDescription','smartAmount','fileInput']) {
        const el = document.getElementById(id); if(el) el.value='';
    }
    for (const id of ['conversionResult','recommendationResult','neoAnalyzing']) {
        const el = document.getElementById(id); if(el) el.style.display='none';
    }
}
