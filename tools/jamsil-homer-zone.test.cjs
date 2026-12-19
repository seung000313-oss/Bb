const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), vm=require('node:vm'), test=require('node:test');
for (const file of ['index.html','versions/next.html','versions/v10.8.html','versions/v10.8.src.html']) test(file+' Jamsil display shifts without moving its reward zone',()=>{
 const src=fs.readFileSync(path.join(__dirname,'..',file),'utf8');
 const script=src.slice(src.indexOf('const N9_CAR_ZONES='),src.indexOf('// The Grand Tourer stand.'));
 const points=[];
 const c=vm.createContext({PARK:{id:'jamsil'},D2R:Math.PI/180,G:{careerBackdrop:[]},n9FieldView:null,st:{},NOW:0,W:390,
 fence:()=>124,wallH:()=>2.6,clamp:(n,a,b)=>Math.min(b,Math.max(a,n)),poly(){},polyS(){},pt(){return null;},
 P(r,angle,y){points.push(angle);return [r,angle,y]}});
 vm.runInContext(script,c);
 vm.runInContext('n9CarDraw()',c);
 assert.equal(Math.min(...points),7);
 assert.equal(Math.max(...points),12);
 assert(vm.runInContext("n9CarHit({res:'HR',th:0})&&n9CarHit({res:'HR',th:-12})&&n9CarHit({res:'HR',th:12})&&!n9CarHit({res:'HR',th:12.1})",c));
 for(const [park,angle,half] of [['gwangju',17,4.5],['coors',0,5],['comerica',0,5],['chase',-22,5]]){
  c.PARK={id:park};points.length=0;vm.runInContext('n9CarDraw()',c);
  assert.equal(Math.min(...points),angle-half);
  assert.equal(Math.max(...points),angle+half);
 }
});
