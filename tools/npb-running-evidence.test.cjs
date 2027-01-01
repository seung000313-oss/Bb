const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.join(__dirname,'..');
const db=JSON.parse(fs.readFileSync(path.join(root,'data/player-db.json'),'utf8'));
const ev=JSON.parse(fs.readFileSync(path.join(root,'data/runner-evidence.json'),'utf8'));
const env={};vm.createContext(env);
for(const f of ['assets/stat-profile.js','assets/stat-profile-registry.js'])vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),env);
const api=env.SignatureStatProfile;
const current=db.players.filter(p=>!p.isP&&p.overseas?.startsWith('npb-'));
const allstars=db.players.filter(p=>!p.isP&&p.team==='NPB All Star');
const era=db.players.filter(p=>!p.isP&&p.team.startsWith('NPB ')&&p.team!=='NPB All Star');
test('All NPB current club and All Star batter cards have verified evidence from official 2026 league tables',()=>{
 assert.equal(current.length,216);assert.equal(allstars.length,20);
 for(const p of [...current,...allstars]){
  const r=ev.byCard[p.dbId];
  assert.ok(r,p.dbId);assert.equal(r.season,2026);assert.equal(r.g,p.games);
  assert.ok(Number.isInteger(r.sb)&&r.sb>=0);assert.ok(Number.isInteger(r.cs)&&r.cs>=0);
  assert.ok(Number.isInteger(r.pa)&&r.pa>=0);
  assert.match(ev.sources[r.source],/^https:\/\/npb\.jp\/bis\/2026\/stats\/idb1_/);
  if(r.g>=8){const m=api.runningOf(p);assert.ok(m,p.dbId);assert.equal(api.runningOf({...p,special:true}),null);}
 }
});
test('Official NPB records affect gameplay floor and do not override edits or special cards',()=>{
 for(const p of [...current,...allstars,...era]){
  const r=ev.byCard[p.dbId];if(!r||r.g<8)continue;
  const m=api.runningOf(p);
  assert.ok(m,p.dbId);
  assert.equal(api.runningOf({...p,special:true}),null);
  if(Number.isFinite(p.speed))assert.equal(api.runningOf({...p,speed:p.speed+1}),null);
  const pace=144*r.sb/(r.g+25);
  const expected=r.sb>=7&&pace>=10?Math.round(66+32*(1-Math.exp(-pace/19))):0;
  assert.ok(m.floor>=expected,p.dbId);
 }
 const ichiro=era.find(p=>p.dbId==='npb-legends-pre2000:ichiro-suzuki');
 const akiyama=era.find(p=>p.dbId==='npb-legends-pre2000:koji-akiyama');
 const matsui=era.find(p=>p.dbId==='npb-legends-2000s:kazuo-matsui');
 for(const p of [ichiro,akiyama,matsui]) {assert.ok(ev.byCard[p.dbId]);assert.ok(api.runningOf(p).floor>=89);}
});
