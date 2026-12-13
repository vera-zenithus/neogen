// === NeoGen: Reports Module ===

// 재무제표 생성
function generateReports() {
    console.log('📊 재무제표 생성 시작...');
    console.log('현재 계정 데이터:', accounts.map(acc => ({
        code: acc.code,
        name: acc.name,
        type: acc.type,
        balance: acc.balance
    })));

    generateBalanceSheet();
    generateIncomeStatement();
    generateSocietyReport();

    console.log('✅ 재무제표 생성 완료!');
}

// 대차대조표 생성
function generateBalanceSheet() {
    console.log('🔄 대차대조표 생성 시작...');
    const balanceSheet = document.getElementById('balanceSheet');

    if (!balanceSheet) {
        console.error('❌ balanceSheet 엘리먼트를 찾을 수 없습니다!');
        return;
    }

    const assets = accounts.filter(acc => acc.type === 'asset');
    const liabilities = accounts.filter(acc => acc.type === 'liability');
    const equity = accounts.filter(acc => acc.type === 'equity');

    console.log('📊 대차대조표 데이터:', {
        assets: assets.map(a => ({name: a.name, balance: a.balance})),
        liabilities: liabilities.map(l => ({name: l.name, balance: l.balance})),
        equity: equity.map(e => ({name: e.name, balance: e.balance}))
    });

    const totalRevenue = calculateTotalByType('revenue');
    const totalExpenses = calculateTotalByType('expense');
    const netIncome = totalRevenue - totalExpenses;

    let html = `
        <div class="financial-statement">
            <div class="statement-header">${i18n.t('stmt.balance_sheet')}</div>
            <div class="statement-body">
                <div class="statement-section">
                    <h4>${i18n.t('stmt.assets')}</h4>
    `;

    let totalAssets = 0;
    assets.forEach(account => {
        if (account.balance !== 0) {
            html += `<div class="statement-item">
                <span>${account.name}</span>
                <span>${formatCurrency(account.balance)}</span>
            </div>`;
            totalAssets += account.balance;
        }
    });

    html += `
                    <div class="statement-item statement-total">
                        <span>${i18n.t('stmt.assets_total')}</span>
                        <span>${formatCurrency(totalAssets)}</span>
                    </div>
                </div>

                <div class="statement-section">
                    <h4>${i18n.t('stmt.liabilities')}</h4>
    `;

    let totalLiabilities = 0;
    liabilities.forEach(account => {
        if (account.balance !== 0) {
            html += `<div class="statement-item">
                <span>${account.name}</span>
                <span>${formatCurrency(account.balance)}</span>
            </div>`;
            totalLiabilities += account.balance;
        }
    });

    html += `
                    <div class="statement-item statement-total">
                        <span>${i18n.t('stmt.liabilities_total')}</span>
                        <span>${formatCurrency(totalLiabilities)}</span>
                    </div>
                </div>

                <div class="statement-section">
                    <h4>${i18n.t('stmt.equity')}</h4>
    `;

    let totalEquity = 0;
    equity.forEach(account => {
        if (account.balance !== 0) {
            html += `<div class="statement-item">
                <span>${account.name}</span>
                <span>${formatCurrency(account.balance)}</span>
            </div>`;
            totalEquity += account.balance;
        }
    });

    if (netIncome !== 0) {
        html += `<div class="statement-item">
            <span>${i18n.t('stmt.net_income')}</span>
            <span>${formatCurrency(netIncome)}</span>
        </div>`;
        totalEquity += netIncome;
    }

    html += `
                    <div class="statement-item statement-total">
                        <span>${i18n.t('stmt.equity_total')}</span>
                        <span>${formatCurrency(totalEquity)}</span>
                    </div>
                </div>
            </div>
        </div>
    `;

    balanceSheet.innerHTML = html;
    console.log('✅ 대차대조표 생성 완료!');
}

