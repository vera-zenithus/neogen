import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Script, runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';

const root = new URL('../public/app/', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');
const source = read('i18n.js');
const boundary = source.indexOf('// 전역 인스턴스 생성');
assert.ok(boundary > 0, 'i18n class boundary not found');
const dictionaries = runInNewContext(source.slice(0, boundary) +
    '\nconst test = Object.create(NeoGenI18n.prototype); test.loadTranslations(); test.translations;');
const ko = Object.keys(dictionaries.ko).sort();
const en = Object.keys(dictionaries.en).sort();
assert.deepEqual(ko, en, 'KO/EN key sets differ');
const rawKeys = s => [...s.matchAll(/^\s*['"]([^'"]+)['"]\s*:/gm)].map(m => m[1]);
const koStart = source.indexOf('ko: {');
const enStart = source.indexOf('en: {');
const end = source.indexOf('initLanguageSelector() {', enStart);
for (const [lang, block, expected] of [['ko', source.slice(koStart,enStart),ko],['en',source.slice(enStart,end),en]]) {
    const keys = rawKeys(block);
    assert.equal(keys.length,new Set(keys).size,lang + ': duplicate keys');
    assert.equal(keys.length,expected.length,lang + ': dictionary scan mismatch');
}
for (const key of ko) {
    assert.ok(typeof dictionaries.ko[key] === 'string' && dictionaries.ko[key].trim(), 'Empty KO: '+key);
    assert.ok(typeof dictionaries.en[key] === 'string' && dictionaries.en[key].trim(), 'Empty EN: '+key);
}
const paths = ['index.html','main.js','i18n.js',
    ...readdirSync(new URL('tabs/',root)).filter(x=>x.endsWith('.html')).map(x=>'tabs/'+x),
    ...readdirSync(new URL('modules/',root)).filter(x=>x.endsWith('.js') && x!=='auth-en.js').map(x=>'modules/'+x)];
const missing = [];
for (const p of paths) {
    const content = read(p);
    if (p.endsWith('.js')) new Script(content,{filename:p});
    if (p==='i18n.js') continue;
    const refs = /(?:data-i18n(?:-placeholder|-title|-href|-aria-label)?=["']([^"']+)["']|(?:i18n\.t|_t)\(\s*['"]([^'"]+)['"]\s*[,)]\s*)/g;
    for(const m of content.matchAll(refs)) {
        const key = m[1] || m[2];
        if (!Object.hasOwn(dictionaries.ko,key)) missing.push(p+': '+key);
    }
}
for(const [prefix,count] of [['neo.suggest.',12],['neo.guide.',35]]) {
    for(let i=0;i<count;i++) assert.ok(Object.hasOwn(dictionaries.en,prefix+i),'Missing dynamic key: '+prefix+i);
}
assert.deepEqual(missing, [], 'Missing literal translation references');
for (const p of ['modules/auth.js','modules/journal.js','modules/smartInput.js']) {
    assert.ok(!/FREE_MONTHLY_JOURNAL_LIMIT|si\.limit_reached/.test(read(p)),p+': legacy journal cap');
}
console.log('PASS: '+ko.length+' keys per language; '+paths.length+' files checked; no missing literal references or legacy journal cap.');
console.log('Scope: static checks only; browser rendering, PDF glyphs and accounting behavior require separate tests.');
