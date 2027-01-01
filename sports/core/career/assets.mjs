// All values are fictional in-game millions (USD Five / EUR Eleven), never real purchases.
const defs=[
  {id:'home',label:'첫 주택',cost:.8,income:0,vol:.08},
  {id:'villa',label:'교외 주택',cost:3.5,income:0,vol:.10},
  {id:'apartment',label:'임대 아파트',cost:5,income:.2,vol:.08},
  {id:'building',label:'상가 건물',cost:15,income:.7,vol:.12},
  {id:'car',label:'스포츠카',cost:.4,income:0,vol:.05},
  {id:'collection',label:'기념품 컬렉션',cost:1.5,income:0,vol:.14},
];
export const ASSET_IDS=defs.map(a=>a.id);
export const cashRound=x=>Math.round(Math.max(0,x)*100)/100;
export function walletOf(c){return c.wallet?structuredClone(c.wallet):{cash:cashRound(c.earn||0),assets:{},income:0};}
export function careerAssets(c,pack){const w=walletOf(c);return defs.map(a=>({...a,owned:Object.hasOwn(w.assets,a.id),value:w.assets[a.id]??a.cost,unit:pack.career.pay.unit}));}
export function walletMove(c,id,buy){const a=defs.find(x=>x.id===id);if(!a)return false;const w=walletOf(c);if(buy){if(Object.hasOwn(w.assets,id)||w.cash<a.cost)return false;w.cash=cashRound(w.cash-a.cost);w.assets[id]=a.cost;}else{if(!Object.hasOwn(w.assets,id))return false;w.cash=cashRound(w.cash+w.assets[id]);delete w.assets[id];}c.wallet=w;return true;}
export function credit(c,amount){const w=walletOf(c);w.cash=cashRound(w.cash+amount);c.wallet=w;c.earn=cashRound(c.earn+amount);}
export function ageAssets(c,rng){const w=walletOf(c);let rent=0;for(const a of defs)if(Object.hasOwn(w.assets,a.id)){const drift=a.id==='car'?-.09:.025;w.assets[a.id]=cashRound(Math.max(.01,w.assets[a.id]*(1+drift+rng.range(-a.vol,a.vol))));rent+=a.income*(w.assets[a.id]/a.cost);}rent=cashRound(rent);w.cash=cashRound(w.cash+rent);w.income=cashRound(w.income+rent);c.earn=cashRound(c.earn+rent);c.wallet=w;return rent;}
export function bonusTerms(pay,pack){const five=pack.id==='five';return {bonus:cashRound(pay*.25),incentive:{key:five?'pts':'goal',target:five?Math.round(4+pay*.35):Math.max(2,Math.round(2+pay*.6)),amount:cashRound(pay*.18),total:!five}};}
export function signContract(c,o,pack){const terms=o.bonus===undefined?bonusTerms(o.pay,pack):{bonus:o.bonus,incentive:o.incentive};c.con={years:o.years,pay:o.pay,...terms};credit(c,terms.bonus);}
export function achievedIncentive(c){const i=c.con?.incentive;if(!i)return 0;const stat=c.season.sum[i.key]||0;return (i.total?stat:stat/Math.max(1,c.season.gp))>=i.target?i.amount:0;}
