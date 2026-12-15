import {observed} from './appearance-data.mjs';
export const hairNames={shaved:'매우 짧게 민 머리',buzz:'버즈컷',fade:'페이드',waves:'짧은 웨이브',crop:'짧은 크롭',sweep:'사이드 파트',curl:'짧은 컬',afro:'볼륨 컬',braid:'땋은 머리',loc:'로크',tie:'묶은 머리',long:'긴 머리'};
export const beardNames={none:'눈에 띄는 수염 없음',shadow:'옅은 수염',goatee:'턱수염',mustache:'콧수염',short:'짧은 수염',full:'풍성한 수염'};
export const hairColors={ink:'#272327',espresso:'#36272a',chestnut:'#54352b',amber:'#876148',gold:'#c29d6b',bleached:'#c1b49c',gray:'#8b8080',mixed:'#49322b'};
const tone=['#ae8874','#ebbe9e','#dca784','#bb815e','#a16b4f','#85543d','#704634','#51352f'];
const alternateWeight={
  1642377:[206,'Memphis 2026–27 game notes','https://www.nba.com/gamenotes/grizzlies.pdf'],
  1642449:[251,'Detroit 2025–26 game notes','https://www.nba.com/gamenotes/pistons.pdf#page=3']
};
const cache=new Map();
const cap=(x,a,b)=>Math.min(b,Math.max(a,x));
export function look(p){
 const id=p.id??null,known=typeof id==='number'&&id>0;
 if(known&&cache.has(id))return cache.get(id);
 const o=observed[id];
 const inches=typeof p.height==='string'&&/^\d+-\d+$/.test(p.height)?p.height.split('-').reduce((sum,n,i)=>sum+(i?1:12)*Number(n),0):null;
 const listed=Number(p.weight)>0?Number(p.weight):alternateWeight[id]?.[0]??null;
 const modelHeight=inches?cap(1+(inches-77)*.012,.82,1.19):1;
 // Uniform silhouette only, not the simulated player's weight, mass or ratings.
 const modelWidth=listed&&inches?cap(Math.sqrt(listed/(218*(inches/78)**2)),.84,1.18):1;
 const kind=o?.[0]||null,hairColor=o?.[1]||null,skinCode=o?.[2]||null,beard=o?.[3]||null,headband=o?.[4]||null;
 const value=Object.freeze({kind,hairColor,skinCode,beard,headband,
  modelHeight,modelWidth,inches,listed,listedSource:alternateWeight[id]?.[1]||null,listedURL:alternateWeight[id]?.[2]||null,
  skin:tone[skinCode]||tone[0],hair:hairColors[hairColor]||'#342b2d',beardInk:hairColors[o?.[5]]||null});
 if(known)cache.set(id,value);
 return value;
}

