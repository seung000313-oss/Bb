const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const code=fs.readFileSync(require('node:path').join(__dirname,'../assets/hologram-bridge.js'),'utf8');
function rig(){
 return {pel:[0,.47,0],hipL:[.09,.47,0],hipR:[-.09,.47,0],shL:[.13,.73,0],shR:[-.13,.73,0],neck:[0,.77,0],head:[0,.896,0],elL:[.20,.59,0],elR:[-.20,.59,0],haL:[.25,.47,.07],haR:[-.25,.47,.07],knL:[.09,.27,.02],knR:[-.09,.27,.02],anL:[.09,.057,0],anR:[-.09,.057,0],toeL:[.09,.03,.1],toeR:[-.09,.03,.1],batK:[0,.66,.1],batT:[0,1.13,.1]};
}
function fixture(role='pitch',same=true){
 const pit={name:'P',hand:'R'},bat={name:'B',curHand:'R'},x={clock:1000,G:{over:false,halt:false},MINOR:false,MODE:'game',NET:{on:false},NOW:10,N9_PAUSE:null,
 st:{mode:'ready',swung:false,pitch:{D:1},fs:9,selP:'포심'},humanPitch:()=>role==='pitch',humanBat:()=>role==='bat',anyOpen:()=>false,cutOn:()=>false,fieldTeam:()=>({pitcher:pit}),curBatter:()=>bat,URL,URLSearchParams,Math,Number,String,Object,performance:{now:()=>x.clock},
 document:{referrer:'https://x/portfolio/hologram/'},location:{origin:'https://x',search:'?hologram=1',pathname:'/Bb/'},parent:{location:{origin:same?'https://x':'https://else'}},N9Engine3D:{enabled:()=>true},
 FP:{P:[0,0,18.4]},pitcherPose:()=>({J:rig(),hand:'R'}),pitcherMap:(o)=>p=>[o[0]+p[0]*1.85,o[1]+p[1]*1.85,o[2]-p[2]*1.85],n9Body:()=>({h:1.08}),
 doPitch:()=>{x.calls++;x.st.pitch={D:.5,rel:[-.5,1.8,17.2],wind:.9};x.st.mode='windup';x.st.until=x.NOW+.9},doSwing:()=>{x.swingCalls++},calls:0,swingCalls:0,pit,bat};
 x.window=x;vm.createContext(x);vm.runInContext(code,x);return x;
}
function packet(role='pitch',w=.9){return {role,hand:'R',legs:true,yaw:0,points:{ls:[.15,.75,0],rs:[-.15,.75,0],le:[.25,.60,.09],re:[-.22,.83,.17],lw:[.24,.47,.12],rw:[-.25,w,.27],lh:[.1,.47,0],rh:[-.1,.47,0],lk:[.1,.30,.22],rk:[-.10,.25,-.1],la:[.1,.057,.33],ra:[-.1,.057,-.1],lf:[.11,.03,.43],rf:[-.10,.03,0],no:[0,.91,0]}}}
const num=a=>JSON.parse(JSON.stringify(a));
test('native player receives tracked upper, hip, foot and wrist targets; normal players untouched',()=>{
 const x=fixture(),b=x.N9Hologram,J=rig(),snapshot=JSON.stringify(J);
 assert.equal(b.pose(packet()),true);const live=b.livePose('pitch',x.pit,J,'R');assert.ok(live);
 assert.ok(live.haR[1]>.75);assert.ok(live.anL[2]>.25);assert.equal(JSON.stringify(J),snapshot);
 assert.equal(b.livePose('pitch',{},J,'R'),null);assert.equal(b.livePose('bat',x.bat,J,'R'),null);
 x.clock+=33;b.pose(packet('pitch',.58));const lower=b.livePose('pitch',x.pit,J,'R');assert.ok(lower.haR[1]<live.haR[1]);
 x.clock+=600;assert.equal(b.livePose('pitch',x.pit,J,'R'),null);
 assert.equal(fixture('pitch',false).N9Hologram,undefined);
});
test('tracked release is the rendered wrist location and original native windup is not replayed',()=>{
 const x=fixture(),b=x.N9Hologram,J=rig();b.pose(packet());const q=b.livePose('pitch',x.pit,J,'R').haR,exp=[q[0]*1.85*1.08,q[1]*1.85*1.08,18.4-q[2]*1.85*1.08];
 assert.equal(b.act('pitch',{slot:'over',at:0}),true);assert.equal(x.calls,1);assert.equal(x.st.until,x.NOW);
 num(x.st.pitch.rel).forEach((v,i)=>assert.ok(Math.abs(v-exp[i])<1e-9));assert.ok(x.st.pitch.D>.48&&x.st.pitch.D<.55);
 assert.equal(b.act('pitch',{slot:'over'}),false);
 const m=fixture();m.N9Hologram.act('pitch');assert.equal(m.st.until,10.9);assert.deepEqual(m.st.pitch.rel,[-.5,1.8,17.2]);
});
test('native batter retarget rotates torso and connects bat geometry to both wrists',()=>{
 const x=fixture('bat'),b=x.N9Hologram,J=rig();b.pose(packet('bat'));const a=b.livePose('bat',x.bat,J,'R');
 assert.ok(a);const dist=(p,q)=>Math.hypot(...p.map((v,i)=>v-q[i]));
 assert.ok(Math.abs(dist(a.haL,a.haR)-.048)<1e-8);assert.ok(Math.abs(dist(a.batK,a.batT)-.47)<1e-8);
 const p=packet('bat',.6);p.points.ls=[.08,.73,.1];p.points.rs=[-.08,.73,-.1];x.clock+=33;b.pose(p);
 const z=b.livePose('bat',x.bat,J,'R');assert.notEqual(z.shL[2],a.shL[2]);assert.notEqual(z.batT[1],a.batT[1]);
 assert.equal(b.act('ready'),true);assert.equal(x.calls,1);x.st.mode='flight';assert.equal(b.act('swing',30),true);assert.equal(x.swingCalls,1);
});
test('invalid/hidden, wrong role and stale landmarks do not mutate game or cause inputs',()=>{
 const x=fixture(),b=x.N9Hologram,J=rig();assert.equal(b.pose(packet('bat')),false);const bad=packet();bad.points.ls=[Infinity,0,0];assert.equal(b.pose(bad),false);
 assert.equal(b.pose(packet()),true);const missing=packet();delete missing.points.rw;delete missing.points.re;missing.legs=false;
 x.clock+=50;b.pose(missing);assert.ok(b.livePose('pitch',x.pit,J,'R'));
 x.clock+=350;b.pose(missing);const r=b.livePose('pitch',x.pit,J,'R');assert.deepEqual(num(r.haR),J.haR);
 b.clearPose();assert.equal(b.livePose('pitch',x.pit,J,'R'),null);x.MODE='pvp';assert.equal(b.pose(packet()),false);assert.equal(b.act('pitch'),false);assert.equal(x.calls,0);
});
