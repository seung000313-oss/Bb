// Manager live board. Fixed-step core, deterministic auto inputs, and original
// possession commits are shared with the game. The view never invents results.
import { DT, step, ballPos } from '../../core/five/play.mjs';
import { BOTS, botInput, newMind } from '../../core/five/bot.mjs';
import { open, partName } from '../../core/five/game.mjs';
import { makeRng } from '../../core/rng.mjs';
import { worldPoint } from '../../core/five/fullcourt.mjs';
import { button, h, mount } from '../ui.mjs';

export function observerPossession(game,pack){
  const s=open(game,pack,{manualFreeThrows:false}),rng=makeRng((game.seed^Math.imul(game.turn+1,0x85ebca6b))>>>0),mind=newMind();
  return {s,tick(){if(!s.out){step(s,botInput(s,BOTS.normal,rng,mind,DT),DT);s.events.length=0;}return s.out;}};
}
export const boardPoint=(s,p)=>{const q=worldPoint(s.attackTeam,p);return {x:Math.max(0,Math.min(28,q.y)),y:Math.max(0,Math.min(15,q.x+7.5)),z:q.z};};
const clock=n=>{let v=Math.ceil(Math.max(0,n));return Math.floor(v/60)+':'+String(v%60).padStart(2,'0');};
const call={make:'득점',miss:'야투 실패',block:'블록',steal:'스틸',strip:'스틸',intercept:'패스 차단',clock:'공격 제한시간 종료',foul:'파울',charge:'공격자 파울',tip:'점프볼',backcourt:'백코트',eightSeconds:'8초 위반',inboundClock:'5초 위반'};
const phases={live:'인플레이',inbound:'인바운드',tip:'점프볼',pass:'패스',gather:'슛 준비',flight:'슛',rebound:'리바운드',ftSetup:'자유투 준비',freeThrow:'자유투'};
const schemes={adaptive:'유동적', 'five-out':'5아웃','four-out':'4아웃 1인사이드',man:'대인방어','zone-23':'2-3 지역방어','zone-32':'3-2 지역방어'};
const positions=['PG','SG','SF','PF','C'];
const path='M0 0H840V450H0Z M420 0V450 M0 150H174V300H0 M840 150H666V300H840 M0 27H86 A207 207 0 0 1 86 423 H0 M840 27H754 A207 207 0 0 0 754 423 H840 M174 174A51 51 0 1 1 174 276 M666 174A51 51 0 1 0 666 276';
const playerName=p=>String(p.name||'').split(' ').at(-1);
const teamOf=(s,p)=>p.team?1-s.attackTeam:s.attackTeam;
const keyOf=(s,p)=>teamOf(s,p)+'-'+p.key;
const colorOf=team=>team?'#d35a49':'#2a83bf';
const posOf=p=>positions[p.slot]??positions[p.pos]??'';
export function observerStats(m,team,key){
  const r=m.pl?.[team+'-'+key]??[];
  return {pts:r[0]??0,reb:r[1]??0,ast:r[2]??0,stl:r[3]??0,blk:r[4]??0,fgm:r[5]??0,fga:r[6]??0,pf:r[11]??0,seconds:m.minutes?.[team+'-'+key]??0,energy:Math.round((m.energy?.[team]?.[key]??1)*100)};
}
export function openSpectator({game,pack,commit,done,onTactics,onDirect,exit}){
  let m=game,pos=observerPossession(m,pack),raf=0,last=0,acc=0,speed=4,paused=false,queued=null,stopped=false,selected=null,single=false,labels=true;
  const us=pack.teams[m.us],them=pack.teams[m.them],clubs=[us,them],glyphs=new Map(),rosterRows=new Map(),records=[];
  const court=h('svg',{viewBox:'-25 -24 890 498',role:'group','aria-label':'현재 경기 실시간 전술 코트'});
  court.append(h('rect',{x:0,y:0,width:840,height:450,rx:5,fill:'#a87b4d'}),h('rect',{x:0,y:150,width:174,height:150,fill:'#ead9b344'}),h('rect',{x:666,y:150,width:174,height:150,fill:'#ead9b344'}),h('path',{d:path,fill:'none',stroke:'#f7e5c3','stroke-width':2, 'vector-effect':'non-scaling-stroke'}),h('circle',{cx:420,cy:225,r:54,fill:'none',stroke:'#f7e5c3','stroke-width':2}),...[[39,225],[801,225]].map(([x,y])=>h('circle',{cx:x,cy:y,r:7,stroke:'#af3c2e','stroke-width':2,fill:'none'})));
  const overlay=h('g',{'aria-hidden':true}),diskLayer=h('g',null),ball=h('circle',{r:7,fill:'#ffb448',stroke:'#402711','stroke-width':2,'pointer-events':'none'}),arrow=h('line',{stroke:'#ffe39f','stroke-width':2,'stroke-dasharray':'7 4','pointer-events':'none',opacity:0});
  court.append(overlay,arrow,diskLayer,ball);
  const teams=[0,1].map(t=>({header:h('div',{class:'obs-roster-head'},h('i',{style:{background:colorOf(t)}}),h('b',null,clubs[t].name),h('small',null,'득 / 리 / 도')),body:h('div',{class:'obs-roster-body'})}));
  const names=h('div',{class:'observer-names'},teams.map(t=>h('section',{class:'obs-roster-team'},t.header,t.body)));
  const score=h('strong',null),quarter=h('b',null),times=h('b',null),shotClock=h('b',null),possession=h('span',null),fouls=h('span',null),tactic=h('p',{class:'observer-scheme'}),action=h('p',{class:'observer-action','aria-live':'polite'},'점프볼 준비'),command=h('span',{class:'observer-queue','aria-live':'polite'}),detail=h('div',{class:'obs-player-focus'}),feed=h('ol',{class:'obs-feed','aria-label':'최근 경기 기록'});
  const syncPause=()=>{pauseBtn.textContent=paused?'재생':'일시정지';pauseBtn.setAttribute('aria-pressed',String(paused));if(!paused)last=0;};
  const pauseBtn=button('observer-pause','일시정지',()=>{if(queued)return;paused=!paused;single=false;syncPause();});
  const nextBtn=button('observer-next','다음 공격권',()=>{if(queued)return;single=true;paused=false;syncPause();});
  const labelBtn=button('observer-labels','선수 이름',()=>{labels=!labels;labelBtn.setAttribute('aria-pressed',String(labels));draw();},{on:true});
  const buttons=[1,4,12].map(v=>button('observer-speed-'+v,v+'×',()=>{speed=v;buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String([1,4,12][i]===v)));},{on:v===speed}));
  const finishNow=fn=>{stopped=true;cancelAnimationFrame(raf);fn(m);};
  const queue=(msg,fn)=>{if(queued)return;queued=fn;command.textContent=msg+' — 현재 공격권 종료 후';paused=false;single=false;syncPause();};
  const choose=(key)=>{selected=selected===key?null:key;draw();};
  mount('manager-observer',
    h('header',{class:'observer-header'},h('h1',null,'감독 / 전술 관전'),h('div',{class:'observer-score'},h('b',null,us.name),score,h('b',null,them.name)),h('div',{class:'obs-clocks'},quarter,times,h('span',null,'공격 ',shotClock),possession,fouls)),
    h('section',{class:'observer-court'},h('div',{class:'obs-board'},tactic,court,h('div',{class:'obs-court-meta'},action,command)),names,detail,feed),
    h('footer',{class:'observer-controls'},h('div',{class:'seg'},buttons),pauseBtn,nextBtn,labelBtn,
      button('observer-tactics','전술 / 교체',()=>queue('전술 변경',onTactics)),
      button('observer-direct','3D 직접 플레이',()=>queue('3D 전환',onDirect)),
      button('observer-exit','저장 후 나가기',()=>queue('저장',exit))));
  let focusSig='',headerSig='',rowSigs=new Map(),rosterSig='';
  function ensureGlyph(s,p){
    const key=keyOf(s,p),t=teamOf(s,p);let g=glyphs.get(key);if(g)return g;
    const ring=h('circle',{r:20,fill:'none',stroke:'#fff4a0','stroke-width':3,opacity:0}),disk=h('circle',{r:14,fill:colorOf(t),stroke:'#fff','stroke-width':2}),num=h('text',{x:0,y:5,'text-anchor':'middle',fill:'white','font-size':13,'font-weight':700},p.no||p.slot+1),name=h('text',{x:0,y:29,'text-anchor':'middle',fill:'#1c1b1a','font-size':13,'font-weight':700,stroke:'#e5c8a0','stroke-width':3,'paint-order':'stroke'},playerName(p));
    const node=h('g',{role:'button',tabindex:'0','aria-label':p.name,'data-player':key,on:{click:()=>choose(key),keydown:e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();choose(key);}}}},ring,disk,num,name);
    g={node,ring,name,disk};glyphs.set(key,g);diskLayer.append(node);return g;
  }
  function roster(s){
    const people=[...s.off,...s.def].sort((a,b)=>teamOf(s,a)-teamOf(s,b)||a.slot-b.slot);
    const signature=people.map(p=>keyOf(s,p)+':'+p.slot).join('|');
    if(signature!==rosterSig){rosterSig=signature;rosterRows.clear();rowSigs.clear();for(let t=0;t<2;t++)teams[t].body.replaceChildren();
      for(const p of people){let key=keyOf(s,p),t=teamOf(s,p),stat=h('span',{class:'obs-row-stat'}),num=h('i',{style:{background:colorOf(t)}},p.no||p.slot+1),node=button('observer-player-'+key,h('span',{class:'obs-row-ident'},num,h('span',null,h('small',null,posOf(p)),h('b',null,p.name))),()=>choose(key),{class:'obs-player-row'});
        node.append(stat);teams[t].body.append(node);rosterRows.set(key,{node,stat});}}
    for(const p of people){let key=keyOf(s,p),t=teamOf(s,p),r=rosterRows.get(key),st=observerStats(m,t,p.key),holding=p.team===0&&p.id===s.holder;
      const sig=[st.pts,st.reb,st.ast,holding,key===selected,st.energy].join(':');if(rowSigs.get(key)!==sig){rowSigs.set(key,sig);r.stat.textContent=[st.pts,st.reb,st.ast].join(' / ');r.node.setAttribute('aria-pressed',String(selected===key));r.node.dataset.holder=holding?'1':'0';}}
    return people;
  }
  function draw(){
    const s=pos.s,attack=s.attackTeam,people=roster(s);
    const head=[m.score.join(' : '),partName(m),clock(m.left-s.gameUsed),Math.ceil(s.clock),attack,m.teamFouls?.join(' : '),s.phase].join('|');
    if(head!==headerSig){headerSig=head;score.textContent=m.score.join(' : ');quarter.textContent=partName(m);times.textContent=clock(m.left-s.gameUsed);shotClock.textContent=Math.ceil(Math.max(0,s.clock))+'초';shotClock.dataset.warning=s.clock<5?'1':'0';possession.textContent=clubs[attack].name+' 공격 · '+(phases[s.phase]??'경기 중');fouls.textContent='팀 파울 '+(m.teamFouls??[0,0]).join(' : ');tactic.textContent='우리 팀 전술  '+(schemes[pack.managerTactic?.offense]??'유동적')+' / '+(schemes[pack.managerTactic?.defense]??'대인방어');}
    const seen=new Set();
    for(const p of people){let key=keyOf(s,p),g=ensureGlyph(s,p),q=boardPoint(s,p),holding=p.team===0&&p.id===s.holder;seen.add(key);g.node.setAttribute('transform','translate('+(q.x*30).toFixed(2)+' '+(q.y*30).toFixed(2)+')');g.ring.setAttribute('opacity',holding||selected===key?'1':'0');g.ring.setAttribute('stroke',selected===key?'#fff':'#ffde7a');g.name.setAttribute('opacity',labels||selected===key?'1':'0');g.node.setAttribute('aria-pressed',String(selected===key));}
    for(const [key,g] of glyphs)if(!seen.has(key)){g.node.remove();glyphs.delete(key);}
    const b=boardPoint(s,ballPos(s));ball.setAttribute('cx',b.x*30);ball.setAttribute('cy',b.y*30);
    if(s.phase==='pass'&&s.pass&&s.off[s.pass.i]){const target=boardPoint(s,s.off[s.pass.i]);arrow.setAttribute('x1',b.x*30);arrow.setAttribute('y1',b.y*30);arrow.setAttribute('x2',target.x*30);arrow.setAttribute('y2',target.y*30);arrow.setAttribute('opacity','.85');}else arrow.setAttribute('opacity','0');
    const p=people.find(q=>keyOf(s,q)===selected);
    if(p){const t=teamOf(s,p),st=observerStats(m,t,p.key),sig=JSON.stringify([p.name,posOf(p),st]);
      if(focusSig!==sig){focusSig=sig;detail.replaceChildren(h('div',null,h('b',null,p.name),h('small',null,clubs[t].name+' / '+posOf(p))),h('div',{class:'obs-focus-stats'},[['득점',st.pts],['리바운드',st.reb],['도움',st.ast],['야투',st.fgm+'/'+st.fga],['파울',st.pf],['출전',clock(st.seconds)],['체력',st.energy+'%']].map(([k,v])=>h('span',null,h('small',null,k),h('b',null,v)))));}}
    else if(focusSig!=='none'){focusSig='none';detail.replaceChildren(h('div',null,h('b',null,'선수 기록'),h('small',null,'등번호 또는 명단의 선수를 선택하세요.')));}
  }
  function frame(t){
    if(stopped||!court.isConnected)return;
    const dt=last?Math.min(.10,(t-last)/1000):0;last=t;
    if(!paused){
      acc=Math.min(acc+dt*(single?12:speed),1.2);
      while(acc>=DT){acc-=DT;const out=pos.tick();if(!out)continue;
        const atk=pos.s.attackTeam,who=pack.teams[atk?game.them:game.us].players[out.key]?.[0]??'',desc=(call[out.kind]??'공수 전환')+(out.pts?' '+out.pts+'점':'');
        m=commit(pos.s.out,pos.s.gameUsed);action.textContent=desc;
        records.unshift([partName(m)+' '+clock(m.left),clubs[atk].name+(who?' '+who:''),desc]);records.splice(5);
        feed.replaceChildren(...records.map(([at,name,result])=>h('li',null,h('small',null,at),h('b',null,result),h('span',null,name))));
        if(m.phase==='over'){finishNow(done);return;}
        if(queued){finishNow(queued);return;}
        if(m.phase!=='play'){finishNow(done);return;}
        pos=observerPossession(m,pack);
        if(single){single=false;paused=true;acc=0;syncPause();break;}
      }
      draw();
    }
    raf=requestAnimationFrame(frame);
  }
  draw();raf=requestAnimationFrame(frame);return ()=>{stopped=true;cancelAnimationFrame(raf);};
}
