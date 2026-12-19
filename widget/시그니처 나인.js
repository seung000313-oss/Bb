// Variables used by Scriptable.
// icon-color: teal; icon-glyph: baseball-ball;
// 홈 화면에서 사용할 스크립트. 서버 연결 없이, 게임에서 직접 공유한 기록만 읽는다.
const URL = 'https://seung000313-oss.github.io/Bb/index.html?mode=career';
const PREFIX = 'SIG9-WIDGET/1\n';
const db = FileManager.local();
const path = db.joinPath(db.libraryDirectory(), 'signature-nine-widget-v1.json');
const ink = new Color('#f6fbfd');
const muted = new Color('#9fc0c8');
const gold = new Color('#ffe16a');
const deep = new Color('#0a2228');
const accent = new Color('#193b43');
function str(x,n) {
  return typeof x==='string'?Array.from(x.replace(/[\x00-\x1f\x7f]/g,' ')).slice(0,n).join('').trim():'';
}
function valid(s){
  if(!s||s.v!==1||!str(s.name,28)||!['B','P','TW'].includes(s.role)||!Number.isSafeInteger(s.at)||s.at<1||s.at>Date.now()+600000||
     !Number.isInteger(s.age)||s.age<15||s.age>100||!Number.isFinite(s.ovr)||s.ovr<0||s.ovr>10000) throw Error('선수 데이터가 아니에요.');
  const rate = s.rate===null?null:typeof s.rate==='number'&&Number.isFinite(s.rate)?Math.min(1e6,Math.max(-1,s.rate)):null;
  const face = (Array.isArray(s.face)?s.face:[]).slice(0,640).filter(r=>Array.isArray(r)&&r.length===4&&r.slice(0,3).every(Number.isInteger)&&r[0]>=0&&r[1]>=0&&r[1]<32&&r[2]>0&&r[0]+r[2]<=32&&/^#[0-9a-f]{6}$/i.test(r[3]));
  const metrics = (Array.isArray(s.metrics)?s.metrics:[]).slice(0,8).filter(r=>Array.isArray(r)&&str(r[0],12)).map(r=>[str(r[0],12),str(r[1],12)||'–']);
  const ratings = (Array.isArray(s.ratings)?s.ratings:[]).slice(0,3).filter(r=>Array.isArray(r)&&str(r[0],12)&&typeof r[1]==='number'&&Number.isFinite(r[1])&&r[1]>=0).map(r=>[str(r[0],12),Math.min(10000,r[1]),r[2]===170?170:99,r[3]===' km/h'?' km/h':'']);
  return {v:1,name:str(s.name,28),age:s.age,team:str(s.team,28),season:str(s.season,28),ovr:Math.round(s.ovr),rate,role:s.role,at:s.at,face,metrics,ratings};
}
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function decodeSnapshot(raw){
  if(typeof raw!=='string'||raw.length>6000)throw Error('데이터 크기');
  const v=JSON.parse(raw);
  if(!v||typeof v.p!=='string'||typeof v.r!=='string'||v.p.length>384||v.p.length%6||!/^[0-9a-f]*$/i.test(v.p)||
     v.r.length>2560||v.r.length%4||!/^[A-Za-z0-9_-]*$/.test(v.r))throw Error('얼굴 데이터');
  const palette=v.p.match(/.{6}/g)||[];
  v.face=[];
  for(let i=0;i<v.r.length;i+=4){
    const x=alphabet.indexOf(v.r[i]),y=alphabet.indexOf(v.r[i+1]),w=alphabet.indexOf(v.r[i+2]),n=alphabet.indexOf(v.r[i+3]);
    if(y>=32||w<1||x+w>32||!palette[n])throw Error('얼굴 좌표');
    v.face.push([x,y,w,'#'+palette[n]]);
  }
  return valid(v);
}
function load(){
  try{
    if(!db.fileExists(path)||db.fileSize(path)>80000)return null;
    const raw=db.readString(path);
    return valid(JSON.parse(raw));
  }catch(e){return null;}
}
function face(s){
  const d=new DrawContext();
  d.size=new Size(64,64);d.opaque=true;d.respectScreenScale=false;
  d.setFillColor(deep);d.fillRect(new Rect(0,0,64,64));
  const px=(x,y,w,h,c)=>{d.setFillColor(new Color(c));d.fillRect(new Rect(x*2,y*2,w*2,h*2));};
  if(s.face.length)for(const [x,y,w,c] of s.face)px(x,y,w,1,c);
  else{
    px(3,26,26,6,'#e9f1f4');px(8,6,16,7,'#394d72');px(7,12,18,2,'#172536');px(9,14,14,9,'#d9ac83');
    px(11,23,10,2,'#d9ac83');px(13,16,1,1,'#172536');px(18,16,1,1,'#172536');px(14,21,4,1,'#694435');
    if(s.rate!==null&&Math.round(Math.abs(s.rate)*10000)>0){
      px(13,s.rate>0?20:22,1,1,'#694435');px(18,s.rate>0?20:22,1,1,'#694435');
    }
  }
  return d.getImage();
}
function text(parent,value,size,color=ink,weight=false){
  const t=parent.addText(String(value));t.textColor=color;t.lineLimit=1;t.minimumScaleFactor=.66;
  t.font=weight?Font.boldSystemFont(size):Font.systemFont(size);return t;
}
function performance(s){
  if(s.rate===null)return ['미보유',muted];
  const p=Math.round(Math.abs(s.rate)*10000)/100;
  const lead=p===0?'':s.rate>0?'+':'−';
  return [lead+p.toFixed(2)+'%',p===0?muted:s.rate>0?new Color('#86e4af'):new Color('#ffa6a4')];
}
function drawBar(value,max){
  const d=new DrawContext();d.size=new Size(104,5);d.opaque=false;d.respectScreenScale=false;
  d.setFillColor(accent);d.fillRect(new Rect(0,0,104,5));
  d.setFillColor(gold);d.fillRect(new Rect(0,0,Math.max(0,Math.min(104,Math.round(104*value/max))),5));
  return d.getImage();
}
function render(s, family, example=false){
  const w=new ListWidget();w.backgroundColor=new Color('#143238');w.setPadding(12,13,12,13);w.url=URL;
  if(!s){
    text(w,'시그니처 나인',14,gold,true);w.addSpacer(6);text(w,'선수키우기',19,ink,true);w.addSpacer(6);
    text(w,'게임에서 위젯에 보내기',10,muted);w.addSpacer();
    text(w,'눌러서 게임 열기',10,muted);return w;
  }
  const small=family==='small',large=family==='large'||family==='extraLarge';
  const head=w.addStack();head.layoutHorizontally();head.centerAlignContent();
  const icon=head.addImage(face(s));icon.imageSize=new Size(small?39:large?64:48,small?39:large?64:48);icon.cornerRadius=6;
  head.addSpacer(small?6:9);
  const meta=head.addStack();meta.layoutVertically();text(meta,s.name,small?13:large?23:17,ink,true);
  text(meta,small?s.team:s.age+'세 · '+s.team,small?9:11,muted);
  if(!small)text(meta,s.season,11,muted);
  head.addSpacer();
  if(!small){const r=head.addStack();r.layoutVertically();text(r,'OVR',11,muted);text(r,s.ovr,large?38:25,gold,true);}
  else text(head,s.ovr,16,gold,true);
  w.addSpacer(large?9:5);
  const pp=performance(s);const perf=w.addStack();perf.layoutHorizontally();
  text(perf,small?'가상 주식':'게임 속 주식',small?9:11,muted);perf.addSpacer(5);text(perf,pp[0],small?10:12,pp[1],true);
  w.addSpacer(large?8:5);
  const count=small?2:large?8:4, fields=s.metrics.slice(0,count);
  const nrows=large?2:1;
  for(let y=0;y<nrows;y++){
    if(!fields.slice(y*4,y*4+4).length)break;
    const row=w.addStack();row.layoutHorizontally();row.backgroundColor=deep;row.cornerRadius=7;row.setPadding(4,6,4,6);
    for(const [k,v] of fields.slice(y*4,y*4+4)){
      const c=row.addStack();c.layoutVertically();text(c,k,small?8:10,muted);text(c,v,large?19:small?12:15,gold,true);row.addSpacer();
    }
    if(large)w.addSpacer(5);
  }
  if(large){
    text(w,'능력치',12,muted,true);w.addSpacer(4);
    for(const [k,v,cap,unit] of s.ratings){
      const row=w.addStack();row.layoutHorizontally();row.centerAlignContent();
      const capLabel=row.addStack();capLabel.size=new Size(64,14);text(capLabel,k,11,muted);
      const bar=row.addImage(drawBar(v,cap));bar.imageSize=new Size(104,5);row.addSpacer(8);text(row,v+unit,11,gold,true);w.addSpacer(4);
    }
  }
  w.addSpacer();
  const d=new Date(s.at), pad=n=>String(n).padStart(2,'0');
  const stamp=(d.getMonth()+1)+'/'+d.getDate()+' '+pad(d.getHours())+':'+pad(d.getMinutes());
  text(w,example?'미리보기 · 예시 데이터':small?'갱신 '+stamp:'스냅샷 '+stamp+' · 눌러서 선수키우기',9,muted);
  return w;
}
function demo(rate){return {v:1,name:'예시 선수',age:24,team:'두산',season:'두 번째 시즌',ovr:78,rate,role:'B',at:Date.now(),face:[],metrics:[['타율','.312'],['홈런','18'],['타점','64'],['OPS','.903'],['WAR','4.21'],['도루','12'],['경기','98'],['wRC+','151']],ratings:[['컨택',72,99,''],['파워',81,99,''],['주력',63,99,'']]};}
async function note(title,message){const a=new Alert();a.title=title;a.message=message;a.addAction('확인');await a.presentAlert();}
async function main(){
 if(config.runsInWidget){Script.setWidget(render(load(),config.widgetFamily));return;}
 const query=typeof args==='undefined'?{}:args.queryParameters||{};
 if(Object.prototype.hasOwnProperty.call(query,'snapshot')){
   let snap;
   try{snap=decodeSnapshot(query.snapshot);}catch(e){await note('위젯에 보낼 수 없어요','게임에서 위젯에 보내기를 다시 눌러 주세요.');return;}
   if(query.demo==='1'){await render(snap,'large',true).presentLarge();return;}
   const last=load();
   if(last&&snap.at<last.at){await note('더 오래된 기록이에요','게임의 선수 화면에서 다시 보내 주세요.');return;}
   try{db.writeString(path,JSON.stringify(snap));}catch(e){await note('저장하지 못했어요','Scriptable 저장 공간을 확인해 주세요.');return;}
   await render(snap,'large').presentLarge();return;
 }
 const a=new Alert();a.title='시그니처 나인 위젯';a.message='게임의 현재 기록을 이 기기 위젯에만 저장합니다.';
 a.addAction('복사한 게임 기록 불러오기');a.addAction('내 위젯 미리보기');a.addAction('기쁨 예시');a.addAction('슬픔 예시');a.addDestructiveAction('위젯 데이터 지우기');a.addCancelAction('닫기');
 const choice=await a.presentSheet();
 if(choice===0){
   try{
     const raw=Pasteboard.pasteString();
     if(typeof raw!=='string'||raw.length>40000||!raw.startsWith(PREFIX))throw Error();
     const snap=valid(JSON.parse(raw.slice(PREFIX.length)));
     const last=load(); if(last&&snap.at<last.at){await note('더 오래된 기록이에요','게임에서 현재 기록을 다시 복사해 주세요.');return;}
     db.writeString(path,JSON.stringify(snap));
     await render(snap,'large').presentLarge();
   }catch(e){await note('가져오지 못했어요','선수키우기에서 홈 화면 위젯을 열고 위젯 데이터를 다시 복사해 주세요.');}
 }else if(choice===1){await render(load(),'large').presentLarge();}
 else if(choice===2||choice===3){await render(demo(choice===2?0.086:-0.086),'large',true).presentLarge();}
 else if(choice===4){
   const confirm=new Alert();confirm.title='위젯 기록을 지울까요?';confirm.message='게임 세이브는 그대로 남습니다.';confirm.addDestructiveAction('지우기');confirm.addCancelAction('취소');
   if(await confirm.presentAlert()===0&&db.fileExists(path))db.remove(path);
 }
}
await main();Script.complete();
