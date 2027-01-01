/* Nine pitch grades, version 1. Data and grades are game estimates unless
 * source metadata explicitly identifies a measured pitch mix. No OVR changes. */
(function(root,factory){
  const api=factory(root);
  if(typeof module==='object'&&module.exports){module.exports=api;try{require('./pitch-grade-registry.js')}catch(e){if(e?.code!=='MODULE_NOT_FOUND')throw e;}}
  root.N9PitchGrade=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(root){
  'use strict';
  const grades=['C','B','A','S'], colors={S:'#b884fa',A:'#ff6269',B:'#f7cd57',C:'#9ca5ae'};
  const delta={S:{control:7,stuff:9},A:{control:3,stuff:4},B:{control:0,stuff:0},C:{control:-2,stuff:-3}};
  const names={ff:'포심',ft:'투심',si:'싱커',fc:'커터',sl:'슬라이더',sw:'스위퍼',cu:'커브',kc:'너클커브',ch:'체인지업',fs:'스플리터',fk:'포크',cc:'서클체인지',sv:'슬러브',kn:'너클볼',pa:'팜볼',sc:'스크루볼',sh:'슈트',gy:'자이로볼',vs:'종슬라이더',ki:'킥체인지업',fz:'프리즈비 슬라이더',up:'업슛',cs:'CS싱커',cl:'CS슬라이더',yp:'YP체인지업',mt:'MS투심',ms:'MS스위퍼'};
  const byName=Object.fromEntries(Object.entries(names).map(([k,v])=>[v,k]));
  const aliases={'직구':'포심','패스트볼':'포심','너클':'너클볼','스플릿':'스플리터','프리즈비슬라이더':'프리즈비 슬라이더','고속슬라이더':'슬라이더'};
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const finite=(v,d)=>typeof v==='number'&&Number.isFinite(v)?v:d;
  const grade=v=>grades.includes(v)?v:'B';
  const id=n=>{if(typeof n!=='string')return null;if(Object.hasOwn(names,n))return n;const a=Object.hasOwn(aliases,n)?aliases[n]:n;return Object.hasOwn(byName,a)?byName[a]:null};
  const label=n=>names[id(n)]||String(n||'');
  const hash=s=>{let h=2166136261;for(const c of String(s))h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0};
  const key=p=>p?.dbId||p?.rankCardKey||p?.id||p?.name||'';
  const records=()=>root.N9PitchGradeRegistry||{};
  function catalog(p){const k=p?.dbId||p?.rankCardKey;return k&&Object.hasOwn(records(),k)?records()[k]:null}
  function normalize(rows){
    if(!rows.length)return [];
    const sum=rows.reduce((s,x)=>s+Math.max(0,finite(x.u,0)),0),raw=rows.map(x=>sum?Math.max(0,finite(x.u,0))*1000/sum:1000/rows.length);
    const u=raw.map(Math.floor),order=raw.map((v,i)=>[v-u[i],i]).sort((a,b)=>b[0]-a[0]||a[1]-b[1]);for(let i=0,left=1000-u.reduce((s,x)=>s+x,0);i<left;){const j=order[i++%order.length][1];u[j]++;} // exact tenth-percent sum
    // A modeled pitch with a listed usage can round to zero; never change confirmed zeros.
    return rows.map((x,i)=>({...x,u:u[i]/10}));
  }
  function modelUsage(p,list){
    const source=String(key(p)),length=list.length;
    const raw=list.map((x,i)=>{const role=p?.role||p?.prole;const w=length-i+(i===0&&role==='RP'?length*.85:0);return {...x,u:Math.max(1,w*(.72+(hash(source+'|'+x.n)%1000)/1000*.56))};});
    return normalize(raw);
  }
  function estimate(p,u){const v=.6*finite(p?.stuff,finite(p?.stats?.stuff,60))+.4*finite(p?.control,finite(p?.stats?.control,60))+(u>=35?8:u>=20?4:u>=10?0:-7);return v>=96?'S':v>=85?'A':v>=69?'B':'C'}
  const clampUsage=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100?v:null;
  function validRows(list){
    if(!Array.isArray(list))return [];
    const seen=new Set(),out=[];
    for(const q of list){const n=typeof q==='string'?label(q):typeof q?.n==='string'?label(q.n):label(q?.id);
      if(!id(n)||seen.has(n))continue;seen.add(n);
      const a=typeof q==='object'&&q!==null?q:{};
      out.push({n,id:id(n),v:typeof a.v==='number'&&Number.isFinite(a.v)&&a.v>=55&&a.v<=180?a.v:null,u:clampUsage(a.u??a.share),g:grades.includes(a.g)?a.g:grades.includes(a.grade)?a.grade:null,source:typeof a.source==='string'?a.source.slice(0,50):null,off:a.off===true||a.off===1,lv:finite(a.lv,null),gameLabel:typeof a.gameLabel==='string'?a.gameLabel.slice(0,30):undefined});
      if(out.length>=6)break;
    }return out;
  }
  // Match the exact card by dbId/rankCardKey only. Current saved/custom
  // repertoire/grade is authoritative and is never refreshed by name.
  function repertoire(p,opts={}){
    let list=validRows(opts.list??p?.pitchRepertoire??p?.arsenal??p?.pitches??p?.ars);
    const known=validRows(catalog(p)?.pitches||catalog(p)||[]);
    if(!opts.custom&&!p?.pitchRepertoire&&known.length){
      if(opts.catalogOnly||!list.length||p?.dbId||p?.rankCardKey){
        // Accept recognized variant names; retain native label if identity's
        // existing arsenal mapped it to a signature one. Preserve custom list.
        list=known.map(x=>({...x,...(list.find(y=>y.n===x.n)?.gameLabel?{gameLabel:list.find(y=>y.n===x.n).gameLabel}:{} )}));
      }
    }
    if(!list.length&&opts.fallback)list=validRows(opts.fallback);
    if(!list.length)return [];
    const has=list.every(q=>q.u!==null)&&list.some(q=>q.u>0);
    list=has?normalize(list):modelUsage(p,list);
    return list.map(q=>({...q,g:q.g||estimate(p,q.u),source:q.source||(has?'game-card':'game-estimate')}));
  }
  const traitFamilies=[
    [/커브/,['12-6','무쇠팔']],
    [/슬라이더|스위퍼|슬러브/,['슬러브?','무등산폭격기']],
    [/포크|스플리터|스플릿/,['조핑크']],
    [/체인지|팜볼/,['경화수월']],
    [/포심|투심|커터|싱커|슈트|직구|업슛/,['뱀직구','파이어볼러']],
    [/커터/,['배트 브레이커']],
    [/^포심$/,['궁수','라이징볼','히밥']],
    [/^(포심|슬라이더)$/,['안장군']],
    [/^(포심|투심)$/,['인천에이스']],
  ];
  const signature=/^(?:CS싱커|CS슬라이더|YP체인지업|MS투심|MS스위퍼|프리즈비 슬라이더|업슛)$/;
  function traitsFor(n){return [...new Set(traitFamilies.filter(([re])=>re.test(n)).flatMap(x=>x[1]))]}
  function effective(p,n,opts={}){
    n=label(n);const row=(Array.isArray(opts.rows)?opts.rows:repertoire(p,opts)).find(x=>x.n===n);
    const base=grade(row?.g),owned=opts.owned??p?.dbTraits??p?.cardTraits??p?.pitchOwnedTraits??[],selected=opts.selected??p?.traitSlots??p?.traits??[],matches=traitsFor(n);
    const allOwned=Array.isArray(owned)?owned:[],allSelected=Array.isArray(selected)?selected:[];
    const locked=signature.test(n)||matches.some(t=>allOwned.includes(t)||p?.careerUnique===t);
    const bonus=!locked&&matches.some(t=>allSelected.includes(t));
    const g=locked?'S':grades[Math.min(3,grades.indexOf(base)+(bonus?1:0))];
    return {grade:g,base,locked,boosted:bonus,...delta[g],color:colors[g]};
  }
  function safeSaved(list){return validRows(list).map(({n,v,u,g,source,off})=>({n,v,u,g:g||'B',source:source||'game-trained',...(off?{off:true}:{})}));}
  const up=g=>grades[Math.min(3,grades.indexOf(grade(g))+1)];
  const down=g=>grades[Math.max(0,grades.indexOf(grade(g))-1)];
  function chips(p,opts={}){
    const rows=repertoire(p,opts);return rows.map(x=>{const e=effective(p,x.n,{...opts,rows});return {...x,...e};});
  }
  function html(p,opts={}){
    return chips(p,opts).map(x=>'<span class="n9-pitch-chip" data-pitch-grade="'+x.grade+'" style="--pitch-ink:'+x.color+'" title="'+x.n+' '+x.grade+'등급 / '+x.u+'%'+(x.off?' / 사용 불가':'')+'"><b>'+x.grade+'</b><span>'+x.n+'</span>'+(opts.usage?'<small>'+x.u+'%</small>':'')+'</span>').join('');
  }
  return Object.freeze({grades,colors,delta,names,id,label,grade,estimate,catalog,repertoire,effective,normalize,modelUsage,safeSaved,up,down,chips,html,hash,signature,traitsFor});
});
