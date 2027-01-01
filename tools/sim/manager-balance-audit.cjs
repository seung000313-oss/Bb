// Actual manager source audit; no engine monkeypatches. 10 matched seeds.
const load=require('./manager-load.cjs');
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:0, sd=a=>Math.sqrt(mean(a.map(v=>(v-mean(a))**2))), q=(a,p)=>a.slice().sort((a,b)=>a-b)[Math.floor((a.length-1)*p)],sum=(a,k)=>a.reduce((s,p)=>s+(p[k]||0),0);
function run(k,seed,mode='season'){
 const {api:A,data,tuning}=load();if(tuning.gap.k!==k||tuning.gap.bat!==9||tuning.gap.pitchBelow!==.80)throw Error('unexpected actual tuning'); const me=A.ids[seed%10], w=A.create(me,'audit-'+seed); const clubNames=Object.fromEntries(data.clubs.map(c=>[c.id,c.short]));
 while(w.fa.d<A.T.fa.days)A.coachMarket(w);A.coachMarket(w);const why=A.openSeason(w);if(why)throw Error(why);
 const initial={}; let B=[],P=[];
 for(const c of A.ids){let all=A.list(w,c), a=all.filter(p=>p.lv===1),line=A.autoLine(w,c).map(x=>w.players[x.id]), rot=w.clubs[c].rot.map(id=>w.players[id]),pen=a.filter(p=>p.isP&&!rot.includes(p)), avg=l=>mean(l.map(A.ovr));
 initial[clubNames[c]]={all:all.length,active:a.length,bat:avg(line),sp:avg(rot),rp:avg(pen),power:A.power(w,c),hitRange:[Math.min(...line.map(A.ovr)),Math.max(...line.map(A.ovr))],pitchRange:[Math.min(...rot.map(A.ovr)),Math.max(...rot.map(A.ovr))],line:line.map(p=>[p.name,Math.round(A.ovr(p)),p.contact,p.power,p.speed]),rot:rot.map(p=>[p.name,Math.round(A.ovr(p)),p.control,p.stuff,p.velo])};
 B.push(...a.filter(p=>!p.isP));P.push(...a.filter(p=>p.isP));}
 if(mode==='roster'){const D=(l,keys)=>Object.fromEntries(keys.map(k=>{let a=l.map(p=>k==='ovr'?A.ovr(p):p[k]);return [k,{low:q(a,.1),median:q(a,.5),high:q(a,.9),sd:sd(a),min:Math.min(...a),max:Math.max(...a)}]}));return {initial,dist:{bat:D(B,['ovr','contact','power','speed']),pit:D(P,['ovr','control','stuff','velo'])}}}
 const tiers={bat:{},pit:{}};let scores=[],matchups={};
 while(w.phase==='season'){const out=A.playDay(w);for(const g of out.games){scores.push([g.hs,g.as]);for(const [c,s,o] of [[g.h,g.hs,g.as],[g.a,g.as,g.hs]]){const n=clubNames[c];if(!matchups[n])matchups[n]={blow:0,close:0};matchups[n].blow+=Math.abs(s-o)>=7;matchups[n].close+=Math.abs(s-o)<=1;}}}
 for(const p of Object.values(w.players)){const p0=p.isP?p.q:p.b;if(!p0)continue;const v=A.ovr(p),tier=v<50?'<50':v<60?'50-59':v<70?'60-69':v<80?'70-79':v<90?'80-89':'90+';const z=tiers[p.isP?'pit':'bat'];const o=z[tier]||(z[tier]={n:0});o.n++;for(const [key,val] of Object.entries(p0))if(typeof val==='number')o[key]=(o[key]||0)+val;}
 const b=Object.values(tiers.bat),p=Object.values(tiers.pit),pa=sum(b,'pa'),ab=sum(b,'ab'),hits=sum(b,'h'),hr=sum(b,'hr'),bb=sum(b,'bb'),hbp=sum(b,'hbp'),sf=sum(b,'sf');const ops=(hits+bb+hbp)/(ab+bb+hbp+sf)+(hits+sum(b,'d2')+2*sum(b,'d3')+3*hr)/ab;
 const table=A.table(w).map(r=>({team:clubNames[r.c||r.id||r.club]||r.c||r.id, ...r}));return {k,seed,me:clubNames[me],initial,table,tiers,metrics:{avg:hits/ab,ops,era:sum(p,'er')*27/sum(p,'outs'),kpct:sum(b,'so')/pa,bbpct:bb/pa,hrpa:hr/pa,sbTeam:sum(b,'sb')/10,rpg:mean(scores.map(s=>(s[0]+s[1])/2)),top:table[0].pct,bottom:table[9].pct,spread:sd(table.map(x=>x.pct)),blow:mean(scores.map(s=>+(Math.abs(s[0]-s[1])>=7))),close:mean(scores.map(s=>+(Math.abs(s[0]-s[1])<=1)))},matchups};
}
if(!isMainThread){try{parentPort.postMessage(run(...workerData))}catch(e){parentPort.postMessage({error:String(e.stack)})}}
else if(process.argv[2]==='roster') console.log(JSON.stringify(run(1.15,0,'roster'),null,2));
else{const fs=require('fs'),jobs=[];for(const k of [1.15])for(let s=0;s<10;s++)jobs.push([k,s]);let left=jobs.length;const out=[];function next(){if(!jobs.length)return;const job=jobs.shift();const w=new Worker(__filename,{workerData:job});w.on('message',r=>{out.push(r);console.log('done',job,r.metrics||r.error);fs.writeFileSync(process.argv[2]||'/tmp/nine-manager-balance-actual.json',JSON.stringify(out));if(--left)next()});w.on('error',console.error);}for(let i=0;i<6;i++)next();}
