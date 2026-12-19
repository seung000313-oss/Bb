(function(root){
'use strict';
var prefix='SIG9-WIDGET/1\n';
function mood(rate){return rate==null||!Number.isFinite(rate)||Math.round(Math.abs(rate)*10000)===0?'widget-neutral':rate>0?'happy':'widget-sad';}
function runs(face){
  if(!face||!face.querySelectorAll)return [];
  return Array.from(face.querySelectorAll('rect[x][y][fill]')).slice(0,640).map(function(r){
    return [Number(r.getAttribute('x')),Number(r.getAttribute('y')),Number(r.getAttribute('width')),r.getAttribute('fill')];
  }).filter(function(r){return r.slice(0,3).every(Number.isInteger)&&r[0]>=0&&r[1]>=0&&r[1]<32&&r[2]>0&&r[0]+r[2]<=32&&/^#[0-9a-f]{6}$/i.test(r[3]);});
}
function pct(r){
  if(r==null)return '보유 종목 없음';
  return (mood(r)==='happy'?'+':mood(r)==='widget-sad'?'−':'')+(mood(r)==='widget-neutral'?0:Math.abs(r)*100).toFixed(2)+'%';
}
var alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function link(s,demo){
  var palette=[], rows='';
  (s.face||[]).slice(0,640).forEach(function(r){
    if(!Array.isArray(r)||r.length!==4||!r.slice(0,3).every(Number.isInteger)||r[0]<0||r[1]<0||r[1]>31||r[2]<1||r[0]+r[2]>32||!/^#[0-9a-f]{6}$/i.test(r[3]))return;
    var c=r[3].slice(1).toLowerCase(), n=palette.indexOf(c);
    if(n<0){if(palette.length>=64)return;n=palette.push(c)-1;}
    rows+=alphabet[r[0]]+alphabet[r[1]]+alphabet[r[2]]+alphabet[n];
  });
  var v={v:1,name:s.name,age:s.age,team:s.team,season:s.season,ovr:s.ovr,rate:s.rate,
    role:s.role,metrics:s.metrics,ratings:s.ratings,at:s.at,p:palette.join(''),r:rows};
  return 'scriptable:///run/'+encodeURIComponent('시그니처 나인')+'?'+(demo?'demo=1&':'')+'snapshot='+encodeURIComponent(JSON.stringify(v));
}
var api={prefix:prefix,mood:mood,runs:runs,pct:pct,link:link,
  help:'https://signature-nine-widget.seung000313.chatgpt.site/',
  send:function(s){root.location.href=link(s,false);}};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.NineCareerWidget=api;
})(typeof globalThis==='undefined'?this:globalThis);
