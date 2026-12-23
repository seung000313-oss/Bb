/* Player career records: actual public season counts + completed virtual boards.
   Archive packets are bounded and versioned. No user-provided object keys are used. */
(function(root,factory){
  'use strict';
  var api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else{root.CareerCore=root.CareerCore||{};root.CareerCore.playerHistory=api;}
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  var B=['g','pa','ab','h','d2','d3','hr','rbi','r','sb','cs','bb','hbp','sf','sh','so','gidp','wrcPlus','war'];
  var P=['g','gs','outs','w','l','sv','hld','bs','svo','er','r','so','bb','hbp','h','hr','pc','tbf','cg','sho','nh','pg','eraPlus','war','fip'];
  // Compact archives retain raw count fields (including all dependencies for rates).
  // Essential mode omits secondary raw counts only when the save budget is exhausted.
  var CORE_B=B.filter(function(k){return !['war','wrcPlus'].includes(k);});
  var CORE_P=P.filter(function(k){return !['war','eraPlus','fip'].includes(k);});
  var ESS_B=['g','pa','ab','h','d2','d3','hr','rbi','sb','bb','hbp','sf','so'];
  var ESS_P=['g','outs','w','l','sv','hld','er','so','bb','h'];
  var MAX_SEASONS=44, SOFT_ARCHIVE=145000, MAX_ARCHIVE=300000, MAX_RAW=400000, MAX_ROWS=1800, MAX_PACKET=55000, CHUNK=1500, codec=null;
  function configure(c){codec=c;}
  function keys(side){return side==='P'?P:B;}
  function validId(v){return typeof v==='string'&&v.length>0&&v.length<=100&&!/[\x00-\x1f\x7f]/.test(v)&&!['me','__proto__','constructor','prototype'].includes(v);}
  function validTeam(v){return typeof v==='string'&&v.length<=100&&!/[\x00-\x1f\x7f]/.test(v);}
  function num(v,k){return typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1000000&&(['war','wrcPlus','eraPlus','fip'].includes(k)||Number.isInteger(v)&&v>=0)?v:null;}
  function stats(side,xs,fields){var out={};(fields||keys(side)).forEach(function(k,i){var n=num(xs[i],k);if(n!==null)out[k]=n;});return out;}
  function values(side,obj){return keys(side).map(function(k){return num(obj&&obj[k],k);});}
  function b64(u){var s='';for(var i=0;i<u.length;i+=8192)s+=String.fromCharCode.apply(null,u.subarray(i,i+8192));return btoa(s);}
  function bytes(s){var b=atob(s),out=new Uint8Array(b.length);for(var i=0;i<b.length;i++)out[i]=b.charCodeAt(i);return out;}
  function packetOK(p,maxNo){
    return Array.isArray(p)&&(p.length===4||p.length===5&&['c','e'].includes(p[4]))&&Number.isInteger(p[0])&&p[0]>=1&&p[0]<=maxNo&&['kbo','us','jp'].includes(p[1])&&Number.isInteger(p[2])&&p[2]>0&&p[2]<=MAX_RAW&&Array.isArray(p[3])&&p[3].length>0&&p[3].length<=Math.ceil(MAX_PACKET/CHUNK)&&p[3].every(function(s){return typeof s==='string'&&s.length>0&&s.length<=CHUNK&&/^[A-Za-z0-9+/=]+$/.test(s);})&&p[3].join('').length<=MAX_PACKET;
  }
  function packetSize(p){return p[3].join('').length+100;}
  function fields(side,mode){return mode==='e'?(side==='P'?ESS_P:ESS_B):(side==='P'?CORE_P:CORE_B);}
  function numericId(id,side){var m=/^k([1-9]\d{0,8})-([bp])$/.exec(id);return m&&m[2]===side.toLowerCase()?Number(m[1]):null;}
  function put(n,arr){while(n>=128){arr.push((n%128)+128);n=Math.floor(n/128);}arr.push(n);}
  function putString(v,arr){var bs=codec.encode(v);put(bs.length,arr);for(var i=0;i<bs.length;i++)arr.push(bs[i]);}
  function toPacked(rows,mode){
    var arr=[],teams=Array.from(new Set(rows.map(function(r){return r[2];}))).sort();
    if(teams.length>100)return null;
    put(teams.length,arr);teams.forEach(function(t){putString(t,arr);});
    ['B','P'].forEach(function(side){
      teams.forEach(function(team){
        var pool=rows.filter(function(r){return r[0]===side&&r[2]===team;}).sort(function(a,b){
          var x=numericId(a[1],side),y=numericId(b[1],side);if(x!=null&&y!=null)return x-y;if(x!=null)return -1;if(y!=null)return 1;return a[1]<b[1]?-1:a[1]>b[1]?1:0;
        });var prev=0;
        put(pool.length,arr);pool.forEach(function(r){
          var id=numericId(r[1],side);
          if(id!==null){put(id-prev+1,arr);prev=id;}
          else{put(0,arr);putString(r[1],arr);}
          var indices=keys(side);
          fields(side,mode).forEach(function(k){var value=num(r[3][indices.indexOf(k)],k);put(value===null?0:value+1,arr);});
        });
      });
    });return Uint8Array.from(arr);
  }
  function unpack(raw,mode){
    var at=0,out=[];
    function take(){var sum=0,mul=1;for(var i=0;i<5;i++){if(at>=raw.length)throw Error('short archive');var b=raw[at++];sum+=(b&127)*mul;if(b<128)return sum;mul*=128;}throw Error('bad archive varint');}
    function str(){var n=take();if(n>400||at+n>raw.length)throw Error('bad archive string');var v=codec.decode(raw.subarray(at,at+n));at+=n;return v;}
    var count=take(),teams=[];if(count>100)throw Error('too many teams');
    for(var i=0;i<count;i++){var t=str();if(!validTeam(t)||teams.includes(t))throw Error('bad archive team');teams.push(t);}
    ['B','P'].forEach(function(side){
      var seen=new Set();
      teams.forEach(function(team){
        var n=take(),prev=0;if(n>MAX_ROWS||out.length+n>MAX_ROWS)throw Error('too many players');
        for(var j=0;j<n;j++){
          var token=take(), id;
          if(token){prev+=token-1;if(prev<1||prev>999999999)throw Error('bad archive id');id='k'+prev+'-'+side.toLowerCase();}
          else id=str();
          if(!validId(id)||seen.has(id))throw Error('bad archive player');seen.add(id);
          var ks=keys(side),cols=fields(side,mode),values=ks.map(function(){return null;});
          cols.forEach(function(k){var v=take();if(v>1000001)throw Error('bad archive stat');values[ks.indexOf(k)]=v===0?null:v-1;});
          out.push([side,id,team,values]);
        }
      });
    });
    if(at!==raw.length)throw Error('extra archive bytes');
    return out;
  }
  function decodePacket(p){
    if(!codec||!packetOK(p,999))return null;
    try{
      var raw=codec.inflate(bytes(p[3].join('')),p[2]+1);
      if(raw.length!==p[2])return null;
      var rows=p[4]?unpack(raw,p[4]):JSON.parse(codec.decode(raw));
      if(!Array.isArray(rows)||rows.length>MAX_ROWS)return null;
      var seen=new Set();
      for(var i=0;i<rows.length;i++){
        var r=rows[i];
        if(!Array.isArray(r)||r.length!==4||!['B','P'].includes(r[0])||!validId(r[1])||!validTeam(r[2])||!Array.isArray(r[3])||r[3].length!==keys(r[0]).length||seen.has(r[0]+':'+r[1]))return null;
        seen.add(r[0]+':'+r[1]);
        r[3]=r[3].map(function(v,j){return num(v,keys(r[0])[j]);});
      }
      return rows;
    }catch(e){return null;}
  }
  function compact(p,mode){
    if(p[4]===mode||p[4]==='e')return p;
    try{
      var rows=decodePacket(p);if(!rows)return p;
      var raw=toPacked(rows,mode);if(!raw||raw.length>MAX_RAW)return p;
      var value=b64(codec.deflate(raw));
      if(value.length>MAX_PACKET||value.length>=p[3].join('').length)return p;
      return [p[0],p[1],raw.length,value.match(new RegExp('.{1,'+CHUNK+'}','g')),mode];
    }catch(e){return p;}
  }
  function clean(input,maxNo,budget){
    var seen=new Set(),out=[];
    budget=Math.min(MAX_ARCHIVE,Number.isFinite(budget)?Math.max(0,budget):MAX_ARCHIVE);
    (Array.isArray(input)?input:[]).slice(-MAX_SEASONS).filter(function(p){return packetOK(p,maxNo);}).sort(function(a,b){return a[0]-b[0];}).forEach(function(p){
      if(seen.has(p[0]))return;seen.add(p[0]);var copy=p.slice();copy[3]=p[3].slice();out.push(copy);
    });
    var size=out.reduce(function(n,p){return n+packetSize(p);},0);
    // Oldest first; preserve advanced stats for recent seasons when possible. Compact above the soft size, drop boards only above the budget.
    var soft=Math.min(SOFT_ARCHIVE,budget);
    ['c','e'].forEach(function(mode){
      for(var i=0;i<out.length&&size>soft;i++){
        var old=out[i],next=compact(old,mode);
        size+=packetSize(next)-packetSize(old);out[i]=next;
      }
    });
    while(size>budget&&out.length)size-=packetSize(out.shift());
    return out;
  }
  function snapshot(board,seasonNo,league,identify,teamLabel){
    if(!codec||!board||!board.games||!Number.isInteger(seasonNo)||seasonNo<1)return null;
    var out=[];
    ['B','P'].forEach(function(side){
      var seen=new Set();
      (board[side==='P'?'pit':'bat']||[]).forEach(function(r){
        if(!r||r.id==='me'||!r.stats||!r.stats.g)return;
        var id=identify(r.id,side),team=teamLabel(r.team);
        if(!validId(id)||!validTeam(team)||seen.has(id))return;
        seen.add(id);out.push([side,id,team,values(side,r.stats)]);
      });
    });
    if(!out.length||out.length>MAX_ROWS)return null;
    var raw=codec.encode(JSON.stringify(out));if(raw.length>MAX_RAW)return null;
    var value=b64(codec.deflate(raw));if(value.length>MAX_PACKET)return null;
    return [seasonNo,league,raw.length,value.match(new RegExp('.{1,'+CHUNK+'}','g'))];
  }
  function read(p,id,side){
    if(!validId(id))return null;
    var rows=decodePacket(p);if(!rows)return null;
    var matches=rows.filter(function(r){return r[0]===side&&r[1]===id;});
    if(matches.length!==1)return null;
    var r=matches[0];return {season:p[0],team:r[2],stats:stats(side,r[3]),source:'virtual',done:true,compact:!!p[4]};
  }
  // 은퇴 선수와 함께 남기는 시즌별 순위표: { v, b: 시즌 묶음, n: 이름표 [원래 크기, 조각] }. 이름표는 선수 번호 → 이름.
  var MAX_NAMES=20000, NAME_MAX=40;
  var ADV={B:['wrcPlus','war'],P:['eraPlus','war']};
  function validName(v){return typeof v==='string'&&v.length>0&&v.length<=NAME_MAX&&!/[\x00-\x1f\x7f]/.test(v);}
  function archive(history,nameOf){
    if(!codec)return null;
    // 순위표 화면에 나오는 항목은 핵심 기록(e)에 다 있고 고급 지표는 다시 계산하므로 가장 작은 형식으로 둔다
    var names=[],seen=new Set(),packets=clean(history,999).map(function(p){return compact(p,'e');}).filter(function(p){
      var rows=decodePacket(p);if(!rows)return false;
      rows.forEach(function(r){
        if(seen.has(r[1])||names.length>=MAX_NAMES)return;seen.add(r[1]);
        var n=nameOf(r[1],r[0],p[1]);if(validName(n))names.push([r[1],n]);
      });return true;
    });
    if(!packets.length)return null;
    var raw=codec.encode(JSON.stringify(names));if(raw.length>2*MAX_RAW)return null;
    return {v:2,b:packets,n:[raw.length,b64(codec.deflate(raw)).match(new RegExp('.{1,'+CHUNK+'}','g'))]};
  }
  // 저장된 묶음 검증. 모양이 어긋나면 null
  // 은퇴 선수와 함께 저장하는 묶음 { v: 2, f: 1, b, n }. 관심 선수로 고른 선수의 기록만 b에 남기고,
  // 리그 전체가 있어야 나오는 값(고급 지표·리그 순위)은 저장할 때 계산해 n에 이름표와 함께 둔다.
  // rowsOf(시즌) → { B: [{ id, team, name, stats, ranks: { 항목: 순위 } }], P: [...] } (내 선수 줄은 id 'me')
  function followArchive(history,keep,rowsOf){
    if(!codec)return null;
    var packets=[],seasons=[],names=[],seen=new Set();
    clean(history,999).forEach(function(p){
      var rows=decodePacket(p),got=rows&&rowsOf(p[0]);if(!got)return;
      rows=rows.filter(function(r){return keep(r[1]);});
      if(rows.length){
        var raw=toPacked(rows,'e');if(!raw)return;
        packets.push([p[0],p[1],raw.length,b64(codec.deflate(raw)).match(new RegExp('.{1,'+CHUNK+'}','g')),'e']);
      }
      var side={};['B','P'].forEach(function(s){
        side[s]=got[s].filter(function(r){return r.id==='me'||keep(r.id);}).map(function(r){
          if(r.id!=='me'&&!seen.has(r.id)&&validName(r.name)){seen.add(r.id);names.push([r.id,r.name]);}
          return [r.id,ADV[s].map(function(k){return num(r.stats[k],k);}),Object.keys(r.ranks).map(function(k){return [k,r.ranks[k]];})];
        });
      });
      seasons.push([p[0],p[1],side.B,side.P]);
    });
    if(!seasons.length)return null;
    var text=codec.encode(JSON.stringify({names:names,seasons:seasons}));if(text.length>2*MAX_RAW)return null;
    return {v:2,f:1,b:packets,n:[text.length,b64(codec.deflate(text)).match(new RegExp('.{1,'+CHUNK+'}','g'))]};
  }
  // 저장된 값은 믿지 않는다: 형식이 맞는 줄만 받는다
  function openFollow(list){
    var out=new Map();
    (Array.isArray(list)?list:[]).slice(0,MAX_SEASONS).forEach(function(s){
      if(!Array.isArray(s)||!Number.isInteger(s[0])||s[0]<1||s[0]>999||!['kbo','us','jp'].includes(s[1])||out.has(s[0]))return;
      var side={league:s[1],B:new Map(),P:new Map()};
      ['B','P'].forEach(function(k,i){(Array.isArray(s[2+i])?s[2+i]:[]).slice(0,MAX_ROWS).forEach(function(r){
        if(!Array.isArray(r)||r[0]!=='me'&&!validId(r[0])||!Array.isArray(r[1])||!Array.isArray(r[2]))return;
        var ranks=new Map();r[2].slice(0,60).forEach(function(x){if(Array.isArray(x)&&typeof x[0]==='string'&&/^[a-zA-Z0-9]{1,12}$/.test(x[0])&&Number.isInteger(x[1])&&x[1]>0&&x[1]<=MAX_ROWS)ranks.set(x[0],x[1]);});
        side[k].set(r[0],{adv:stats(k,r[1],ADV[k]),ranks:ranks});
      });});
      out.set(s[0],side);
    });
    return out;
  }
  function openArchive(v){
    if(!codec||!v||typeof v!=='object'||!Array.isArray(v.n)||!Number.isInteger(v.n[0])||v.n[0]<2||v.n[0]>2*MAX_RAW||!Array.isArray(v.n[1]))return null;
    var follow=v.f===1,packets=clean(v.b,999),names=new Map(),only=null;if(!packets.length&&!follow)return null;
    if(v.n[1].length>200||!v.n[1].every(function(s){return typeof s==='string'&&s.length<=CHUNK&&/^[A-Za-z0-9+/=]+$/.test(s);}))return null;
    try{
      var raw=codec.inflate(bytes(v.n[1].join('')),v.n[0]+1);if(raw.length!==v.n[0])return null;
      var list=JSON.parse(codec.decode(raw));
      if(follow){only=openFollow(list&&list.seasons);if(!only.size)return null;list=list.names;}
      if(!Array.isArray(list)||list.length>MAX_NAMES)return null;
      list.forEach(function(x){if(Array.isArray(x)&&validId(x[0])&&validName(x[1]))names.set(x[0],x[1]);});
    }catch(e){return null;}
    return {packets:packets,names:names,follow:only,seasons:only?Array.from(only.keys()).sort(function(a,b){return a-b;}):packets.map(function(p){return p[0];}),
      league:function(no){var p=packets.find(function(x){return x[0]===no;});return only?only.has(no)?only.get(no).league:null:p?p[1]:null;}};
  }
  // 한 시즌 순위표. o: { row 내 시즌 기록, own 내 팀 이름, games 팀당 경기 수, advanced 고급 지표 계산 }. 팀은 이름으로 구분한다.
  function archiveBoard(a,no,o){
    var p=a&&a.packets.find(function(x){return x[0]===no;}),rows=p&&decodePacket(p),only=a&&a.follow&&a.follow.get(no);
    if(only)rows=rows||[];
    if(!rows||a.follow&&!only)return null;
    var out={games:o.games,teams:Object.create(null),bat:[],pit:[],league:only?only.league:p[1],follow:!!only};
    ['B','P'].forEach(function(side){
      var list=side==='P'?out.pit:out.bat,used=new Set(only?fields(side,'e'):[]);
      rows.forEach(function(r){
        if(r[0]!==side)return;
        var s=stats(side,r[3]);Object.keys(s).forEach(function(k){used.add(k);});
        out.teams[r[2]]=o.games;list.push({id:r[1],historyId:r[1],name:a.names.get(r[1])||'이름 없음',team:r[2],stats:s});
      });
      if(only)list.forEach(function(r){var x=only[side].get(r.id);if(x)Object.assign(r.stats,x.adv);r.ranks=x?x.ranks:new Map();});
      if(o.advanced||only)(side==='P'?['eraPlus','war']:['wrcPlus','war']).forEach(function(k){used.add(k);});
      var mine=o.row&&o.row[side==='P'?'pit':'bat'];
      // 다른 선수에게 없는 항목은 내 선수에게도 넣지 않는다(시즌 중 순위표와 같은 열)
      if(mine&&mine.g>0&&o.own){out.teams[o.own]=o.games;list.push({id:'me',name:null,team:o.own,stats:stats(side,Array.from(used,function(k){return mine[k];}),Array.from(used)),ranks:only?(only[side].get('me')||{ranks:new Map()}).ranks:undefined});}
    });
    if(o.advanced&&!only)o.advanced(out);
    return out;
  }
  function actualRows(doc,id,side,cutoff){
    if(!doc||doc.schema!=='sig-kbo-career-history-v1'||!Number.isInteger(cutoff)||!/^k\d+-[bp]$/.test(id))return [];
    var cols=doc.columns&&doc.columns[side], rows=doc.players&&doc.players[id],seen=new Set();
    if(!Array.isArray(cols)||!Array.isArray(rows))return [];
    return rows.reduce(function(out,r){
      if(!Array.isArray(r)||!Number.isInteger(r[0])||r[0]<1982||r[0]>2026||r[0]>=cutoff||seen.has(r[0])||!validTeam(r[1]))return out;
      seen.add(r[0]);out.push({year:r[0],team:r[1],stats:stats(side,r.slice(3),cols),source:'actual',done:true});return out;
    },[]);
  }
  function series(o){
    var side=o.side,id=o.id,state=o.state||{},no=state.seasonNo||1,debut=Number.isInteger(state.debutYear)?state.debutYear:null;
    var rows=o.league==='kbo'&&debut!==null?actualRows(o.actual,id,side,debut):[];
    var missing=0;
    if(o.me){
      (state.records||[]).forEach(function(r){
        var s=r&&r[side==='P'?'pit':'bat'];
        if(!s||!s.g)return;
        rows.push({season:r.season,year:r.year||(debut!==null?debut+r.season-1:null),team:r.teamLabel||o.teamName(r.team),stats:stats(side,values(side,s)),source:'virtual',done:true});
      });
    }else{
      var packets=clean(state.rankHistory,no);
      var past=state.timelineComplete?no:no-1;
      for(var i=1;i<=past;i++){
        var p=packets.find(function(x){return x[0]===i;});
        if(!p){missing++;continue;}
        if(p[1]!==o.league)continue;
        var r=read(p,id,side);if(r){r.year=debut!==null?debut+i-1:null;rows.push(r);}
      }
    }
    if(o.current&&o.current.g&&!rows.some(function(r){return r.season===no;})){
      rows.push({season:no,year:debut!==null?debut+no-1:null,team:o.currentTeam,stats:stats(side,values(side,o.current)),source:'virtual',done:state.timelineComplete===true});
    }
    return {rows:rows.sort(function(a,b){return (a.year||a.season)-(b.year||b.season);}),missing:missing};
  }
  function decorate(s,side,record){
    var rates=side==='P'?record.pitcherRates(s):record.batterRates(s),out=Object.assign({},s);
    var needed=side==='P'?{ip:['outs'],era:['er','outs'],whip:['bb','h','outs'],k9:['so','outs'],kbb:['so','bb'],wpct:['w','l'],bbhbp:['bb','hbp']}:
      {tb:['h','d2','d3','hr'],avg:['ab','h'],obp:['ab','h','bb','hbp','sf'],slg:['ab','h','d2','d3','hr'],ops:['ab','h','bb','hbp','sf','d2','d3','hr'],babip:['ab','h','so','hr','sf']};
    Object.keys(rates).forEach(function(k){if(needed[k]&&needed[k].every(function(n){return Number.isFinite(s[n]);}))out[k]=rates[k];});
    return out;
  }
  function total(rows,side,record){
    var s={};
    keys(side).forEach(function(k){
      if(['wrcPlus','eraPlus','fip'].includes(k))return;
      if(rows.length&&rows.every(function(r){return Number.isFinite(r.stats[k]);}))s[k]=rows.reduce(function(n,r){return n+r.stats[k];},0);
    });
    if(Number.isFinite(s.war))s.war=Math.round(s.war*100)/100;
    return decorate(s,side,record);
  }
  return {configure:configure,clean:clean,snapshot:snapshot,read:read,archive:archive,followArchive:followArchive,openArchive:openArchive,archiveBoard:archiveBoard,actualRows:actualRows,series:series,decorate:decorate,total:total};
});
