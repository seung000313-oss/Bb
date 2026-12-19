#!/usr/bin/env node
'use strict';
// 브라우저가 쓰는 외부 라이브러리(Firebase SDK·three.js)는 package.json에 없어 npm audit이 못 본다.
// 쓰는 버전을 임시 폴더의 package.json에 적어 npm audit으로 알려진 취약점을 찾는다(보고만, 실패 처리 안 함).
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const ROOT=path.resolve(__dirname,'..');
const fbVer=fs.readFileSync(path.join(ROOT,'assets/gacha.js'),'utf8').match(/FB_VER='([\d.]+)'/)?.[1];
const threeRev=fs.readdirSync(path.join(ROOT,'engine/vendor'),{recursive:true}).filter(n=>/\.js$/.test(n))
  .map(n=>fs.readFileSync(path.join(ROOT,'engine/vendor',n),'utf8').match(/REVISION\s*=\s*'(\d+)'/)?.[1]).find(Boolean);
const deps={};if(fbVer)deps.firebase=fbVer;if(threeRev)deps.three='0.'+threeRev+'.0';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bb-libs-'));
try{
  fs.writeFileSync(path.join(dir,'package.json'),JSON.stringify({name:'bb-browser-libs',private:true,dependencies:deps}));
  const run=args=>{try{return execFileSync('npm',args,{cwd:dir,encoding:'utf8',stdio:['ignore','pipe','pipe']})}catch(e){return e.stdout||''}};
  run(['install','--package-lock-only','--ignore-scripts','--no-audit','--no-fund']);
  const report=JSON.parse(run(['audit','--omit=dev','--json'])||'{}'),v=report.vulnerabilities||{};
  console.log('브라우저 라이브러리:',Object.entries(deps).map(([k,x])=>k+'@'+x).join(', '));
  const names=Object.keys(v);
  if(!names.length){console.log('npm audit: 알려진 취약점 없음');return}
  for(const n of names){const x=v[n],via=x.via.filter(a=>typeof a==='object').map(a=>a.title);
    console.log(`- ${n} (${x.severity})${via.length?': '+via.join(' / '):' ← '+x.via.join(', ')}`)}
  console.log('위 목록은 npm 패키지 기준이다. 게임은 gstatic의 브라우저용 app·auth compat 파일만 쓰므로 Node 전용 경로(undici, grpc 등)는 직접 해당하지 않을 수 있다. 버전을 올리면 로그인·저장을 다시 확인한다.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
