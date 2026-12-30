// Four independent game estimates when historical/official keeper ratings are unavailable.
import {clamp,ahead} from './pitch.mjs';
export function keeperRatings(r,gk={}){
 const d=r.defend??70,p=r.power??70,pass=r.pass??65;
 const fallback={reflex:d,catch:Math.round(d*.78+p*.22),clear:Math.round(d*.55+p*.45),buildUp:pass};
 return Object.fromEntries(Object.entries(fallback).map(([k,v])=>[k,Math.round(clamp(Number.isFinite(gk?.[k])?gk[k]:v,20,99))]));
}
export const inKeeperBox=(p)=>Math.abs(p.x)<=20.16&&ahead(1-p.team,p.y)<=16.5&&ahead(1-p.team,p.y)>=0;
export const isKeeper=p=>!p.slot||!!p.emergencyKeeper;
export const keeperFor=(s,team)=>s.p.find(p=>p.team===team&&!p.dismissed&&isKeeper(p));
export const canHandle=(s,p)=>!p.dismissed&&isKeeper(p)&&inKeeperBox(p)&&s.ball.backPass!==p.team&&s.ball.rehandleBy!==p.id;

// Preparation is transient and applies only to the human career keeper's defensive scene.
export const careerKeeper=(s,p)=>s.mode==='clutch'&&s.side==='def'&&s.star===p.id&&isKeeper(p);
export const keeperPreparation=(s,p)=>careerKeeper(s,p)?clamp(p.keeperPrepared||0,0,1):0;
