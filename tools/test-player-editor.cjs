#!/usr/bin/env node
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const {browser,until}=require('./browser-harness.cjs');
const ROOT=path.resolve(__dirname,'..');
async function main(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-editor-test-'));
 for(const name of ['index.html','sw.js','manifest.json','assets','data','icons'])fs.cpSync(path.join(ROOT,name),path.join(root,name),{recursive:true});
 let app,chrome,port;
 async function start(requested=0){let output='';app=spawn(process.execPath,[path.join(ROOT,'tools/player-db-server.cjs')],{env:{...process.env,BB_ROOT:root,HOST:'127.0.0.1',PORT:String(requested)},stdio:['ignore','pipe','pipe']});app.stdout.on('data',d=>output+=d);app.stderr.on('data',d=>output+=d);port=await until(()=>Number(output.match(/listening on port (\d+)/)?.[1]),'test server');return 'http://127.0.0.1:'+port}
 async function stop(){if(app?.exitCode===null){const exited=once(app,'exit');app.kill();const timer=setTimeout(()=>app.kill('SIGKILL'),3000);await exited;clearTimeout(timer)}}
 try{
  let url=await start();chrome=await browser();const page=await chrome.newPage();await page.open(url,1280,900);
  await page.eval("localStorage.setItem('dny_career_v1',JSON.stringify({games:11,bat:{},pit:{}}));showStart()");
  await page.click('#stSettings');await page.click('#settingsTheme');await page.click('[data-th="night"]');
  await page.click('#settingsSound');await page.click('#mdp #cl');await page.click('#settingsCareer');
  assert.equal(await page.eval('loadCareer().games'),0);await page.click('#mdp #cl');
  await page.click('#bPlayerDB');await page.wait('!!document.querySelector("#pdb-search")','settings editor');await page.click('#pdb-close');
  await page.click('#settingsBack');await page.click('#stMa');
  const all=await fetch(url+'/api/player-db').then(r=>r.json());const before=all.players.find(p=>p.team==='2025 한화'&&p.name.includes('폰세'));assert.ok(before);
  const secret=fs.readFileSync(path.join(root,'.player-db/editor-key'),'utf8');
  assert.equal((await fetch(url+'/api/player-db',{method:'PATCH',headers:{Origin:url,'Content-Type':'application/json'},body:'{}'})).status,401);
  assert.equal((await fetch(url+'/.player-db/editor-key')).status,404);
  const login=await page.eval(`fetch('/api/editor/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:${JSON.stringify(secret)}})}).then(r=>r.json())`);assert.equal(login.authorized,true);
  const denied=await page.eval(`fetch('/api/player-db',{method:'PATCH',headers:{'Content-Type':'application/json'},body:'{}'}).then(r=>r.status)`);assert.equal(denied,403);
  await page.eval(`setClub(0,'2025 한화');setClub(1,'2025 LG');S.rosters[0].pitchers.sort((a,b)=>(a.dbId===${JSON.stringify(before.dbId)}?-1:b.dbId===${JSON.stringify(before.dbId)}?1:0));startGame();closeOverlay();G.halt=true;`);
  assert.equal(await page.eval('G.teams[0].pitcher.dbId'),before.dbId);
  await page.eval("startPitch({name:'포심'});G.halt=true;window.testPitchSnapshot=JSON.stringify(st.pitch)");
  const gameBefore=await page.eval('({id:G.teams[0].pitcher.id,pc:G.teams[0].pitcher.pc,st:JSON.stringify(G.teams[0].pitcher.st),inning:G.inning})');
  await page.eval('PlayerDB.open()');
  await page.eval(`document.querySelector('#pdb-team').value='2025 한화';document.querySelector('#pdb-team').dispatchEvent(new Event('change'));document.querySelector('#pdb-search').value='폰세';document.querySelector('#pdb-search').dispatchEvent(new Event('input'));document.querySelector('#pdb-list [data-id]').click()`);
  await page.wait('!!document.querySelector("#pdb-form")','player selected');
  const stuff=before.stuff===90?89:90,velocity=before.arsenal[0].v+1;
  await page.eval(`for(const [selector,value] of [['[data-field="stuff"]',${stuff}],['[data-pitch="0"][data-key="v"]',${velocity}]]){const e=document.querySelector(selector);e.value=value;e.dispatchEvent(new Event('input',{bubbles:true}))}`);
  assert.equal(await page.eval("document.querySelector('#pdb-save').disabled"),false);
  console.log('Saving through UI');await page.click('#pdb-save');await page.wait('document.querySelector("#pdb-notice").textContent.startsWith("저장 완료")','saved');
  let disk=JSON.parse(fs.readFileSync(path.join(root,'data/player-db.json')));let p=disk.players.find(p=>p.dbId===before.dbId);assert.equal(p.stuff,stuff);assert.equal(p.arsenal[0].v,velocity);
  const live=await page.eval('({stuff:G.teams[0].pitcher.stuff,velocity:G.teams[0].pitcher.arsenal[0].v,id:G.teams[0].pitcher.id,pc:G.teams[0].pitcher.pc,st:JSON.stringify(G.teams[0].pitcher.st),inning:G.inning})');
  assert.equal(await page.eval('JSON.stringify(st.pitch)===window.testPitchSnapshot'),true);
  assert.equal(live.stuff,stuff);assert.equal(live.velocity,velocity);for(const k of Object.keys(gameBefore))assert.deepEqual(live[k],gameBefore[k]);
  await page.click('#pdb-close');
  console.log('Checking refresh and resume');await page.eval('saveLive()');await page.send('Page.reload');await page.wait('!!document.querySelector("#lv1")','resume dialog');await page.click('#lv1');
  assert.equal(await page.eval('G.teams[0].pitcher.stuff'),stuff);
  // Exercise a pre-editor snapshot with no persistent IDs, matched by team and player kind.
  await page.eval(`for(const t of G.teams)for(const p of [...t.lineup,...t.bench,t.pitcher,...t.bullpen])delete p.dbId;saveLive();G=null;resumeLive();G.halt=true`);
  assert.equal(await page.eval('G.teams[0].pitcher.dbId'),before.dbId);
  assert.equal(await page.eval('G.teams[0].pitcher.stuff'),stuff);
  // A second tab with an old version cannot overwrite the first tab's changes.
  const current=await fetch(url+'/api/player-db').then(r=>r.json());
  const conflict=await page.eval(`fetch('/api/player-db',{method:'PATCH',headers:{'Content-Type':'application/json','X-BB-CSRF':${JSON.stringify(login.csrf)}},body:JSON.stringify({id:${JSON.stringify(before.dbId)},version:${JSON.stringify(all.version)},patch:{stuff:70}})}).then(r=>r.status)`);assert.equal(conflict,409);
  // Real process restart, same directory and port, then browser reload.
  console.log('Restarting server');const samePort=port;await stop();url=await start(samePort);await page.send('Page.reload');await page.wait('typeof DB!=="undefined"&&DB.some(p=>p.dbId==='+JSON.stringify(before.dbId)+'&&p.stuff==='+stuff+')','persistence after restart');
  await page.eval('if(document.querySelector("#lv0"))document.querySelector("#lv0").click()');
  await page.eval('PlayerDB.open()');
  // Restore test changes through API; source tree was never altered.
  const now=await fetch(url+'/api/player-db').then(r=>r.json());
  const restored=await page.eval(`fetch('/api/player-db',{method:'PATCH',headers:{'Content-Type':'application/json','X-BB-CSRF':${JSON.stringify(login.csrf)}},body:JSON.stringify({id:${JSON.stringify(before.dbId)},version:${JSON.stringify(now.version)},patch:{stuff:${before.stuff},arsenal:${JSON.stringify(before.arsenal)}}})}).then(r=>r.json())`);assert.ok(restored.backup);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,'data/player-db.json'))).players.find(p=>p.dbId===before.dbId),before);
  // Trait additions/removals, pitch add/delete, cancel and mobile layout.
  await page.click('#pdb-reload');await page.wait('document.querySelector("#pdb-notice").textContent==="최신 DB를 불러왔습니다."','catalog reload');await page.eval(`document.querySelector('#pdb-team').value='2025 한화';document.querySelector('#pdb-team').dispatchEvent(new Event('change'));document.querySelector('#pdb-search').value='폰세';document.querySelector('#pdb-search').dispatchEvent(new Event('input'));document.querySelector('#pdb-list [data-id]').click()`);
  const count=await page.eval('document.querySelectorAll("[data-remove-pitch]").length');if(count<5){await page.click('#pdb-add-pitch');assert.equal(await page.eval('document.querySelectorAll("[data-remove-pitch]").length'),count+1);await page.eval('document.querySelectorAll("[data-remove-pitch]")[document.querySelectorAll("[data-remove-pitch]").length-1].click()')}
  await page.eval('if(document.querySelector("[data-remove-trait]"))document.querySelector("[data-remove-trait]").click();else{document.querySelector("#pdb-trait-select").value="닥터K";document.querySelector("#pdb-add-trait").click()}');
  assert.equal(await page.eval('document.querySelector("#pdb-save").disabled'),false);
  await page.eval('window.confirm=()=>true');await page.click('#pdb-cancel');assert.equal(await page.eval('document.querySelector("#pdb-save").disabled'),true);
  // Save an explicit empty trait list and verify it cannot be regenerated by random assignment.
  await page.eval('document.querySelector("[data-remove-trait]").click()');await page.click('#pdb-save');
  try{await page.wait('document.querySelector("#pdb-notice").textContent.startsWith("저장 완료")','traits saved')}catch(e){console.error(await page.eval('({notice:document.querySelector("#pdb-notice").textContent,invalid:[...document.querySelectorAll("#pdb-form :invalid")].map(e=>({field:e.dataset.field,value:e.value,message:e.validationMessage}))})'));throw e}
  assert.deepEqual(await page.eval('traitsOf(mkP(DB.find(p=>p.dbId==='+JSON.stringify(before.dbId)+')))'),[]);
  const afterTraits=await fetch(url+'/api/player-db').then(r=>r.json());
  const traitRestore=await page.eval(`fetch('/api/player-db',{method:'PATCH',headers:{'Content-Type':'application/json','X-BB-CSRF':${JSON.stringify(login.csrf)}},body:JSON.stringify({id:${JSON.stringify(before.dbId)},version:${JSON.stringify(afterTraits.version)},patch:{dbTraits:${JSON.stringify(before.dbTraits)},dbTraitsExact:${before.dbTraitsExact}}})}).then(r=>r.json())`);assert.ok(traitRestore.backup);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,'data/player-db.json'))).players.find(p=>p.dbId===before.dbId),before);
  await page.eval(`document.querySelector('#pdb-team').value='';document.querySelector('#pdb-team').dispatchEvent(new Event('change'));document.querySelector('#pdb-search').value='김도영';document.querySelector('#pdb-search').dispatchEvent(new Event('input'));document.querySelector('#pdb-list [data-id]').click()`);
  assert.equal(await page.eval('!!document.querySelector("[data-field=speed]")'),true);
  const hitter=await page.eval('DB.find(p=>p.dbId===document.querySelector("#pdb-list .selected").dataset.id)');
  const hitNow=await fetch(url+'/api/player-db').then(r=>r.json());
  const changedHitter=await page.eval(`fetch('/api/player-db',{method:'PATCH',headers:{'Content-Type':'application/json','X-BB-CSRF':${JSON.stringify(login.csrf)}},body:JSON.stringify({id:${JSON.stringify(hitter.dbId)},version:${JSON.stringify(hitNow.version)},patch:{speed:87}})}).then(r=>r.json())`);assert.ok(changedHitter.backup);
  await page.click('#pdb-reload');await page.wait('document.querySelector("#pdb-notice").textContent==="최신 DB를 불러왔습니다."','speed reload');
  assert.equal(await page.eval('spd(mkH(DB.find(p=>p.dbId==='+JSON.stringify(hitter.dbId)+')))'),97);   // v9.0: 일반 선수 주력 +10(상한 99)
  const hitReset=await page.eval(`fetch('/api/player-db',{method:'PATCH',headers:{'Content-Type':'application/json','X-BB-CSRF':${JSON.stringify(login.csrf)}},body:JSON.stringify({id:${JSON.stringify(hitter.dbId)},version:${JSON.stringify(changedHitter.version)},patch:{speed:null}})}).then(r=>r.json())`);assert.ok(hitReset.backup);
  const fullRestore=await page.eval(`fetch('/api/backups/restore',{method:'POST',headers:{'Content-Type':'application/json','X-BB-CSRF':${JSON.stringify(login.csrf)}},body:JSON.stringify({backup:${JSON.stringify(changedHitter.backup)},version:${JSON.stringify(hitReset.version)}})}).then(r=>r.json())`);assert.ok(fullRestore.backup);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,'data/player-db.json'))).players,all.players);
  for(const width of [390,768,1280]){await page.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:true});assert.equal(await page.eval('document.querySelector("#player-db-editor").scrollWidth<=document.querySelector("#player-db-editor").clientWidth'),true);assert.equal(await page.eval('document.querySelector("#pdb-detail").scrollWidth<=document.querySelector("#pdb-detail").clientWidth'),true)}
  const beforeBulk=await fetch(url+'/api/player-db').then(r=>r.json());
  await page.eval("document.querySelector('#pdb-notice').textContent='';document.querySelector('#pdb-reload').click()");await page.wait('document.querySelector("#pdb-notice").textContent.includes("최신 DB")','editor reloaded');
  await page.eval("window.confirm=()=>true");
  await page.click('#pdb-clear-all');
  await page.wait('document.querySelector("#pdb-notice").textContent.includes("특성 해제 완료")','bulk cleared');
  const cleared=await fetch(url+'/api/player-db').then(r=>r.json());
  assert.ok(cleared.players.every(p=>p.dbTraitsExact&&!p.dbTraits.length));
  const backups=await page.eval("fetch('/api/backups').then(r=>r.json())");
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,'.player-db','backups',backups.backups[0]))).players,beforeBulk.players);
  assert.equal(await page.eval("G={over:true,draft:true};const result=saveCareer();G=null;result"),false);
  assert.equal(await page.eval('loadCareer().games'),0);
  assert.deepEqual(page.errors,[]);page.socket.close();
  console.log('PASS: UI save, live stats/ID/record preservation, old snapshot resume, refresh, process restart, original value restoration, auth/CSRF, stale writes, pitch/trait controls, cancel, 390/768/1280px layout.');
 }finally{await stop();chrome?.close();fs.rmSync(root,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e);process.exitCode=1});
