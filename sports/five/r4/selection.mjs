// The roster's original player id also keys existing career saves.
export const neutral = Object.freeze({
  ovr:70, three:70, finish:70, mid:70, ft:76, handle:70, speed:70, pass:70,
  rebound:70, strength:70, steal:70, defense:70, block:70, motor:70,
  use:70, inches:78, arc:.362, confidence:0
});
export const roles = mode => mode==='street' ? ['G','F','C'] : ['PG','SG','SF','PF','C'];
const suit = {
  PG: r => .35*r.pass+.25*r.handle+.16*r.speed+.16*r.three+.08*r.defense,
  SG: r => .38*r.three+.24*r.mid+.16*r.handle+.1*r.speed+.12*r.defense,
  SF: r => .24*r.finish+.24*r.three+.14*r.mid+.22*r.defense+.16*r.rebound,
  PF: r => .28*r.finish+.19*r.three+.2*r.rebound+.19*r.defense+.14*r.block,
  C: r => .26*r.finish+.25*r.rebound+.29*r.block+.12*r.strength+.08*r.pass,
  G: r => .24*r.pass+.25*r.handle+.18*r.speed+.25*r.three+.08*r.defense,
  F: r => .2*r.finish+.26*r.three+.22*r.defense+.16*r.speed+.16*r.rebound
};
export function lineup(t, mode='nba', override=[]) {
  const used=new Set(override.filter(Boolean).map(p=>p.id));
  return roles(mode).map((pos,i)=>{
    if(override[i])return override[i];
    const fit=p=>{
      const r=p.rating||neutral;
      const matches=(p.position||'').includes(pos.at(-1));
      const minutes=p.record?.min/p.record?.gp||0;
      return r.ovr*.55+suit[pos](r)*.45+(matches?p.position[0]===pos.at(-1)?13:6:0)+Math.min(34,minutes)*.125;
    };
    const pool=t.players.filter(p=>!used.has(p.id));
    const p=pool.sort((a,b)=>fit(b)-fit(a)||a.id-b.id)[0];
    if(!p)throw Error('유효한 선수가 부족합니다.');
    used.add(p.id);
    return p;
  });
}
export const lastName = p=>p.name.trim().split(' ').filter(s=>!['Jr.','III','II','IV','Sr.'].includes(s)).at(-1)||p.name;
export function label(r) {
  if(!r)return '생성 선수';
  return [r.league,(r.year-1)+'–'+String(r.year).slice(-2),r.school].filter(Boolean).join(' ');
}
export function specialty(r){
  const candidates={three:'외곽 슈터',finish:'림 피니셔',mid:'풀업 슈터',handle:'돌파형 가드',pass:'플레이메이커',block:'림 프로텍터',defense:'스위치 수비',steal:'볼 호크',rebound:'리바운더'};
  return candidates[Object.keys(candidates).sort((a,b)=>r[b]-r[a])[0]];
}
