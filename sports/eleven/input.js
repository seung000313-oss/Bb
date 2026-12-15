globalThis.SF11Input=(()=>{
const MOVE={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down'};
const MOD=new Set(['KeyC','KeyQ','KeyZ','KeyE','ShiftLeft','ShiftRight']);
function role(code,phase='attack',keys=new Set()){const q=keys.has('KeyQ'),z=keys.has('KeyZ'),c=keys.has('KeyC'),def=phase==='defense';
 if(MOVE[code])return {kind:'move',name:MOVE[code]};
 if(code==='Escape')return{kind:'instant',name:'pause'};
 if(code==='KeyU')return{kind:'instant',name:'link'};
 if(MOD.has(code)){if(code==='KeyQ')return{kind:'mod',tap:def?'help':'feint',name:'call'};
 if(code==='KeyZ')return{kind:'mod',tap:def?null:'support',name:'z'};return{kind:'mod',name:code==='KeyE'?'sprint':code==='KeyC'?'jockey':'skill'};}
 if(code==='KeyS')return{kind:'instant',name:def?'switch':q?'givego':z?'driven':c?'flairpass':'pass'};
 if(code==='KeyW')return{kind:'instant',name:def?'keeper':q?'loftedThrough':z?'throughStrong':'through'};
 if(code==='KeyA')return{kind:'instant',name:def?'slide':q?'earlyCross':z?'bounceLob':'cross'};
 if(code==='KeyD')return def?{kind:'instant',name:'tackle'}:{kind:'charge',name:q?'chip':z?'finesse':c?'flair':'shot'};
 if(code==='KeyF')return def?{kind:'instant',name:'hardTackle'}:null;
 return null;
}
const active=new Set([...Object.keys(MOVE),...MOD,'Escape','KeyU','KeyS','KeyW','KeyA','KeyD','KeyF']);
function create(){return{codes:new Set(),latest:new Map(),used:new Set(),charge:null,lastTap:null};}
function input(model,type,code,phase,now,aim={x:0,y:0}){if(!active.has(code))return null;const a=role(code,phase,model.codes);
 if(type==='down'){if(model.codes.has(code))return null;model.codes.add(code);model.latest.set(code,now);
  if(!a)return null;if(a.kind==='move'||a.kind==='mod')return null;
  for(const k of MOD)if(model.codes.has(k))model.used.add(k);
  if(a.kind==='charge'){model.charge={name:a.name,now,aim:{...aim},id:code};return null;}
  return{name:a.name,aim:{...aim}};
 }
 model.codes.delete(code);let start=model.latest.get(code);model.latest.delete(code);
 if(model.charge?.id===code){const shot=model.charge;model.charge=null;if(phase==='attack')return{name:shot.name,aim:{...aim},power:Math.max(.19,Math.min(1,(now-shot.now)/650))};return null}
 if(MOD.has(code)){let used=model.used.delete(code);if(!used&&start!=null&&now-start<245&&a?.tap)return{name:a.tap,aim:{...aim}}}return null;
}
function snapshot(model){const c=model.codes,x=(c.has('ArrowRight')?1:0)-(c.has('ArrowLeft')?1:0),y=(c.has('ArrowDown')?1:0)-(c.has('ArrowUp')?1:0),m=Math.max(1,Math.hypot(x,y));return{x:x/m,y:y/m,sprint:c.has('KeyE'),jockey:c.has('KeyC'),help:c.has('KeyQ'),skill:c.has('ShiftLeft')||c.has('ShiftRight')}}
function cancel(m){m.codes.clear();m.latest.clear();m.used.clear();m.charge=null}
function flick(base,dx,dy,stage='attack'){if(Math.hypot(dx,dy)<20)return base;if(stage==='defense')return base==='tackle'||base==='press'?'slide':base;
 if(base==='pass'){if(dy< -18&&Math.abs(dy)>Math.abs(dx))return 'cross';if(Math.abs(dx)>18)return 'driven'}
 if(base==='through'&&dy<-18)return 'loftedThrough';if(base==='shot'){if(dy<-18)return 'chip';if(Math.abs(dx)>18)return 'finesse';}
 return base;
}
/* Mobile charges use real elapsed milliseconds, independent of match speed or browser refresh. */
const touchMilliseconds={pass:470,shot:650},pressDelay=145;
function power(slot,ms){const full=touchMilliseconds[slot];return full?Math.max(slot==='pass'?.23:.19,Math.min(1,Math.max(0,ms)/full)):.58}
function touchState(){return{ready:false,side:'attack',epoch:0}}
function observeTouch(m,ready,owner,last){
 // Do not flip modes on loose balls, deflections or flight. Only possession confirms a change.
 const side=ready&&((owner===0||owner===1)||!m.ready)?(owner??last)===1?'defense':'attack':m.side;
 if(m.ready===ready&&m.side===side)return false;
 m.ready=ready;m.side=side;m.epoch++;return true
}
function touchIntent(slot,side,ms,dx=0,dy=0,link=false,alreadyPressing=false){
 const swipe=Math.hypot(dx,dy)>=24,vertical=Math.abs(dy)>=Math.abs(dx),up=vertical&&dy<0;
 if(side==='defense'){
  if(slot==='pass')return swipe?(up?'keeper':!vertical?'help':'switch'):'switch';
  return alreadyPressing?null:swipe?'slide':ms<pressDelay?'tackle':null;
 }
 if(slot==='pass')return swipe?(vertical?(up?'cross':'givego'):dx<0?'through':'driven'):'pass';
 if(swipe){if(up)return 'chip';if(!vertical)return 'finesse';if(link)return 'link'}
 return 'shot'
}
return{create,active,role,input,snapshot,cancel,flick,power,observeTouch,touchState,touchIntent,pressDelay};
})();
