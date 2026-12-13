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
    const netIncome = subtractMoney(totalRevenue, totalExpenses);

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
            totalAssets = addMoney(totalAssets, account.balance);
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
            totalLiabilities = addMoney(totalLiabilities, account.balance);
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
            totalEquity = addMoney(totalEquity, account.balance);
        }
    });

    if (netIncome !== 0) {
        html += `<div class="statement-item">
            <span>${i18n.t('stmt.net_income')}</span>
            <span>${formatCurrency(netIncome)}</span>
        </div>`;
        totalEquity = addMoney(totalEquity, netIncome);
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
            totalRevenue = addMoney(totalRevenue, account.balance);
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
            totalExpenses = addMoney(totalExpenses, account.balance);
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
                        <span>${formatCurrency(subtractMoney(totalRevenue, totalExpenses))}</span>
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
    if (!keyMetrics) return;

    const totalAssets = calculateTotalByType('asset');
    const totalLiabilities = calculateTotalByType('liability');
    const totalEquity = calculateTotalByType('equity');
    const totalRevenue = calculateTotalByType('revenue');
    const totalExpenses = calculateTotalByType('expense');
    const netIncome = subtractMoney(totalRevenue, totalExpenses);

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
            <span class="metric-value metric-${addMoney(totalEquity, netIncome) >= 0 ? 'positive' : 'negative'}">${formatCurrency(addMoney(totalEquity, netIncome))}</span>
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
    if (!monthlyStatus) return;

    // 현재는 전체 기간 요약만 표시 (향후 월별 분석 기능 추가 가능)
    const totalRevenue = calculateTotalByType('revenue');
    const totalExpenses = calculateTotalByType('expense');
    const netIncome = subtractMoney(totalRevenue, totalExpenses);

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
// Canvas renders Unicode through the browser's local font fallback. No financial
// data leaves the device. PDF pages are rasterized rather than searchable text.
async function exportToPDF() {
    if (!requirePremium(i18n.t('feature.pdf_export'))) return;
    try {
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF('p', 'mm', 'a4');
        if (document.fonts && document.fonts.ready) await document.fonts.ready;
        const canvas = document.createElement('canvas');
        canvas.width = 1240;
        canvas.height = 1754;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas unavailable');
        const margin = 100, bottom = 1654, right = 1140;
        const family = '"Noto Sans KR", "Malgun Gothic", "Apple SD Gothic Neo", Arial, sans-serif';
        let y = margin, pages = 0;
        function resetPage() {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.fillStyle = '#111827';
            y = margin;
        }
        function savePage() {
            if (pages++) doc.addPage();
            doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, 210, 297);
            resetPage();
        }
        function write(text, size = 29, indent = 0, bold = false) {
            const font = (bold ? 'bold ' : '') + size + 'px ' + family;
            ctx.font = font;
            const maxWidth = right - margin - indent;
            const height = Math.ceil(size * 1.55);
            for (const paragraph of String(text).split(/\r?\n/)) {
                let line = '';
                const lines = [];
                for (const ch of Array.from(paragraph)) {
                    if (line && ctx.measureText(line + ch).width > maxWidth) {
                        lines.push(line); line = ch;
                    } else line += ch;
                }
                lines.push(line);
                for (const part of lines) {
                    if (y + height > bottom) savePage();
                    ctx.font = font;
                    ctx.textBaseline = 'top';
                    ctx.fillStyle = '#111827';
                    ctx.fillText(part, margin + indent, y);
                    y += height;
                }
            }
        }
        resetPage();
        write(i18n.t('export.title'), 45, 0, true);
        write(i18n.t('export.date') + ': ' + new Date().toLocaleDateString(i18n.currentLanguage === 'en' ? 'en-US' : 'ko-KR'));
        y += 30;
        write(i18n.t('export.overview'), 36, 0, true);
        const totalAssets = calculateTotalByType('asset');
        const totalLiabilities = calculateTotalByType('liability');
        const totalEquity = calculateTotalByType('equity');
        const netIncome = subtractMoney(calculateTotalByType('revenue'), calculateTotalByType('expense'));
        for (const [key, amount] of [
            ['dashboard.total_assets', totalAssets],
            ['dashboard.total_liabilities', totalLiabilities],
            ['dashboard.net_assets', addMoney(totalEquity, netIncome)],
            ['dashboard.net_income', netIncome]
        ]) write(i18n.t(key) + ': ' + formatCurrency(amount));
        if (journalEntries.length) {
            y += 30;
            write(i18n.t('export.recent'), 36, 0, true);
            for (const entry of journalEntries.slice(-10)) {
                y += 12;
                write(entry.date + ' - ' + entry.description, 28, 0, true);
                for (const line of entry.entries) {
                    write(i18n.t(line.debit ? 'export.debit' : 'export.credit') + ': ' +
                        getAccountName(line.account) + ' ' + formatCurrency(line.amount), 26, 30);
                }
            }
        }
        if (y > margin) savePage();
        doc.save('zenithus-accounting-report.pdf');
        alert(i18n.t('reports.pdf_ok'));
    } catch (error) {
        console.error('PDF export failed:', error);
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
            [i18n.t('journal.date'), i18n.t('journal.description'), i18n.t('accounts.account_code'), i18n.t('accounts.account_name'), i18n.t('export.debit'), i18n.t('export.credit'), i18n.t('export.journal_id')]
        ];
        journalEntries.forEach(entry => {
            entry.entries.forEach(line => {
                const account = accounts.find(acc => acc.code === extractAccountCode(line.account));
                journalData.push([
                    entry.date,
                    entry.description,
                    extractAccountCode(line.account),
                    account ? account.name : '',
                    line.debit ? line.amount : '',
                    line.credit ? line.amount : '',
                    entry.id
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
        const netIncome = subtractMoney(totalRevenue, totalExpenses);

        const summaryData = [
            [i18n.t('export.item'), i18n.t('journal.amount')],
            [i18n.t('dashboard.total_assets'), totalAssets],
            [i18n.t('dashboard.total_liabilities'), totalLiabilities],
            [i18n.t('dashboard.net_assets'), addMoney(totalEquity, netIncome)],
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
                <div class="metric">${i18n.t('dashboard.net_assets')}: ${formatCurrency(calculateTotalByType('equity') + (subtractMoney(calculateTotalByType('revenue'), calculateTotalByType('expense'))))}</div>
                <div class="metric">${i18n.t('dashboard.net_income')}: ${formatCurrency(subtractMoney(calculateTotalByType('revenue'), calculateTotalByType('expense')))}</div>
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
