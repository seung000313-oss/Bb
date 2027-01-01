/* Manager detailed ratings: legacy OVR and potential remain unchanged. */
var ManagerStat = (function(){
  const B=['acceleration','fieldReaction','catching','throwPower','fieldRange'], P=['fieldReaction','tempo','pickoff','mental'];
  const keys=p=>p.isP?P:B, legal=(p,k)=>keys(p).includes(k);
  const clamp=n=>Math.max(20,Math.min(99,Math.round(n)));
  if(typeof module==='object'&&module.exports&&!(typeof window!=='undefined'?window:globalThis).SignatureStatProfile){
    require('../../assets/stat-profile.js');require('../../assets/stat-profile-registry.js');
  }
  const shared=()=>typeof window!=='undefined'?window.SignatureStatProfile:globalThis.SignatureStatProfile;
  function raw(p,k){return p&&p.statProfile&&p.statProfile.v===1&&Number.isFinite(p.statProfile.stats?.[k])?clamp(p.statProfile.stats[k]):null;}
  function value(p,k){const v=raw(p,k);return v!==null?v:shared()?.value(p,k)??70;}
  function ensure(p,original){if(!p)return;const current=p.statProfile, src=original&&original.statProfile;
    const revision=original?.rankCardKey?3:2;
    const rebase=!!src&&src.v===1&&current?.modelRevision!==revision;
    if(keys(p).every(k=>raw(p,k)!==null)&&!rebase)return;
    const stats={}, source={}, init=shared()?.initial(p)||{stats:{},source:{}};
    keys(p).forEach(k=>{const keep=raw(p,k), initialSources=['neutral','position-prior','existing-rating','kbo-season-proxy','catalog'],refresh=rebase&&initialSources.includes(current?.source?.[k])&&Number.isFinite(src.stats?.[k]),own=refresh?null:keep, old=own===null&&src&&src.v===1&&Number.isFinite(src.stats?.[k])?clamp(src.stats[k]):null;let estimate=init.stats[k]??value(p,k);const generated=!original&&(/^(n|draft|foreign|gen|f_)/i.test(p.id||'')||p.foreignGenerated||p.generatedReserve);if(generated && own===null && old===null&&!shared()){let h=2166136261;for(const ch of (p.id||p.name||'')+'|'+k){h=Math.imul(h^ch.charCodeAt(0),16777619)}estimate+=((h>>>0)%13)-6;}stats[k]=own??old??clamp(estimate);source[k]=own!==null?String(current.source?.[k]||'saved').slice(0,40):old!==null?String(src.source?.[k]||'catalog').slice(0,40):generated?'generated':(init.source[k]||'neutral');});
    p.statProfile={v:1,stats,source,modelRevision:src?revision:(current?.modelRevision===3?3:2)};if(src?.seasonRef)p.statProfile.seasonRef=src.seasonRef.slice(0,3);
  }
  function save(x,p){if(!x||x.v!==1||!x.stats||typeof x.stats!=='object')return;const stats={},source={};keys(p).forEach(k=>{if(Number.isFinite(x.stats[k])){stats[k]=clamp(x.stats[k]);source[k]=String(x.source?.[k]||'saved').slice(0,40);}});p.statProfile={v:1,stats,source};if(x.modelRevision===2||x.modelRevision===3)p.statProfile.modelRevision=x.modelRevision;if(Array.isArray(x.seasonRef)&&x.seasonRef.length===3&&typeof x.seasonRef[0]==='string'&&Number.isInteger(x.seasonRef[1])&&typeof x.seasonRef[2]==='string')p.statProfile.seasonRef=x.seasonRef.slice(0,3);}
  function set(p,k,v){ensure(p);p.statProfile.stats[k]=clamp(v);p.statProfile.source[k]='trained';}
  function grow(p,d){ensure(p);keys(p).forEach(k=>{const physical=['acceleration','fieldRange','throwPower'].includes(k), adjustment=d<0&&physical?1.0:d<0?0.45:0.55;if(Math.abs(d*adjustment)>=.5)set(p,k,value(p,k)+d*adjustment);});}
  return {keys,legal,value,ensure,set,save,grow};
})();
/* 감독모드 core — 선수 능력·가치·연봉·성장·신인 생성. DOM·실명 참조 없음, 숫자는 모두 tuning에서 읽는다. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.ManagerCore = root.ManagerCore || {}; root.ManagerCore.players = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const POS = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'];
  const FIELD = POS.slice(0, 8);
  function interp(pts, x) {
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [a, b] = pts[i - 1], [c, d] = pts[i]; return b + (d - b) * (x - a) / (c - a); }
    return pts[pts.length - 1][1];
  }
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h ^ h >>> 15) >>> 0) / 4294967296; };

  // Repertoire progression is independent of legacy OVR and overall stat growth.
  // A saved custom repertoire is authoritative; only an exact original-card link
  // enables a catalog lookup. Pitch identity and source are preserved on transfer.
  if(typeof module==='object'&&module.exports&&!globalThis.N9PitchGrade){
    require('../../assets/pitch-grade.js');
    try{require('../../assets/pitch-grade-registry.js');}catch(e){if(e.code!=='MODULE_NOT_FOUND')throw e;}
  }
  const PG=()=>globalThis.N9PitchGrade||(typeof window!=='undefined'?window.N9PitchGrade:null);
  const pitchYears=p=>p.foreignCategory?Math.max(service(p),Math.max(0,p.age-22),p.foreignYears||0):service(p);
  const LEARN=['ff','ft','si','fc','sl','sw','cu','kc','ch','fs','fk','cc','sv','kn'];
  const VDELTA={ff:0,ft:-3,si:-4,fc:-6,sl:-12,sw:-18,cu:-22,kc:-20,ch:-14,fs:-10,fk:-12,cc:-15,sv:-17,kn:-35};
  const SIGNATURE_BASE={mt:'ft',ms:'sw',yp:'ch',cs:'si',cl:'sl',fz:'sl',up:'ff'};
  const gradeName=(x)=>PG().label(x);
  function safePitchRows(list){
    const G=PG();
    if(!G||!Array.isArray(list))return [];
    const own=G.safeSaved(list.slice(0,12)).map(x=>({n:x.n,v:Number.isFinite(x.v)&&x.v>=60&&x.v<=180?Math.round(x.v*100)/100:null,u:Number.isFinite(x.u)?clamp(x.u,0,100):0,g:G.grade(x.g),source:String(x.source||'game-estimate').replace(/[<>\u0000-\u001f]/g,'').slice(0,50)||'game-estimate',...(x.off===true?{off:true}:{})}));
    return G.normalize(own);
  }
  function syncPitch(p){
    if(!p.isP||!Array.isArray(p.pitchRepertoire))return;
    const G=PG(),a=p.pitchRepertoire;
    // Only injury-designated pitch can be unavailable, and never the last one.
    const off=a.length>1&&p.pitchInjury?.d>0&&a.some(x=>x.n===p.pitchInjury.n)?p.pitchInjury.n:null;
    if(!off)delete p.pitchInjury;
    for(const x of a){if(x.n===off)x.off=true;else delete x.off;}
    // Legacy adapters still see usable IDs, but pitchRepertoire retains injury row.
    p.ars=a.filter(x=>!x.off).map(x=>G.id(x.n)).filter(Boolean);
  }
  function ensurePitch(p,original){
    if(!p||!p.isP)return [];
    const G=PG();
    if(!G)throw Error('pitch grade module unavailable');
    if(!Number.isFinite(p.pitchBaseVelo))p.pitchBaseVelo=Number.isFinite(original?.velo)?original.velo:p.velo;
    if(Array.isArray(p.pitchRepertoire)&&p.pitchRepertoire.length)return p.pitchRepertoire;
    // Original card must be matched by world.use. Local/generated players have
    // no historical pitch source and use estimated game-only shares.
    const old=(p.ars||[]).map(G.id).filter(Boolean), catalogAllowed=!!original;
    let list=G.repertoire(catalogAllowed?p:{...p,rankCardKey:null,dbId:null},{list:old,custom:!catalogAllowed,fallback:['ff','sl']});
    // Preserve a special historical ID when the registry lists its base pitch.
    for(const id of old.filter(x=>SIGNATURE_BASE[x])){
      if(list.some(x=>x.id===id))continue;
      const at=list.findIndex(x=>x.id===SIGNATURE_BASE[id]),n=G.label(id);
      if(at>=0)list[at]={...list[at],id,n,g:'S'};
      else if(list.length<6)list.push({id,n,v:null,u:5,g:'S',source:'game-card'});
    }
    p.pitchRepertoire=safePitchRows(list);
    if(!p.pitchRepertoire.length)p.pitchRepertoire=safePitchRows(G.repertoire(p,{custom:true,fallback:['ff','sl']}));
    syncPitch(p);return p.pitchRepertoire;
  }
  const pitchRows=p=>Array.isArray(p?.pitchRepertoire)&&p.pitchRepertoire.length?p.pitchRepertoire:ensurePitch(p);
  function activePitches(p){
    const G=PG(),a=pitchRows(p).filter(x=>!x.off);
    return G.normalize(a.length?a:pitchRows(p).slice(0,1)).map(x=>({...x,v:Number.isFinite(x.v)?clamp(Math.round((x.v+p.velo-(p.pitchBaseVelo??p.velo))*100)/100,60,180):null}));
  }
  // Good young starters may eventually reach a six-pitch repertoire. Existing
  // documented six-pitch veterans never lose their original arsenal from age.
  function pitchCapacity(T,p){
    const C=T.pitchDevelopment,years=pitchYears(p),existing=pitchRows(p).length;
    const n=p.role==='SP'?(p.pot>=C.potential6&&years>=C.years6?6:p.pot>=C.potential5&&years>=C.years5?5:p.pot>=C.potential4?4:3):p.pot>=C.relief4&&years>=C.reliefYears?4:3;
    return Math.min(6,Math.max(existing,n));
  }
  function pitchCandidates(T,p){
    if(!p?.isP||pitchRows(p).length>=pitchCapacity(T,p)||p.age>T.pitchDevelopment.maxLearnAge)return [];
    const G=PG(),existing=new Set(pitchRows(p).map(x=>G.id(x.n)));
    return LEARN.filter(id=>!existing.has(id)&&(!['kn'].includes(id)||p.pot>=85));
  }
  function pitchCanUpgrade(T,p,id){
    if(!p?.isP)return false;const G=PG(),r=pitchRows(p).find(x=>G.id(x.n)===id);
    if(!r||r.off||r.g==='S'||G.effective(p,r.n,{rows:pitchRows(p)}).locked)return false;
    return r.g==='C'||r.g==='B'&&p.pot>=T.pitchDevelopment.potentialA||r.g==='A'&&p.pot>=T.pitchDevelopment.potentialS;
  }
  function addPitch(T,p,id){
    if(!pitchCandidates(T,p).includes(id))return false;
    const G=PG(),rows=pitchRows(p),u=clamp(5+Math.round(hash(p.id+'|learn|'+id)*5),5,10);
    p.pitchRepertoire=safePitchRows([...rows.map(x=>({...x,u:x.u*(100-u)/100})),{n:G.label(id),v:clamp(Math.round((p.pitchBaseVelo??p.velo)+(VDELTA[id]||0)),65,170),g:'C',u,source:'game-trained'}]);
    syncPitch(p);return true;
  }
  function upgradePitch(T,p,id){
    if(!pitchCanUpgrade(T,p,id))return false;
    const G=PG(),row=pitchRows(p).find(x=>G.id(x.n)===id);
    row.g=G.up(row.g);row.source='game-trained';return true;
  }
  function yearlyPitch(T,p,played,tag){
    const C=T.pitchDevelopment;if(!p?.isP||!p.club||p.age>C.maxLearnAge||p.pot<C.potential5||played<C.minPlayed||p.inj||p.pitchInjury)return null;
    const names=pitchCandidates(T,p);if(!names.length||pitchYears(p)<C.years4||hash(tag+'|'+p.id+'|pitch-grow')>=clamp(C.yearChance+(p.pot-C.potential5)*C.yearPerPot+played*C.yearPlay,0,C.yearMax))return null;
    const id=names[Math.floor(hash(tag+'|'+p.id+'|pitch-type')*names.length)];
    return addPitch(T,p,id)?gradeName(id):null;
  }
  function pitchRestriction(T,p,inj){
    const C=T.pitchDevelopment;if(!p?.isP||p.pitchInjury||!inj||inj.d<C.injMin||!/(어깨|팔꿈치|전완근|손가락)/.test(inj.n)||hash(p.id+'|'+p.age+'|'+inj.n+'|'+inj.d+'|'+p.fat)>=C.injChance)return null;
    const a=pitchRows(p);if(a.length<2)return null;
    const candidates=a.filter(x=>!x.off&&x.n!=='포심');if(!candidates.length)return null;
    const x=candidates[Math.floor(hash(p.id+'|'+p.age+'|'+inj.d+'|pitch-injury')*candidates.length)];
    const days=clamp(inj.d+C.injExtra+Math.floor(hash(p.id+'|inj-extra|'+inj.d)*C.injSpread),inj.d+1,C.injMax);
    p.pitchInjury={n:x.n,d:days,m:days};syncPitch(p);return p.pitchInjury;
  }
  function recoverPitch(p,n){
    if(!p.isP||!p.pitchInjury)return null;
    p.pitchInjury.d-=n;if(p.pitchInjury.d>0)return null;
    const name=p.pitchInjury.n;delete p.pitchInjury;syncPitch(p);return name;
  }

  function ovr(T, p) {
    const O = T.ovr;
    if (!p.isP) return O.B[0] * p.contact + O.B[1] * p.power + O.B[2] * p.speed;
    const v = clamp((p.velo - O.veloLo) / (O.veloHi - O.veloLo), 0, 1) * 79 + 20;
    return interp(O.pCurve, O.P[0] * p.control + O.P[1] * p.stuff + O.P[2] * v);
  }
  // 수비 자리와 맞지 않는 정도(0 = 제자리, 4 = 처음 서는 자리)
  // 실제 기록 기반 다중 포지션. 출전 경험은 없던 자리의 수비 페널티를 줄인다.
  // 50이닝은 숙련 기준(게임 내 설정), 포지션 사용 자격 제한은 아니다.
  const familiar = (p, pos) => p.pos === pos || (!p.isP && FIELD.includes(pos) && ((Array.isArray(p.positions) && p.positions.includes(pos)) || (Array.isArray(p.trainedPositions) && p.trainedPositions.includes(pos))));
  function misfit(T, p, pos) {
    if (pos === 'DH' || p.pos === pos) return 0;
    // Completed position training grants full familiarity; historical experience alone may retain a penalty.
    if (!p.isP && FIELD.includes(pos) && Array.isArray(p.trainedPositions) && p.trainedPositions.includes(pos)) return 0;
    const f = T.fit[p.pos], defaultPenalty = f && f[pos] !== undefined ? f[pos] : pos === 'C' ? T.fit.otherC : T.fit.other;
    if (!familiar(p, pos)) return defaultPenalty;
    const outs = p.fieldGames && p.fieldGames[pos] && p.fieldGames[pos].outs;
    const games = p.fieldGames && p.fieldGames[pos] && p.fieldGames[pos].games;
    const experience = Number.isFinite(outs) ? outs >= 150 ? 0.15 : outs >= 30 ? 0.6 : 1.35 : Number.isFinite(games) ? games >= 20 ? 0.4 : games >= 5 ? 0.85 : 1.35 : (p.trainedPositions || []).includes(pos) ? 0.7 : 0.85;
    return Math.min(defaultPenalty, experience);
  }
  const isStar = (T, p) => ovr(T, p) >= 70;

  // 시장에서 한 해에 받을 금액. 자유계약 전(보류권) 선수는 control 배율.
  function market(T, p, year) {
    const o = ovr(T, p), up = Math.max(0, p.pot - o) * (p.age <= 25 ? 0.12 : 0);
    const age = p.age <= 32 ? 1 : clamp(1 - (p.age - 32) * 0.07, 0.4, 1);
    return round(T, interp(T.money.curve, o + up) * age);
  }
  function round(T, v) { return Math.max(T.money.min, Math.round(v / 100) * 100); }
  const service = (p) => Number.isFinite(p.service) ? p.service : Math.max(0, p.age - (p.isP ? 20 : 21));
  const freeAgent = (T, p) => !p.foreignCategory && (p.faCount ? service(p) - (p.lastFAService || 0) >= 4 : service(p) >= (p.college ? 7 : T.money.controlYears));
  function yearly(T, p) {   // 보류권 선수의 재계약 금액: 시장가의 절반에서 연차가 쌓일수록 시장가로
    const k = freeAgent(T, p) ? 1 : clamp(T.money.control + service(p) / T.money.controlYears * 0.35, 0.4, 0.9);
    return round(T, market(T, p) * k);
  }
  const maxYears = (T, p) => T.money.years.find((r) => p.age <= r[0])[1];

  // 트레이드 가치: 종합 능력, 나이와 잠재력, 계약의 이득
  function value(T, p) {
    const V = T.value, o = ovr(T, p), w = interp(V.potWeight, p.age), eff = o * (1 - w) + Math.max(o, p.pot) * w;
    let v = Math.pow(Math.max(0, eff - V.base), V.pow) * V.scale * interp(V.age, p.age);
    v += clamp((market(T, p) - p.sal) * Math.max(1, Math.min(3, p.yr)) * V.surplus, -v * 0.6 - 3, v * 0.6 + 2);
    if (p.inj && p.inj.d > 30) v *= V.injured;
    return Math.max(0.2, v);
  }
  // 여러 명을 묶으면 뒤쪽 선수의 가치는 덜 쳐 준다(보통 선수 셋으로 스타 한 명을 데려올 수 없게)
  function bundle(T, vals) { return vals.slice().sort((a, b) => b - a).reduce((s, v, i) => s + v * (T.value.bundle[i] || 0), 0); }

  function shift(T, p, d) {   // 종합 능력이 d만큼 움직이도록 세부 능력치를 옮긴다
    if (p.isP) {
      const o = ovr(T, p), q = Object.assign({}, p, { control: p.control + 2, stuff: p.stuff + 2 }), per = Math.max(0.35, (ovr(T, q) - o) / 2), k = d / per;
      p.control = clamp(Math.round(p.control + k), 20, 99); p.stuff = clamp(Math.round(p.stuff + k), 20, 99);
      p.velo = clamp(Math.round((p.velo + d * 0.12) * 10) / 10, 120, 163);
    } else {
      p.contact = clamp(Math.round(p.contact + d * 1.05), 20, 99); p.power = clamp(Math.round(p.power + d * 1.05), 20, 99);
      p.speed = clamp(Math.round(p.speed + (d < 0 ? d * 1.1 : d * 0.3)), 20, 99);
    }
  }
  // 시즌 끝 성장·노쇠. played는 0(출전 없음)~1(주전)
  function grow(T, rng, p, played) {
    const G = T.growth, o = ovr(T, p), gap = Math.max(0, p.pot - o);
    const up = gap * interp(G.rate, p.age) * (1 - G.play + 2 * G.play * played), d = up - interp(G.drop, p.age) + rng.normal(0, G.sd);
    shift(T, p, d); ManagerStat.grow(p,d); p.age++;
    if (p.age >= 27) p.pot = Math.max(Math.round(ovr(T, p)), Math.round(p.pot - 1.5));
    return ovr(T, p) - o;
  }
  function retires(T, rng, p) {
    const pr = interp(T.growth.retire, p.age) * (ovr(T, p) >= 66 ? 0.35 : 1);
    return p.age >= 34 && (rng.chance(pr) || ovr(T, p) < T.growth.retireOvr) || p.age >= 44;
  }
  function rookie(T, rng, id, used) {
    const D = T.draft, N = T.names, isP = rng.chance(0.52), college = rng.chance(D.college);
    let name = '';
    for (let i = 0; i < 40 && (!name || used.has(name)); i++) name = rng.pick(N.last) + rng.pick(N.a) + rng.pick(N.b);
    used.add(name);
    const p = { id, name, club: '', isP, hand: rng.chance(isP ? 0.28 : 0.42) ? 'L' : 'R', age: college ? 23 : 19, college, service: 0, sal: T.money.min, yr: 3, lv: 2, fat: 0 };
    const target = clamp(rng.normal(D.ovr[0], D.ovr[1]) + (college ? 4 : 0), 32, 62);
    if (isP) {
      Object.assign(p, { role: rng.chance(0.6) ? 'SP' : 'RP', pos: 'P', control: 55, stuff: 55, velo: clamp(Math.round(rng.normal(144, 4)), 134, 157), stamina: 50 });
      p.stamina = p.role === 'SP' ? 80 : 45;
      p.ars = ['ff', 'sl'].concat(rng.chance(0.6) ? [rng.pick(['ch', 'cu', 'fk', 'fc'])] : []);
      const w = Math.round(rng.normal(0, 6)); p.control += w; p.stuff -= w;
    } else {
      p.pos = rng.pick(['C', '1B', '2B', '3B', 'SS', 'SS', 'LF', 'CF', 'CF', 'RF', '2B']);
      const w = Math.round(rng.normal(0, 7));
      Object.assign(p, { contact: 45 + w, power: 45 - w, speed: clamp(Math.round(rng.normal({ C: 38, '1B': 40, SS: 62, CF: 68, '2B': 58 }[p.pos] || 52, 9)), 25, 92) });
    }
    for (let i = 0; i < 4; i++) shift(T, p, target - ovr(T, p));
    p.pot = Math.round(clamp(rng.normal(D.pot[0], D.pot[1]), ovr(T, p) + 2, D.potMax));
    ManagerStat.ensure(p);return p;
  }
  // Official 2027 picks: factual identity, club, school and pick; all unobserved game ratings are modeled.
  function officialRookie(T,rng,row) {
    const star=row.star||{},isVet=row.returningPro===true, college=/대(?:학교)?$/.test(row.school||'')&&!isVet;
    const pos=star.position||(row.position==='P'?(rng.chance(.50)?'SP':'RP'):row.position==='IF'?rng.pick(['1B','2B','3B','SS']):row.position==='OF'?rng.pick(['LF','CF','RF']):row.position);
    const isP=pos==='SP'||pos==='RP',bias=clamp(9-row.round,-4,8),base=46+bias+rng.int(-5,6);
    const p={id:'draft27_'+row.pick,name:row.name,club:row.club,isP,hand:star.hand|| (rng.chance(isP?.28:.42)?'L':'R'),
      age:Number.isInteger(row.age)?row.age:college?22:19,college,service:0,sal:T.money.min,yr:3,lv:2,fat:0,openingFixed:1,
      draftYear:2027,draftRound:row.round,draftPick:row.pick,draftClub:row.club,draftSchool:row.school||'',returningPro:isVet};
    if(isP)Object.assign(p,{pos:'P',role:pos,control:clamp(base+rng.int(-5,6),34,80),stuff:clamp(base+rng.int(-5,6),34,80),velo:rng.int(136,151)+(bias>4?1:0),stamina:pos==='SP'?rng.int(66,82):rng.int(42,60),ars:['ff','sl','ch']});
    else Object.assign(p,{pos,positions:[pos],contact:clamp(base+rng.int(-5,6),34,80),power:clamp(base+rng.int(-8,9),31,82),speed:clamp(54+(['SS','CF','2B'].includes(pos)?9:0)+rng.int(-12,15),32,90)});
    if(isVet){p.yr=1;if(isP){p.control=Math.max(62,p.control+12);p.stuff=Math.max(62,p.stuff+12);}else{p.contact=Math.max(63,p.contact+12);p.power=Math.max(67,p.power+15);}}
    for(const [k,v] of Object.entries(star.ratings||row.ratings||{}))if(Object.hasOwn(p,k)&&Number.isFinite(v)&&['contact','power','speed','control','stuff','stamina','velo'].includes(k))p[k]=clamp(Math.round(v),20,k==='velo'?160:99);
    p.pot=isVet?Math.round(ovr(T,p)):Math.max(Math.ceil(ovr(T,p)),star.potential||clamp(base+rng.int(11,27)+(bias>4?rng.int(0,6):0),55,96));
    ManagerStat.ensure(p);return p;
  }
  // Fictional overseas candidates: choose the registered surname explicitly, never infer it by whitespace.
  // Japanese surnames precede the given name; Western names follow it. IDs identify players independently.
  const OVERSEAS_NAMES = {
    US: [['잭','조던','브랜던','크리스','루크','타일러','코디','라이언','닉','제이크'],['밀러','콜린스','브룩스','리드','워커','하워드','그린','윌슨','파커','스콧','헤이스','모건','베넷','로웰','카터']],
    DO: [['카를로스','루이스','호세','미겔','안드레스','하비에르','마누엘','라파엘'],['델가도','산토스','모랄레스','카브레라','로사리오','멘도사','페냐','로하스','메디나','소토','바르가스','아리아스']],
    JP: [['하야토','료','코지','타쿠미','유우키','렌','마사토','케이타'],['나카무라','이시카와','마츠다','하라다','스즈키','야마모토','후지모토','타카하시','이노우에','모리타','카토','사사키']],
    TW: [['젠하오','웨이팅','이항','쥔하오','즈웨이','이룽'],['린','천','리','왕','황','장','우','쉬','뤄']],
    AU: [['잭','리암','샘','조시','윌','애런','벤','네이선'],['클라크','스미스','오코너','리처즈','테일러','킹','캠벨','힐','머피','켈리']]
  };
  function foreignCandidate(T,rng,id,category,isP,year) {
    const nation = rng.pick(category === 'asia' ? ['JP','JP','JP','TW','AU'] : ['US','US','US','DO']);
    const [first,last] = OVERSEAS_NAMES[nation], given=rng.pick(first), surname=rng.pick(last);
    const p=rookie(T,rng,id,new Set());
    if (p.isP !== isP) {
      p.isP=isP;
      if(isP){['contact','power','speed'].forEach(k=>delete p[k]);Object.assign(p,{pos:'P',role:'SP',control:75,stuff:79,velo:150,stamina:82,ars:['ff','sl','ch','cu']});}
      else{['control','stuff','velo','stamina','ars','role'].forEach(k=>delete p[k]);Object.assign(p,{pos:rng.pick(['1B','LF','CF','RF','3B']),contact:69,power:72,speed:58});}
    }
    if(isP){p.role=category==='asia'&&rng.chance(.45)?'RP':'SP';p.stamina=p.role==='SP'?80:45;p.ars=['ff','sl',rng.pick(['ch','cu','fs','fk','fc'])];p.velo=clamp(Math.round(rng.normal(category==='asia'?146:150,3)),138,159);p.control=72;p.stuff=76;}else{p.pos=rng.pick(['1B','LF','CF','RF','3B','2B']);p.contact=68;p.power=category==='asia'?65:73;p.speed=clamp(rng.int(43,78),30,90);}
    const target=clamp(rng.normal(category==='asia'?64:73,5),52,87);
    for(let j=0;j<4;j++)shift(T,p,target-ovr(T,p));
    Object.assign(p,{name:surname,fullName:['JP','TW'].includes(nation)?surname+' '+given:given+' '+surname,foreignCategory:category,foreignNation:nation,foreignStatus:'candidate',foreignStartYear:year,foreignYears:0,foreignGenerated:true,age:rng.int(24,34),service:0,college:false,club:'',pot:Math.min(95,Math.round(ovr(T,p)+rng.int(0,6))),yr:0});
    if(category==='asia')p.asiaLeague=nation==='AU'?'ABL':nation==='TW'?'CPBL':'NPB';
    p.foreignUSD=Math.round(clamp((ovr(T,p)-(category==='asia'?45:50))* (category==='asia'?8500:28500),category==='asia'?80000:350000,category==='asia'?200000:1000000)/10000)*10000;
    p.sal=Math.round(p.foreignUSD*.14/100)*100; // game fixed conversion: KRW 1,400/USD; no live FX claim.
    delete p.statProfile;ManagerStat.ensure(p);return p;
  }
  return { POS, FIELD, clamp, interp, hash, ovr, misfit, familiar, isStar, market, yearly, freeAgent, service, maxYears, value, bundle, round, grow, retires, rookie, officialRookie, foreignCandidate, shift, statProfile:ManagerStat, pitchGrade:PG, pitchRows, activePitches, ensurePitch, safePitchRows, syncPitch, pitchCapacity, pitchCandidates, pitchCanUpgrade, addPitch, upgradePitch, yearlyPitch, pitchRestriction, recoverPitch, learnPitches:LEARN };
});
