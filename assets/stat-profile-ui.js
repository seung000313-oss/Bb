/* Shared, presentation-only helpers. No database access or save mutation. */
(function(root){
  'use strict';
  var COLORS=Object.freeze({mint:'#76e4c9',green:'#80d27b',yellow:'#f0d26a',orange:'#f3a064',red:'#ff7777',unknown:'#a6b1a9'});
  var isNum=function(x){return typeof x==='number'&&Number.isFinite(x);};
  var esc=function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});};
  var clamp=function(x,a,b){return Math.max(a,Math.min(b,x));};
  var script=root.document&&root.document.currentScript;
  var css=script&&script.src?new URL('stat-profile.css'+new URL(script.src).search,script.src).href:'assets/stat-profile.css';
  function score(label,value){if(!isNum(value))return null;return /^구속$|^velo$/i.test(String(label).trim())?Math.round(clamp(20+(Math.round(value)-130)*79/30,20,99)):value;}
  function tier(s){return !isNum(s)?'unknown':s>=90?'mint':s>=80?'green':s>=70?'yellow':s>=60?'orange':'red';}
  function color(s){return COLORS[tier(s)];}
  function fmt(v){return isNum(v)?String(Math.round(v*10)/10):'—';}
  function number(v,s){var z=arguments.length>1?s:v;return '<span class="n9-stat-number" data-tier="'+tier(z)+'">'+esc(fmt(v))+'</span>';}
  function row(label,value,opts){
    opts=opts||{};var velo=/^구속$|^velo$/i.test(String(label).trim())||opts.unit==='km/h',z=velo?score('구속',value):isNum(opts.score)?opts.score:score(label,value),t=tier(z),extra=opts.extra;
    var unit=opts.unit||(String(label)==='구속'?'km/h':'');
    var val=fmt(value),width=isNum(z)?clamp(z,0,100):0,delta=typeof extra==='number'?(extra>0?'up':extra<0?'down':''):typeof extra==='string'&&/^[-+]/.test(extra)?(extra[0]==='+'?'up':'down'):'';
    var ex=typeof extra==='number'?(extra>0?'+'+extra:String(extra)):extra;
    return '<div class="n9-stat-row" data-tier="'+t+'" data-score="'+(isNum(z)?z:'')+'"'+(extra!=null?' data-extra="true"':'')+'>'+
      '<span class="n9-stat-name">'+esc(label)+'</span><span class="n9-stat-track" aria-hidden="true"><span class="n9-stat-fill" style="--n9-stat-width:'+width+'%"></span></span>'+
      '<strong class="n9-stat-value"'+(unit==='km/h'&&isNum(z)?' title="'+esc('구속 환산 점수 '+z)+'"':'')+'>'+esc(val)+(isNum(value)&&unit?'<small class="n9-stat-unit">'+esc(unit)+'</small>':'')+'</strong>'+
      (extra!=null?'<span class="n9-stat-extra"'+(delta?' data-delta="'+delta+'"':'')+'>'+esc(ex)+'</span>':'')+'</div>';
  }
  function rating(label,value,opts){
    opts=opts||{};var z=isNum(opts.score)?opts.score:value,cls=opts.className?' '+esc(opts.className):'';
    return '<div class="n9-stat-rating'+cls+'" data-tier="'+tier(z)+'"><span class="n9-stat-rating-label">'+esc(label)+'</span>'+
      '<strong class="n9-stat-rating-value">'+esc(fmt(value))+'</strong>'+(opts.note!=null?'<span class="n9-stat-rating-note">'+esc(opts.note)+'</span>':'')+'</div>';
  }
  function group(label,rowsHTML,opts){opts=opts||{};return '<section class="n9-stat-group"><div class="n9-stat-group-head"><h3 class="n9-stat-group-title">'+esc(label)+'</h3>'+(opts.hint?'<span class="n9-stat-group-hint">'+esc(opts.hint)+'</span>':'')+'</div>'+String(rowsHTML||'')+'</section>';}
  function mount(parent){
    if(!parent)return false;
    var d=parent.ownerDocument||root.document, r=parent.getRootNode?parent.getRootNode():d;
    if(!r||!d)return false;
    if(r.nodeType!==9 && r.nodeType!==11)r=d;
    var holder=r.nodeType===9?(r.head||r.documentElement):r;
    if(!holder||!holder.querySelector||!d.createElement)return false;
    if(!holder.querySelector('link[data-n9-stat-css]')){
      var l=d.createElement('link');l.rel='stylesheet';l.href=css;l.setAttribute('data-n9-stat-css','');holder.appendChild(l);
    }return true;
  }
  function append(parent,html){
    mount(parent);var d=parent.ownerDocument||root.document,t=d.createElement('template');t.innerHTML=html;var n=t.content.firstElementChild;
    parent.appendChild(n);return n;
  }
  function appendRow(parent,label,value,opts){return append(parent,row(label,value,opts));}
  function appendRating(parent,label,value,opts){return append(parent,rating(label,value,opts));}
  function appendGroup(parent,label,opts){return append(parent,group(label,'',opts));}
  function paint(element,value,s){if(!element)return element;mount(element);element.classList.add('n9-stat-number');element.dataset.tier=tier(arguments.length>2?s:value);return element;}
  root.N9StatUI=Object.freeze({COLORS:COLORS,score:score,tier:tier,color:color,number:number,row:row,rating:rating,group:group,mount:mount,appendRow:appendRow,appendRating:appendRating,appendGroup:appendGroup,paint:paint});
  if(typeof module==='object'&&module.exports)module.exports=root.N9StatUI;
})(typeof window!=='undefined'?window:globalThis);
