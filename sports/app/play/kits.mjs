// 두 팀이 입을 색과 선수마다의 몸 색. 색이 비슷하면 상대는 흰색이나 어두운 색을 입는다.
import { BAND, HAIR, SKIN } from '../face.mjs';
import { kitOf } from '../court/people.mjs';
import { farHex } from '../ui.mjs';
import { appearanceOf } from './appearance.mjs';
/** teamOf(p)는 0(우리) 또는 1(상대) */
export function dress(us, them, teamOf, extra = () => ({})) {
  const a = us.kit[0]; let b = them.kit[0], bt = them.kit[1]; if (farHex(a, b) < 130) { b = farHex(a, '#f4f5f7') > 130 ? '#f4f5f7' : '#20262e'; bt = them.kit[0]; }
  const skin = () => '#b58b72', memo = new Map(), at = us.kit[1];
  const make = (p) => {
    const t=teamOf(p),sport=p.slot!=null?'eleven':'five',v=appearanceOf(p,sport),k=kitOf(t?b:a,t?bt:at,p.look?SKIN[p.look.skin]:v?.skin||skin(),p.look,BAND,HAIR);
    // Unknown appearance is generic neutral, not inferred from a surname or nationality.
    if(v){k.hair=v.hair||k.hair;k.style=v.style;k.beard=v.beard;k.band=v.headband==='light'?'#f3f4ee':v.headband==='dark'?'#171b22':null;k.width=v.width;k.beardInk=v.beardInk||v.hair||k.hair;}
    else {k.style=p.look?['shaved','buzz','crop','afro','braid','sweep','tie'][p.look.hair]:'unknown';k.beard=p.look?['none','mustache','goatee','short'][p.look.beard]:'unknown';}
    if(sport==='eleven'&&p.slot===0)k.glove='#f2f1e3';
    const n=Number(p.no)||0;k.shoe=sport==='five'?['#f7f5ef','#171e27','#eee4c9','#e8eefa'][n%4]:['#eff1ed','#141d26','#f2a440','#e7e5b3'][n%4];
    return {...k,...extra(p,k)};
  };
  const of = (p) => { if (!memo.has(p)) memo.set(p, make(p)); return memo.get(p); }; of.colors = [a, b]; return of;
}
