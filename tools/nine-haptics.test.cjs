'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),test=require('node:test');
const source=fs.readFileSync(require.resolve('../assets/nine-batting.js'),'utf8');
function env(side='bat'){
 const calls=[],x=vm.createContext({G:{halt:false},n9HapticEnabled:true,document:{hidden:false},
   navigator:{userActivation:{hasBeenActive:true},vibrate:v=>(calls.push(JSON.parse(JSON.stringify(v))),true)},
   humanBat:()=>x.side==='bat',humanPitch:()=>x.side==='pitch',side,matchMedia:()=>({matches:false})});
 vm.runInContext(source+';this.B=NineBat;',x);
 return {x,B:x.B,calls};
}
test('selection and finalized outcome patterns are distinct and role limited',()=>{
 const {x,B,calls}=env();
 for(const k of ['attack','hr','solid','weak'])assert.equal(B.haptic(k),true);
 for(const k of ['defense','k'])assert.equal(B.haptic(k),false);
 x.side='pitch';for(const k of ['defense','k'])assert.equal(B.haptic(k),true);
 for(const k of ['attack','hr'])assert.equal(B.haptic(k),false);
 assert.deepEqual(calls,[12,[48,32,48,32,82],11,5,[9,28,9],[36,45,36]]);
 x.side='cpu';for(const k of ['attack','defense','hr','k'])assert.equal(B.haptic(k),false);
});
test('setting, hidden tab, paused game, no activation and absent/throwing API silently opt out',()=>{
 const {x,B,calls}=env();
 x.n9HapticEnabled=false;assert.equal(B.haptic('attack'),false);x.n9HapticEnabled=true;
 x.document.hidden=true;assert.equal(B.haptic('attack'),false);x.document.hidden=false;
 x.G.halt=true;assert.equal(B.haptic('attack'),false);x.G.halt=false;
 x.navigator.userActivation.hasBeenActive=false;assert.equal(B.haptic('attack'),false);x.navigator.userActivation.hasBeenActive=true;
 delete x.navigator.vibrate;assert.equal(B.hapticSupported(),false);assert.equal(B.haptic('attack'),false);
 x.navigator.vibrate=()=>{throw Error('unsupported')};assert.equal(B.haptic('hr'),false);
 x.navigator.vibrate=()=>false;assert.equal(B.haptic('hr'),false);
 assert.deepEqual(calls,[]);
});
