/* Four existing KBO parks. Graphic offsets only: collision, fence and team media remain in the original engine. */
(function(root){
'use strict';
const A=root.NineParkArchitecture;
if(!A)throw Error('NineParkArchitecture must load first');
const KBO={
 jamsil:{
  material:'steel',seat:'#495c7c',ribbon:'#728da2',horizon:['#394f64','#142a32'],
  bowl:[[-84,-56,3,14.8,5],[-56,-36,2,11,4.5],[-36,-11,1,19,5.5],[-11,11,1,12,4.5],[11,36,1,19,5.5],[36,56,2,11,4.5],[56,84,3,14.8,5]],
  canopies:[[-84,-57,43,23,8,'#485a69'],[57,84,43,23,8,'#485a69']],
  towers:[[-76,45,39,8],[-56,43,42,8],[-24,24,34,9],[24,24,34,9],[56,43,42,8],[76,45,39,8]],
  landmarks:[{type:'skyline',a:-33,o:75,w:43,h:17,n:7,col:'#293a49'},{type:'skyline',a:36,o:81,w:47,h:16,n:8,col:'#2d4052'}],
  wall:[['seams',-44.8,44.8,'#437b65']],
  notes:['잠실: 낮은 외야와 높은 측면 내야, 중앙 기존 전광판, 외야 조명탑. 좌석단과 조명 높이는 시각 보간.']
 },
 daegu:{
  material:'blue',seat:'#205697',ribbon:'#779fb5',horizon:['#506c76','#263a44'],
  bowl:[[-84,-55,3,16,5.6],[-55,-44,2,12,4.9],[-44,-30,1,13,4.2],[-26,-10,1,12,3.4],[-10,13,1,14,3.8],[13,34,1,17,4.2],[34,52,2,13,4.9],[52,84,3,15.5,5.3]],
  canopies:[[-84,-57,40,24,10,'#374c5b'],[56,84,41,24,10,'#374c5b']],
  towers:[[-62,43,41,8],[-25,33,38,10],[23,29,36,10],[66,48,41,8]],
  landmarks:[{type:'mounts',a:10,o:105,w:240,h:34,n:14,col:'#456771'},{type:'berm',a:25,o:18,w:24,d:12,h:4.5,col:'#3b725a'}],
  wall:[['seams',-44.8,44.8,'#809bba']],
  notes:['라팍: 기존 팔각형 방위·거리 및 좌측 전광판 유지. 낮은 이벤트·잔디석과 깊은 측면 스탠드 차이.']
 },
 daejeon:{
  material:'earth',seat:'#be683b',ribbon:'#f09055',horizon:['#79665b','#35434b'],
  bowl:[[-84,-66,3,14,5.1],[-66,-44,2,15,5],[-44,-23,1,11,4],[-23,7,1,17,4.9],[7,24,1,12,4.3],[26,47,2,12,4.4,'#70524b'],[48,61,2,15,5.4],[61,84,3,16,5.8]],
  canopies:[[-84,-68,41,24,7,'#49484a'],[53,84,40,24,9,'#49484a']],
  towers:[[-64,47,42,9],[-19,38,38,9],[17,38,36,9],[64,50,42,9]],
  landmarks:[{type:'mounts',a:6,o:110,w:260,h:36,n:16,col:'#5a655a'},
   {type:'pool',a:-57,o:40,w:17,d:6,y:22,col:'#3e8d9f',title:'INFINITY POOL'},
   {type:'frame',a:36,o:7,w:15,h:8,y:7,n:7,transparent:true,title:'BULLPEN'},
   {type:'frame',a:37,o:12,w:15,h:7,y:1,n:7,transparent:true}],
  wall:[['seams',26,44.8,'#5d6870']],
  notes:['대전: 기존 비대칭·8m 우측 벽 및 좌익 전광판 유지. 3루 인피니티 풀과 우익 복층 불펜 표현; 정확한 평면 위치는 시각 보간.']
 },
 gocheok:{
  material:'zinc',seat:'#65526c',ribbon:'#a9819a',horizon:['#303947','#212631'],
  roof:{style:'oval',center:[0,53],radius:127,zRadius:125,wall:30,peak:62,col:'#566373',truss:'#91a0af',cats:[.42,.70,.91]},
  bowl:[[-84,-55,3,15,5.5],[-55,-34,2,12,4.5],[-34,-10,2,13,4.6],[-10,10,1,12,4.2],[10,34,2,13,4.6],[34,55,2,12,4.5],[55,84,3,15,5.5]],
  landmarks:[{type:'frame',a:-48,o:35,w:25,h:11,y:15,n:9,transparent:true},{type:'frame',a:48,o:35,w:25,h:11,y:15,n:9,transparent:true}],
  wall:[['seams',-44.8,44.8,'#68778c']],
  notes:['고척: 타원형 전면 지붕, 동심 캣워크·방사 트러스, 기존 좌·우 전광판 유지. 지붕 형상은 게임 표시용.']
 }
};
A.add(KBO);
const ids=new Set(Object.keys(KBO));
root.NineLegacyKbo=Object.freeze({has:id=>ids.has(id)});
})(globalThis);
