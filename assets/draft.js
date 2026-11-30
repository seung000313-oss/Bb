/* 144-0-0: one deterministic draft state for the UI, COM and PvP replay. */
const BaseballDraft=(()=>{
  const FIELD=['C','1B','2B','3B','SS','LF','CF','RF'];
  const BAT=[...FIELD,'DH'], ARMS=['SP','RP'], LIMIT={bat:15,pit:8};
  function seedRandom(seed){
    let a=seed>>>0;
    return ()=>{
      a=(a+0x6D2B79F5)>>>0;
      let t=Math.imul(a^(a>>>15),1|a);
      t^=t+Math.imul(t^(t>>>7),61|t);
      return ((t^(t>>>14))>>>0)/4294967296;
    };
  }
  const take=(items,random)=>items[Math.floor(random()*items.length)];
  class Draft {
    constructor(teams, seed) {
      this.teams=teams;
      this.random=seedRandom(seed);
      this.picks=[];
      this.ids=new Set();
      this.counts=Object.fromEntries([...BAT,...ARMS].map(pos=>[pos,0]));
      this.bat=0;
      this.pit=0;
      this.round=null;
    }
    get missingField(){return FIELD.filter(pos=>!this.counts[pos])}
    get missingArms(){return ARMS.filter(pos=>!this.counts[pos])}
    get complete(){return this.bat===LIMIT.bat&&this.pit===LIMIT.pit&&!this.missingField.length&&!this.missingArms.length}
    reason(card,pos) {
      if(this.ids.has(card.key))return {type:'duplicate'};
      if(!card.positions.includes(pos))return {type:'position'};
      const pit=ARMS.includes(pos),group=pit?'pit':'bat',remaining=LIMIT[group]-this[group];
      if(remaining===0)return {type:group};
      if(!pit&&this.counts[pos]>=2)return {type:'max',pos};
      const missing=pit?this.missingArms:this.missingField;
      if(remaining<=missing.length&&!missing.includes(pos))return {type:'reserve',group,missing};
      return null;
    }
    candidates(team=this.round?.team) {
      if(!team)return [];
      return team.cards.flatMap(card=>card.positions.filter(pos=>!this.reason(card,pos)).map(pos=>({card,pos})));
    }
    draw() {
      if(this.complete||this.round)return this.round;
      const years=new Map();
      for(const team of this.teams) {
        if(!team.cards.some(card=>card.positions.some(pos=>!this.reason(card,pos))))continue;
        if(!years.has(team.year))years.set(team.year,[]);
        years.get(team.year).push(team);
      }
      const choices=[...years.keys()];
      if(!choices.length)return null;
      const year=take(choices,this.random);
      const clubs=years.get(year);
      return this.round={no:this.picks.length+1,year,team:take(clubs,this.random),years:choices,clubs};
    }
    pick(round,key,pos) {
      const result=this.round;
      if(!result||result.no!==round)return false;
      const card=result.team.cards.find(x=>x.key===key);
      if(!card||this.reason(card,pos))return false;
      this.ids.add(key);
      this.counts[pos]++;
      if(ARMS.includes(pos))this.pit++;else this.bat++;
      this.picks.push({card,pos,year:result.year,team:result.team.id});
      this.round=null;
      return true;
    }
    roster() {
      if(!this.complete)return null;
      const bat=this.picks.filter(p=>BAT.includes(p.pos));
      const rank=(a,b)=>b.card.row.contact+b.card.row.power-a.card.row.contact-a.card.row.power;
      const nine=FIELD.map(pos=>bat.filter(p=>p.pos===pos).sort(rank)[0]);
      const dh=bat.filter(p=>!nine.includes(p)).sort(rank)[0];
      nine.push(dh);
      const convert=(p,pos=p.pos)=>({...p.card.row,pos,nat:p.card.positions.filter(x=>BAT.includes(x))});
      const arms=this.picks.filter(p=>ARMS.includes(p.pos));
      const sp=arms.find(p=>p.pos==='SP');
      return {lineup:nine.map((p,i)=>convert(p,i===8?'DH':p.pos)),
        bench:bat.filter(p=>!nine.includes(p)).map(p=>convert(p)),
        pitchers:[sp,...arms.filter(p=>p!==sp)].map(p=>({...p.card.row,role:p.pos}))};
    }
    log(){return this.picks.map(p=>[p.card.key,p.pos])}
  }
  function auto(teams,seed){
    const draft=new Draft(teams,seed),choose=seedRandom(seed^0x928f2a61);
    while(!draft.complete) {
      const round=draft.draw();
      if(!round)return null;
      const available=draft.candidates();
      const missing=[...draft.missingField,...draft.missingArms];
      const needed=available.filter(p=>missing.includes(p.pos));
      const {card,pos}=take(needed.length?needed:available,choose);
      if(!draft.pick(round.no,card.key,pos))return null;
    }
    return draft;
  }
  function replay(teams,seed,log){
    if(!Array.isArray(log)||log.length!==23)return null;
    const draft=new Draft(teams,seed);
    for(const entry of log){
      if(!Array.isArray(entry)||entry.length!==2||typeof entry[0]!=='string'||typeof entry[1]!=='string')return null;
      const round=draft.draw();
      if(!round||!draft.pick(round.no,...entry))return null;
    }
    return draft.complete?draft:null;
  }
  return {Draft,FIELD,BAT,ARMS,auto,replay};
})();
