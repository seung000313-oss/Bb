'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
test('opening is inline, accessible and reduced-motion aware',()=>{
 const boot=src.match(/<div id="boot"[\s\S]*?(?=<div id="app">)/)?.[0];
 assert.ok(boot);assert.match(boot,/role="status"/);assert.match(boot,/SIGNATURE NINE/);
 assert.doesNotMatch(boot,/(?:src|href)="https?:/);
 assert.match(src,/@media\(prefers-reduced-motion:reduce\)\{#boot/);
});
test('intro cannot delay interrupted save recovery, mode links or reloads',()=>{
 const done=src.match(/const n9OpeningDone=[\s\S]*?(?=resize\(\);updateHUD\(\))/)?.[0];
 assert.ok(done);
 assert.match(done,/!sessionStorage\.getItem\('dny_reload'\)/);
 assert.match(done,/!location\.search&&!location\.hash&&!liveInfo\(\)&&!rsGet\(\)/);
 assert.match(done,/Math\.max\(0,850-\(performance\.now\(\)-n9OpeningStart\)\)/);
 assert.match(done,/\$\('#boot'\)\.classList\.add\('off'\)/);
});
