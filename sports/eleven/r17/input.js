globalThis.SF11Input=(()=>{
const MOVE={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down'};
const MOD=new Set(['KeyC','KeyQ','KeyZ','KeyE','ShiftLeft','ShiftRight']);
function role(code,phase='attack',keys=new Set(),layout='legacy'){const q=keys.has('KeyQ'),z=keys.has('KeyZ'),c=keys.has('KeyC'),def=phase==='defense';
 if(MOVE[code])return {kind:'move',name:MOVE[code]};
 if(code==='Escape')return{kind:'instant',name:'pause'};
 if(code==='KeyU')return{kind:'instant',name:'link'};
 if(layout==='fifa'&&def){
  if(code==='KeyQ')return {kind:'instant',name:'switch'};
  if(code==='KeyZ'&&def)return {kind:'mod',name:'help'};
  if(code==='KeyS'&&def)return {kind:'mod',name:'contain'};
  if(code==='KeyW'&&def)return {kind:'instant',name:'keeper'};
 }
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
function create(layout='legacy'){return{layout:layout==='fifa'?'fifa':'legacy',codes:new Set(),latest:new Map(),phases:new Map(),used:new Set(),charge:null,lastTap:null};}
function input(model,type,code,phase,now,aim={x:0,y:0}){if(!active.has(code))return null;const a=role(code,phase,model.codes,model.layout);
 if(type==='down'){if(model.codes.has(code))return null;model.codes.add(code);model.latest.set(code,now);model.phases.set(code,phase);
  if(!a)return null;if(a.kind==='move'||a.kind==='mod')return null;
  for(const k of MOD)if(model.codes.has(k))model.used.add(k);
  if(a.kind==='charge'){model.charge={name:a.name,now,aim:{...aim},id:code};return null;}
  return{name:a.name,aim:{...aim}};
 }
 model.codes.delete(code);let start=model.latest.get(code),started=model.phases.get(code);model.latest.delete(code);model.phases.delete(code);
 if(model.charge?.id===code){const shot=model.charge;model.charge=null;if(phase==='attack')return{name:shot.name,aim:{...aim},power:Math.max(.19,Math.min(1,(now-shot.now)/650))};return null}
 if(MOD.has(code)){let used=model.used.delete(code);if(!used&&start!=null&&started===phase&&now-start<245&&a?.tap)return{name:a.tap,aim:{...aim}}}return null;
}
function snapshot(model,phase='attack'){const c=model.codes,x=(c.has('ArrowRight')?1:0)-(c.has('ArrowLeft')?1:0),y=(c.has('ArrowDown')?1:0)-(c.has('ArrowUp')?1:0),m=Math.max(1,Math.hypot(x,y));const k={x:x/m,y:y/m,sprint:c.has('KeyE'),jockey:c.has('KeyC'),help:c.has('KeyQ'),skill:c.has('ShiftLeft')||c.has('ShiftRight')};
 const def=phase==='defense',inDefense=code=>def&&c.has(code)&&model.phases.get(code)==='defense';
 k.help=inDefense(model.layout==='fifa'?'KeyZ':'KeyQ');k.contain=inDefense(model.layout==='fifa'?'KeyS':'KeyD');k.keeper=inDefense('KeyW');return k}
function cancel(m){m.codes.clear();m.latest.clear();m.phases.clear();m.used.clear();m.charge=null}
function flick(base,dx,dy,stage='attack'){if(Math.hypot(dx,dy)<20)return base;if(stage==='defense')return base==='tackle'||base==='press'?'slide':base;
 if(base==='pass'){if(dy< -18&&Math.abs(dy)>Math.abs(dx))return 'cross';if(Math.abs(dx)>18)return 'driven'}
 if(base==='through'&&dy<-18)return 'loftedThrough';if(base==='shot'){if(dy<-18)return 'chip';if(Math.abs(dx)>18)return 'finesse';}
 return base;
}
/* Mobile charges use real elapsed milliseconds, independent of match speed or browser refresh. */
const touchMilliseconds={pass:470,goalKick:470,shot:650},pressDelay=145,
 swipeHold=74,headerTap=180,comboWindow=135,knockAfter=260;
function power(slot,ms){const full=touchMilliseconds[slot];return full?Math.max(slot==='shot'?.19:.23,Math.min(1,Math.max(0,ms)/full)):.58}
function touchState(){return{ready:false,side:'attack',epoch:0}}
function observeTouch(m,ready,owner,last){
 // Do not flip modes on loose balls, deflections or flight. Only possession confirms a change.
 const side=ready&&((owner===0||owner===1)||!m.ready)?(owner??last)===1?'defense':'attack':m.side;
 if(m.ready===ready&&m.side===side)return false;
 m.ready=ready;m.side=side;m.epoch++;return true
}
function swipeDirection(dx,dy){
 if(Math.hypot(dx,dy)<24)return null;
 return Math.abs(dy)>=Math.abs(dx)?dy<0?'up':'down':dx<0?'left':'right';
}
function touchIntent(slot,side,ms,dx=0,dy=0,link=false,alreadyPressing=false,locked=null,swipeMs=ms){
 const d=locked||swipeDirection(dx,dy),vertical=d==='up'||d==='down';
 if(side==='defense'){
  if(slot==='pass')return d?(d==='up'?'keeper':!vertical?'help':'switch'):'switch';
  return alreadyPressing?null:d?'slide':ms<pressDelay?'tackle':null;
 }
 if(slot==='goalKick')return d?null:'goalKick';
 if(slot==='pass'){
  if(vertical&&swipeMs<swipeHold)return null;
  if(d==='up')return 'mobileLob';
  if(d==='down'||d==='left')return d==='left'&&link&&ms>=600?'link':'through';
  return d==='right'?'driven':'pass';
 }
 if(d==='up')return 'chip';
 if(d)return 'finesse';
 return 'shot'
}
function stickFlickState(){return{armed:false,departed:null}}
function stickFlick(m,x,y,now,isMove=true){
 const n=Math.hypot(x,y);
 if(n<=.50){m.armed=true;m.departed=null;return null}
 if(!isMove||!m.armed)return null;
 if(m.departed===null)m.departed=now;
 if(n<.99)return null;
 m.armed=false;
 return now-m.departed<=155?{x:x/n,y:y/n,at:now}:null
}
function comboIntent(sprintAt,flickAt){
 const diff=flickAt-sprintAt;
 if(Math.abs(diff)<=comboWindow)return 'skillDribble';
 return diff>=knockAfter?'knockOn':null;
}
return{create,active,role,input,snapshot,cancel,flick,power,observeTouch,touchState,touchIntent,pressDelay,swipeHold,swipeDirection,headerTap,comboWindow,knockAfter,stickFlickState,stickFlick,comboIntent};
})();
