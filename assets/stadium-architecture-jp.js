/* NPB: park-specific world-space scenic geometry, not survey coordinates or collision data.
 * Park operator diagrams, official aerial imagery and team venue descriptions inform
 * landmark side and orientation. See the accompanying source notes. */
NineParkArchitecture.add({
 koshien:{
  material:'earth',seat:'#4f6b57',description:'검은 흙 내야와 알프스 응원석, 중앙 시계 전광판이 보이는 개방형 구장.',
  bowl:[[-86,-57,2,18,5.4],[-57,-42,3,15,5.2],[-42,-22,2,14,5.4],[-22,-9,2,12,4.6],[9,23,2,12,4.5],[23,45,2,14,5.4],[45,60,3,15,5.2],[60,86,2,18,5.4]],
  canopies:[[-86,-64,49,42,24,'#596f69'],[64,86,49,42,24,'#596f69']],
  boards:[{a0:0,w:36,h:14,y:18,o:24,kind:'clock',title:'HANSHIN KOSHIEN'}],
  landmarks:[{type:'garden',a:-10,o:45,w:36,h:5,col:'#3c5c43',n:9},{type:'sign',a:-50,o:28,w:20,h:5,y:10,col:'#527554',title:'ALPS'},{type:'sign',a:50,o:28,w:20,h:5,y:10,col:'#527554',title:'ALPS'}],
  towers:[[-60,45,39],[58,45,39]],dirt:'#342b26'
 },
 yokohama:{
  material:'blue',seat:'#446fa1',description:'좌우 바깥의 높은 블루 윙석과 도심 중앙 전광판이 낮은 외야석과 대비.',
  bowl:[[-87,-62,2,21,5],[-62,-47,4,16,6.1],[-47,-31,3,17,5.8],[-31,-12,1,14,4.8],[-12,15,1,13,4.7],[15,32,1,14,5],[32,49,4,17,6],[49,66,3,19,5.8],[66,87,2,20,5]],
  canopies:[[-66,-48,81,55,22,'#536d87'],[36,50,78,54,22,'#536d87']],
  boards:[{a0:1,w:50,h:15,y:20,o:34,title:'YOKOHAMA STADIUM'}],
  landmarks:[{type:'skyline',a:2,o:107,w:146,h:33,col:'#617182',n:14},{type:'frame',a:-47,o:82,w:30,h:13,y:33,col:'#547aa4',n:7},{type:'frame',a:43,o:82,w:33,h:13,y:34,col:'#547aa4',n:8}],
  towers:[[-72,48,49],[66,44,49]]
 },
 mazda:{
  material:'brick',seat:'#923d3c',description:'좌익 너머 열린 철도 방향과 터진 관중석, 응원석과 우측의 높은 붉은 스탠드.',
  bowl:[[-89,-66,3,16,5.3],[-66,-47,2,12,4.8],[-42,-27,1,16,4.4],[-27,-16,1,11,4.2],[-9,9,1,11,4.1],[9,29,2,16,4.8],[29,52,3,17,5.7],[52,86,3,18,5.6]],
  canopies:[[49,86,63,49,22,'#717575'],[-85,-74,54,42,15,'#717575']],
  boards:[{a0:3,w:40,h:14,y:19,o:32,title:'MAZDA STADIUM'}],
  landmarks:[{type:'tracks',a:-43,o:52,w:75,h:14,y:1,col:'#776d64'},{type:'gate',a:-31,o:37,w:22,h:13,col:'#a6564a',title:'CARP'},{type:'town',a:15,o:102,w:74,h:23,col:'#77676d',n:7}],
  towers:[[-67,57,42],[54,54,44]]
 },
 jingu:{
  material:'ivory',seat:'#48645b',description:'지붕이 탁 트인 낮은 외야석과 중앙 전광판, 진구 숲 쪽의 짙은 녹음.',
  bowl:[[-88,-59,2,15,4.4],[-59,-38,1,14,4.6],[-38,-9,1,13,4.6],[9,41,1,13,4.6],[41,64,1,14,4.6],[64,88,2,15,4.4]],
  boards:[{a0:0,w:44,h:13,y:16,o:23,title:'MEIJI JINGU'}],
  landmarks:[{type:'garden',a:-30,o:45,w:60,h:13,col:'#385b4c',n:13},{type:'garden',a:30,o:46,w:59,h:13,col:'#385b4c',n:12},{type:'plaza',a:2,o:54,w:35,h:4,d:15,col:'#68726b'}],
  towers:[[-66,34,35],[-27,43,36],[28,43,36],[64,34,35]]
 },
 vantelin:{
  material:'blue',seat:'#385f89',description:'고정식 방사형 지붕 아래, 좌우 외야 앞으로 나온 홈런 윙이 대칭으로 보이는 돔.',
  roof:{style:'rings',center:[0,29],radius:145,zRadius:124,wall:38,peak:68,cats:[.32,.58,.86],col:'#aabcc8',underside:'#536875',truss:'#93aebc'},
  bowl:[[-87,-54,3,17,5.5],[-54,-34,3,15,5],[-34,-15,2,14,4.8],[-15,15,2,13,4.6],[15,34,2,14,4.8],[34,54,3,15,5],[54,87,3,17,5.5]],
  boards:[{a0:0,w:57,h:14,y:27,o:31,title:'VANTELIN DOME NAGOYA'}],
  landmarks:[{type:'plaza',a:-31,o:7,w:29,h:3,y:3,col:'#3a637b',d:8},{type:'plaza',a:31,o:7,w:29,h:3,y:3,col:'#3a637b',d:8},{type:'sign',a:-32,o:13,w:22,h:5,y:7,col:'#31597a',title:'HOME RUN WING'},{type:'sign',a:32,o:13,w:22,h:5,y:7,col:'#31597a',title:'HOME RUN WING'}]
 },
 paypay:{
  material:'steel',seat:'#54686b',description:'원형 개폐 지붕과 양쪽 외야 테라스, 전면에서 보이는 가로 전광판.',
  roof:{style:'oval',center:[0,32],radius:152,zRadius:139,wall:32,peak:72,cats:[.25,.69,.91],tilt:3,col:'#b0bfb6',underside:'#45605e',truss:'#9caeab'},
  bowl:[[-85,-55,4,17,5.3],[-55,-40,3,15,5.5],[-40,-21,2,14,4.8],[-21,21,1,17,5.1],[21,40,2,14,4.8],[40,55,3,15,5.5],[55,85,4,17,5.3]],
  boards:[{a0:0,w:69,h:13,y:28,o:37,title:'MIZUHO PayPay DOME'},{a0:-37,w:24,h:8,y:23,o:33,title:'HAWKS'},{a0:37,w:24,h:8,y:23,o:33,title:'FUKUOKA'}],
  landmarks:[{type:'plaza',a:-32,o:7,w:29,h:4,y:3,col:'#60745e',d:9},{type:'plaza',a:32,o:7,w:29,h:4,y:3,col:'#60745e',d:9}]
 },
 kyocera:{
  material:'steel',seat:'#5e6173',description:'여러 겹 은빛 링이 내려앉은 낮은 천장과 연속된 경사 관중석.',
  roof:{style:'rings',center:[0,28],radius:139,zRadius:115,wall:32,peak:59,cats:[.27,.45,.63,.82,.95],col:'#aeb6c2',underside:'#4a505e',truss:'#e0e2e9'},
  bowl:[[-88,-62,3,19,5.5],[-62,-40,3,17,5.3],[-40,-15,2,14,5.1],[-15,15,2,15,5.3],[15,40,2,14,5.1],[40,62,3,17,5.3],[62,88,3,19,5.5]],
  boards:[{a0:0,w:51,h:13,y:24,o:32,title:'KYOCERA DOME OSAKA'}],
  landmarks:[{type:'arch',a:0,o:64,w:68,h:24,col:'#7a8091'},{type:'arch',a:0,o:68,w:82,h:28,col:'#8791a0'},{type:'frame',a:-43,o:41,w:27,h:9,y:18,col:'#5f657c',n:7},{type:'frame',a:43,o:41,w:27,h:9,y:18,col:'#5f657c',n:7}]
 },
 rakuten:{
  material:'brick',seat:'#884e52',description:'좌익 바깥 관람차와 낮은 비대칭 테라스가 보이는 미야기 야외 구장.',
  bowl:[[-88,-61,2,19,4.9],[-61,-40,1,15,4.3],[-40,-25,1,11,4.4],[-18,8,1,12,4.2],[8,24,2,12,4.6],[24,48,2,16,5.1],[48,73,3,14,5.1],[73,88,2,18,4.9]],
  boards:[{a0:5,w:48,h:13,y:18,o:26,title:'RAKUTEN MOBILE PARK'}],
  landmarks:[{type:'wheel',a:-34,o:59,w:33,h:44,col:'#bbbf95',n:12},{type:'garden',a:-29,o:37,w:27,h:8,col:'#596747',n:9},{type:'plaza',a:-27,o:32,w:23,h:4,d:15,col:'#b99d82'},{type:'town',a:32,o:104,w:70,h:19,col:'#76636a',n:7}],
  towers:[[-69,37,39],[61,38,39]]
 },
 belluna:{
  material:'green',seat:'#5b786c',description:'지붕과 좌석 사이에 넓은 열린 띠가 있고, 뒤로 세이부의 숲이 보이는 반개방 돔.',
  roof:{style:'gap',center:[0,26],radius:148,zRadius:124,wall:42,peak:68,cats:[.49,.86],col:'#a4bac1',underside:'#37535e',truss:'#96b1b7'},
  bowl:[[-89,-61,2,13,4.4],[-61,-44,2,12,4.4],[-44,-16,1,14,4.5],[-16,16,1,12,4.5],[16,44,1,14,4.5],[44,61,2,12,4.4],[61,89,2,13,4.4]],
  boards:[{a0:0,w:44,h:13,y:17,o:35,title:'BELLUNA DOME'}],
  landmarks:[{type:'mounts',a:0,o:142,w:200,h:24,col:'#365850',n:15},{type:'garden',a:-41,o:62,w:74,h:17,col:'#315d45',n:15},{type:'garden',a:42,o:65,w:76,h:17,col:'#2f5c46',n:15}]
 },
 zozo:{
  material:'ivory',seat:'#6a7785',description:'탁 트인 흰 외곽 링과 양쪽 외야 라군 좌석이 보이는 해안 구장.',
  bowl:[[-89,-61,2,19,5.2],[-61,-40,2,15,5],[-40,-17,2,14,5],[-17,17,2,13,4.7],[17,40,2,14,5],[40,61,2,15,5],[61,89,2,19,5.2]],
  canopies:[[-87,-49,57,41,16,'#b5bebb'],[-49,-19,51,39,15,'#b5bebb'],[19,49,51,39,15,'#b5bebb'],[49,87,57,41,16,'#b5bebb']],
  boards:[{a0:0,w:55,h:14,y:21,o:34,title:'ZOZO MARINE STADIUM'}],
  landmarks:[{type:'plaza',a:-32,o:7,w:24,h:3,y:2.5,d:8,col:'#4d6883'},{type:'plaza',a:32,o:7,w:24,h:3,y:2.5,d:8,col:'#4d6883'},{type:'frame',a:-29,o:51,w:32,h:10,y:14,col:'#a2adb4',n:8},{type:'frame',a:29,o:51,w:32,h:10,y:14,col:'#a2adb4',n:8}],
  towers:[[-56,37,39],[56,37,39]]
 }
});
