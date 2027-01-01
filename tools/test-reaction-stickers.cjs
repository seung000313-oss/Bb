/* Shared image-only reaction asset regression. Run: node --test tools/test-reaction-stickers.cjs */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=(p)=>fs.readFileSync(path.join(root,p),'utf8');
const context=vm.createContext({});
vm.runInContext(read('signature-sports/app/reaction-stickers.js'),context);
const S=context.SignatureReactionStickers;
test('all 32 sticker IDs provide unique safe SVG images with descriptive accessible text',()=>{
 const ids=Array.from(S.ids);
 assert.equal(ids.length,32);
 assert.equal(new Set(ids).size,32);
 const sources=ids.map(id=>{
   assert.equal(S.has(id),true);
   assert.ok(S.describe(id).length>0);
   const src=S.src(id);assert.match(src,/^data:image\/svg\+xml;charset=utf-8,/);
   const svg=decodeURIComponent(src.split(',')[1]);
   assert.match(svg,/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 96 96"/);
   assert.doesNotMatch(svg,/<(?:script|foreignObject|image|text)\b|\b(?:href|src|onload|onclick)\s*=|<a\b/i);
   return src;
 });
 assert.equal(new Set(sources).size,ids.length);
});
test('unknown, hostile and prototype sticker IDs cannot inject URLs or markup',()=>{
 for(const id of [null,0,'__proto__','constructor','<svg onload=alert(1)>','https://example.test/a.svg','data:image/svg+xml,...']){
   assert.equal(S.has(id),false);
   assert.equal(S.src(id),'');
   assert.equal(S.describe(id),'');
 }
});
test('each community generator and both renderer entrypoints agree on shared image-only data contract',()=>{
 for(const p of ['career/core/news.js','signature-sports/core/career/community.mjs']){
  const m=read(p).match(/\bSTICKERS\s*=\s*\[([^\]]+)\]/);
  assert.ok(m,p);
  const ids=m[1].match(/'([^']+)'/g).map(x=>x.slice(1,-1));
  assert.deepEqual(ids,Array.from(S.ids),p);
 }
 assert.match(read('career/ui/app.js'),/data-sticker/);
 assert.match(read('signature-sports/app/screens/community.mjs'),/data-sticker/);
 assert.doesNotMatch(read('career/ui/app.js'),/if\(c\.emoji/);
});
