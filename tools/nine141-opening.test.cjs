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
test('menu background is an allow-listed local video that stops when hidden and ships both orientations',()=>{
 const code=src.slice(src.indexOf('const N9_BG='),src.indexOf('function overlay(html,bind)'));
 assert.match(code,/hasOwnProperty\.call\(N9_BG,v\)/);assert.match(code,/prefers-reduced-motion:reduce/);assert.match(code,/saveData===true/);
 assert.match(code,/document\.hidden/);assert.match(code,/THEME==='excel'/);assert.match(code,/careerHost','managerHost/);assert.doesNotMatch(code,/https?:/);
 assert.match(src,/id="n9Bg" aria-hidden="true" hidden/);assert.match(src,/n9BindBg\(el\.querySelector\('#settingsBg'\)\)/);assert.match(src,/n9BindBg\(el\.querySelector\('#viewBg'\)\)/);
 for(const f of ['wide','tall']){const p=path.resolve(__dirname,'../assets/bg/infinity-castle-'+f);
  const v=fs.readFileSync(p+'.mp4');assert.equal(v.toString('latin1',4,8),'ftyp');assert.ok(v.indexOf('moov')<v.indexOf('mdat'),'바로 재생되는 배치');assert.ok(v.length<6e6);assert.ok(fs.statSync(p+'.webp').size<2e5)}
});
