'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const from=src.indexOf('const N9_HR_BAT_CAM_SECS='),to=src.indexOf('function n9HrActorVisible',from);
assert(from>=0&&to>from);
function fixture(){
  const c=vm.createContext({G:{},NET:{on:false},MODE:'game',SPD2:false,n9FieldView:false,NOW:30.25,
    st:{swung:true,mode:'inplay',ballAnim:'hit',hitT0:30,hit:{res:'HR'}},reduced:false});
  vm.runInContext('window={matchMedia:()=>({matches:reduced})};'+src.slice(from,to),c);
  return s=>vm.runInContext(s,c);
}
test('only confirmed over-fence results take the brief angle, including poles and splashes',()=>{
  const e=fixture();
  for(const h of [{res:'HR'},{res:'HR',pole:4},{res:'HR',splash:true}]){
    assert.equal(e('n9HrBatCamAt('+JSON.stringify(h)+',.32)'),true);
    assert.equal(e('n9HrBatCamAt('+JSON.stringify(h)+',.54)'),false);
  }
  for(const h of [null,{res:'3B',ipr:true},{res:'HR',ipr:true},{res:'HR',err:true},{res:'HR',iff:true},{res:'OUT'},{res:'1B'}]){
    assert.equal(e('n9HrBatCamAt('+JSON.stringify(h)+',.2)'),false);
  }
  assert.equal(e('n9HrBatCamAt({res:"HR"},-.001)'),false);
});
test('the local mobile visual has no effect on simulation, PvP, fast-forward or reduced motion',()=>{
  for(const s of ['NET.on=true','MODE="pvp"','MODE="cpu"','SPD2=true','n9FieldView=true','reduced=true','st.mode="post"','st.swung=false','st.ballAnim="foul"','G=null']){
    const e=fixture();
    assert.equal(e('n9HrBatCam()'),true);
    assert.equal(e(s+';n9HrBatCam()'),false,s);
  }
  assert.equal(fixture()('n9HrBatCam();st.hitT0'),30);
});
test('shot visibility allows a body crossing a frame edge but not outside or behind it',()=>{
  const cut=src.indexOf('function n9HrActorVisible'),end=src.indexOf('function n9HrBatCamera',cut);
  const c=vm.createContext({W:390,H:522,pt:([x,y,z])=>z<0?null:{x,y:490-y*20}});
  vm.runInContext(src.slice(cut,end),c);
  for(const [x,z,visible] of [[195,1,true],[-12,1,true],[400,1,true],[-20,1,false],[410,1,false],[100,-1,false]]){
    assert.equal(vm.runInContext('n9HrActorVisible('+JSON.stringify([x,0,z])+')',c),visible);
  }
});
