/* Independent, offline sports newsroom. Only typed completed results enter this engine. */
(function(root,factory){
  var api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SignatureMatchNews=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  function hash(s){var h=2166136261;for(var c of String(s)){h^=c.codePointAt(0);h=Math.imul(h,16777619);}return h>>>0;}
  function pick(a,k){return a[hash(k)%a.length];}
  function str(s){return typeof s==='string'?s.replace(/[\x00-\x1f\x7f<>·｜]/g,' ').trim().slice(0,100):'';}
  function integer(n){return Number.isInteger(n)&&n>=0&&n<=250;}
  function story(r,sport,seed,team){
    if(!r||!r.id||!integer(r.hs)||!integer(r.as)||!str(r.home)||!str(r.away)||r.home===r.away)return null;
    var h=str(r.home),a=str(r.away),hs=r.hs,as=r.as,score=h+' '+hs+'-'+as+' '+a,
      winner=hs===as?(r.winner!=null&&r.winner===r.homeId?h:r.winner!=null&&r.winner===r.awayId?a:null):hs>as?h:a,
      loser=winner===h?a:h,margin=Math.abs(hs-as),close=margin<=(sport==='five'?4:1),large=margin>=(sport==='five'?15:sport==='eleven'?3:5),
      shut=sport!=='five'&&Math.min(hs,as)===0&&margin>0,own=str(team),key=[seed,r.id,sport].join('|'),date=str(r.date),label=str(r.label),
      verdict=!winner?'draw':own===loser?'loss':'win',term=sport==='five'?'점':sport==='eleven'?'골':'점',
      tail=!winner?'무승부':hs===as?'승부 결정':close?margin+term+' 차 승리':large?'큰 점수 차 승리':margin+term+' 차 승리';
    var headline=winner?pick([winner+', '+loser+'전 '+tail,winner+' '+tail+' ('+Math.max(hs,as)+'-'+Math.min(hs,as)+')',h+'와 '+a+'의 맞대결, '+winner+' 승리'],key+'headline'):pick([h+'와 '+a+', '+hs+'-'+as+' 무승부',h+'와 '+a+' 승부 못 가렸다'],key+'headline');
    var lead=score+'. '+(winner?winner+'의 승리로 기록됐다.':'양 팀은 승패를 가리지 못했다.');
    var detail=hs===as&&winner?'동점 스코어 이후 승자가 결정된 경기다.':!winner?'최종 점수는 동점이다.':shut?(sport==='eleven'?loser+'는 득점 없이 경기를 마쳤다.':loser+'는 무득점에 그쳤다.'):'최종 점수 차는 '+margin+term+'이다.';
    var pool=verdict==='draw'?['비겼네','둘 다 다음 경기에서 이겨야지','승부 못 가린건 아쉽다','결과 보니 아깝네','그래도 진 건 아니네','다음 경기 보자']:verdict==='loss'?['하 이건 아쉽네','다음엔 좀 이기자','점수 보니까 답답하다','오늘은 그냥 기록만 보고 자야겠다','다음 경기 준비 잘했으면','상대팀이 이긴 건 인정해야지']:['와 이겼네','이런 날은 기분 좋다','다음 경기에서도 이겨보자','오늘 결과는 만족함','수고했다 다들','이 맛에 경기 챙겨보지'];
    if(close&&margin>0)pool=pool.concat([margin+term+' 차면 끝까지 긴장됐겠다','점수 차 진짜 적네']);
    else if(large)pool=pool.concat(verdict==='loss'?['이 정도 차이는 좀 아프다','점수 차가 너무 크네']:['점수 차 ㄷㄷ','이 정도 차이로 이기네']);
    if(shut)pool=pool.concat(verdict==='loss'?['득점 하나도 못한 건 아쉽네']:['상대 무득점으로 끝났네']);
    var resultLabel=winner?winner+' '+(hs===as?hs+'-'+as+' 승자 결정':Math.max(hs,as)+'-'+Math.min(hs,as)+' 승리'):h+' '+hs+'-'+as+' '+a+' 무승부';
    var talkTitle=verdict==='draw'?pick([resultLabel+' 아쉽네',resultLabel+' 다음 경기 보자',score+' 비겼구나',resultLabel+' 결과 봄?'],key+'t'):verdict==='loss'?pick([resultLabel+' 하...',resultLabel+' 너무 아쉽다',resultLabel+' 다음 경기 잡자',resultLabel+' 점수 차 뭐냐',resultLabel+' 오늘은 여기까지',resultLabel+' 이걸 지네'],key+'t'):pick([resultLabel+' ㅋㅋ',resultLabel+' 잘했다',resultLabel+' 좋다',resultLabel+' 결과 봤냐',resultLabel+' 다음도 가보자',resultLabel+' 오늘은 기분 좋다'],key+'t');
    var body=score+'\n'+(verdict==='draw'?'다음 경기에서는 승부 났으면 좋겠다':verdict==='loss'?(large?'점수 차가 너무 큰데 다음 경기엔 달라졌으면':'아쉽다 다음 경기는 잡자'):(close?'점수 차 보고 놀랐네':'오늘 결과는 좋네'));
    var used=new Set(),comments=[],n=4+hash(key+'count')%5;
    var replies=verdict==='loss'?['ㅇㅇ 다음 경기 봐야지','결과는 아쉽지','그건 인정']:verdict==='draw'?['그러게 아쉽다','ㅇㅇ 다음 경기 보자','진 건 아니니까']:['ㄹㅇ','다음에도 이겼으면','ㅇㅈ'];
    for(var i=0;i<n;i++){
      var id=r.id+'-c'+i;
      if(i>1&&hash(key+'sticker'+i)%7===0){comments.push({id:id,author:'ㅇㅇ',text:'',sticker:pick(['frog','duck','potato','snail','think'],key+i),virtual:true});continue;}
      var available=pool.filter(function(x){return !used.has(x)&&!body.includes(x)&&!talkTitle.includes(x);});
      if(!available.length)break;
      var t=pick(available,key+i);used.add(t);
      comments.push({id:id,author:pick(['ㅇㅇ','오늘도직관','원정팬','경기다봄','무명'],key+'a'+i),text:t,virtual:true,stance:verdict,likes:hash(key+'l'+i)%19,replies:i===1?[{id:id+'-r',author:'ㅇㅇ',text:pick(replies,key+'r'),virtual:true,replies:[]}]:[]});
    }
    return {id:str(r.id),home:h,away:a,homeId:r.homeId,awayId:r.awayId,score:score,date:date,label:label,verdict:verdict,headline:headline,lead:lead,detail:detail,talkTitle:talkTitle,body:body,comments:comments,views:40+hash(key+'views')%1800,likes:hash(key+'likes')%95};
  }
  function build(rows,sport,seed,team,limit){
    var out=[],seen=new Set();
    for(var r of (Array.isArray(rows)?rows:[]).slice(-250).reverse()){
      var x=story(r,sport,seed,team);if(!x||seen.has(x.id))continue;seen.add(x.id);out.push(x);if(out.length>=Math.min(60,limit||30))break;
    }
    return out;
  }
  return {build:build,story:story};
});
