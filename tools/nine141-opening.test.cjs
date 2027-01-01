'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
test('opening is inline, accessible and reduced-motion aware',()=>{
 const boot=src.match(/<div id="boot"[\s\S]*?(?=<div id="app">)/)?.[0];
 assert.ok(boot);assert.match(boot,/role="status"/);assert.match(boot,/SIGNATURE NINE/);
 assert.match(boot,/type="button" id="openingEnter"/);assert.match(boot,/type="button" id="openingAuto"/);
 assert.doesNotMatch(boot,/(?:src|href)="https?:/);
 assert.match(src,/@media\(prefers-reduced-motion:reduce\)\{#boot/);
});
test('manual opening gate applies only to fresh ordinary launches, not saved session or deep links',()=>{
 const done=src.match(/const n9OpeningStart=[\s\S]*?(?=resize\(\);updateHUD\(\))/)?.[0];assert.ok(done);
 assert.match(done,/!sessionStorage\.getItem\('dny_reload'\)/);
 assert.match(done,/every\(k=>k==='pc'\)/);
 assert.match(done,/ordinary&&!location\.hash&&!liveInfo\(\)&&!rsGet\(\)/);
 assert.match(done,/managed&&n9OpeningFresh\(\)/);
 assert.match(done,/Math\.max\(0,850-\(performance\.now\(\)-n9OpeningStart\)\)/);
 assert.match(done,/\$\('#boot'\)\.classList\.add\('off'\)/);
 assert.match(src,/b\.dataset\.ready!=='1'/);
});
test('manual and automatic modes use the same persisted setting and manual focus is isolated',()=>{
 assert.match(src,/LS\.get\('dny_opening_entry','click'\)/);
 assert.match(src,/LS\.set\('dny_opening_entry','auto'\)/);
 assert.match(src,/id="settingsOpening"/);
 assert.match(src,/LS\.set\('dny_opening_entry',n9OpeningManual\(\)\?'auto':'click'\)/);
 assert.match(src,/app\.inert=true/);assert.match(src,/app\.inert=false/);
});
