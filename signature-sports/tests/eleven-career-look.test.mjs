import test from 'node:test';
import assert from 'node:assert/strict';
import {face,SKIN,HAIR} from '../app/face.mjs';
import { Mesh,rigGeometry } from '../app/play/gpu-world.mjs';
import {newPose} from '../app/court/people.mjs';

class Node{
 constructor(tag){this.tag=tag;this.attrs={};this.kids=[];}
 setAttribute(k,v){this.attrs[k]=String(v);}
 append(...kids){this.kids.push(...kids);}
}
globalThis.document={createElementNS:(_ns,tag)=>new Node(tag),createElement:tag=>new Node(tag)};
const trees=(n)=>n instanceof Node?[n,...n.kids.flatMap(trees)]:[];
const look={skin:2,hair:2,color:1,beard:0,band:1},kit=['#225d42','#eeefe1'];
test('Eleven appearance has football-specific sleeves, collar, shorts, socks, and boots; Five output unchanged',()=>{
 const before=structuredClone(look),eleven=face(look,kit,17,{sport:'eleven',pos:'ST',full:true,height:184});
 assert.equal(eleven.attrs['data-sport'],'eleven');assert.equal(eleven.attrs['data-view'],'full');
 const elements=trees(eleven),parts=new Set(elements.map(e=>e.attrs['data-kit']));
 for(const p of ['sleeved-jersey','collar','sleeve-cuff','shorts','sock','football-boot','crest'])assert(parts.has(p),p);
 assert(elements.some(e=>e.tag==='text'&&e.kids.includes('17')));
 assert.deepEqual(look,before);
 const bust=face(look,kit,17,{sport:'eleven',pos:'ST'});
 assert.equal(bust.attrs['data-view'],'bust');
 assert.notEqual(bust.attrs.viewBox,eleven.attrs.viewBox);
 assert.deepEqual(face(look,kit,17,{sport:'five'}),face(look,kit,17));
});
test('all existing appearance selector ranges render without mutating saved values; height changes preview only',()=>{
 for(let i=0;i<SKIN.length;i++)for(let j=0;j<7;j++)for(let k=0;k<HAIR.length;k++)for(let l=0;l<4;l++)for(let m=0;m<4;m++){
   const v={skin:i,hair:j,color:k,beard:l,band:m},text=JSON.stringify(v);
   const svg=face(v,kit,9,{sport:'eleven',height:176,pos:'WG',full:true});
   assert(trees(svg).every(e=>!Object.values(e.attrs).some(v=>/NaN|undefined|Infinity/.test(v))));
   assert.equal(JSON.stringify(v),text);
 }
 const small=face(look,kit,17,{sport:'eleven',full:true,height:172}),tall=face(look,kit,17,{sport:'eleven',full:true,height:196});
 assert.notEqual(small.kids.at(-1).attrs.transform,tall.kids.at(-1).attrs.transform);
});
test('football visual mesh and shoe materials are finite at actual close-up LOD',()=>{
 const a={x:0,y:0,id:4,no:14,h:182,r:{power:80,rebound:75},dir:{x:0,y:-1},vx:0,vy:0},mesh=new Mesh(),p=newPose(a,'eleven');
 const k={main:kit[0],short:kit[1],skin:SKIN[2],shoe:'#222222',sock:kit[0],trim:kit[1],ink:'#ffffff',hair:HAIR[1],style:'buzz',width:1};
 rigGeometry(mesh,{c:{size:1.2},at:()=>[0,0,120]},a,p,k,{sport:'eleven'});
 const v=mesh.view();assert(v.every(Number.isFinite));
 for(let i=0;i<v.length;i+=10)assert(Math.abs(Math.hypot(v[i+3],v[i+4],v[i+5])-1)<1e-5);
 assert(mesh.n/30<2350);
});
