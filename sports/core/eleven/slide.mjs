// Phase envelope for a feet-first slide. No change to tackle probability or range.
const clamp=x=>Math.max(0,Math.min(1,x));
const ease=x=>{x=clamp(x);return x*x*(3-2*x);};
export function slideAmount(t){
 t=clamp(t);
 return t<.24?ease(t/.24):t<.64?1:1-ease((t-.64)/.36);
}
export const slidePhase=p=>p.action?.kind==='tackle'&&p.action.slide?slideAmount((p.action.t||0)/Math.max(.01,p.action.duration||.68)):0;
