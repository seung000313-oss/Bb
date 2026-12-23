'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const from=src.indexOf('const N9_HR_BAT_CAM_SECS='),to=src.indexOf('function n9HrActorVisible',from);
assert(from>=0&&to>from);
function fixture(){
  const c=vm.createContext({G:{},NET:{on:false},MODE:'game',SPD2:false,n9FieldView:false,NOW:30.25,
    st:{swung:true,mode:'inplay',ballAnim:'hit',hitT0:30,hitVisualT0:30,hit:{res:'HR'}},reduced:false});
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
  for(const s of ['NET.on=true','MODE="pvp"','MODE="cpu"','n9FieldView=true','reduced=true','st.mode="post"','st.swung=false','st.ballAnim="foul"','G=null']){
    const e=fixture();
    assert.equal(e('n9HrBatCam()'),true);
    assert.equal(e(s+';n9HrBatCam()'),false,s);
  }
  assert.equal(fixture()('n9HrBatCam();st.hitT0'),30);
});
test('the same camera window holds at 1×, 2× and when switching mid-play',()=>{
  const w=src.slice(src.indexOf('function warpInplay(){'),src.indexOf('\n',src.indexOf('function warpInplay(){')));
  assert.match(src,/st\.hit=o;st\.hitT0=NOW;st\.hitVisualT0=NOW/);
  for(const modes of [[false,false,false],[true,true,true],[false,true,false]]){
    const e=fixture();e('let _wN=30;st.until=33;'+w);
    for(let i=0;i<30;i++){
      const now=30.001+(i+1)*.02;
      assert.equal(e(`NOW=${now};SPD2=${modes[Math.floor(i/10)]};warpInplay();n9HrBatCam()`), (i+1)*.02<.54);
    }
    assert.equal(e('st.hitVisualT0'),30);
    if(modes.includes(true))assert.ok(e('st.hitT0<30&&st.until<33'));
    else assert.equal(e('st.hitT0'),30);
  }
});
test('shot visibility allows a body crossing a frame edge but not outside or behind it',()=>{
  const cut=src.indexOf('function n9HrActorVisible'),end=src.indexOf('function n9HrBatCamera',cut);
  const c=vm.createContext({W:390,H:522,pt:([x,y,z])=>z<0?null:{x,y:490-y*20}});
  vm.runInContext(src.slice(cut,end),c);
  for(const [x,z,visible] of [[195,1,true],[-12,1,true],[400,1,true],[-20,1,false],[410,1,false],[100,-1,false]]){
    assert.equal(vm.runInContext('n9HrActorVisible('+JSON.stringify([x,0,z])+')',c),visible);
  }
});
test('catcher is drawn from behind, mirrored and in reverse depth order, when the camera is behind home',()=>{
 const c=vm.createContext({});vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'..','assets/close-mesh.js'),'utf8'),c);
 const J={ftT:[-.16,0],ftG:[.16,0],knT:[-.21,.23],knG:[.21,.23],hip:[0,.21],neck:[0,.5],head:[0,.605],shT:[-.11,.48],shG:[.11,.48],elT:[-.18,.33],elG:[.16,.37],haT:[-.17,.22],haG:[.06,.41]};
 const draw=back=>{const seen=[],grad={addColorStop(){}};let xs=[];
  const ctx={save(){},restore(){},clip(){},fillRect(){},closePath(){},createLinearGradient:()=>grad,createRadialGradient:()=>grad,beginPath(){xs=[]},moveTo(x){xs.push(x)},lineTo(x){xs.push(x)},
   arc(x){xs.push(x)},ellipse(x){xs.push(x)},fill(){seen.push([this.fillStyle,xs])},stroke(){seen.push([this.strokeStyle,xs])}};
  assert.equal(c.CloseMesh.paint(ctx,0,0,100,J,{},1,null,back),true);
  assert(seen.every(q=>q[1].every(Number.isFinite)),'every drawn point is finite');
  // 포수 미트(갈색)와 허리띠의 그리는 차례, 미트의 좌우 위치
  const mitt=q=>{const m=/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(q[0]);return m&&Math.abs(m[1]/m[2]-132/86)<.03&&Math.abs(m[2]/m[3]-86/49)<.05};
  const at=seen.findIndex(mitt),xm=seen[at][1];return{at,x:(Math.min(...xm)+Math.max(...xm))/2,mask:seen.some(q=>q[0]==='#a5b0b5'),straps:seen.findIndex(q=>q[0]==='#2a3b49')}};
 const front=draw(false),rear=draw(true);
 assert(front.x>0&&Math.abs(front.x+rear.x)<4,'the mitt mirrors when seen from behind');
 assert(front.mask&&!rear.mask,'the mask is only visible from the front');
 assert(front.at>front.straps&&rear.at<rear.straps,'the mitt is in front of the body from the front, behind it from the back');
});
