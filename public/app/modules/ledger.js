// === NeoGen: Ledger Module ===

// 원장 선택 업데이트
function updateLedgerSelect() {
    const select = document.getElementById('ledgerAccountSelect');
    if (!select) return;
    select.innerHTML = `<option value="">${i18n.t('ledger.select_placeholder')}</option>`;

    accounts.forEach(account => {
        const option = document.createElement('option');
        option.value = account.code;
        option.textContent = `${account.code} ${account.name}`;
        select.appendChild(option);
    });
}

// 원장 표시
function showLedger() {
    const select = document.getElementById('ledgerAccountSelect');
    const ledgerContent = document.getElementById('ledgerContent');
    if (!select || !ledgerContent) return;
    const accountCode = select.value;

    if (!accountCode) {
        ledgerContent.innerHTML = `<p class="no-data">${i18n.t('ledger.select_prompt')}</p>`;
        return;
    }

    const account = accounts.find(acc => acc.code === accountCode);
    const accountEntries = [];

    // 해당 계정의 모든 거래 찾기
    console.log(`🔍 ${accountCode} 계정의 거래 내역 검색 중...`);
    console.log('전체 분개 내역:', journalEntries);

    journalEntries.forEach((entry, entryIndex) => {
        entry.entries.forEach((line, lineIndex) => {
            console.log(`분개 ${entryIndex + 1}-${lineIndex + 1}: 계정=${line.account}, 찾는계정=${accountCode}, 일치=${line.account === accountCode}`);

            // 계정 코드 정규화 후 비교
            const lineAccountCode = String(line.account).trim();
            const searchAccountCode = String(accountCode).trim();

            // 계정 코드만 추출 (예: "601 사무용품비" → "601")
            const extractAccountCode = (accountStr) => {
                return accountStr.split(' ')[0].trim();
            };

            const normalizedLineCode = extractAccountCode(lineAccountCode);
            const normalizedSearchCode = extractAccountCode(searchAccountCode);

            if (normalizedLineCode === normalizedSearchCode) {
                console.log(`✅ 매칭된 거래 발견: ${line.account} (정규화된 코드: ${normalizedLineCode})`);
                accountEntries.push({
                    date: entry.date,
                    description: entry.description,
                    debit: line.debit ? line.amount : 0,
                    credit: line.credit ? line.amount : 0
                });
            }
        });
    });

    console.log(`📝 ${accountCode} 계정의 총 거래 수: ${accountEntries.length}`);

    if (accountEntries.length === 0) {
        ledgerContent.innerHTML = `<p class="no-data">${i18n.t('ledger.no_entries')}</p>`;
        return;
    }

    // 잔액 계산
    let balance = 0;
    let html = `
        <div class="ledger-header">
            <h4>${account.code} ${account.name} ${i18n.t('ledger.suffix')}</h4>
        </div>
        <table>
            <thead>
                <tr>
                    <th>${i18n.t('ledger.table_date')}</th>
                    <th>${i18n.t('ledger.table_desc')}</th>
                    <th>${i18n.t('ledger.table_debit')}</th>
                    <th>${i18n.t('ledger.table_credit')}</th>
                    <th>${i18n.t('ledger.table_balance')}</th>
                </tr>
            </thead>
            <tbody>
    `;

    accountEntries.forEach(entry => {
        if (account.type === 'asset' || account.type === 'expense') {
            balance = addMoney(balance, subtractMoney(entry.debit, entry.credit));
        } else {
            balance = addMoney(balance, subtractMoney(entry.credit, entry.debit));
        }

        html += `
            <tr>
                <td>${entry.date}</td>
                <td>${entry.description}</td>
                <td>${entry.debit ? formatCurrency(entry.debit) : ''}</td>
                <td>${entry.credit ? formatCurrency(entry.credit) : ''}</td>
                <td>${formatCurrency(balance)}</td>
            </tr>
        `;
    });

    html += '</tbody></table>';
    ledgerContent.innerHTML = html;
}

// 언어 변경 리스너는 main.js 마스터 리스너에서 처리
