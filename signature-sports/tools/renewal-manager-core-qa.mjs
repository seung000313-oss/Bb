// Complete regulation manager matches with actual game engine; independent of browser UI and random score surrogate.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {officialCalendar} from '../core/manager/schedule.mjs';
import {newManager,managerAct,managerFixture,managerMatchContext} from '../core/manager/season.mjs';
import {loadEleven,loadPack} from '../tests/helpers.mjs';
import {cleanManager,emptySave,parseSave} from '../core/save.mjs';
import {makeRng} from '../core/rng.mjs';
import * as Five from '../core/five/game.mjs';
import * as Eleven from '../core/eleven/game.mjs';
import {DT,step as fStep} from '../core/five/play.mjs';
import {BOTS,botInput,newMind} from '../core/five/bot.mjs';
import {step as eStep} from '../core/eleven/match.mjs';
const data=p=>JSON.parse(fs.readFileSync(new URL('../data/'+p,import.meta.url),'utf8'));
const packs={five:{...loadPack(),calendar:data('five/nba-fixtures.json')},eleven:{...loadEleven(),calendar:data('eleven/pl-fixtures.json')}},results=[];
for(const [sport,pack] of Object.entries(packs)){
  const G=sport==='five'?Five:Eleven,official=officialCalendar(pack);assert(official,'official schedule missing');assert.equal(official.ids.length,sport==='five'?30:20);assert.equal(official.officialCount,sport==='five'?1200:380);assert.equal(official.simulatedCount,sport==='five'?30:0);
  for(let i=0;i<3;i++){
    const m=newManager(5921+i,official.ids[i],pack,{calendar:i===0?'virtual':'official'}),snapshot=JSON.stringify(m),ctx=managerMatchContext(m,pack);assert(ctx);
    let g=ctx.game,frames=0;const seed=makeRng(i+33);
    while(g.phase!=='over'){
      g=G.resume(g);
      if(sport==='five'){
        const s=Five.open(g,ctx.pack),mind=newMind();let ticks=0;
        while(!s.out){fStep(s,botInput(s,BOTS.normal,seed,mind,DT));frames++;if(++ticks>6000)throw Error('possession timeout');}
        const used=s.ft?.length?s.releaseTime+(s.rebound?.afterFree?s.rebound.after:0):(s.finishTime??s.t);
        g=Five.commit(g,s.out,used,ctx.pack);
      }else{
        const s=Eleven.open(g,ctx.pack);while(s.phase!=='over'){eStep(s,null);frames++;assert(s.t<1000);}
        g=Eleven.snap(g,s);
      }
      assert(g.turn<5000,'turn timeout');
    }
    const action={type:'played',expected:ctx.expected,game:g},score=G.scoreOf(g),n=managerAct(m,action,pack);
    assert.notEqual(n,m,'actual completed result did not commit');assert.equal(JSON.stringify(m),snapshot,'mutated old manager');
    assert.equal(n.round,ctx.fixture.round);assert.equal(n.results.at(-1).played,true);assert.equal(n.table[m.team].pf,score[0]);assert.equal(n.table[m.team].pa,score[1]);
    assert.equal(n.roster.reduce((a,q)=>a+q.stats[pack.lineLabels[0][0]],0),score[0]);assert.deepEqual(cleanManager(n,pack),n);
    assert.equal(managerAct(n,action,pack),n,'duplicate result applied');
    assert.equal(managerAct(m,{...action,game:ctx.game},pack),m,'incomplete result applied');
    const stale=managerAct(m,{type:'tactic',style:'defense'},pack);assert.equal(managerAct(stale,action,pack),stale,'stale fixture applied');
    const x=emptySave();x.managers={[sport]:n};const r=parseSave(JSON.stringify(x),packs);assert(!r.broken);assert.equal(r.save.managers[sport].round,n.round);
    const row={sport,seed:i,calendar:m.calendar??'virtual',fixture:ctx.fixture,part:g.part,len:g.len,score,frames,round:n.round,result:'single complete commit and reload, incomplete/stale/duplicate no-op'};
    results.push(row);console.log(JSON.stringify(row));
  }
}