// 손익계산서 생성
function generateIncomeStatement() {
    console.log('📈 손익계산서 생성 시작...');
    const incomeStatement = document.getElementById('incomeStatement');

    if (!incomeStatement) {
        console.error('❌ incomeStatement 엘리먼트를 찾을 수 없습니다!');
        return;
    }

    const revenue = accounts.filter(acc => acc.type === 'revenue');
    const expenses = accounts.filter(acc => acc.type === 'expense');

    let html = `
        <div class="financial-statement">
            <div class="statement-header">${i18n.t('stmt.income_statement')}</div>
            <div class="statement-body">
                <div class="statement-section">
                    <h4>${i18n.t('stmt.revenue')}</h4>
    `;

    let totalRevenue = 0;
    revenue.forEach(account => {
        if (account.balance !== 0) {
            html += `<div class="statement-item">
                <span>${account.name}</span>
                <span>${formatCurrency(account.balance)}</span>
            </div>`;
            totalRevenue += account.balance;
        }
    });

    html += `
                    <div class="statement-item statement-total">
                        <span>${i18n.t('stmt.revenue_total')}</span>
                        <span>${formatCurrency(totalRevenue)}</span>
                    </div>
                </div>

                <div class="statement-section">
                    <h4>${i18n.t('stmt.expenses')}</h4>
    `;

    let totalExpenses = 0;
    expenses.forEach(account => {
        if (account.balance !== 0) {
            html += `<div class="statement-item">
                <span>${account.name}</span>
                <span>${formatCurrency(account.balance)}</span>
            </div>`;
            totalExpenses += account.balance;
        }
    });

    html += `
                    <div class="statement-item statement-total">
                        <span>${i18n.t('stmt.expenses_total')}</span>
                        <span>${formatCurrency(totalExpenses)}</span>
                    </div>
                </div>

                <div class="statement-section">
                    <div class="statement-item statement-total">
                        <span>${i18n.t('stmt.net_income')}</span>
                        <span>${formatCurrency(totalRevenue - totalExpenses)}</span>
                    </div>
                </div>
            </div>
        </div>
    `;

    incomeStatement.innerHTML = html;
    console.log('✅ 손익계산서 생성 완료!');
}

// 학회 리포트 생성
function generateSocietyReport() {
    generateKeyMetrics();
    generateMonthlyStatus();
}

// 주요 재무 지표 생성
function generateKeyMetrics() {
    const keyMetrics = document.getElementById('keyMetrics');

    const totalAssets = calculateTotalByType('asset');
    const totalLiabilities = calculateTotalByType('liability');
    const totalEquity = calculateTotalByType('equity');
    const totalRevenue = calculateTotalByType('revenue');
    const totalExpenses = calculateTotalByType('expense');
    const netIncome = totalRevenue - totalExpenses;

    // 재무 건전성 지표
    const currentRatio = totalLiabilities > 0 ? (totalAssets / totalLiabilities) : 0;
    const profitMargin = totalRevenue > 0 ? ((netIncome / totalRevenue) * 100) : 0;

    let html = `
        <div class="metric-item">
            <span>${i18n.t('reports.metric_assets')}</span>
            <span class="metric-value">${formatCurrency(totalAssets)}</span>
        </div>
        <div class="metric-item">
            <span>${i18n.t('reports.metric_net_assets')}</span>
            <span class="metric-value metric-${totalEquity + netIncome >= 0 ? 'positive' : 'negative'}">${formatCurrency(totalEquity + netIncome)}</span>
        </div>
        <div class="metric-item">
            <span>${i18n.t('reports.metric_net_income')}</span>
            <span class="metric-value metric-${netIncome >= 0 ? 'positive' : 'negative'}">${formatCurrency(netIncome)}</span>
        </div>
        <div class="metric-item">
            <span>${i18n.t('reports.metric_current_ratio')}</span>
            <span class="metric-value">${currentRatio.toFixed(2)}</span>
        </div>
        <div class="metric-item">
            <span>${i18n.t('reports.metric_profit_margin')}</span>
            <span class="metric-value metric-${profitMargin >= 0 ? 'positive' : 'negative'}">${profitMargin.toFixed(1)}%</span>
        </div>
    `;

    keyMetrics.innerHTML = html;
}

// 월별 수지 현황 생성 (향후 개선 가능)
function generateMonthlyStatus() {
    const monthlyStatus = document.getElementById('monthlyStatus');

    // 현재는 전체 기간 요약만 표시 (향후 월별 분석 기능 추가 가능)
    const totalRevenue = calculateTotalByType('revenue');
    const totalExpenses = calculateTotalByType('expense');
    const netIncome = totalRevenue - totalExpenses;

    let html = `
        <div class="metric-item">
            <span>${i18n.t('reports.metric_revenue')}</span>
            <span class="metric-value metric-positive">${formatCurrency(totalRevenue)}</span>
        </div>
        <div class="metric-item">
            <span>${i18n.t('reports.metric_expenses')}</span>
            <span class="metric-value metric-negative">${formatCurrency(totalExpenses)}</span>
        </div>
        <div class="metric-item">
            <span>${i18n.t('reports.metric_net_balance')}</span>
            <span class="metric-value metric-${netIncome >= 0 ? 'positive' : 'negative'}">${formatCurrency(netIncome)}</span>
        </div>
        <div class="metric-item">
            <span>${i18n.t('reports.metric_profitability')}</span>
            <span class="metric-value">${netIncome >= 0 ? i18n.t('reports.surplus') : i18n.t('reports.deficit')}</span>
        </div>
    `;

    if (journalEntries.length > 0) {
        const lastTransactionDate = journalEntries[journalEntries.length - 1].date;
        html += `
            <div class="metric-item">
                <span>${i18n.t('reports.last_txn_date')}</span>
                <span class="metric-value">${lastTransactionDate}</span>
            </div>
        `;
    }

    monthlyStatus.innerHTML = html;
}

