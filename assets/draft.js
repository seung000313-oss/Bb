/* 144-0-0: one deterministic draft state for the UI, COM and PvP replay. */
const BaseballDraft=(()=>{
  const FIELD=['C','1B','2B','3B','SS','LF','CF','RF'];
  const BAT=[...FIELD,'DH'], ARMS=['SP','RP'], SIZE=BAT.length+ARMS.length;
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
    get missingBatters(){return BAT.filter(pos=>!this.counts[pos])}
    get missingArms(){return ARMS.filter(pos=>!this.counts[pos])}
    get complete(){return this.picks.length===SIZE}
    reason(card,pos) {
      if(this.ids.has(card.key))return {type:'duplicate'};
      if(!card.positions.includes(pos))return {type:'position'};
      if(this.counts[pos])return {type:'filled',pos};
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
      const cards=new Map(this.picks.map(({pos,card})=>[pos,card]));
      return {
        lineup:BAT.map(pos=>({...cards.get(pos).row,pos,nat:cards.get(pos).positions.slice()})),
        bench:[],
        pitchers:ARMS.map(role=>({...cards.get(role).row,role}))
      };
    }
    log(){return this.picks.map(p=>[p.card.key,p.pos])}
  }
  function auto(teams,seed){
    const draft=new Draft(teams,seed),choose=seedRandom(seed^0x928f2a61);
    while(!draft.complete) {
      const round=draft.draw();
      if(!round)return null;
      const {card,pos}=take(draft.candidates(),choose);
      if(!draft.pick(round.no,card.key,pos))return null;
    }
    return draft;
  }
  function replay(teams,seed,log){
    if(!Array.isArray(log)||log.length!==SIZE)return null;
    const draft=new Draft(teams,seed);
    for(const entry of log){
      if(!Array.isArray(entry)||entry.length!==2||typeof entry[0]!=='string'||typeof entry[1]!=='string')return null;
      const round=draft.draw();
      if(!round||!draft.pick(round.no,...entry))return null;
    }
    return draft.complete?draft:null;
  }
  return {Draft,FIELD,BAT,ARMS,SIZE,auto,replay};
})();
