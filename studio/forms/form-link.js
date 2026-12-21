/* Versioned, data-only share links. URL fragments are not sent to the server. */
(function(root,build){
  const codec=build();
  if(typeof module==='object'&&module.exports)module.exports=codec;
  else root.NineFormLink=codec;
})(globalThis,()=>{
  'use strict';
  const URL_BASE='https://seung000313-oss.github.io/Bb/studio/forms/';
  const LIMIT=4096, fields=['v','scope','key','card','label','type','form'];
  const fail=()=>{throw new Error('고유 폼 링크의 선수·범위 또는 조정값이 올바르지 않아요.');};
  const record=o=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.getPrototypeOf(o)===Object.prototype;
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const field=(s,max)=>typeof s==='string'&&s.length>0&&s.length<=max&&!/[\x00-\x1f\x7f]/.test(s)&&!['__proto__','constructor','prototype'].includes(s);
  function check(p,spec){
    if(!record(p)||Object.keys(p).length!==fields.length||fields.some(k=>!own(p,k))||p.v!==1||
      !['card','name'].includes(p.scope)||!['b','p'].includes(p.type)||!field(p.key,120)||
      !field(p.card,120)||!field(p.label,80)||(p.scope==='card'&&p.key!==p.card)||
      (p.scope==='name'&&p.key.length>40)||!record(p.form))fail();
    const s=spec[p.type],keys=Object.keys(p.form);let changed=false;
    if(!keys.length||keys.some(k=>!own(s,k)))fail();
    for(const k of keys){
      const rules=s[k],v=p.form[k],a=rules.length===1?[v]:v;
      if(!Array.isArray(a)||a.length!==rules.length||a.some((n,i)=>typeof n!=='number'||!Number.isFinite(n)||n<rules[i][0]||n>rules[i][1]))fail();
      if(a[0]!==0)changed=true;
    }
    if(!changed)fail();
    return p;
  }
  function encode(p,spec){
    const s=URL_BASE+'#form='+encodeURIComponent(JSON.stringify(check(p,spec)));
    if(s.length>LIMIT)fail();
    return s;
  }
  function decode(input,spec){
    if(typeof input!=='string'||input.length>LIMIT||!input.startsWith(URL_BASE+'#form='))fail();
    const data=input.slice(URL_BASE.length+6);
    if(!data||data.includes('&')||data.includes('#'))fail();
    return check(JSON.parse(decodeURIComponent(data)),spec);
  }
  function match(p,cards,helpers){
    const hits=cards.filter(c=>helpers.key(c)===p.card&&helpers.type(c)===p.type);
    if(hits.length!==1||hits[0].name!==p.label)fail();
    const card=hits[0];
    if(p.key!==(p.scope==='card'?helpers.key(card):helpers.name(card)))fail();
    return card;
  }
  return Object.freeze({URL_BASE,encode,decode,match});
});