// PDF 내보내기 기능
async function exportToPDF() {
    if (!requirePremium(i18n.t('feature.pdf_export'))) return;
    try {
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF('p', 'mm', 'a4');

        // 한글 폰트 설정 (기본 폰트 사용)
        doc.setFont('helvetica');

        // 제목
        doc.setFontSize(20);
        doc.text(i18n.t('export.title'), 20, 30);

        // 생성일자
        doc.setFontSize(12);
        const today = new Date().toLocaleDateString(i18n.currentLanguage === 'en' ? 'en-US' : 'ko-KR');
        doc.text(`${i18n.t('export.date')}: ${today}`, 20, 45);

        // 주요 재무 지표
        doc.setFontSize(16);
        doc.text(i18n.t('export.overview'), 20, 65);

        const totalAssets = calculateTotalByType('asset');
        const totalLiabilities = calculateTotalByType('liability');
        const totalEquity = calculateTotalByType('equity');
        const totalRevenue = calculateTotalByType('revenue');
        const totalExpenses = calculateTotalByType('expense');
        const netIncome = totalRevenue - totalExpenses;

        doc.setFontSize(12);
        let yPos = 80;
        doc.text(`${i18n.t('dashboard.total_assets')}: ${formatCurrency(totalAssets)}`, 20, yPos);
        yPos += 10;
        doc.text(`${i18n.t('dashboard.total_liabilities')}: ${formatCurrency(totalLiabilities)}`, 20, yPos);
        yPos += 10;
        doc.text(`${i18n.t('dashboard.net_assets')}: ${formatCurrency(totalEquity + netIncome)}`, 20, yPos);
        yPos += 10;
        doc.text(`${i18n.t('dashboard.net_income')}: ${formatCurrency(netIncome)}`, 20, yPos);
        yPos += 20;

        // 분개 내역
        if (journalEntries.length > 0) {
            doc.setFontSize(16);
            doc.text(i18n.t('export.recent'), 20, yPos);
            yPos += 15;

            doc.setFontSize(10);
            const recentEntries = journalEntries.slice(-10); // 최근 10개 거래

            recentEntries.forEach(entry => {
                if (yPos > 250) { // 페이지 넘김
                    doc.addPage();
                    yPos = 30;
                }

                doc.text(`${entry.date} - ${entry.description}`, 20, yPos);
                yPos += 7;

                entry.entries.forEach(line => {
                    const accountName = getAccountName(line.account);
                    const amount = formatCurrency(line.amount);
                    if (line.debit) {
                        doc.text(`  ${i18n.t('export.debit')}: ${accountName} ${amount}`, 25, yPos);
                    } else {
                        doc.text(`  ${i18n.t('export.credit')}: ${accountName} ${amount}`, 25, yPos);
                    }
                    yPos += 6;
                });
                yPos += 5;
            });
        }

        // PDF 다운로드
        doc.save('zenithus-accounting-report.pdf');
        alert(i18n.t('reports.pdf_ok'));

    } catch (error) {
        console.error('PDF 생성 오류:', error);
        alert(i18n.t('reports.pdf_error'));
    }
}

