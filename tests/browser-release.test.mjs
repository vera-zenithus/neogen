import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

// Deliberately isolated: no production URL, credentials, checkout or cloud writes.
const root = fileURLToPath(new URL('../public/', import.meta.url));
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const config = {sales_enabled:false,paddle_ready:false,toss_ready:false,country_code:'US'};
const server = createServer(async (req,res)=>{
    try {
        const path = new URL(req.url,'http://localhost').pathname;
        if (req.method !== 'GET') {res.writeHead(405);return res.end();}
        if (path === '/api/config') {res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify(config));}
        if (path === '/app/modules/firebase-config.js') {
            res.writeHead(200,{'Content-Type':'text/javascript'});
            return res.end('const auth={onAuthStateChanged(cb){document.addEventListener("DOMContentLoaded",()=>cb(null),{once:true});}}; const db={}; const googleProvider={};');
        }
        const file = resolve(root,'.'+(path.endsWith('/')?path+'index.html':path));
        if (!file.startsWith(root.endsWith(sep)?root:root+sep)) {res.writeHead(403);return res.end();}
        const data = await readFile(file);
        res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream'});
        res.end(data);
    } catch {res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
const tabs=['dashboard','smart-input','file-import','accounts','journal','ledger','reports','annual-report','tutorial','faq','settings'];
const results=[];
async function check(name,fn){try{await fn();results.push({name,pass:true});console.log('PASS '+name);}catch(e){results.push({name,pass:false});console.error('FAIL '+name+': '+e.message);}}
try {
    browser=await chromium.launch({headless:true});
    for(const [device,viewport] of [['desktop',{width:1440,height:900}],['mobile',{width:390,height:844}]]){
        const context=await browser.newContext({viewport,serviceWorkers:'block',acceptDownloads:true});
        // Only local fixture requests and the existing two public library scripts are allowed.
        await context.route('**/*',async route=>{
            const u=new URL(route.request().url());
            const local=u.origin===origin && route.request().method()==='GET';
            const library=u.origin==='https://cdnjs.cloudflare.com' && route.request().method()==='GET' &&
                ['/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js','/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'].includes(u.pathname);
            if(local||library) await route.continue(); else await route.abort();
        });
        const page=await context.newPage();
        const errors=[];
        const updateErrors=[];
        page.on('pageerror',e=>errors.push(e.message));
        page.on('console',m=>{if(m.type()==='error' && m.text().includes('updateAllPages 오류')) updateErrors.push(m.text());});
        page.on('dialog',async d=>{if(d.type()==='alert' && /Cannot set properties of null|Cannot read properties of null|페이지 업데이트 중 오류|error updating/i.test(d.message())) updateErrors.push(d.message()); await d.dismiss();});
        try {
            await page.goto(origin+'/app/?lang=en',{waitUntil:'domcontentloaded'});
            await page.waitForFunction(()=>typeof accounts!=='undefined'&&accounts.length>0&&document.querySelector('#smart-input').children.length>0);
            await check(device+' refresh before lazy tabs load',async()=>{
                const before=updateErrors.length;
                await page.evaluate(()=>updateAllPages());
                assert.equal(updateErrors.length,before);
            });
            await check(device+' mutually exclusive auth controls',async()=>{
                for(const lang of ['ko','en']){
                    await page.evaluate(l=>{switchLang(l);updateHeaderAuthState(true);},lang);
                    assert.equal(await page.locator('#headerLoginBtn').evaluate(el=>getComputedStyle(el).display!=='none'),false);
                    assert.equal(await page.locator('#userInfoBar').evaluate(el=>getComputedStyle(el).display!=='none'),true);
                    await page.evaluate(()=>updateHeaderAuthState(false));
                    assert.equal(await page.locator('#headerLoginBtn').evaluate(el=>getComputedStyle(el).display!=='none'),true);
                    assert.equal(await page.locator('#userInfoBar').evaluate(el=>getComputedStyle(el).display!=='none'),false);
                }
            });
            await check(device+' Neo AI actual click and rendered mock answer',async()=>{
                const endpoint=origin+'/api/neo-chat';
                let requests=0;
                await page.route(endpoint,async route=>{
                    requests++;
                    assert.equal(route.request().method(),'POST');
                    assert.equal(route.request().postDataJSON().messages[0].content,'QA question');
                    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({content:[{type:'text',text:'QA response'}]})});
                });
                try {
                    await page.evaluate(()=>{auth.currentUser={uid:'qa-neo',getIdToken:async()=> 'mock-token'};});
                    await page.locator('.v2-neo-toggle').click();
                    await page.locator('#neoSearchInput').fill('QA question');
                    const inputBox=await page.locator('#neoSearchInput').boundingBox();
                    const sendBox=await page.locator('#neoSendBtn').boundingBox();
                    assert.ok(inputBox && sendBox && Math.abs(inputBox.y-sendBox.y)<3 && sendBox.x>=inputBox.x+inputBox.width-1);
                    assert.equal(await page.locator('#neoHelper').isVisible(),false);
                    await page.locator('#neoSendBtn').click();
                    await page.waitForFunction(()=>document.getElementById('neoSearchResult').textContent==='QA response');
                    assert.equal(await page.locator('#neoSearchResult').isVisible(),true);
                    assert.equal(requests,1);
                } finally {
                    await page.evaluate(()=>{auth.currentUser=null;document.getElementById('neoSearchPanel').classList.remove('v2-open');});
                    await page.unroute(endpoint);
                }
            });
            for(const lang of ['en','ko','en']){
                await check(device+' language '+lang,async()=>{
                    await page.evaluate(l=>switchLang(l),lang);
                    assert.equal(await page.locator('html').getAttribute('lang'),lang);
                    assert.equal(await page.evaluate(()=>localStorage.getItem('neogen_language')),lang);
                });
                for(const tab of tabs) await check(device+' '+lang+' '+tab,async()=>{
                    await page.evaluate(t=>v2Nav(t,null),tab);
                    await page.waitForFunction(t=>{const el=document.getElementById(t);return el?.classList.contains('active')&&el.children.length>0;},tab);
                    const mismatch=await page.evaluate(t=>[...document.getElementById(t).querySelectorAll('[data-i18n]')].filter(el=>{
                        const expected=i18n.t(el.dataset.i18n);
                        const actual=el.matches('input[type=submit]')?el.value:el.matches('input,textarea')?el.placeholder:el.textContent;
                        return actual.trim()!==expected.trim();
                    }).map(el=>el.dataset.i18n),tab);
                    assert.deepEqual(mismatch,[]);
                });
                await check(device+' '+lang+' login modal',async()=>{
                    await page.evaluate(()=>openLoginModal());
                    await page.locator('#loginScreen').waitFor({state:'visible'});
                    assert.equal(await page.locator('#loginEmail').getAttribute('placeholder'),await page.evaluate(()=>i18n.t('auth.email_ph')));
                    await page.evaluate(()=>closeLoginModal());
                });
                await check(device+' '+lang+' Neo glossary',async()=>{
                    const answer=await page.evaluate(l=>getNeoAnswer(l==='en'?'double-entry bookkeeping':'복식부기'),lang);
                    assert.match(answer,lang==='en'?/Double-entry/:/복식부기/);
                });
            }
            if(device==='desktop') {
                await check('Free 31 balanced manual journal entries + persistence',async()=>{
                    await page.evaluate(()=>{window.userPlan='free';});
                    await page.evaluate(()=>{
                        for(let n=0;n<31;n++){
                            openJournalModal();
                            document.getElementById('journalDescription').value='QA transaction '+n;
                            document.querySelector('.debit-account').value='101';
                            document.querySelector('.credit-account').value='401';
                            document.querySelector('.debit-amount').value='100';
                            document.querySelector('.credit-amount').value='100';
                            addJournalEntry({preventDefault(){}});
                        }
                    });
                    const saved=await page.evaluate(()=>{const data=JSON.parse(localStorage.getItem(ledgerStorageKey('snapshot')));return {entries:data.journalEntries,accounts:data.accounts};});
                    assert.equal(saved.entries.length,31);
                    assert.equal(saved.accounts.find(a=>a.code==='101').balance,3100);
                    assert.equal(saved.accounts.find(a=>a.code==='401').balance,3100);
                    assert.ok(saved.entries.every(e=>e.entries.filter(l=>l.debit).reduce((s,l)=>s+l.amount,0)===e.entries.filter(l=>l.credit).reduce((s,l)=>s+l.amount,0)));
                    await page.reload({waitUntil:'domcontentloaded'});
                    await page.waitForFunction(()=>typeof journalEntries!=='undefined'&&journalEntries.length===31);
                    assert.equal(await page.evaluate(()=>journalEntries.length),31);
                });
                await check('Reject unbalanced edit without mutation',async()=>{
                    const before=await page.evaluate(()=>JSON.stringify({accounts,journalEntries}));
                    await page.evaluate(()=>{
                        editJournalEntry(0);
                        document.querySelector('.edit-amount').value='101';
                        saveJournalEdit({preventDefault(){}});
                        closeEditJournalModal();
                    });
                    assert.equal(await page.evaluate(()=>JSON.stringify({accounts,journalEntries})),before);
                });
                await check('Balanced edit and delete reverse balances',async()=>{
                    await page.evaluate(()=>{
                        editJournalEntry(0);
                        document.querySelectorAll('.edit-amount').forEach(el=>el.value='200');
                        saveJournalEdit({preventDefault(){}});
                    });
                    assert.equal(await page.evaluate(()=>accounts.find(a=>a.code==='101').balance),3200);
                    assert.equal(await page.evaluate(()=>accounts.find(a=>a.code==='401').balance),3200);
                    // Stub confirmation only inside isolated test context.
                    await page.evaluate(()=>{const original=window.confirm;try{window.confirm=()=>true;deleteJournalEntry(0);}finally{window.confirm=original;}});
                    assert.equal(await page.evaluate(()=>journalEntries.length),30);
                    assert.equal(await page.evaluate(()=>accounts.find(a=>a.code==='101').balance),3000);
                    assert.equal(await page.evaluate(()=>accounts.find(a=>a.code==='401').balance),3000);
                });
                await check('Import account resolution and reject unknown categories',async()=>{
                    const result=await page.evaluate(()=>{
                        const entry=generateJournalEntryFromCSV('2026-12-13','office supplies',100,true);
                        let rejected=false;
                        try{generateJournalEntryFromCSV('2026-12-13','taxi',100,true);}catch{rejected=true;}
                        return {codes:entry.entries.map(l=>l.account),rejected};
                    });
                    assert.deepEqual(result.codes,['504','101']);
                    assert.equal(result.rejected,true);
                });
                await check('CSV 100 rows through file upload and repeat-preview guard',async()=>{
                    await page.evaluate(()=>v2Nav('file-import',null));
                    await page.waitForFunction(()=>document.getElementById('file-import').classList.contains('active'));
                    const rows=Array.from({length:100},()=> '2026-12-13,office supplies,10,');
                    await page.locator('#fileInput').setInputFiles({name:'qa.csv',mimeType:'text/csv',buffer:Buffer.from(['Date,Description,Withdrawal,Deposit',...rows].join('\n'))});
                    await page.waitForFunction(()=>uploadedFileData?.length===101&&document.getElementById('withdrawalColumn').value==='2');
                    await page.evaluate(()=>{convertToDoubleEntry();convertToDoubleEntry();});
                    await page.waitForFunction(()=>!importInProgress&&journalEntries.length===130);
                    assert.equal(await page.evaluate(()=>accounts.find(a=>a.code==='504').balance),1000);
                    await page.evaluate(()=>convertToDoubleEntry());
                    await page.waitForFunction(()=>!importInProgress);
                    assert.equal(await page.evaluate(()=>journalEntries.length),130);
                });
                await check('Excel 100 rows through real XLSX upload and balances',async()=>{
                    const bytes=await page.evaluate(()=>{
                        const rows=[['Date','Description','Withdrawal','Deposit'],...Array.from({length:100},()=>['2026-12-13','sales revenue','',20])];
                        const book=XLSX.utils.book_new();
                        XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(rows),'QA');
                        return Array.from(new Uint8Array(XLSX.write(book,{bookType:'xlsx',type:'array'})));
                    });
                    await page.locator('#fileInput').setInputFiles({name:'qa.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(bytes)});
                    await page.waitForFunction(()=>uploadedFileData?.[1]?.[1]==='sales revenue');
                    await page.evaluate(()=>convertToDoubleEntry());
                    await page.waitForFunction(()=>!importInProgress&&journalEntries.length===230);
                    const totals=await page.evaluate(()=>({asset:calculateTotalByType('asset'),revenue:calculateTotalByType('revenue'),expense:calculateTotalByType('expense')}));
                    assert.deepEqual(totals,{asset:4000,revenue:5000,expense:1000});
                });
                await check('Reject invalid dates, negative and ambiguous amount rows',async()=>{
                    await page.evaluate(()=>{
                        displayFilePreview([['Date','Description','Withdrawal','Deposit'],['2026-02-30','office supplies','10',''],['2026-12-13','office supplies','-10',''],['2026-12-13','office supplies','10','20'],['2026-12-13','office supplies','1,00','']],'invalid.csv');
                        convertToDoubleEntry();
                    });
                    await page.waitForFunction(()=>!importInProgress);
                    assert.equal(await page.evaluate(()=>journalEntries.length),230);
                    assert.match(await page.locator('#conversionSummary').innerText(),/2, 3, 4, 5/);
                });
                await check('Decimal arithmetic and balanced split posting',async()=>{
                    const result=await page.evaluate(()=>{
                        const lines=[{account:'101',amount:0.1,debit:true,credit:false},{account:'101',amount:0.2,debit:true,credit:false},{account:'401',amount:0.3,debit:false,credit:true}];
                        return {valid:validateJournalLines(lines),sum:addMoney(0.1,0.2),difference:subtractMoney(0.3,0.1)};
                    });
                    assert.deepEqual(result,{valid:true,sum:0.3,difference:0.2});
                });
                await check('Financial equation and currency display preserve amounts',async()=>{
                    const result=await page.evaluate(()=>{
                        const before=JSON.stringify({accounts,journalEntries});
                        const previous=localStorage.getItem('zenithus_report_currency');
                        const assets=calculateTotalByType('asset'), liabilities=calculateTotalByType('liability'), equity=calculateTotalByType('equity');
                        const net=subtractMoney(calculateTotalByType('revenue'),calculateTotalByType('expense'));
                        const formats={};
                        try {
                            for(const currency of ['USD','EUR','KRW']){
                                localStorage.setItem('zenithus_report_currency',currency);
                                formats[currency]=formatCurrency(1234);
                            }
                            switchLang('ko');switchLang('en');
                        } finally {
                            if(previous===null)localStorage.removeItem('zenithus_report_currency');
                            else localStorage.setItem('zenithus_report_currency',previous);
                        }
                        return {assets,net,balanced:assets===addMoney(addMoney(liabilities,equity),net),formats,unchanged:before===JSON.stringify({accounts,journalEntries})};
                    });
                    assert.equal(result.assets,4000);
                    assert.equal(result.net,4000);
                    assert.equal(result.balanced,true);
                    assert.equal(result.unchanged,true);
                    assert.ok(result.formats.USD.includes('$'));
                    assert.ok(result.formats.EUR.includes('€'));
                    assert.ok(result.formats.KRW.includes('₩'));
                });
                await check('Client premium gate rejects missing invalid and expired grants',async()=>{
                    const result=await page.evaluate(()=>{
                        window.userPlan='pro';
                        window.userPlanExpiresAt=null;const missing=isPremium();
                        window.userPlanExpiresAt=new Date(NaN);const invalid=isPremium();
                        window.userPlanExpiresAt=new Date(Date.now()-1000);const expired=isPremium();
                        window.userPlanExpiresAt=new Date(Date.now()+3600000);const valid=isPremium();
                        onUserLoggedOut();const loggedOut=isPremium();
                        return {missing,invalid,expired,valid,loggedOut};
                    });
                    assert.deepEqual(result,{missing:false,invalid:false,expired:false,valid:true,loggedOut:false});
                });
                await check('Guest and two account storage namespaces are isolated',async()=>{
                    const result=await page.evaluate(()=>{
                        const guest=JSON.stringify(ledgerSnapshot());
                        const legacyKey=STORAGE_KEYS.JOURNAL_ENTRIES;
                        const previous=localStorage.getItem(legacyKey);
                        localStorage.setItem(legacyKey,'[{"id":999,"description":"legacy private"}]');
                        try {
                            selectLedgerOwner('qa-user-a');ledgerReady=true;loadData();
                            const aStartsEmpty=journalEntries.length===0;
                            journalEntries=[{id:1,description:'A only',entries:[]}];currentJournalId=2;saveLocalLedger();
                            selectLedgerOwner('qa-user-b');ledgerReady=true;loadData();
                            const bStartsEmpty=journalEntries.length===0;
                            journalEntries=[{id:1,description:'B only',entries:[]}];saveLocalLedger();
                            selectLedgerOwner('qa-user-a');ledgerReady=true;loadData();
                            const aRestored=journalEntries.length===1&&journalEntries[0].description==='A only';
                            selectLedgerOwner('qa-user-b');ledgerReady=true;loadData();
                            const bRestored=journalEntries.length===1&&journalEntries[0].description==='B only';
                            const legacyPreserved=localStorage.getItem(legacyKey).includes('legacy private');
                            selectLedgerOwner(null);loadData();
                            return {aStartsEmpty,bStartsEmpty,aRestored,bRestored,legacyPreserved,guestRestored:JSON.stringify(ledgerSnapshot())===guest};
                        } finally {
                            if(previous===null)localStorage.removeItem(legacyKey);else localStorage.setItem(legacyKey,previous);
                            for(const owner of ['uid:qa-user-a','uid:qa-user-b'])localStorage.removeItem(ledgerStorageKey('snapshot',owner));
                            selectLedgerOwner(null);loadData();updateAllPages();
                        }
                    });
                    assert.deepEqual(result,{aStartsEmpty:true,bStartsEmpty:true,aRestored:true,bRestored:true,legacyPreserved:true,guestRestored:true});
                });
                await check('Stale cloud read cannot replace the next account ledger',async()=>{
                    const result=await page.evaluate(async()=>{
                        let finish;
                        const original=db.collection;
                        try {
                            db.collection=()=>({doc:()=>({get:()=>new Promise(r=>{finish=r;})})});
                            currentUser={uid:'qa-a'};const epoch=selectLedgerOwner('qa-a');
                            const pending=loadUserData('qa-a',epoch);
                            currentUser={uid:'qa-b'};selectLedgerOwner('qa-b');ledgerReady=true;
                            journalEntries=[{id:2,description:'B private',entries:[]}];
                            finish({exists:true,data:()=>({accounts:[],journalEntries:[{id:1,description:'A private',entries:[]}],currentJournalId:2,learnedPatterns:[]})});
                            await pending;
                            return journalEntries.length===1&&journalEntries[0].description==='B private';
                        } finally {db.collection=original;currentUser=null;onUserLoggedOut();}
                    });
                    assert.equal(result,true);
                });
                await check('Cloud read failure blocks local and remote ledger overwrite',async()=>{
                    const result=await page.evaluate(async()=>{
                        const original=db.collection;let writes=0;
                        try {
                            db.collection=()=>({doc:()=>({get:async()=>{throw Error('QA offline');},set:async()=>{writes++;}})});
                            currentUser={uid:'qa-offline'};const epoch=selectLedgerOwner('qa-offline');
                            await loadUserData('qa-offline',epoch);
                            const blocked=saveData()===false;
                            return {blocked,writes,ready:ledgerReady,empty:journalEntries.length===0};
                        } finally {db.collection=original;currentUser=null;onUserLoggedOut();}
                    });
                    assert.deepEqual(result,{blocked:true,writes:0,ready:false,empty:true});
                });
                await check('Pending file conversion cannot post after account switch',async()=>{
                    const result=await page.evaluate(async()=>{
                        await v2Nav('file-import',null);
                        displayFilePreview([['Date','Description','Withdrawal','Deposit'],['2026-12-13','office supplies','10','']],'qa-private.csv');
                        convertToDoubleEntry();
                        selectLedgerOwner('qa-next');ledgerReady=true;
                        await new Promise(r=>setTimeout(r,3300));
                        const safe=journalEntries.length===0&&uploadedFileData===null&&!importInProgress;
                        selectLedgerOwner(null);loadData();updateAllPages();
                        return safe;
                    });
                    assert.equal(result,true);
                });
                await check('Older acknowledgment cannot erase newer pending snapshot',async()=>{
                    const result=await page.evaluate(()=>{
                        const owner='uid:qa-ack';
                        const a=ledgerSnapshot(),b={...a,currentJournalId:a.currentJournalId+1};
                        try {
                            const first=pendingLedgerWrite(a,owner),second=pendingLedgerWrite(b,owner);
                            acknowledgeLedgerWrite(first,owner);
                            const preserved=localStorage.getItem(ledgerStorageKey('pending',owner))===second;
                            const conflict=hasLedgerConflict(a,owner),match=!hasLedgerConflict(b,owner);
                            acknowledgeLedgerWrite(second,owner);
                            return {preserved,conflict,match,cleared:localStorage.getItem(ledgerStorageKey('pending',owner))===null};
                        } finally {localStorage.removeItem(ledgerStorageKey('pending',owner));}
                    });
                    assert.deepEqual(result,{preserved:true,conflict:true,match:true,cleared:true});
                });
                await check('Cloud conflict preserves pending and local snapshot without overwrite',async()=>{
                    const result=await page.evaluate(async()=>{
                        const uid='qa-conflict',owner='uid:'+uid,original=db.collection;
                        try {
                            currentUser={uid};const epoch=selectLedgerOwner(uid);ledgerReady=true;
                            currentJournalId=7;saveLocalLedger();
                            const local=ledgerSnapshot(),raw=pendingLedgerWrite(local,owner);
                            const remote={...local,currentJournalId:2};
                            db.collection=()=>({doc:()=>({get:async()=>({exists:true,data:()=>remote})})});
                            await loadUserData(uid,epoch);
                            return {blocked:!ledgerReady,snapshot:localStorage.getItem(ledgerStorageKey('snapshot',owner))===JSON.stringify(local),pending:localStorage.getItem(ledgerStorageKey('pending',owner))===raw,saveBlocked:saveData()===false};
                        } finally {
                            db.collection=original;currentUser=null;
                            for(const k of ['snapshot','pending'])localStorage.removeItem(ledgerStorageKey(k,owner));
                            onUserLoggedOut();
                        }
                    });
                    assert.deepEqual(result,{blocked:true,snapshot:true,pending:true,saveBlocked:true});
                });
                await check('Matching cloud snapshot acknowledges pending recovery',async()=>{
                    const result=await page.evaluate(async()=>{
                        const uid='qa-match',owner='uid:'+uid,original=db.collection;
                        try {
                            currentUser={uid};const epoch=selectLedgerOwner(uid);ledgerReady=true;
                            currentJournalId=7;const local=ledgerSnapshot();pendingLedgerWrite(local,owner);
                            db.collection=()=>({doc:()=>({get:async()=>({exists:true,data:()=>local})})});
                            await loadUserData(uid,epoch);
                            return {ready:ledgerReady,id:currentJournalId,cleared:localStorage.getItem(ledgerStorageKey('pending',owner))===null};
                        } finally {
                            db.collection=original;currentUser=null;
                            for(const k of ['snapshot','pending'])localStorage.removeItem(ledgerStorageKey(k,owner));
                            onUserLoggedOut();
                        }
                    });
                    assert.deepEqual(result,{ready:true,id:7,cleared:true});
                });
                await check('Cloud writes are serialized and failed write remains pending',async()=>{
                    const result=await page.evaluate(async()=>{
                        const uid='qa-queue',owner='uid:'+uid,original=db.collection,oldFirebase=window.firebase;
                        const calls=[],releases=[];
                        const wait=async n=>{for(let i=0;i<100&&calls.length<n;i++)await new Promise(r=>setTimeout(r,10));if(calls.length<n)throw Error('write did not start');};
                        try {
                            window.firebase={firestore:{FieldValue:{serverTimestamp:()=>0}}};
                            db.collection=()=>({doc:()=>({set:data=>{calls.push(data.currentJournalId);return new Promise((resolve,reject)=>releases.push({resolve,reject}));}})});
                            currentUser={uid};const epoch=selectLedgerOwner(uid);ledgerReady=true;
                            const a={...ledgerSnapshot(),currentJournalId:2},b={...a,currentJournalId:3};
                            const first=saveUserDataToFirestore(uid,a,epoch);
                            const second=saveUserDataToFirestore(uid,b,epoch);
                            await wait(1);const serialized=calls.length===1;
                            releases[0].resolve();await first;await wait(2);
                            releases[1].reject(Error('QA write failure'));
                            const failed=await second===false;
                            return {serialized,calls,failed,preserved:JSON.parse(localStorage.getItem(ledgerStorageKey('pending',owner))).currentJournalId===3};
                        } finally {
                            db.collection=original;window.firebase=oldFirebase;currentUser=null;
                            localStorage.removeItem(ledgerStorageKey('pending',owner));onUserLoggedOut();
                        }
                    });
                    assert.deepEqual(result,{serialized:true,calls:[2,3],failed:true,preserved:true});
                });
                await check('Recovery download contains only active owner records',async()=>{
                    const fixture=await page.evaluate(()=>{
                        const uid='qa-recovery',owner='uid:'+uid;
                        currentUser={uid};selectLedgerOwner(uid);ledgerReady=true;
                        currentJournalId=17;saveLocalLedger();pendingLedgerWrite(ledgerSnapshot(),owner);
                        localStorage.setItem(ledgerStorageKey('snapshot','uid:qa-other'),'OTHER_PRIVATE_FIXTURE');
                        return {owner,snapshot:localStorage.getItem(ledgerStorageKey('snapshot')),pending:localStorage.getItem(ledgerStorageKey('pending'))};
                    });
                    try {
                        const pending=page.waitForEvent('download',{timeout:10000});
                        await page.evaluate(()=>{const old=window.confirm;try{window.confirm=()=>true;downloadLedgerRecovery();}finally{window.confirm=old;}});
                        const file=await pending;const raw=await readFile(await file.path(),'utf8');const actual=JSON.parse(raw);
                        assert.equal(actual.schemaVersion,1);assert.equal(actual.owner,fixture.owner);
                        assert.equal(actual.snapshot,fixture.snapshot);assert.equal(actual.pending,fixture.pending);
                        assert.equal(Object.hasOwn(actual,'legacy'),false);assert.ok(!raw.includes('OTHER_PRIVATE_FIXTURE'));
                    } finally {
                        await page.evaluate(()=>{for(const k of ['snapshot','pending'])localStorage.removeItem(ledgerStorageKey(k,'uid:qa-recovery'));localStorage.removeItem(ledgerStorageKey('snapshot','uid:qa-other'));currentUser=null;onUserLoggedOut();});
                    }
                });
                for (const lang of ['ko','en']) await check('Excel '+lang+' workbook round-trip',async()=>{
                    await page.evaluate(l=>{switchLang(l);window.userPlan='pro';window.userPlanExpiresAt=new Date(Date.now()+3600000);},lang);
                    const expected=await page.evaluate(()=>({rows:journalEntries.reduce((n,e)=>n+e.entries.length,0),ids:journalEntries.flatMap(e=>e.entries.map(()=>e.id)),assets:calculateTotalByType('asset'),net:subtractMoney(calculateTotalByType('revenue'),calculateTotalByType('expense'))}));
                    const pending=page.waitForEvent('download',{timeout:30000});
                    await page.evaluate(()=>exportToExcel());
                    const file=await pending;
                    const bytes=await readFile(await file.path());
                    const actual=await page.evaluate(bytes=>{
                        const book=XLSX.read(new Uint8Array(bytes),{type:'array'});
                        const rows=XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[1]],{header:1});
                        const summary=XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[2]],{header:1});
                        return {rows:rows.length-1,ids:rows.slice(1).map(r=>r[6]),assets:summary[1][1],net:summary[6][1],debits:rows.slice(1).reduce((n,r)=>addMoney(n,Number(r[4]||0)),0),credits:rows.slice(1).reduce((n,r)=>addMoney(n,Number(r[5]||0)),0)};
                    },Array.from(bytes));
                    assert.equal(actual.rows,expected.rows);
                    assert.deepEqual(actual.ids,expected.ids);
                    assert.equal(actual.assets,expected.assets);
                    assert.equal(actual.net,expected.net);
                    assert.equal(actual.debits,actual.credits);
                });
                await check('Backup snapshot round-trip preserves complete ledger',async()=>{
                    const expected=await page.evaluate(()=>JSON.stringify({accounts,journalEntries,currentJournalId,learnedPatterns}));
                    const pending=page.waitForEvent('download',{timeout:30000});
                    await page.evaluate(()=>downloadBackup());
                    const file=await pending;
                    const bytes=await readFile(await file.path());
                    const actual=await page.evaluate(bytes=>{
                        const book=XLSX.read(new Uint8Array(bytes),{type:'array'});
                        const rows=XLSX.utils.sheet_to_json(book.Sheets.NEOGEN_SNAPSHOT_V1,{header:1}).slice(1);
                        if(!rows.every((r,i)=>r[0]===i+1))throw Error('Invalid chunk sequence');
                        const snapshot=JSON.parse(rows.map(r=>r[1]).join(''));
                        if(snapshot.schemaVersion!==1)throw Error('Invalid schema');
                        const {accounts,journalEntries,currentJournalId,learnedPatterns}=snapshot;
                        return JSON.stringify({accounts,journalEntries,currentJournalId,learnedPatterns});
                    },Array.from(bytes));
                    assert.equal(actual,expected);
                });
                await check('Annual ESG draft does not invent evidence and escapes text',async()=>{
                    await page.evaluate(()=>v2Nav('annual-report',null));
                    await page.waitForFunction(()=>document.getElementById('annual-report').classList.contains('active')&&document.getElementById('reportType'));
                    const result=await page.evaluate(()=>{
                        switchLang('en');
                        document.getElementById('organizationName').value='<img src=x onerror=alert(1)>';
                        document.getElementById('accountingStandard').value='ifrs-sme';
                        updateAccountingStandardInfo();
                        document.getElementById('reportType').value='esg-integrated';
                        generateAnnualReport();
                        return window.generatedAnnualHTML;
                    });
                    assert.match(result,/Draft for review/);
                    assert.match(result,/Not assessed/);
                    assert.match(result,/&lt;img/);
                    assert.doesNotMatch(result,/<img src=x|Score: 10\/10|Local Storage Only/);
                });
                for(const lang of ['ko','en']) await check('Pro '+lang+' PDF download smoke',async()=>{
                    await page.waitForFunction(()=>!!window.jspdf?.jsPDF);
                    await page.evaluate(l=>{switchLang(l);window.userPlan='pro';window.userPlanExpiresAt=new Date(Date.now()+3600000);},lang);
                    const pending=page.waitForEvent('download',{timeout:30000});
                    await page.evaluate(()=>{void exportToPDF();});
                    const download=await pending;
                    const bytes=await readFile(await download.path());
                    assert.equal(bytes.subarray(0,5).toString(),'%PDF-');
                    assert.ok(bytes.length>1000);
                    assert.equal(await download.failure(),null);
                });
            }
            await check(device+' uncaught JavaScript errors',async()=>assert.deepEqual(errors,[]));
            await check(device+' page update errors',async()=>assert.deepEqual(updateErrors,[]));
        } finally {await context.close();}
    }
} finally {if(browser)await browser.close();await new Promise(r=>server.close(r));}
const failed=results.filter(r=>!r.pass);
console.log('Browser gate: '+(results.length-failed.length)+'/'+results.length+' passed.');
console.log('Scope: isolated local browser, mocked logged-out auth/config; PDF download signature only, not glyph visual quality. No real billing or auth.');
if(failed.length)process.exitCode=1;
