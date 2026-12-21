#!/usr/bin/env node
'use strict';
// Data-only validator. Prints the inbox shape; does not write, commit, or deploy.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const codec=require('../studio/forms/form-link.js');
const norm=s=>String(s).replace(/^'?\d{2,4}\s+/,'').replace(/\(.*\)$/,'').replace(/\s+/g,'').trim();
function validate(url){
 const code=fs.readFileSync(path.join(root,'index.html'),'utf8');
 const spec=JSON.parse(code.match(/const FM_SPEC=(\{[^\n]+\});/)[1]);
 const p=codec.decode(url,spec);
 const data=JSON.parse(fs.readFileSync(path.join(root,'studio/forms/cards.json'),'utf8'));
 const cards=data.map(([team,name,role,hand,arm,id])=>({team,name,type:role==='P'?'p':'b',key:id||JSON.stringify([team,name,role==='P'?'P':'B'])}));
 const card=codec.match(p,cards,{key:c=>c.key,name:c=>norm(c.name),type:c=>c.type});
 if(!card.key.startsWith('sp:')){
   const db=JSON.parse(fs.readFileSync(path.join(root,'data/player-db.json'),'utf8'));
   if(db.players.filter(x=>x.dbId===card.key&&x.name===card.name&&x.team===card.team&&!!x.isP===(card.type==='p')).length!==1)throw new Error('선수 DB와 카드가 일치하지 않아요.');
 }
 // Explicitly selecting a name scope isn't authorization to alter unrelated homonymous records.
 const matches=p.scope==='name'?cards.filter(c=>c.type===p.type&&norm(c.name)===p.key).map(c=>({key:c.key,label:c.name,team:c.team})):[];
 const {card:cardKey,...inbox}=p;
 return {target:{card:cardKey,label:card.name,team:card.team,type:card.type},scope:p.scope,matchingCards:matches,inbox};
}
if(require.main===module){
 try{const input=fs.readFileSync(0,'utf8').trim();process.stdout.write(JSON.stringify(validate(input),null,2)+'\n')}
 catch(e){process.stderr.write('확인 실패: '+e.message+'\n');process.exitCode=1}
}
module.exports={validate};