// 엑셀 내보내기 기능
function exportToExcel() {
    if (!requirePremium(i18n.t('feature.excel_export'))) return;
    try {
        const wb = XLSX.utils.book_new();

        // 1. 계정과목 시트
        const accountsData = [
            [i18n.t('accounts.account_code'), i18n.t('accounts.account_name'), i18n.t('accounts.account_type'), i18n.t('accounts.balance')]
        ];
        accounts.forEach(account => {
            accountsData.push([
                account.code,
                account.name,
                i18n.t('account_type.' + account.type, account.type),
                account.balance
            ]);
        });
        const accountsSheet = XLSX.utils.aoa_to_sheet(accountsData);
        XLSX.utils.book_append_sheet(wb, accountsSheet, i18n.t('export.accounts_sheet'));

        // 2. 분개장 시트
        const journalData = [
            [i18n.t('journal.date'), i18n.t('journal.description'), i18n.t('accounts.account_code'), i18n.t('accounts.account_name'), i18n.t('export.debit'), i18n.t('export.credit')]
        ];
        journalEntries.forEach(entry => {
            entry.entries.forEach(line => {
                const account = accounts.find(acc => acc.code === line.account);
                journalData.push([
                    entry.date,
                    entry.description,
                    line.account,
                    account ? account.name : '',
                    line.debit ? line.amount : '',
                    line.credit ? line.amount : ''
                ]);
            });
        });
        const journalSheet = XLSX.utils.aoa_to_sheet(journalData);
        XLSX.utils.book_append_sheet(wb, journalSheet, i18n.t('export.journal_sheet'));

        // 3. 재무요약 시트
        const totalAssets = calculateTotalByType('asset');
        const totalLiabilities = calculateTotalByType('liability');
        const totalEquity = calculateTotalByType('equity');
        const totalRevenue = calculateTotalByType('revenue');
        const totalExpenses = calculateTotalByType('expense');
        const netIncome = totalRevenue - totalExpenses;

        const summaryData = [
            [i18n.t('export.item'), i18n.t('journal.amount')],
            [i18n.t('dashboard.total_assets'), totalAssets],
            [i18n.t('dashboard.total_liabilities'), totalLiabilities],
            [i18n.t('dashboard.net_assets'), totalEquity + netIncome],
            [i18n.t('reports.metric_revenue'), totalRevenue],
            [i18n.t('reports.metric_expenses'), totalExpenses],
            [i18n.t('dashboard.net_income'), netIncome]
        ];
        const summarySheet = XLSX.utils.aoa_to_sheet(summaryData);
        XLSX.utils.book_append_sheet(wb, summarySheet, i18n.t('export.summary_sheet'));

        // 엑셀 파일 다운로드
        XLSX.writeFile(wb, 'zenithus-accounting-data.xlsx');
        alert(i18n.t('reports.excel_ok'));

    } catch (error) {
        console.error('엑셀 생성 오류:', error);
        alert(i18n.t('reports.excel_error'));
    }
}

// 인쇄 기능
function printReports() {
    const printContent = `
        <html lang="${i18n.currentLanguage === 'en' ? 'en' : 'ko'}">
        <head>
            <title>${i18n.t('export.title')}</title>
            <style>
                body { font-family: Arial, sans-serif; margin: 20px; }
                .header { text-align: center; margin-bottom: 30px; }
                .section { margin-bottom: 30px; }
                .section h3 { border-bottom: 2px solid #333; padding-bottom: 10px; }
                table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
                th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
                th { background-color: #f2f2f2; }
                .metric { display: flex; justify-content: space-between; padding: 5px 0; }
                @media print { .no-print { display: none; } }
            </style>
        </head>
        <body>
            <div class="header">
                <h1>${i18n.t('export.title')}</h1>
                <p>${i18n.t('export.date')}: ${new Date().toLocaleDateString(i18n.currentLanguage === 'en' ? 'en-US' : 'ko-KR')}</p>
            </div>

            <div class="section">
                <h3>${i18n.t('export.overview')}</h3>
                <div class="metric">${i18n.t('dashboard.total_assets')}: ${formatCurrency(calculateTotalByType('asset'))}</div>
                <div class="metric">${i18n.t('dashboard.total_liabilities')}: ${formatCurrency(calculateTotalByType('liability'))}</div>
                <div class="metric">${i18n.t('dashboard.net_assets')}: ${formatCurrency(calculateTotalByType('equity') + (calculateTotalByType('revenue') - calculateTotalByType('expense')))}</div>
                <div class="metric">${i18n.t('dashboard.net_income')}: ${formatCurrency(calculateTotalByType('revenue') - calculateTotalByType('expense'))}</div>
            </div>

            <div class="section">
                ${document.getElementById('balanceSheet').innerHTML}
            </div>

            <div class="section">
                ${document.getElementById('incomeStatement').innerHTML}
            </div>
        </body>
        </html>
    `;

    const printWindow = window.open('', '_blank');
    printWindow.document.write(printContent);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
}

// 언어 변경 리스너는 main.js 마스터 리스너에서 처리
