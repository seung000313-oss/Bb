'use strict';
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const path=require('node:path');
const {browser,until}=require('./browser-harness.cjs');
const data=require('../data/player-db.json'),schema=require('../data/player-db-schema.json');
const {validatePatch}=require('./player-db-store.cjs');
async function main(){
  const owners=schema.traits.filter(t=>t.restriction?.owner);
  assert.equal(owners.length,7);
  for(const t of owners){
    const holders=data.players.filter(p=>p.dbTraits.includes(t.name));
    assert.ok(holders.length);
    assert.ok(holders.every(p=>p.name.replace(/^'\d\d /,'')===t.restriction.owner));
    const other=data.players.find(p=>p.isP===(t.role==='P')&&!p.dbTraits.length&&!holders.includes(p));
    assert.throws(()=>validatePatch(other,{dbTraits:[t.name]},schema),/전용/);
  }
  const server=spawn(process.execPath,[path.join(__dirname,'player-db-server.cjs')],{env:{...process.env,PORT:'0',HOST:'127.0.0.1'}});
  let output='',chrome;
  server.stdout.on('data',d=>output+=d);
  try{
    const port=await until(()=>output.match(/listening on port (\d+)/)?.[1],'server');
    chrome=await browser();const page=await chrome.newPage();await page.open('http://127.0.0.1:'+port,1280,900);
    const results=await page.eval(`(()=>{
      setClub(0,'2025 한화');setClub(1,'2025 두산');startGame();closeOverlay();G.halt=true;
      const p=fieldTeam().pitcher;
      function equip(owner,skill){
        const row=DB.find(r=>r.isP&&r.name.endsWith(' '+owner)&&r.dbTraits?.includes(skill));
        Object.assign(p,{name:row.name,...PlayerDB.identity(row),dbTraits:[skill],dbTraitsExact:true,arsenal:[{n:'포심',v:130},{n:'슬라이더',v:125},{n:'커브',v:100}],velo:130});
      }
      function throwOne(name){st.mode='idle';startPitch({name});return st.pitch}
      const results={};equip('류현진','괴물');G.strikes=2;
      results.monster=doctorK(p,'커브')&&doctorK(p,'커터');
      equip('안우진','안장군');G.strikes=0;results.general=doctorK(p,'포심')&&doctorK(p,'슬라이더')&&!doctorK(p,'포크');
      equip('김광현','인천에이스');let matches=true;const names=new Set();
      for(let i=0;i<24;i++){const preview=pitchPreview(p,'슬라이더',{x:0,y:.7});names.add(preview.name);matches&&=throwOne('슬라이더').name===preview.name}
      results.preview=matches&&names.size===3;
      equip('곽빈','히밥');G.inning=5;G.balls=3;G.strikes=2;
      const high=throwOne('포심');results.hibab=high.velo>=155&&high.carry&&TRAIT_ENGINE['히밥'].s(p)===9.7;
      equip('유희관','아리랑');let slow=0;for(let i=0;i<100;i++){const q=throwOne('커브');if(q.eephus&&q.velo>=70&&q.velo<=80)slow++}results.eephus=slow>12&&slow<70;
      equip('양현종','안경에이스');G.bases[1]={};results.glasses=TRAIT_ENGINE['안경에이스'].act(p)&&TRAIT_ENGINE['안경에이스'].s(p)===10;G.bases[1]=null;
      G.inning=7;const boy=TRAIT_ENGINE['소년장사'];results.batter=boy.p({})===6&&boy.c({entryInning:5})===-2;G.inning=8;results.batter&&=boy.p({})===14&&boy.c({})===0;
      results.cap=TCAP.P===7&&TCAP.B===4;
      return results;
    })()`);
    for(const [name,ok] of Object.entries(results))assert.ok(ok,name);
    console.log(results);
  }finally{chrome?.close();server.kill()}
}
main().catch(err=>{console.error(err);process.exitCode=1});
