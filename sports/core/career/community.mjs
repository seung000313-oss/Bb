// Read-only, deterministic fictional sports desk. Every factual headline is derived from the
// saved career and the existing game simulation. Nothing is published or fetched externally.
import { leagueNow, table, seedRank, myOvr, minutesOf, averages } from './season.mjs';
export const BOARDS=Object.freeze([
 ['match','경기 및 전술'],['team','구단과 선수'],['market','계약 및 이적'],['rank','순위 및 기록'],['growth','육성 및 훈련'],['award','시상 및 기록'],['story','시즌 소식'],['fan','팬 토론'],['free','잡담']
]);
const label=(id)=>BOARDS.find(x=>x[0]===id)?.[1]||id;
export const communityBoards=(sport)=>[['chat','한줄톡'],['forum',sport==='five'?'농구포럼':'축구포럼'],['fans','응원방'],['gallery',sport==='five'?'농구갤':'축구갤']];
export const POST_TYPES=[['official','확정 기록'],['rumor','미확정 제안'],['review','리뷰'],['discussion','토론'],['question','질문'],['reaction','반응'],['analysis','분석'],['joke','유머'],['daily','일상']];
const hash=s=>{let h=2166136261;for(const c of String(s)){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}return h>>>0;};
const pick=(a,n)=>a[(n>>>0)%a.length];
const fmt=n=>Number.isFinite(n)?Number(n.toFixed(1)).toLocaleString('ko-KR',{maximumFractionDigits:1}):'—';
const teamOf=(p,row)=>row.pro?p.teams[row.team]?.name||'구단':p.amTeams[row.am]||'학교';
const rec=(p,r)=>`${r.w}승 ${p.id==='eleven'?`${r.d||0}무 `:''}${r.l}패`;
const subject=x=>x.player||x.team||'리그';
const f=(name,q)=>({name,q});
// Each angle changes the actual subject of discussion, not merely an adjective in a generic headline.
// Angle responses select from explicit, topic-specific editorial lines; article facts remain unchanged.

// Original fictional copy based on public sports discussion conventions; no outside post
// text, author identities, or real-world allegations are stored.
const topicLines={
 start:['일단 첫 시즌은 자리 잡는게 우선인듯','첫 시즌부터 주전 경쟁 빡세겠네','어린 선수한테 너무 큰 기대는 안하는 게 좋음','나이 생각하면 아직 시간 많지','얼마나 출전할지가 제일 궁금함','초반에 기회 좀 많이 받았으면'],
 result:['이 정도면 시즌 더 봐야겠는데','순위표 열어보니까 승패가 생각보다 눈에 띄네','팀 성적이 제일 신경쓰임','이제 남은 경기에서 승수를 좀 챙겼으면','올해 한 경기 한 경기가 중요할 듯','다음 몇 경기 보고 얘기해도 늦지 않음'],
 clutch:['마지막에 나오는 경기들이 제일 긴장됨','승부처에서 누가 볼 잡는지가 중요하긴 함','이런 상황은 감독 입장에서도 머리 아프겠다','결과 떠나서 아슬아슬한 경기 너무 재밌음','다음엔 더 깔끔하게 끝났으면 좋겠네','중요한 순간에 뛰는 경험 자체가 크지'],
 personal:['요즘 기록표 보면서 이 선수 눈여겨보는 중임','경기수가 적으면 좀 더 봐야되긴 함','이게 시즌 끝날 때까지 유지될지가 궁금함','난 기록 볼 때 경기수부터 찾아봄','숫자만 체크해도 볼만한 선수인건 맞네','같은 포지션 선수들이랑 비교해보고 싶음'],
 ranking:['이번 시즌 순위권 경쟁 볼만하겠다','아직 몇경기 더 보면 순위 좀 바뀌겠지','우리 팀 순위부터 자꾸 확인하게됨','남은 경기에서 위쪽 잡을수 있나','이 순위 시즌 끝날 때도 유지될까','순위표 보고 있으면 별 팀 다 신경 쓰인다'],
 depth:['주전보다 백업이 더 궁금함','같은 포지션에 자원 몰리는 건 아쉬움','저기서 로테이션 어떻게 짤까','감독이라면 이 자리부터 고민할 듯','부상 한번 나면 뎁스가 진짜 중요해짐','한 시즌 치르려면 후보도 챙겨야지'],
 preview:['개막 전에 명단 보는 맛이 있음','이 팀 조합 궁금해서 경기 보고 싶다','명단만 보면 괜찮은데 실전이 문제지','팀마다 주축 선수 찾아보는 중','시즌 시작하면 기록이랑 같이 볼 생각','벤치까지 보면 더 재밌을 것 같음'],
 roster:['이 선수 어떤 역할로 쓰는게 좋을까','같은 자리에 누가 있는지 궁금함','기회 주면 어떻게 될지 보고싶네','이 능력치면 감독이 어떻게 쓸지 궁금','나이도 같이 놓고 봐야 할듯','이 선수 이름 기억해둘만하겠다'],
 rookie:['신인 첫 경기 언제 볼 수 있으려나','천천히 적응하면 좋겠음','신인은 출전하면서 배워야지','유망주니까 몇 시즌은 기다려보고 싶다','이 선수 어느 자리에서 더 잘할까','신인 키우는 재미가 있긴 하지'],
 training:['훈련 효과 실전에서 볼 수 있었으면','한쪽만 파는 것도 괜찮지 않나','휴식도 같이 챙겨야 할 듯','경기 뛰면서 익히는 것도 중요함','올해 어디까지 성장할지 궁금하네','다음 시즌에도 꾸준히 올렸으면'],
 health:['진짜 무리만 하지 않았으면 좋겠다','결장 길어지면 팀도 힘들텐데','이럴 때 백업이 중요하지','일단 복귀부터 기다려야겠네','급하게 돌아오다 또 쉬는게 제일 싫음','길게 보면 쉬는게 낫다'],
 contract:['계약 조건 들으면 다음 시즌 기대됨','기간이랑 돈 둘다 봐야지','이 정도 계약이면 본인도 고민했겠다','선수 입장에서 안정적인 것도 중요함','인센 포함이랑 기본연봉은 따로 봐야됨','새 시즌에 어떻게 활용할지가 궁금'],
 offer:['아직 계약한 건 아니네','출전 기회 많은 팀으로 갔으면','돈이랑 팀 둘 중 뭘 더 볼까','일단 사인할 때까지 기다림','선수 입장에서도 선택 어려울듯','계약 기간 긴게 무조건 좋은건 아니긴 함'],
 transfer:['새 팀에서 잘 적응했으면 좋겠다','유니폼 바뀌는거 보면 낯설겠네','전에 뛰던 팀 팬들은 아쉽겠는데','이젠 새 팀 경기 봐야지','같은 자리 경쟁할 선수 누구지','여기 가서 잘했으면 좋겠음'],
 draft:['입단하고 바로 어떻게 쓸지가 궁금함','신인한테 처음부터 너무 기대하진 말자','계약하고 정식 합류 기다려야지','몇 시즌 뒤에 어떨지 더 궁금함','데뷔전 챙겨볼듯','잠재력 있는 선수는 오래 보고 싶다'],
 award:['축하한다 진짜','이런건 시즌 끝나고 다시 찾아보게됨','개인상이랑 우승 다 하면 얼마나 좋을까','팬 입장에서는 이런 소식이 제일 좋지','내년에도 후보 들었으면','받은 상 나중에 통산 기록에 남는거 좋음'],
 playoff:['단기전은 진짜 한판이 크다','이제 체력 관리도 잘해야 됨','상대 명단부터 찾아보게 되더라','한 번 붙으면 또 보고 싶네','이 단계에선 누구 만나도 쉽진 않지','끝까지 긴장하면서 볼듯'],
 milestone:['오래 뛰어야 나오는 숫자들이 있지','다치지만 말고 꾸준히 가자','기록 달성하는 경기 직접 보고싶다','이 정도면 커리어 끝날 때 뭐가 남을까','누적 기록 보면 참 시간 빠름','다음 목표도 꼭 채웠으면'],
 event:['경기 말고 이런 소식도 보는 맛 있음','어떤 선택이 나았을까','나라면 좀 고민할듯','선수 생활이 경기가 전부는 아니구나','다음 시즌에 어찌될지 궁금함','이런거 하나하나 쌓이는거 재밌네'],
 status:['요즘 어떤 상태인지 궁금했음','시즌 끝날 때쯤 다시 봐야겠다','기회 좀 더 받으면 좋겠네','팀원이랑 잘 맞는지도 궁금함','난 꾸준함이 제일 중요하다고 봄','몇 시즌 뒤에는 또 다르겠지'],
 history:['그 시즌 기록 다시 보니까 감회가 새롭네','시간 엄청 빠르다','이전 시즌도 한번 찾아봐야겠음','팀이랑 선수 성적 따로 보면 또 다르게 보임','오래 뛰는 것만으로도 대단한 일이다','이때부터 챙겨보던 팬들 있나'],
 finance:['계약금만 봐도 실감 안난다','연봉이랑 별개로 받는 돈이긴 하지','프로 선수도 커리어 길게 봐야됨','시즌마다 수입 달라지니 관리 중요할 듯','앞으로 조건 달성하면 더 받을수도 있겠네','돈 많이 벌고 오래 뛰었으면 좋겠다'],
 fan:['응원팀 경기는 유난히 시간이 길게 느껴짐','빠른 경기 좋아하는 사람 있냐','난 팀플레이 잘하는 선수 보면 호감임','경기 끝나면 기록표부터 찾아봄','어릴때부터 챙겨본 선수 프로 가면 기분 어떨까','직관 가서 목 쉬어본 사람'],
 free:['야식 먹으면서 경기 보는 사람 있냐','원정 가는 길에 들을 노래 추천좀','운동 끝나고 또 경기 보는중ㅋㅋ','비오는날 경기장 가면 우산 어디둠','주말 오전에 경기 있으면 알람 맞춤?','시즌권 한번도 안사봤는데 편한가']
};
export const TOPIC_ANGLES=Object.fromEntries(Object.entries(topicLines).map(([k,a])=>[k,a.map((v,i)=>[String(i),v])]));
const CAT={start:'growth',result:'match',clutch:'match',personal:'rank',ranking:'rank',roster:'team',depth:'team',preview:'team',rookie:'team',training:'growth',health:'story',contract:'market',offer:'market',transfer:'market',draft:'market',award:'award',playoff:'match',milestone:'award',event:'story',status:'growth',history:'story',finance:'market',fan:'fan',free:'free'};
const HANDLES=['ㅇㅇ','원정가는날','오늘경기어디','홈에서직관','잠못자는팬','비시즌존버','표구하는중','응원석막내','기록보는사람','냉정하게봄','하이라이트충','관중석너구리','주말엔경기','연장전싫음','다시보기중','먼저감'];
export const COMMENT_BY_TOPIC={
 ...Object.fromEntries(Object.entries(topicLines).map(([k,v])=>[k,v])),
};
export const COMMENT_ROLES=['반응','질문','맞장구','의견','기록 확인','관전 후기','기대','반론','팬','짧은 답','정정','경험'];
const STICKERS=['shock','ok','laugh','sigh','cheer','cry','facepalm','hush','think','hmm','nope','clap','sleep','rage','shrug','awkward','watch','wait','question','salute','popcorn','bread','frog','duck','cat','fish','potato','rock','chair','plant','ufo','snail'];
const brief=['ㄹㅇ','그니까','ㅇㅈ','ㅋㅋㅋㅋ','그건 좀','맞는말임','난 좀 다르게 봄','그럴수도','아 그랬구나','일단 기다려봄','오','좋네','그러게','그래도 다행','좀 더 보자','난 동의함'];
const replyLines=['나도 비슷하게 생각함','그 부분은 인정','아 그건 생각 못했네','그럴수도 있지','ㅇㅇ 나도 기다리는중','그건 맞는말','다음엔 어떻게 되는지 봐야지','나도 궁금했음','ㅋㅋㅋㅋ','뭐 그건 사람마다 다르지'];
const author=(n,i)=>i%4===0?'ㅇㅇ':pick(HANDLES,n+i*37)+(n%19===0?String(n%100):'');

const sportTalk={
 five:{
  clutch:['볼 가진 선수한테 수비 두명 붙으면 코너부터 봐야지','클러치라고 무조건 아이솔 할 필요는 없다고 봄','마지막 공격은 턴오버만 안해도 절반은 먹고 들어감'],
  preview:['픽앤롤 할 때 빅맨 조합이 궁금함','벤치 유닛에서도 볼 핸들러 한명은 있었으면','3점 잘 던지는 선수랑 빅맨 붙여 쓰면 볼만하겠다'],
  result:['4쿼터까지 체력 남기는게 중요하긴 함','이 팀 벤치 유닛도 좀 보고싶네','승률만 보면 아직 판단하긴 이른듯'],
  depth:['가드가 많으면 핸들러 로테는 여유 있겠네','스위치 수비할 때 조합이 궁금함','센터 풀어주고 코너 3점 맡길 선수도 봐야지'],
  roster:['픽앤롤에서 어떤 역할 할지 궁금함','볼 없이 코트에 있을때도 잘해야 주전이지','슈팅 있는 선수랑 붙여놓고 보고싶네'],
  rookie:['신인이 볼 많이 만져야 늘지','루키는 수비에서 버틸 수 있는지가 진짜 중요함','가비지타임 말고도 꾸준히 뛰는 거 보고싶다'],
  fan:['4쿼터 마지막 2분만 되면 계속 일어서게 됨','모바일로 박스스코어 보다가 결국 다시보기 틀음','난 덩크보다 블록 나올때 더 신남']
 },
 eleven:{
  clutch:['박스 근처에서는 한번만 터치 길어져도 뺏기니까','저럴때 슛할지 옆으로 내줄지 고민됨','막판엔 공격수도 수비 한번씩 해줘야지'],
  preview:['이 조합으로 후방 빌드업은 어떻게 할까','풀백 올라갈때 뒷공간 커버가 제일 궁금함','측면에서 공간 나는 조합이면 재밌겠다'],
  result:['순위 경쟁은 승점 1점도 중요함','다음 경기는 교체 자원도 활용했으면','원정에서 승점 챙겨오는게 쉽지 않지'],
  depth:['좌우 풀백 둘다 되는 선수 있으면 편하지','강팀 상대로 중원 조합 어떻게 할지 궁금함','센터백 한명 빠지면 빌드업부터 달라지더라'],
  roster:['볼 없을 때 움직임도 궁금하네','원터치로 연계 잘 되는 선수 옆에 두고 싶음','같은 포지션이어도 압박 강도 따라 느낌 다르지'],
  rookie:['어린 선수들 임대 보내느냐 첫팀에서 뛰게하느냐 어렵긴 해','퍼터 괜찮은지 경기에서 보고 싶네','감독한테 신뢰 얻는게 우선이지'],
  fan:['추가시간 5분 넘으면 손에 땀남','직관에서 보면 오프더볼 보는 재미가 있더라','난 골보다 스루패스 찢어줄때 소리 더 지름']
 }
};
const statTalk={
 '득점':['몇개 던져서 저 기록이 나온건지도 궁금함','득점을 꾸준히 올리는게 진짜 쉽지 않은데','득점도 상황에 따라 역할 차이 큼'],
 '리바운드':['박스아웃도 같이 보면 더 재밌을듯','공리 하나 잡는게 공격권 하나 더 가져오는 거잖아','리바는 센터 혼자 하는 게 아니라서'],
 '어시스트':['볼 잡고 있는 시간 대비 어시가 궁금하네','패스 주고 받는 움직임이 중요하지','어시 수치만 봐도 조합이 궁금해짐'],
 '선방':['수비라인하고 키퍼 선방 같이 봐야지','각도 좁히는 것도 진짜 중요한데','세컨볼 처리까지 잘하면 더 좋겠다'],
 '골':['골도 골인데 어떤 찬스였는지 궁금함','등지고 받아주는 역할도 봐야한다고 생각함','한두 경기 말고 시즌 단위로 꾸준히 찍었으면'],
 '도움':['이런건 넣어주는 공격수도 중요하더라','마지막 패스 잘하는 선수가 있으면 공격이 편함','자기앞에 빈공간 만드는 움직임도 같이 봐야지'],
 '3점':['3점은 시도수부터 같이 봐야됨','코너하고 탑은 수비 받는 강도도 다르긴 함','3점 성공률도 계속 체크해볼래']
};
const linesFor=f=>{
 if(statusPrivate(f))return statusContext(f);
 if(f.topic==='status'&&f.value.startsWith('종합'))return f.sport==='five'?['슈팅이랑 수비 스탯도 따로 봐야지','난 오버롤보다 코트에서 역할 잘하는게 중요하다고 봄','점퍼 있는지 궁금하네','벤치에서 나올 때 볼 많이 만져봤으면 좋겠음','가드면 볼 운반도 봐야지','상대팀 수비 붙었을때 어떤지 보고싶음']:['스피드랑 골결도 같이 봐야 됨','포지션별로 중요한 스탯이 다르긴 해','감독이 어느 자리에서 쓸지 궁금하네','압박 받을 때 터치 안길어지면 좋겠음','몸싸움 센 수비수랑 붙는것도 보고싶다','주전으로 들어가면 팀 조합 어찌될까'];
 if(f.topic==='draft'&&f.id.endsWith('-signed'))return ['이때부터 프로였구나','입단 당시 기록 아직 남아있네','그때 기대한 팬들은 뿌듯하겠다','처음 뛰던 시절 기록도 보고싶은데','시간 진짜 빠름','첫 시즌도 찾아봐야겠네'];
 if(f.topic==='ranking'&&f.id.includes('hist-'))return ['이 시즌 순위는 이렇게 끝났구나','시즌 마지막에 순위표 계속 봤던 기억 난다','내년에는 더 올라갔으면 좋겠음','이때 팀 성적이 이랬네','전년도 순위도 보고싶다','개인 성적이랑 같이 보면 어떨까'];
 if(f.topic==='start'&&f.season>1)return ['이번 시즌도 잘해보자','올해는 작년보다 더 많이 뛰었으면','전 시즌이랑 어떻게 달라질지 궁금함','꾸준히 몸관리 하는게 좋겠다','올해도 경기 챙겨보고 싶네','이번에도 부상 없는 시즌이었으면'];
 if(f.topic==='health'&&f.value==='결장 0경기')return ['결장이 없어서 다행이긴 하네','무리만 안하면 좋겠다','일단 컨디션 계속 지켜보자','몸이 제일 중요함','경기 계속 뛸 수 있었으면','한 시즌 길게 보고 갔으면'];

 const spec=(f.tags||[]).find(k=>statTalk[k]&&!(f.sport==='eleven'&&k==='득점'));
 const tactical=[...(sportTalk[f.sport]?.[f.topic]||[]),...(f.sport==='eleven'&&f.tags?.includes('득점')?statTalk['골']:[])];
 return [...(topicLines[f.topic]||topicLines.status),...tactical,...(spec?statTalk[spec]:[])];
};

const positionTalk={
 five:{
 '포인트 가드':[
 ['볼 운반만 잘해도 게임 풀리는게 다름','맞아 빅이 스크린 걸고 핸들러가 끌고 나와야 됨'],
 ['픽앤롤에서 롤맨한테 얼마나 잘 찔러줄지가 관건','드랍 당하면 미들 점퍼도 있어야 함'],
 ['메인 핸들러로 쓰려면 턴오버 관리부터 봐야지','ㅇㅇ 볼륨 늘리면 턴오버도 같이 늘 수 있음'],
 ['요즘 가드는 공 없을 때 슛도 있어야 자리 생김','세컨 핸들러랑 같이 나올 때 필요하긴 하지']],
 '슈팅 가드':[
 ['받아서 바로 쏘는 역할이면 슛 준비가 반은 먹고 들어가지','스크린 타고 나오자마자 던질 수 있으면 더 좋고'],
 ['2번한테도 핸들링 되면 공격 옵션 늘어남','주 핸들러 쉬는 시간에 볼 맡기는 느낌'],
 ['상대 에이스 가드 따라다닐 수비력이 중요할듯','스크린 한번 걸리면 뒤쪽도 도움 와줘야 함']],
 '스몰 포워드':[
 ['윙이면 코너에서 벌려주고 수비도 해주는게 좋지','3&D가 어느 팀이든 필요한 이유임'],
 ['3번이 들어가서 림 어택 한번씩 해주면 공격 훨씬 편해짐','안쪽만 막고 있을 수 없으니까'],
 ['스위치 될 정도로 발 빠른 윙 있으면 전술 선택지 늘어남','스크린 만나도 무조건 따라갈 필요가 없지']],
 '파워 포워드':[
 ['4번은 스트레치빅이냐 골밑형이냐에 따라 조합 완전 달라짐','진짜 센터랑 같이 쓰려면 공간 넓혀주는게 중요'],
 ['스크린 걸어주고 숏롤에서 패스 빼주면 좋겠음','도움수비 끌어내면 코너에 한명 비잖아'],
 ['리바 싸움 안밀리는 4번이 있으면 편함','공리보다 수비 리바 먼저 다 잡았으면']],
 '센터':[
 ['센터는 스크린 걸고 롤 타이밍부터 보고싶음','볼 핸들러랑 합 맞으면 계속 써먹는 패턴이지'],
 ['림프로텍팅 안되면 외곽 수비까지 힘들어져서','가드가 밀리면 결국 빅이 메워야 됨'],
 ['수비 리바 놓치면 좋은 수비도 다 소용없음','박스아웃 제대로 해주면 다른 선수가 잡아도 되지'],
 ['빅맨이 탑에서 공 받아주면 컷인 넣기도 편함','하이포스트에서 바로 내주는 패스 좋아함']]
 },
 eleven:{
 '골키퍼':[
 ['키퍼는 세컨볼 안 내주는게 은근 진짜 중요함','쳐내도 센터백이 먼저 잡을 만한 데로 쳐줘야지'],
 ['압박받을 때 키퍼 패스 선택지 많으면 경기 편해짐','중앙 막히면 풀백 쪽이나 롱킥 판단 빨라야 됨'],
 ['일대일은 거리 좁히는 타이밍 늦으면 진짜 답없음','너무 일찍 뛰어나오면 로빙 맞는 것도 문제']],
 '중앙 수비수':[
 ['센터백은 막판에 몸 던지는 것보다 위치 미리 잡는게 중요','수비라인 유지되면 몸 던질 일 자체가 줄어들지'],
 ['공격적으로 튀어나가는 센터백 옆에는 커버해줄 선수 필요','둘다 같이 올라가버리면 뒷공간 털려'],
 ['빌드업 되는 센터백 한명만 있어도 중원 부담이 덜함','상대 전방 압박 한번 풀면 공간 확 열리는 거 좋아함']],
 '측면 수비수':[
 ['풀백이 오버랩하면 윙이 안으로 접어주는게 좋음','둘이 같은 라인에 서있으면 패스길 막히더라'],
 ['역습 때 풀백 복귀 늦으면 센터백만 고생함','수미가 자리를 메울 수 있는 전술이면 괜찮지'],
 ['사이드에서 공 받자마자 깊이 찔러주는 풀백이 좋더라','윙어가 뒷공간 먼저 봐야 패스도 나감']],
 '미드필더':[
 ['중원에서 등지고 공 받아줄 사람이 필요함','받기 전에 어깨 한번 보는게 진짜 차이남'],
 ['6번 쓰려면 압박 받아도 패스길 안 놓쳐야지','8번이랑 역할 겹치면 오히려 뒤가 비더라'],
 ['공격하다 뺏겼을 때 세컨볼 회수할 중미가 있으면 좋겠음','전방압박 잡아줄 때 중원 위치가 중요하지']],
 '윙어':[
 ['윙은 치달만 되는거보다 한번 꺾어서 안으로 들어오는게 위협적임','상대 풀백이 바깥만 막을 수가 없으니까'],
 ['반대발 윙이면 안쪽 감차랑 풀백 오버랩 둘다 나와야 좋지','윙이 안쪽 갈 때 풀백이 넓혀줘야 함'],
 ['측면에서 일대일 안되면 연계해줄 선수가 있어야지','맞아 혼자 계속 돌파하라고 주면 공격 뻑뻑해짐']],
 '스트라이커':[
 ['톱은 골 말고 센백 끌고 다니는 움직임도 중요함','그 틈으로 윙이나 중미가 들어가면 딱 좋지'],
 ['박스에서 공 오래 끌면 찬스 바로 날아가니까','원터치 마무리 잘하는 톱이 좋은 이유임'],
 ['등지고 받아서 떨궈주는 톱이면 2선 살리기 편할듯','2선이 거기 맞춰서 침투도 해줘야지']]
 }
};

const commonNames={'Stephen Curry':'커리','LeBron James':'르브론','Kevin Durant':'듀란트','Nikola Jokic':'요키치','Luka Doncic':'돈치치','Shai Gilgeous-Alexander':'샤이','Giannis Antetokounmpo':'야니스','Jayson Tatum':'테이텀','Jaylen Brown':'브라운','Joel Embiid':'엠비드','Kyrie Irving':'어빙','Anthony Davis':'갈매기','James Harden':'하든','Kawhi Leonard':'카와이','Devin Booker':'부커','Victor Wembanyama':'웸반야마','Brandin Podziemski':'포지엠스키','엘링 홀란':'홀란','해리 케인':'케인','킬리안 음바페':'음바페','손흥민':'손흥민','리오넬 메시':'메시','크리스티아누 호날두':'호날두'};
const localizedNames=Object.freeze({"Derrick White":"데릭 화이트","Jayson Tatum":"제이슨 테이텀","Payton Pritchard":"페이튼 프리처드","Mike Conley":"마이크 콘리","Mitchell Robinson":"미첼 로빈슨","Neemias Queta":"네미아스 케이타","Paul George":"폴 조지","Devin Carter":"데빈 카터","Baylor Scheierman":"베일러 샤이어먼","Sam Hauser":"샘 하우저","Day'Ron Sharpe":"데이론 샤프","Mikel Brown Jr.":"마이클 브라운 주니어","Jordan Poole":"조던 풀","Nolan Traore":"놀란 트라오레","Julius Randle":"줄리어스 랜들","Trey Murphy III":"트레이 머피 3세","Moritz Wagner":"모리츠 바그너","Josh Minott":"조시 마이낫","Egor Dëmin":"예고르 데민","Danny Wolf":"대니 울프","Karl-Anthony Towns":"칼앤서니 타운스","Jalen Brunson":"제일런 브런슨","Tyler Kolek":"타일러 콜렉","Jose Alvarado":"호세 알바라도","Landry Shamet":"랜드리 샤멧","Miles McBride":"마일스 맥브라이드","Andre Drummond":"안드레 드러먼드","Mikal Bridges":"미칼 브리지스","OG Anunoby":"OG 아누노비","Josh Hart":"조시 하트","Tyrese Maxey":"타이리스 맥시","Joel Embiid":"조엘 엠비드","Jaylen Brown":"제일런 브라운","LeBron James":"르브론 제임스","VJ Edgecombe":"VJ 에지컴","Anfernee Simons":"앤퍼니 사이먼스","Caleb Love":"케일럽 러브","Dominick Barlow":"도미닉 발로","Kentavious Caldwell-Pope":"켄타비어스 콜드웰포프","Justin Edwards":"저스틴 에드워즈","Immanuel Quickley":"이매뉴얼 퀴클리","Jamal Shead":"자말 셰드","Kawhi Leonard":"카와이 레너드","Scottie Barnes":"스코티 반스","Jakob Poeltl":"야콥 퍼틀","Jamison Battle":"재미슨 배틀","Trayce Jackson-Davis":"트레이스 잭슨데이비스","RJ Barrett":"RJ 배럿","Ja'Kobe Walter":"자코비 월터","Collin Murray-Boyles":"콜린 머리보일스","Tre Jones":"트레 존스","Buddy Hield":"버디 힐드","Norman Powell":"노먼 파월","Jalen Smith":"제일런 스미스","Nic Claxton":"닉 클랙스턴","Josh Giddey":"조시 기디","Matas Buzelis":"마타스 부젤리스","Jordan Hawkins":"조던 호킨스","Caleb Wilson":"케일럽 윌슨","Leonard Miller":"레너드 밀러","Donovan Mitchell":"도노반 미첼","James Harden":"제임스 하든","Jarrett Allen":"재럿 앨런","Meleek Thomas":"말리크 토머스","Thomas Bryant":"토머스 브라이언트","Evan Mobley":"에반 모블리","Sam Merrill":"샘 메릴","Tyrese Proctor":"타이리스 프록터","Mario Hezonja":"마리오 헤조냐","Peyton Watson":"페이튼 왓슨","Jalen Duren":"제일런 듀렌","Cade Cunningham":"케이드 커닝햄","Isaiah Joe":"아이재아 조","Daniss Jenkins":"대니스 젱킨스","Paul Reed":"폴 리드","Duncan Robinson":"던컨 로빈슨","Javonte Green":"자본테 그린","John Collins":"존 콜린스","Kevin Huerter":"케빈 허터","Ausar Thompson":"아우사르 톰프슨","Tyrese Haliburton":"타이리스 할리버튼","T.J. McConnell":"TJ 맥코넬","Andrew Nembhard":"앤드루 넴하드","Quenton Jackson":"퀀턴 잭슨","Ivica Zubac":"이비차 주바츠","Jay Huff":"제이 허프","Pascal Siakam":"파스칼 시아캄","Obi Toppin":"오비 토핀","Kelly Oubre Jr.":"켈리 우브레 주니어","Jalen Slawson":"제일런 슬로슨","Tyler Herro":"타일러 히로","Kel'el Ware":"켈렐 웨어","Ryan Rollins":"라이언 롤린스","Cormac Ryan":"코맥 라이언","Brayden Burries":"브레이든 버리스","Kasparas Jakučionis":"카스파라스 야쿠초니스","AJ Green":"AJ 그린","Jaime Jaquez Jr.":"하이메 하케스 주니어","Myles Turner":"마일스 터너","Kyle Kuzma":"카일 쿠즈마","CJ McCollum":"CJ 맥컬럼","Nickeil Alexander-Walker":"니킬 알렉산더워커","Onyeka Okongwu":"온예카 오콩우","Aaron Wiggins":"애런 위긴스","Jock Landale":"잭 랜데일","Kingston Flemings":"킹스턴 플레밍스","Corey Kispert":"코리 키스퍼트","Jalen Johnson":"제일런 존슨","Dyson Daniels":"다이슨 대니얼스","Luguentz Dort":"루겐츠 도트","Coby White":"코비 화이트","Grayson Allen":"그레이슨 앨런","Christian Anderson":"크리스천 앤더슨","Ryan Kalkbrenner":"라이언 칼크브레너","Kon Knueppel":"콘 크누펠","Moussa Diabaté":"무사 디아바테","Dennis Schröder":"데니스 슈뢰더","Brandon Miller":"브랜든 밀러","Naz Reid":"나즈 리드","Grant Williams":"그랜트 윌리엄스","Davion Mitchell":"데이비언 미첼","Giannis Antetokounmpo":"야니스 아데토쿤보","Bam Adebayo":"뱀 아데바요","Klay Thompson":"클레이 톰프슨","Ryan Conwell":"라이언 콘웰","Dru Smith":"드루 스미스","Pelle Larsson":"펠레 라르손","Simone Fontecchio":"시모네 폰테키오","Bobby Portis Jr.":"바비 포티스 주니어","Keshad Johnson":"키셰드 존슨","Desmond Bane":"데스먼드 베인","Wendell Carter Jr.":"웬델 카터 주니어","Goga Bitadze":"고가 비타제","Jevon Carter":"제본 카터","Kevin Porter Jr.":"케빈 포터 주니어","Franz Wagner":"프란츠 바그너","Anthony Black":"앤서니 블랙","Tristan da Silva":"트리스탄 다 실바","Paolo Banchero":"파올로 반케로","Jalen Suggs":"제일런 석스","Trae Young":"트레이 영","Anthony Davis":"앤서니 데이비스","Alex Sarr":"알렉스 사르","Kyshawn George":"카이숀 조지","Tristan Vukčević":"트리스탄 부크체비치","Justin Champagnie":"저스틴 샴페니","Tre Johnson":"트레 존슨","AJ Dybantsa":"AJ 디반차","Jamir Watkins":"자미르 왓킨스","Bilal Coulibaly":"빌랄 쿨리발리","Jamal Murray":"자말 머리","Nikola Jokić":"니콜라 요키치","Ryan Nembhard":"라이언 넴하드","Christian Braun":"크리스천 브라운","Julian Strawther":"줄리언 스트로더","Cameron Johnson":"캐머런 존슨","Marvin Bagley III":"마빈 배글리 3세","Cam Whitmore":"캠 휘트모어","DeMar DeRozan":"더마 드로잔","Aaron Gordon":"애런 고든","Bones Hyland":"본스 하일랜드","Anthony Edwards":"앤서니 에드워즈","LaMelo Ball":"라멜로 볼","Ayo Dosunmu":"아요 도순무","Jaden McDaniels":"제이든 맥대니얼스","Donte DiVincenzo":"돈테 디빈첸조","Terrence Shannon Jr":"테런스 섀넌 주니어","Joan Beringer":"조안 베링거","Jaylen Clark":"제일런 클라크","Jonathan Kuminga":"조너선 쿠밍가","Shai Gilgeous-Alexander":"샤이 길저스알렉산더","Chet Holmgren":"쳇 홈그렌","Ajay Mitchell":"아제이 미첼","Aday Mara":"아다이 마라","Isaiah Hartenstein":"아이재아 하르텐슈타인","Bennett Stirtz":"베넷 스터츠","Alex Caruso":"알렉스 카루소","Jared McCain":"제러드 매케인","Jalen Williams":"제일런 윌리엄스","Cason Wallace":"케이슨 월리스","Donovan Clingan":"도노반 클링건","Damian Lillard":"데이미언 릴러드","Robert Williams III":"로버트 윌리엄스 3세","Ja Morant":"자 모란트","Jrue Holiday":"즈루 홀리데이","Deni Avdija":"데니 아브디야","Shaedon Sharpe":"셰이든 샤프","Micah Potter":"마이카 포터","Scoot Henderson":"스쿳 헨더슨","Toumani Camara":"투마니 카마라","Jusuf Nurkić":"유수프 너키치","Keyonte George":"키욘테 조지","Isaiah Collier":"아이재아 콜리어","Jaxson Hayes":"잭슨 헤이스","Cam Thomas":"캠 토머스","Brice Sensabaugh":"브라이스 센사보","Darryn Peterson":"대린 피터슨","Ace Bailey":"에이스 베일리","Jaren Jackson Jr.":"자렌 잭슨 주니어","Lauri Markkanen":"라우리 마카넨","Stephen Curry":"스테픈 커리","Brandin Podziemski":"브랜딘 포지엠스키","Brandon Williams":"브랜든 윌리엄스","De'Anthony Melton":"디앤서니 멜튼","Jimmy Butler III":"지미 버틀러 3세","Charles Bassey":"찰스 배시","Yaxel Lendeborg":"야셀 렌데보그","Kristaps Porziņģis":"크리스탑스 포르징기스","Moses Moody":"모제스 무디","Gary Payton II":"게리 페이튼 2세","Darius Garland":"다리우스 갈랜드","Brook Lopez":"브룩 로페즈","Kris Dunn":"크리스 던","Isaiah Jackson":"아이재아 잭슨","Brandon Ingram":"브랜든 잉그램","Derrick Jones Jr.":"데릭 존스 주니어","Keaton Wagler":"키튼 와글러","Jordan Miller":"조던 밀러","Gradey Dick":"그레이디 딕","Rui Hachimura":"루이 하치무라","Luka Dončić":"루카 돈치치","Walker Kessler":"워커 케슬러","Austin Reaves":"오스틴 리브스","Collin Sexton":"콜린 섹스턴","Quentin Grimes":"퀜틴 그라임스","Matisse Thybulle":"마티스 타이불","Jaden Hardy":"제이든 하디","Ziaire Williams":"자이어 윌리엄스","Sandro Mamukelashvili":"산드로 마무켈라슈빌리","Jake LaRavia":"제이크 라라비아","Collin Gillespie":"콜린 길레스피","Devin Booker":"데빈 부커","Mark Williams":"마크 윌리엄스","Dejounte Murray":"디존테 머리","Jordan Goodwin":"조던 굿윈","Khaman Maluach":"카만 말루아치","Miles Bridges":"마일스 브리지스","Jamaree Bouyea":"자마리 부예아","Luke Kennard":"루크 케너드","Dillon Brooks":"딜런 브룩스","Darius Acuff Jr.":"다리우스 어커프 주니어","Domantas Sabonis":"도만타스 사보니스","Zach LaVine":"잭 라빈","Malik Monk":"말릭 몽크","Maxime Raynaud":"막심 레노","Emanuel Sharp":"이매뉴얼 샤프","De'Andre Hunter":"디안드레 헌터","Leaky Black":"리키 블랙","Precious Achiuwa":"프레셔스 아추와","Keegan Murray":"키건 머리","Kyrie Irving":"카이리 어빙","Cooper Flagg":"쿠퍼 플래그","Daniel Gafford":"대니얼 개퍼드","Walter Clayton Jr.":"월터 클레이턴 주니어","Santi Aldama":"산티 알다마","Max Christie":"맥스 크리스티","P.J. Washington":"PJ 워싱턴","Naji Marshall":"나지 마셜","Caleb Martin":"케일럽 마틴","Zaccharie Risacher":"자카리 리자셰","Fred VanVleet":"프레드 밴블릿","Alperen Sengun":"알페렌 셍귄","Reed Sheppard":"리드 셰퍼드","Clint Capela":"클린트 카펠라","Amen Thompson":"아멘 톰프슨","Kevin Durant":"케빈 듀란트","Jabari Smith Jr.":"자바리 스미스 주니어","Tari Eason":"타리 이슨","Oscar Tshiebwe":"오스카 치브웨","Quadir Copeland":"쿠아디르 코플랜드","Cam Spencer":"캠 스펜서","Javon Small":"자본 스몰","Ty Jerome":"타이 제롬","Cedric Coward":"세드릭 카워드","Zach Edey":"잭 이디","Scotty Pippen Jr.":"스코티 피펜 주니어","Cameron Boozer":"캐머런 부저","Jaylen Wells":"제일런 웰스","Isaiah Stewart":"아이재아 스튜어트","Jerami Grant":"제러미 그랜트","Derik Queen":"데릭 퀸","Zion Williamson":"자이언 윌리엄슨","Jeremiah Fears":"제러마이아 피어스","Michael Porter Jr.":"마이클 포터 주니어","Bryce McGowens":"브라이스 맥고웬스","Karlo Matković":"카를로 마트코비치","Yves Missi":"이브 미시","Jalen Green":"제일런 그린","Saddiq Bey":"사디크 베이","Trendon Watford":"트렌던 왓퍼드","Victor Wembanyama":"빅터 웸반야마","Stephon Castle":"스테폰 캐슬","De'Aaron Fox":"디애런 팍스","Dylan Harper":"딜런 하퍼","Jordan McLaughlin":"조던 맥러플린","Devin Vassell":"데빈 바셀","Julian Champagnie":"줄리언 샴페니","Ja'Kobi Gillespie":"자코비 길레스피","Tobias Harris":"토바이어스 해리스","Keldon Johnson":"켈던 존슨"});
const syntheticFirst={"Malik":"말릭","Theo":"테오","Darius":"다리우스","Jonah":"조나","Kellen":"켈런","Andre":"안드레","Marcus":"마커스","Eli":"일라이","Quentin":"퀜틴","Rafael":"라파엘","Soren":"소렌","Amari":"아마리","Dante":"단테","Isaac":"아이작","Luka":"루카","Micah":"마이카","Nico":"니코","Omar":"오마르","Preston":"프레스턴","Rowan":"로언","Silas":"사일러스","Terrell":"터렐","Victor":"빅터","Wesley":"웨슬리","Xavier":"제이비어","Zion":"자이언","Caleb":"케일럽","Emeka":"에메카","Hugo":"휴고","Ivan":"이반"};
const syntheticLast={"Ashford":"애시퍼드","Bellamy":"벨러미","Calloway":"캘러웨이","Draper":"드레이퍼","Ellison":"엘리슨","Fontaine":"폰테인","Graves":"그레이브스","Holloway":"할러웨이","Ibekwe":"이베크웨","Jennings":"제닝스","Kingsley":"킹즐리","Lockhart":"록하트","Mercer":"머서","Nakamura":"나카무라","Okafor":"오카포","Pemberton":"펨버턴","Quarles":"콸스","Ramsey":"램지","Sinclair":"싱클레어","Thornton":"손턴","Underhill":"언더힐","Vasquez":"바스케스","Whitlock":"휘틀록","Yarbrough":"야브러","Zeller":"젤러","Abara":"아바라","Costa":"코스타","Dumont":"뒤몽","Eriksen":"에릭센","Marsh":"마시"};

const koName=name=>{
 if(!name)return '';
 if(localizedNames[name])return localizedNames[name];
 const words=name.split(' ');
 if(words.length===2&&syntheticFirst[words[0]]&&syntheticLast[words[1]])return syntheticFirst[words[0]]+' '+syntheticLast[words[1]];
 return name;
};
const nick=name=>commonNames[name]||commonNames[String(name||'').normalize('NFD').replace(/\p{Diacritic}/gu,'')]||koName(name)||'';
// Localize only known name entities from the supplied simulation facts. Original names
// remain in the roster and search index; unknown historical names are kept honestly.
const localizationCache=new WeakMap();
const localize=(text,fact,casual=false)=>{
 let out=String(text||''),cached=localizationCache.get(fact);
 if(!cached){
  const names=[fact.player,...(fact.tags||[]),...(fact.meta?.names||[]),...(fact.meta?.top||[]),fact.meta?.peer,fact.meta?.partner].filter(n=>typeof n==='string'&&n.length>1).sort((a,b)=>b.length-a.length);
  const unique=[...new Set(names)];
  // Korean name particles follow the final phoneme, including localized foreign names.
  // Match exact known entities plus a standalone particle, not arbitrary Korean prose.
  const entities=[...new Set([fact.team,...unique.flatMap(n=>[koName(n),nick(n)])].filter(Boolean))].sort((a,b)=>b.length-a.length);
  const rules=[];for(const n of entities){const k=n.charCodeAt(n.length-1)-0xac00;if(k<0||k>11171)continue;const jong=k%28;
   const escaped=n.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
   rules.push([n,new RegExp(escaped+'(으로|로|은|는|이|가|을|를|와|과|이랑|랑)(?=$|[\\s.,?!:;])','g'),{은:jong?'은':'는',는:jong?'은':'는',이:jong?'이':'가',가:jong?'이':'가',을:jong?'을':'를',를:jong?'을':'를',와:jong?'과':'와',과:jong?'과':'와',으로:jong&&jong!==8?'으로':'로',로:jong&&jong!==8?'으로':'로',이랑:jong?'이랑':'랑',랑:jong?'이랑':'랑'}]);
  }
  cached={names:unique.map(n=>[n,koName(n),nick(n)]),rules};localizationCache.set(fact,cached);
 }
 for(const [n,full,short] of cached.names){const v=casual?short:full;if(n!==v&&out.includes(n))out=out.split(n).join(v);}
 for(const [n,re,forms] of cached.rules)if(out.includes(n))out=out.replace(re,(_,j)=>n+(forms[j]||j));
 return out;
};
const statusPrivate=f=>f.topic==='status'&&/-(coach|chem|fame|cond)$/.test(f.id);
const statusContext=f=>({
 coach:['감독이 앞으로 출전시간 얼마나 줄거 같음','훈련에서 잘 맞춰가면 경기 기회도 오겠지','감독마다 선호하는 플레이 유형 다르니까'],
 chem:['라인업 적응 얼마나 걸리려나','새로 호흡 맞춰보는 장면이 궁금함','같이 뛰면서 서로 움직임 익혀야지'],
 fame:['올해도 경기 챙겨보는 팬들 좀 있나','좋은 경기 계속 나오면 응원하는 사람 더 생겼으면','시즌 끝나고는 더 많은 사람들이 기억했으면'],
 cond:['시즌 중에 체력관리 잘했으면 좋겠다','무리해서 뛰기보다 길게 봐야지','경기 몰릴 때 쉴수도 있게 로테 돌려야함']
})[f.id.split('-').at(-1)]||[];

const socialPosts={
 fan:[
  {title:'응원팀 경기만 보면 왜 시간이 안가지',body:'다른 팀 경기 볼땐 금방 끝나는데 막판에 지고 있으면 1분이 너무 김',pairs:[['이기고 있을때는 시간이 더 안 감','종료 휘슬이나 버저 기다리는 맛이지'],['한 점차 경기 진짜 건강에 안좋음','이래서 중립 경기 보는게 편함'],['끝나고 시계 보면 시간 엄청 지났더라','다음날 경기 있으면 또 보게 됨']]},
  {title:'빠른 템포 경기 좋아하는 사람?',body:'나는 공격 전환 빨리 하는 팀 경기 찾아보는 편임. 수비만 계속 하면 좀 졸려',pairs:[['전환 빠르면 세트 깨지는거 보는 재미가 있음','그래도 수비로 한번 막아줘야 속공도 나오지'],['난 오히려 차분하게 패스 돌리는 쪽','사람마다 취향 다르긴 해'],['체력 때문에 막판에도 속도 유지할 수 있는지가 관건임','교체 선수까지 잘 뛰면 좋겠다']]},
  {title:'득점보다 연계 잘하는 선수 좋아함',body:'동료한테 공간 열어주고 패스 한 번으로 공격 풀리는 장면 보면 기분 좋더라',pairs:[['패스 받는 선수도 움직임 잘 가져가야지','주는 타이밍 받는 타이밍 둘다 맞아야 됨'],['나도 도움 올리는 플레이 볼때 제일 재밌음','마무리 못하고 놓치면 아쉽긴 하지'],['공 없어도 계속 움직이는 선수 좋아함','득점 기록에 안남아도 팀에는 도움됨']]},
  {title:'경기끝나면 스탯 확인하고 자는 사람',body:'이제 끄려고 했는데 결국 기록표 열어서 선수별 수치 다 봄',pairs:[['기록 그 다음날 바뀐거 있나 또 봄','공식 정정 들어가는 기록도 있긴 하다'],['나는 경기 결과보다 출전시간 먼저 찾아봄','좋아하는 선수 몇분 뛰었는지 궁금하긴 함'],['하이라이트까지 보고 자면 얼마 못잠','새벽 경기는 진짜 힘들지']]},
  {title:'유망주때부터 챙겨본 선수 프로가면 기분 어떰?',body:'처음 보는 사람들은 프로 경기로 알게 되겠지만 예전부터 응원한 팬은 좀 다를거같아서',pairs:[['데뷔전 뛰면 내가 키운것도 아닌데 괜히 뿌듯함','첫 득점 경기 같은건 나중에 찾아보기도 하고'],['프로에서 오래 살아남아주면 더 좋지','경쟁 심하니까 응원 오래 해주는게 좋겠음'],['옛날 경기 영상 다시 보게됨','성장 전후 비교하면 느낌 확 다름']]},
  {title:'직관 가서 목 쉬어본 사람',body:'다음날 수업 있는데 목소리 잘 안 나와서 진짜 당황함ㅋㅋ',pairs:[['물 챙겨가도 막상 응원할때 마실 틈이 없음','쉬는 시간에라도 마셔야됨'],['매번 응원석 앉다가 요즘은 자리 조금 뒤로 감','뒤쪽에서 소리 듣는 것도 좋더라'],['나는 응원가 끝까지 따라하다 목 나감','집에 오면 바로 꿀물 찾게 됨']]}
 ],
 free:[
  {title:'새벽에 경기 보는데 야식 뭐 먹지',body:'치킨 시키기엔 늦은거같고 편의점갈까 고민중',pairs:[['간단히 컵라면 먹고 치우는게 편함','먹고 국물 남기면 치우기 귀찮지 않음?'],['나는 과자 하나 까놓고 보는편','경기에 집중하다 보면 다 먹더라'],['따뜻한 차라도 마시셈','커피는 다 보고 잠 못자서 안됨']]},
  {title:'원정 가는길에 들을 노래 추천좀',body:'플레이리스트 계속 똑같은거 들어서 다른 장르도 듣고싶음',pairs:[['난 응원가 틀고 기분 끌어올림','경기장 가까워질수록 신날듯'],['장거리면 잔잔한 플레이리스트가 나음','버스에서 잠깐 자기도 좋지'],['밴드 음악 빠른거 쭉 틀어봄','이동시간 빨리가는 느낌ㅋㅋ']]},
  {title:'운동 끝나고 집와서 또 경기 보는중',body:'몸은 피곤한데 보고있으면 또 하고싶어짐ㅋㅋ',pairs:[['그러다 다음날 근육통 오면 쉬어야지','회복도 운동이라는 말이 맞더라'],['나도 운동한 날에 경기 보면 집중 잘됨','직접 뛰어본거랑 비교하게 됨'],['씻고 누워서 하이라이트만 보는게 국룰','풀경기 보면 자는시간 다 날아감']]},
  {title:'비오는날 직관가는 사람 우산 어디둠',body:'가방에 놓으면 다 젖어서 애매하던데 접이식 들고 가야하나',pairs:[['작은 비닐봉투 하나 챙겨가면 편해','가방 바깥쪽에 매달아도 됨'],['접이식이 쓰기 편하긴 한데 바람 세면 불편','우비도 같이 챙겨두는 편'],['통로에서 우산 펴면 다른 사람까지 부딪히더라','쓸때도 조심해야지']]},
  {title:'주말 오전경기 알람 맞춰둠?',body:'가끔 다시보기 하려는데 결과 알림으로 스포당할까봐 고민임',pairs:[['난 경기시간 전에 알람 두개 맞춰둠','첫 알람 끄면 두번째에 겨우 일어남'],['스포츠 앱 알림만 꺼두고 외출 안함','검색하는 순간 눈에 띌수도 있어'],['잠 부족하면 그냥 다시보기로 봄','스코어 가리고 틀면 좋긴 해']]},
  {title:'시즌권 한번도 안사봤는데 편한가',body:'매번 티켓 구하는거 피곤해서 고민 중. 다들 자주 가면 사는 편임?',pairs:[['시간 되면 많이 가는 사람은 이득이지','일정 확인하고 실제 몇 경기 갈 수 있는지 봐야겠네'],['난 자리가 고정되는게 제일 편하더라','시즌마다 조건이 다를수도 있어서 확인해야 됨'],['중요 경기만 골라가면 일반 예매도 괜찮음','원하는 경기만 사는게 부담 덜하지']]}
 ]
};
const convo=(f)=>{
 const ps=positionTalk[f.sport]?.[f.meta?.pos||f.tags?.[0]]||[];
 const topic=f.topic,m=f.meta||{},name=nick(f.player||f.team||'팀'),other=f.team||'팀';
 const scoped=[];
 if(topic==='roster'||topic==='rookie'){
  const h=m.high?.[0],j=m.high?.[1];
  if(h)scoped.push([`${name} 이쪽 스탯 괜찮더라. ${h}`,j?`${j}도 눈에 띄긴 한다. 조합 보고싶음`:'반대쪽 약점은 팀으로 커버해줘야지']);
  if(m.rookie&&m.age<22)scoped.push([`${name} 아직 ${m.age}살이면 기회 주자는 쪽임`,'급하게 주전 박기보단 천천히 경기수 늘려도 될듯']);
  if(m.age>=32)scoped.push([`${m.age}살이면 지금부터 출전시간 관리 잘 해줘야지`,'특히 경기 몰리면 로테 돌릴 사람이 있어야됨']);

  if(m.pos) {
   const peer=nick(m.peer),partner=nick(m.partner);
   if(peer)scoped.push([`${name} 쉬는 구간에는 ${peer}한테 역할 좀 더 주는 것도 어떨까. 시즌 내내 핵심 한명한테 다 맡길 순 없는거니까`,f.sport==='five'?'스몰라인업 같이 변칙 쓰면 둘다 들어갈 수도 있음':'전술 바꾸거나 한 명 다른 자리로 돌릴 수도 있지']);
   if(partner&&f.sport==='five')scoped.push([`${name}이랑 ${partner} 같이 나오는 라인업은 좀 궁금하다. 공격에서 역할이 겹치지만 않으면 볼 흐름 괜찮을 것 같은데`,'공 없을 때 움직이는 사람도 있어야 둘이 같이 쓸만하지']);
   if(partner&&f.sport==='eleven')scoped.push([`${name}이랑 ${partner} 같이 쓰는 조합 보고싶네. 공 받으러 내려오는 사람이 너무 많아지면 뒷공간 침투할 사람도 따로 필요할텐데`,'감독이 한명은 높은 위치에 세워두면 괜찮지 않을까']);
   if(ps.length){
    for(let k=0;k<ps.length;k++){
     const [q,r]=ps[k];
     scoped.push([q,r]);

    }
   }
  }

 }
 if(topic==='depth'&&m.names?.length)scoped.push([
  `${m.names[0]} 말고 ${m.names[1]||'백업'}도 어떻게 뛰는지 궁금함`,
  f.sport==='five'?'가비지 말고 정상적인 로테에서 어떻게 되는지 봐야지':'컵대회 같은 데서 선발 기회 있으면 좋겠다']);
 if(topic==='preview'&&m.top?.length>1)scoped.push([`두 선수 같이 나올 때 공격 어떻게 하는지 보고 싶다`,f.sport==='five'?'둘이 동시에 볼 필요할 때 세트 짜는게 관건일듯':'두 선수 위치 합이 맞으면 전진할 때 훨씬 편할듯']);
 const byTopic={
  result: f.sport==='five'?[['벤치 구간에서 점수 얼마나 까먹는지가 문제일듯','주전 다 쉬게 할 순 있어도 핸들러 하나는 남겨야 됨'],['원정연전 있으면 더 힘들지','백투백 때 경기를 잘 끊어가야 하는데']]:[['무 캐는 경기를 승으로 돌려야 순위가 오름','상대 내려앉으면 어떻게 찬스 만들지가 문제'],['한번 밀리면 역습에서 수비라인 유지해야 됨','수미가 뒤 남아주면 센백 부담은 줄긴 하지']],
  personal:(f.sport==='eleven'&&f.tags?.[0]==='득점'?statTalk['골']:(statTalk[f.tags?.[0]]||[])).map((v,i)=>[v,[
    f.sport==='five'?'박스스코어랑 출전시간 같이 봐야 감이 옴':'출전시간이랑 역할이 다르면 수치 차이 날수밖에 없음',
    '같은 경기수라도 풀타임 뛰었는지 따로 봐야됨',
    '시즌 중간이면 표본 더 쌓이고 다시 비교해야지'][i%3]]),
  offer:[[`${other} 제안이면 주전 자리부터 확인하고 사인할듯`,'조건 좋아도 벤치만 앉아있으면 손해니까'],['계약 기간 길다고 무조건 이득은 아님','옵션 붙은거랑 보장된 돈도 따로 봐야 됨']],
  contract:[['기본연봉에 인센 따로 들어가나','인센은 적혀있어도 조건 채워야 받는거임'],['계약 긴게 선수 입장에선 편할수도 있겠네','시즌 중에 폼 떨어지거나 부상 나도 버틸 여유 있으니까']],
  transfer:[[`${other}에서 자리 잘 잡았으면 한다`,'전술 바뀌면 적응하는 데 몇 경기 걸릴수도 있음']],
  health:[['복귀전부터 풀타임 시키지는 말았으면','한번 더 다치면 팀도 선수도 시즌 꼬일텐데']],
  award:[['개인상 받은건 진짜 축하할일이지','다음 목표는 팀 성적까지 따라주는거였으면']],
  ranking:[['순위 한칸 올리는게 생각보다 어렵더라','밑에 팀한테 잡히는 경기부터 줄이는게 나음']],
  playoff:[['단기전은 상대가 약점 알고 나오면 바로 고쳐야함','정규시즌이랑 달리 같은 조합 계속 들고가긴 어렵지']],
  free:[['간식으로는 뭐 먹음','새벽 경기면 따뜻한 차만 마심']],
  fan:[['직관 가면 기록표 덜 보게 되더라','집에서 볼 땐 잠깐 멈추고 경기 기록부터 보는데']],
 }[topic]||[];
 return [...scoped,...byTopic];
};
const makeComment=(fact,angle,n,i)=>{
 const q=hash(n+':comment:'+i),role=pick(COMMENT_ROLES,q);
 const sticker=q%100<10?pick(STICKERS,hash(q+':sticker')):null;
 const specific=linesFor(fact),pairs=convo(fact),pair=pairs.length?pick(pairs,hash(q+':pair')):null;
 const roster=fact.topic==='roster'||fact.topic==='rookie',usePair=!sticker&&pair&&(roster||q%5!==0);
 const text=sticker?'':usePair?pair[0]:q%5===0?pick(brief,q+i):pick(specific,(q+i)%specific.length);
 const replies=usePair&&q%3===0?[{id:'r'+i,virtual:true,author:author(q,3),text:pair[1],role:'답글',replies:[]}]:[];
 return {id:'c'+i,virtual:true,author:author(q,i),role,text,...(sticker?{sticker}:{}),replies,likes:q%44};
};

const partnerRoles=pos=>({
 '포인트 가드':['센터','파워 포워드','슈팅 가드'],
 '슈팅 가드':['포인트 가드','스몰 포워드'],
 '스몰 포워드':['포인트 가드','파워 포워드','슈팅 가드'],
 '파워 포워드':['센터','포인트 가드'],
 '센터':['포인트 가드','파워 포워드'],
 '골키퍼':['중앙 수비수'],
 '중앙 수비수':['골키퍼','미드필더'],
 '측면 수비수':['윙어','미드필더'],
 '미드필더':['중앙 수비수','스트라이커','윙어'],
 '윙어':['측면 수비수','스트라이커'],
 '스트라이커':['미드필더','윙어']
})[pos]||[];
const finance=(p,v)=>`${fmt(v)} ${p.id==='five'?'백만 달러':'백만 유로'}`;
export function careerFacts(c,p){
 if(!c||!p)return[];
 const out=[],S=c.season,player=c.p.name,team=c.stage==='pro'?p.teams[c.team]?.name:p.amTeams[c.amTeam],sn=S.no,gp=S.gp,live=sn*1000+700+S.block*10;
 const add=(topic,id,detail,opt={})=>out.push({topic,sport:p.id,id:`${topic}-${id}`,detail,value:opt.value||detail,season:opt.season??sn,gp:opt.gp??gp,sort:opt.sort??live,team:opt.team??team,player:opt.player??player,tags:opt.tags||[],meta:opt.meta||{},verified:topic!=='fan'&&topic!=='free'});
 add('start',`s${sn}`,`${team} 소속 ${player}, ${c.p.age}세, ${sn}시즌을 맞았다. 포지션은 ${p.sport.positions.find(q=>q.id===c.p.pos)?.label||c.p.pos}.`,{value:`${sn}시즌 ${c.p.age}세`});
 add('status',`${sn}-overall`,`${player} 종합 ${fmt(myOvr(c,p))}, 통산 최고 ${fmt(c.peak)}.`,{value:`종합 ${fmt(myOvr(c,p))}`});
 for(const [key,nm] of [['coach','감독 신뢰'],['chem','팀 호흡'],['fame','인기'],['cond','체력']])add('status',`${sn}-${key}`,`${player} 현재 ${nm} ${fmt(c.s[key])}/100.`,{value:`${nm} ${fmt(c.s[key])}`,tags:[nm]});
 if(S.w+S.l+(S.d||0)>0)add('result',`${sn}-total`,`${team} 이번 시즌 ${rec(p,S)}, 선수 출전 ${gp}경기.`,{value:rec(p,S),meta:{w:S.w,l:S.l,d:S.d||0,gp}});
 if(c.last?.games){add('result',`${sn}-block${S.block}`,`지난 구간 ${c.last.games}경기, ${rec(p,c.last)}.`,{value:`지난 구간 ${rec(p,c.last)}`,meta:{w:c.last.w,l:c.last.l,d:c.last.d||0,gp:c.last.games}});if(c.last.miss||c.last.hurt)add('health',`${sn}-block${S.block}`,`지난 구간 ${c.last.miss||0}경기 결장${c.last.hurt?`, 부상 발생 ${c.last.hurt}경기 분량`:''}.`,{value:`결장 ${c.last.miss||0}경기`});}
 if(gp>0){const avg=averages(c,p);for(const [k,nm] of p.lineLabels){const value=p.id==='five'?`${nm} 경기당 ${fmt(avg[k])}`:`${nm} ${fmt(avg[k]*gp)} (경기당 ${fmt(avg[k])})`;add('personal',`${sn}-${k}`,`${player} 이번 시즌 ${gp}경기, ${value}.`,{value,tags:[nm]});}add('status',`${sn}-minutes`,`${player} 예상 출전시간은 ${fmt(minutesOf(c,p))}분이다.`,{value:`출전시간 추정 ${fmt(minutesOf(c,p))}분`});}
 for(const g of p.sport.groups){const count=S.focus[g.id]||0; if(count)add('training',`${sn}-${g.id}`,`${player} 이번 시즌 ${g.label} 훈련 ${count}회. 관련 능력치 ${g.stats.map(k=>`${p.sport.stats.find(x=>x.id===k)?.label||k} ${fmt(c.p.st[k])}`).join(', ')}.`,{value:`${g.label} ${count}회`,tags:[g.label]});}
 for(const st of p.sport.stats){const diff=c.p.st[st.id]-(S.start?.[st.id]??c.p.st[st.id]);if(Math.abs(diff)>.09)add('training',`${sn}-diff${st.id}`,`${player} 시즌 시작 대비 ${st.label} ${diff>=0?'+':''}${fmt(diff)}, 현재 ${fmt(c.p.st[st.id])}.`,{value:`${st.label} ${diff>=0?'+':''}${fmt(diff)}`,tags:[st.label]});}
 for(const id of S.used||[]){const ev=p.events.find(e=>e.id===id);if(ev)add('event',`${sn}-${id}`,`이번 시즌 '${ev.title}' 일정이 진행됐다.`,{value:ev.title,tags:[ev.title]});}
 if(c.phase==='event'&&c.card?.pick!=null){const ev=p.events.find(x=>x.id===c.card.id);if(ev)add('event',`${sn}-${ev.id}-decision`,`'${ev.title}'에서 '${ev.choices[c.card.pick]?.label||'선택'}' 선택 완료. 결과 ${c.card.good?'긍정':'부정'}.`,{value:`${ev.title} 선택 완료`});}
 if(c.phase==='clutchEnd'&&c.card?.res){const r=c.card.res,opp=c.stage==='pro'?p.teams[c.card.opp]?.name:p.amTeams[c.card.opp],xs=Object.entries(r.box||{}).map(([k,n])=>`${p.lineLabels.find(q=>q[0]===k)?.[1]||({stops:'수비',shots:'슛',fgm:'야투 성공',fga:'야투 시도',tpm:'3점 성공',tpa:'3점 시도',tov:'턴오버'}[k])||k} ${n}`);add('clutch',`${sn}-${S.block}-${c.card.opp}`,`${team} 대 ${opp||'상대'}, 승부처 ${r.draw?'무승부':r.win?'승리':'패배'}. ${player} ${xs.join(', ')}.`,{value:`승부처 ${r.draw?'무승부':r.win?'승리':'패배'}`,tags:[opp||'상대']});}
 if(c.con){const x=c.con;add('contract',`${sn}-signed`,`${team}의 ${player}, 남은 계약 ${x.years}년, 연봉 ${finance(p,x.pay)}.`,{value:`연봉 ${finance(p,x.pay)}`});if(x.bonus!=null)add('finance',`${sn}-bonus`,`${player} 계약금 ${finance(p,x.bonus)}.`,{value:`계약금 ${finance(p,x.bonus)}`});if(x.incentive)add('contract',`${sn}-incentive`,`${player} 계약 인센티브 조건: ${p.lineLabels.find(k=>k[0]===x.incentive.key)?.[1]||x.incentive.key} ${x.incentive.target} ${x.incentive.total?'누적':'평균'} 이상, 조건액 ${finance(p,x.incentive.amount)}. 조건 충족 시 지급된다.`,{value:'조건부 인센티브'});}
 if(c.phase==='draft'&&c.card){const d=c.card,t=p.teams[d.team]?.name;add('draft',`${sn}-${d.team}`,`${player}의 ${p.id==='five'?(d.pick?`전체 ${d.pick}순위 지명`:'미지명 계약 제안'):'프로 입단 제안'}, ${t}, ${d.years}년 ${finance(p,d.pay)}. 아직 입단 전이다.`,{team:t,value:p.id==='five'&&d.pick?`전체 ${d.pick}순위`:'첫 프로 입단'});}
 if(c.stage==='pro'&&c.pick!==undefined)add('draft',`${sn}-signed`,`${player}의 프로 입단 기록${c.pick?` 전체 ${c.pick}순위 지명`:''}.`,{value:'프로 입단 기록'});
 if(c.phase==='offers')for(const [i,o] of (c.card?.list||[]).entries())add('offer',`${sn}-${i}`,`${p.teams[o.team]?.name}의 계약 제안: ${o.years}년, ${finance(p,o.pay)}. 아직 계약은 체결되지 않았다.`,{team:p.teams[o.team]?.name,value:`${o.years}년, ${finance(p,o.pay)}`});
 if(c.stage==='pro'){
  const prior=c.hist.filter(h=>h.pro).at(-1);if(prior&&prior.team!==c.team)add('transfer',`${sn}-${prior.team}-${c.team}`,`${player} 소속이 ${p.teams[prior.team]?.name}(${prior.no}시즌)에서 ${team}(${sn}시즌)으로 변경됐다.`,{tags:[p.teams[prior.team]?.name],value:`${p.teams[prior.team]?.name} → ${team}`});
  const rows=table(c,p);if(S.w+S.l+(S.d||0)>0){add('ranking',`${sn}-mine`,`${team} 현재 ${p.id==='five'?'컨퍼런스':'리그'} ${seedRank(c,p)}위, ${rec(p,S)}.`,{value:`${seedRank(c,p)}위`});for(let i=0;i<rows.length;i++){const r=rows[i],t=p.teams[r.i];if(r.i===c.team)continue;add('ranking',`${sn}-team${r.i}`,`${t.name} 현재 성적 ${rec(p,r)}${p.id==='eleven'?`, 리그 ${i+1}위`:', '}.`,{team:t.name,player:'',value:rec(p,r),sort:live-20-i});}}
 }
 // A school athlete can still read the game's current simulated professional rosters.
 // Do not manufacture pro standings before the game has simulated any professional games.
 for(const lg of leagueNow(c,p)){
   const t=p.teams[lg.i],roster=[...lg.roster].sort((a,b)=>b.ovr-a.ovr),top=roster.slice(0,3);
   add('preview',`${sn}-${lg.i}`,`${t.name} 등록 선수는 ${roster.length}명이다. 능력치가 높은 선수는 ${top.map(r=>`${r.name} ${fmt(r.ovr)}`).join(', ')}. `,{team:t.name,player:'',value:`구단 전력 ${fmt(lg.power)}`,tags:top.map(r=>r.name),meta:{count:roster.length,top:top.map(r=>r.name),power:fmt(lg.power)},sort:live-70});
   for(const pos of p.sport.positions){const group=roster.filter(r=>r.pos===pos.id);if(!group.length)continue;add('depth',`${sn}-${lg.i}-${pos.id}`,`${t.name} ${pos.label} 등록 선수는 ${group.length}명으로, ${group.map(r=>`${r.name} ${fmt(r.ovr)}`).join(', ')}`,{team:t.name,player:'',value:`${pos.label} ${group.length}명`,tags:[pos.label,...group.map(r=>r.name)],meta:{pos:pos.label,names:group.map(r=>r.name),count:group.length},sort:live-75});}
   for(const r of roster){const pos=p.sport.positions.find(x=>x.id===r.pos)?.label||r.pos,high=Object.entries(r.st||{}).sort((a,b)=>b[1]-a[1]).slice(0,2).map(([k,v])=>`${p.sport.stats.find(q=>q.id===k)?.label||k} ${fmt(v)}`);add(r.rookie?'rookie':'roster',`${sn}-${r.id}`,`${t.name} 소속 ${r.name} 선수는 ${r.age}세 ${pos}다. 종합 능력치는 ${fmt(r.ovr)}${r.rookie?', 이번 시즌 신인':''}. 주요 능력치 ${high.join(', ')}.`,{team:t.name,player:r.name,value:`종합 ${fmt(r.ovr)} ${pos}`,tags:[pos,...high],meta:{pos,high,age:r.age,ovr:fmt(r.ovr),rookie:r.rookie,peer:roster.find(t=>t.id!==r.id&&t.pos===r.pos)?.name,partner:roster.find(t=>t.id!==r.id&&partnerRoles(pos).includes(p.sport.positions.find(q=>q.id===t.pos)?.label))?.name},sort:live-80});}
 }
 if(S.post){const x=S.post,opp=p.teams[x.opp]?.name;add('playoff',`${sn}-${x.round}`,`${p.id==='five'?'플레이오프':'챔피언스컵'} ${x.round+1}라운드, ${team} 상대 ${opp||'대진 완료'}, 기록 ${x.w}승 ${x.l}패${x.done?` (${x.done==='champion'?'우승':'탈락'})`:''}.`,{value:`${x.w}승 ${x.l}패`,tags:[opp]});}
 for(const r of c.hist){const t=teamOf(p,r),sort=r.no*1000+990;add('history',`${r.no}`,`${player} ${r.no}시즌 ${t}, ${r.gp}경기, ${rec(p,r)}, 종합 ${fmt(r.ovr)}.`,{season:r.no,gp:r.gp,team:t,value:rec(p,r),sort});for(const [k,nm] of p.lineLabels){const value=p.id==='five'?`${nm} 경기당 ${fmt(r.avg[k])}`:`${nm} ${fmt(r.avg[k]*r.gp)}`;if(r.gp)add('personal',`hist-${r.no}-${k}`,`${player} ${r.no}시즌 ${r.gp}경기 출전, ${value}.`,{season:r.no,gp:r.gp,team:t,value,tags:[nm],sort:sort-1});}for(const a of r.aw)add('award',`${r.no}-${a.id}`,`${player} ${r.no}시즌 ${a.label} 수상 기록. 소속 ${t}.`,{season:r.no,gp:r.gp,team:t,value:a.label,tags:[a.label],sort:sort+1});if(r.rank)add('ranking',`hist-${r.no}`,`${t} ${r.no}시즌 최종 ${r.rank}위, ${rec(p,r)}.`,{season:r.no,gp:r.gp,team:t,value:`최종 ${r.rank}위`,sort:sort-2});if(r.incentive)add('finance',`${r.no}-incentive`,`${player} ${r.no}시즌 달성 인센티브 지급 기록 ${finance(p,r.incentive)}.`,{season:r.no,gp:r.gp,team:t,value:`지급 ${finance(p,r.incentive)}`,sort:sort-2});}
 for(const [k,goal] of p.milestones||[]){const nm=p.lineLabels.find(x=>x[0]===k)?.[1]||k,sum=c.hist.filter(r=>r.pro).reduce((a,r)=>a+(r.avg[k]||0)*r.gp,0);if(sum>=goal*.25)add('milestone',`${sn}-${k}`,`${player} 프로 결산 누적 ${nm} 약 ${fmt(sum)} (${goal} 목표 대비 ${fmt(sum/goal*100)}%). `,{value:`${nm} 약 ${fmt(sum)}`,tags:[nm]});}
 // Purely fictional community conversation, explicitly no event/score assertion.
 add('fan',`${sn}-discussion`,`${team} 응원석에서 시즌 이야기를 나눠 보자.`,{value:'시즌 응원 이야기'});
 add('free',`${sn}-daily`,'잠깐 쉬어 가는 잡담.',{team:'',player:'',value:'일상 잡담',sort:live-11});
 return out;
}

const factLine=x=>x.fact.value.replaceAll('·',' ').replaceAll('|',' ').replace(/\s+/g,' ').trim();
const focus=x=>x.fact.detail.replace(/, \./g,'.').replace(/([A-Za-z])은 /g,'$1 선수는 ').trim();
const season=x=>x.fact.season+'시즌';
const who=x=>x.fact.player?x.who+' ('+x.fact.team+')':x.who;
const headline=x=>{
 const v=factLine(x),w=who(x),t=x.fact.topic;
 switch(t){
 case 'offer':return `${w}, ${v} 계약 제안 받았다`;
 case 'draft':return `${w}, ${v} 소식`;
 case 'transfer':return `${w} 소속 변경, ${v}`;
 case 'award':return `${w}, ${v} 수상`;
 case 'history':return `${w}의 ${season(x)} 결산은 ${v}`;
 case 'ranking':return `${w}, 현재 ${v}`;
 case 'preview':return `${w} 개막 명단 기준 ${v}`;
 case 'depth':return `${w} 선수단 현황, ${v}`;
 case 'roster':case 'rookie':return `${w}, ${v}`;
 case 'health':return `${w}, ${v}`;
 case 'training':return `${w}의 시즌 훈련, ${v}`;
 case 'event':return `${w}, 이번 시즌 ${v}`;
 default:return `${w}의 ${v}`;
 }
};
const titleBase=x=>headline(x)+' ('+season(x)+')';
const forumBase=x=>`${x.fact.player?x.fact.player:x.who} ${factLine(x)}`;

const ftitle=(x,i)=>{
 const v=forumBase(x),s=x.fact.season,t=x.fact.topic,w=nick(x.who),m=factLine(x);
 const choose=a=>a[i%a.length];

 if(t==='roster'||t==='rookie'){
 const p=x.fact.meta?.pos||x.fact.tags?.[0]||'',h=x.fact.meta?.high?.[0]||m,age=x.fact.meta?.age||'';

 const peer=nick(x.fact.meta?.peer),partner=nick(x.fact.meta?.partner),n=hash(x.fact.id+':title:'+i+':'+x.angle[0]),pickTitle=a=>pick(a,n);
 const specialist={
  '포인트 가드':[`${w} 메인 핸들러로 쓰는게 나으려나`,`${w} 픽앤롤 할때 빅맨 누가 맞을까`,`수비가 드랍으로 나오면 점퍼가 있어야될텐데 (${w})`,`두번째 핸들러랑 같이 나올때 볼 점유 누가 더 가져갈까 (${w})`,`상대가 트랩 걸어오면 빅한테 볼 빨리 빼줄수 있으려나 (${w})`,`공격 템포 끌어올리는 역할 맡아주면 좋겠음 (${w})`],
  '슈팅 가드':[`${w} 볼 없을때 코너에 세워두는게 더 나을까`,`${w} 2번 수비도 좀 지켜보고 싶음`,`오프볼 스크린 활용하는 세트는 어울리려나 (${w})`,`주전가드 쉴때 세컨핸들러 맡기는 것도 방법 아닐까 (${w})`,`캐치앤슛 위주로 가면 팀 공격 좀 편할거같은데 (${w})`,`상대 에이스 가드 매치업 붙여도 괜찮을까 (${w})`],
  '스몰 포워드':[`${w} 같은 윙은 어떤 조합이 베스트냐`,`${w} 3번 자리에서 수비 매치업 궁금함`,`스위치 수비하는 라인업에 넣는거 어떰 (${w})`,`코너 비워주고 림어택 시켜도 재밌을듯 (${w})`,`비볼핸들러로 쓸때 공격 동선이 궁금함 (${w})`,`빠른 템포로 전환할때 윙 맡기면 어떨까 (${w})`],
  '파워 포워드':[`${w} 4번에 넣고 센터 누굴 쓰려나`,`${w} 스트레치빅 역할까지 될까`,`스트레치랑 골밑형 빅 같이 쓰는거 난 찬성 (${w})`,`숏롤에서 패스 돌리는 역할도 보고싶음 (${w})`,`빅 둘 넣으면 공간 답답할지 궁금하네 (${w})`,`수비 리바 먼저 챙기는 쪽으로 가면 어떰 (${w})`],
  '센터':[`${w} 센터로 두고 픽앤롤 보고싶네`,`${w} 골밑에 놓으면 나머지 외곽 어떻게 짤까`,`림프로텍터 뒤에 두고 외곽 압박 세게 가면 어떨까 (${w})`,`스크린 걸고 슬립하는 공격 보고싶네 (${w})`,`하이포스트에서 볼 받아주면 컷인 넣기 편할듯 (${w})`,`공리 들어갈때 역습 차단은 누가 해줘야 되지 (${w})`],
  '골키퍼':[`${w} 후방에서 공 돌릴때 패스 판단 궁금함`,`${w} 수비라인 높이 올리는 전술이랑 맞으려나`,`전방 압박 들어올때 롱킥 써도 되겠는데 (${w})`,`세컨볼 처리까지 잘해주면 수비 좀 편해질듯 (${w})`,`높은 수비라인 뒤쪽 커버 타이밍이 중요하겠다 (${w})`,`일대일 상황에서 각 좁히는거 챙겨보고싶음 (${w})`],
  '중앙 수비수':[`${w} 옆에 커버해주는 센백 붙여주는게 나을까`,`${w} 센백 조합 어떻게 쓰려나`,`센터백 한명 전진시키면 다른 한명은 남겨야하지 않냐 (${w})`,`빌드업 압박 받을때 수미 도움 얼마나 필요할까 (${w})`,`상대 톱이 내려오면 따라가야 할지 궁금함 (${w})`,`역습 때 센백 간격부터 좁혀줬으면 (${w})`],
  '측면 수비수':[`${w} 올라갈때 뒷공간 누가 메워주냐`,`${w} 풀백이면 윙하고 연계 좀 보고싶은데`,`인버티드 풀백으로 들어오는 움직임은 어울릴까 (${w})`,`윙어 안으로 접으면 바깥 오버랩 나와줘야지 (${w})`,`풀백 높이 올릴때 수미가 측면으로 빠져줄까 (${w})`,`언더랩으로 박스 안쪽 뛰어들면 어떨까 (${w})`],
  '미드필더':[`${w}는 투볼란치가 좋을까`,`${w} 중원 압박할때 어떻게 쓰면 좋음?`,`공 받기 전에 주변 보고 돌아설수 있는지가 중요하다고 봄 (${w})`,`수미 한명은 뒤에 남기고 이 선수 자유롭게 써도 될까 (${w})`,`중원에 숫자 많이 둘때 전개 누가 맡는게 좋을까 (${w})`,`세컨볼 잡고 바로 전방 패스 넣는 역할 보고싶음 (${w})`],
  '윙어':[`${w} 터치라인 붙여두는게 나을까`,`${w}는 풀백이 뒤에서 받쳐줘야 더 편할거같은데`,`반대발 윙으로 감차 노리게 두는게 나을까 (${w})`,`측면에서 돌파 막히면 풀백 올라오는거 기다려도 좋지 (${w})`,`수비라인 뒤로 빠지는 첫 움직임이 궁금함 (${w})`,`서로 자리 스위칭하는 공격이 더 잘 맞으려나 (${w})`],
  '스트라이커':[`${w}한테 크로스 많이 올리는게 나을까`,`${w} 톱 두고 2선은 어떻게 짤까`,`등지고 받아줄때 2선이 따라붙는 조합이면 좋겠네 (${w})`,`톱이 센백 끌어내면 빈공간에 누가 들어가야할까 (${w})`,`박스 안에서 원터치 슛 위주로 쓰면 어울릴듯 (${w})`,`상대 내려앉으면 톱한테 어떻게 공 넣어주는게 나을까 (${w})`],
 }[p]||[];
 const options=[...specialist];if(!specialist.length)options.push(`${w} 경기 챙겨본 사람?`,`${p} 자리에 ${w} 어떻게 쓰면 좋음?`);
 if(age>=32)options.push(`${age}살 ${w}는 이제 체력관리 진짜 해줘야 한다고 봄`,`${w} 쉬는 경기 라인업도 미리 짜두긴 해야 될듯`);
 if(x.fact.meta?.rookie)options.push(`${w} 신인인데 누가 먼저 경기 나오려나`,`${w}는 첫 시즌 어떻게 키울까`);
 if(peer)options.push(`${w}하고 ${peer} 역할분담 어떻게 가져갈까`,`${x.fact.team}) ${w} 쉬는 날엔 ${peer} 쓸거같음?`,...(p==='골키퍼'?[]:[`${peer}하고 ${w} 같이 뛰면 자리 겹칠려나`]));
 if(partner)options.push(`${w}랑 ${partner} 조합 보고싶다`,`${x.fact.team}에서 ${partner} 옆에 ${w} 넣으면 어떨거같음`);
 return pickTitle(options);
 }
 if(t==='start')return x.fact.season===1?`${w} 첫 시즌 기대되네 (${m})`:`${w} 올해 ${m}네`;
 if(t==='draft')return x.fact.id.endsWith('-signed')?`${w} 처음 프로 들어갔을 때 생각난다 (${s}시즌 기록)`:`${w} 입단 제안 왔네 (${m})`;
 if(t==='status'){
  if(statusPrivate(x.fact))return `${w} ${pick(statusContext(x.fact),hash(x.fact.id+':t:'+i))}`;
  if(m.startsWith('종합'))return choose([`${w} 주전으로 보고있음?`,`${w} 지금 어느정도까지 성장한거같음`,`${w} 조합 잘 맞는 선수 붙여주면 어떨까`]);
  return choose([`${w} 요즘 상태 보니까 ${m}인데`,`${w} ${m} 이게 어느 정도임?`,`${w} ${m} 체크하는 팬 있나`]);
 }
 if(t==='preview')return choose([`${w} 올해 명단 어때보임`,`${w} 주축선수들 같이 쓰는거 궁금함`,`${w} 이 조합으로 어떻게 나올까`]);
 if(t==='depth'){
 const a=x.fact.meta||{},ns=a.names?.map(nick)||[],p=a.pos||m,k=hash(x.fact.id+':depth-title:'+x.angle[0]+':'+i);
 const options=[
  `${w} ${p} 백업 이정도면 괜찮음?`,
  `${p} 쪽은 ${w} 로테 누구부터 들어가려나`,
  `${w}에서 ${p} 보강할 필요 있어보임?`,
  `${w} 핵심 ${p} 쉬는날 어떻게 운영할까`,
  `${w}) ${p}는 시즌 내내 체력관리 좀 해줬으면`,
  `${w} ${p} 뎁스에 대해서 이야기해보자`,
  `${p} 여러명 같이 내보내는 전술 어떰 (${w})`,
  `${w} ${p} 자리에서 선발 경쟁 누가 이길까`];
 if(ns.length>=2)options.push(`${ns[0]}이랑 ${ns[1]} 번갈아 쓰는거 어때`,`${w} ${ns[0]} 말고 ${ns[1]} 기용도 보고싶네`);
 return pick(options,k);
 }
 if(t==='result')return choose([`${x.fact.team||w} ${m}인데 남은 경기 어떨까`,`${x.fact.team||w} 이번 성적 ${m}`,`${x.fact.team||w} 성적 보고 왔는데 (${m})`]);
 if(t==='ranking')return choose([`${x.fact.team||w} ${s}시즌 ${m}임`,`${x.fact.team||w} 순위표 확인해봤는데 ${m}`,`${x.fact.team||w} ${m} 어떻게 생각함 (${s}시즌)`]);
 if(t==='personal')return choose([`${w} ${s}시즌 ${m} 찍었네`,`${w} ${m}인데 이정도면 어떰 (${s}시즌)`,`${w} 기록 찾아본 사람 (${s}시즌 ${m})`]);
 if(t==='award')return `${w} ${s}시즌 ${m} 받았구나`;
 if(t==='transfer')return `${w} 소속 바뀜 (${m})`;
 if(t==='contract'||t==='offer'||t==='finance')return choose([`${w} 계약 조건 보니까 ${m}`,`${w} ${m} 정도면 어떤 편임?`,`${w} ${m} 기록 가져옴`]);
 if(t==='history')return `${w} ${s}시즌 기록 다시봤는데 ${m}`;
 if(t==='health')return `${w} 이번 구간 ${m}이라는데`;
 if(t==='training')return `${w} 훈련 기록 보니까 ${m}`;
 if(t==='clutch')return `${w} 승부처 결과 뜸 (${m})`;
 if(t==='playoff')return `${w} 지금 시리즈 ${m}`;
 if(t==='milestone')return `${w} 통산 ${m}까지 왔네`;
 if(t==='event')return `${w} ${m} 소식 봤냐`;
 return `${v} 어떻게 봄`;
};

const bodyPart=(x,i)=>{
 const f=x.fact,m=f.meta||{},t=f.topic,w=nick(x.who),v=factLine(x),n=hash(f.id+':'+i+':'+x.angle[0]),choose=a=>pick(a,n);
 const pair=convo(f),opinion=pair.length?pick(pair,n)[0]:pick(linesFor(f),n);
 const h=m.high||[],p=m.pos||'',a=m.age;
 if(t==='roster'||t==='rookie'){
  const peer=nick(m.peer),partner=nick(m.partner);
  const posLines=positionTalk[f.sport]?.[p]||[],q=posLines.length?pick(posLines,n)[0]:opinion;
  const lines=[
   `${w} ${p}로 뛰는거 처음부터 좀 유심히 볼 생각임\n${q}`,
   peer?`${peer}랑 출전시간 어떻게 나눌까`:`${opinion}`,
   partner?`${w} ${partner} 같이 쓰면 어때\n${q}`:`${w} ${p}로 쓸거면 ${q}`,
   `${opinion}`,
   `${w}는 정확히 맡길 역할을 정해줬으면. ${q}`,
   `${f.team} 라인업 때문에 궁금한데\n\n${q}\n${peer?`${peer}랑 같이 뛸때도 어떻게 되는지 궁금`:f.sport==='five'?'감독이 어떤 라인업으로 같이 내보낼지 보고 판단하려고':'다른 포지션 선수랑 어떻게 맞는지도 보고싶음'}`
  ];return lines[i%6];
 }
 if(t==='preview'){
  const names=m.top?.slice(0,2).join(', ')||f.team;
  return choose([`${names} 같이 나오는거 보고싶음\n${opinion}`,`${m.count||''}명 등록했네\n${opinion}`,opinion,`${names}\n명단만 봐선 감 안오는데 조합이 맞으면 꽤 볼만하겠다`]);
 }
 if(t==='depth'){
  const names=m.names||f.tags?.slice(1)||[],list=names.slice(0,4).join(', ');
  return choose([`${list}\n여기서 선발 누가 될까`,`${opinion}\n${list}`,`${m.count||names.length}명 중에 누가 백업 맡을지 궁금하네\n${list}`]);
 }
 if(t==='result'){
  const poor=(m.l||0)>(m.w||0);
  return choose([poor?'하 답답하다. 남은 경기라도 좀 잘 풀렸으면':`이대로만 승수 쌓아주면 볼맛 날듯`,`${v}\n${opinion}`,`${poor?'승률 더 떨어지기 전에':'남은 경기엔'} 로테이션도 좀 챙겨줬으면 좋겠음`]);
 }
 if(t==='status'&&statusPrivate(f))return choose(statusContext(f));
 if(t==='status'&&v.startsWith('종합'))return choose([opinion,`${v.replace('종합','오버롤')}이면 나쁘지 않은가?\n${opinion}`,`${opinion}\n아직 플레이하는 모습 더 보고 판단할래`]);
 if(t==='start')return choose([f.season===1?'첫 경기부터 잘할 필요는 없고 일단 시간 좀 많이 받았으면':'올해는 얼마나 성장할지 궁금함',opinion,`${v}\n${opinion}`]);
 if(t==='personal')return choose([`${f.gp}경기 뛰고 ${v} 찍은거구나\n${opinion}`,opinion,`${v}\n같은 포지션 선수들 기록이랑 비교해본 사람?`]);
 if(t==='ranking')return choose([f.id.includes('hist-')?`${f.season}시즌 얼마전 같은데 다시 보니까 묘하네`:opinion,`${v}\n${opinion}`,opinion]);
 if(t==='health')return choose(['아 다치지 말자 진짜',opinion,`${v}이라니 몸 상태 계속 봐야할듯`]);
 if(t==='offer')return choose([`${f.team}에서 ${v} 제안한거고 아직 사인은 안했나봄\n${opinion}`,`${opinion}\n다른 팀 조건도 좀 보고 골랐으면`]);
 if(t==='contract'||t==='finance')return choose([opinion,`${v}\n${opinion}`]);
 if(t==='transfer')return choose([opinion,`${v}\n${opinion}`]);
 if(t==='draft')return choose([opinion,f.id.endsWith('-signed')?'프로 처음 왔을 땐 어떤 역할 했는지 기록 찾아봐야겠다':`${f.team}에서 기회좀 줬으면`]);
 if(t==='clutch')return choose([opinion,`${v}\n${opinion}`]);
 if(t==='award')return choose(['캬 이건 못참지 축하한다',opinion,`${v}이라니 오래 기억에 남겠네`]);
 if(t==='playoff')return choose([opinion,`${v}\n다음 판에 누가 나올지부터 확인하고 옴`]);
 if(t==='milestone')return choose([opinion,`${v}\n다치지말고 기록 더 쌓았으면`]);
 if(t==='history')return choose([opinion,`${f.season}시즌 ${v}\n다시 보니까 생각보다 시간이 많이 지났네`]);
 if(t==='training')return choose([opinion,`${v}\n실전에서 얼마나 달라졌는지 경기 보고싶네`]);
 if(t==='event')return choose([opinion,`${v} 얘기 봤는데 본인은 고민됐을듯`]);
 return opinion;
};
export const ARTICLE_FORMS=Array.from({length:6},(_,i)=>({name:['단신','선수 소식','기록','구단 소식','경기 결과','시즌 소식'][i],title:titleBase,body:focus}));
export const THREAD_FORMS=Array.from({length:6},(_,i)=>({name:['잡담','한줄 반응','질문글','기록 비교','관전 후기','토론'][i],title:x=>ftitle(x,i),body:x=>bodyPart(x,i)}));

const threadResponse=(f,title,body,stance)=>{
 const m=f.meta||{},five=f.sport==='five',p=m.pos||'',subject=nick(f.player),count=m.count||0;
 if(stance==='supportive'&&statusPrivate(f)&&/-fame$/.test(f.id))return [['좋은 경기 하나씩 쌓이면 팬 더 늘겠지','지금부터 오래 지켜보는것도 재미있음'],['응원하는 사람 여기 한 명 더 있음','같이 응원하자'],['경기 뜨는날마다 챙겨보고 있음','올해 좋은 장면 많이 나왔으면']];
 if(stance==='supportive'&&f.topic==='award')return [
 ['이건 진짜 축하할일이지','시즌 내내 응원한 입장에서도 뜻깊다'],['좋은 기록 오래 남았으면','내년에도 이런 소식 듣고싶음'],['팬들이 같이 기뻐할만한 소식이네','개인상이니까 본인도 많이 기뻤을듯']
 ];
 if(stance==='supportive')return [
  ['진짜 부상 없이 한 시즌만 다 뛰어줬으면 좋겠다','무리해서 빨리 복귀하는 일은 없었으면'],
  [five?'백투백 때는 적당히 쉬어도 이해함':'컵대회는 한두 경기 쉬어도 이해함','길게 보려면 체력부터 챙겨야지'],
  ['못하는 날도 있겠지만 계속 응원할거임','좋은 날만 응원하는건 아니니까'],
  ['경기 끝나고 웃는 얼굴 많이 봤으면','이번 시즌은 좋은 일 많았으면 한다'],
  ['팬 입장에서는 오래 건강하게 뛰는 게 제일 좋음','시즌 한번 길게 치러보면 진짜 쉬운 일 아니더라']
 ];
 if(stance==='critical'){
  if(f.topic==='result')return five?[
   ['승패 보니까 진짜 답답하다. 감독이 로테 돌리는 시간부터 다시 생각해봤으면','일단 주전 다 쉬는 구간만 줄여도 좀 낫지 않을까'],
   ['지고 있으면 스탯 창 보는것도 싫어짐','그래도 원인 없이 선수들한테 다 떠넘기는건 좀'],
   ['다음 경기엔 볼 계속 한명한테 몰아주지 말고 좀 돌렸으면','상대 수비가 헬프 붙으면 반대쪽 외곽을 더 열어줘야지']
  ]:[
   ['이런 승패면 남은 경기 전술 좀 바꿔야하지 않냐','우선 상대 따라 수비라인부터 맞춰봤으면'],
   ['승점 놓치는게 제일 화남. 한두 경기만 바뀌어도 순위가 달라질텐데','못 이기는 날에도 지지 않는 팀이 결국 순위 챙기더라'],
   ['이제는 결과가 필요하다 진짜','선수 탓만 하기 전에 조합부터 보고싶음']
  ];
  return [
   [five?'백업 한명 더 있었으면 좋겠어. 한번 부상나면 로테 바로 깨질듯':'한명 다치면 원래 자리 메울 선수부터 고민이네','당장 새 선수 영입 못하면 다른 포지션도 써보는수밖에'],
   ['긴 시즌 치르는데 지금 뎁스면 좀 불안한게 사실임','뎁스 숫자만 보고 결정하기엔 선수들 역할도 다 달라서'],
   [five?'주전 뛰는 시간을 걍 계속 늘리는건 반대임':'주전 풀타임 계속 뛰게 하는 건 반대임','시즌 끝나고 체력 남아있어야 중요한 경기 이기지']
  ];
 }

 if(f.topic==='preview'){
  const pair=(m.top||[]).map(nick);
  return five?[
   ['우선 주전 다 빠지는 시간대가 걱정돼. 벤치에서 공격 주도할 선수가 누가 있을까','핸들러 한명은 코트에 남기고 나머지 쉬게 하면 될듯'],
   ['팀 전력 자체보다 서로 역할이 안겹치는 조합이 중요함','볼 하나라서 공 없는 쪽 공간 만드는 선수 꼭 필요해'],
   ['빅이 스크린 걸고 나머지가 코너에서 기다리는 공격부터 맞춰보면 좋겠음','상대가 스위치하면 미스매치 먹는 방법도 있어야지'],
   ['선발 조합이 좋아도 백업 센터 부실하면 한 시즌 힘들지','림프로텍터 한명 더 있으면 훨씬 편할듯'],
   ['개막전 상대에 따라서 일단 라인업 달라질것 같은데','상대가 빠른팀이면 우리도 빅 두명 동시에 내긴 어려울수도']
  ]:[
   ['상대가 전방 압박 강하게 걸어올 때 중원에서 한번 받아줄 선수부터 있어야됨','키퍼부터 롱패스만 하면 세컨볼 잡을 사람 필요하지'],
   ['명단 좋다고 서로 위치 겹치면 소용없음. 측면 넓혀줄 선수 있어야지','센터백까지 상대가 끌어내면 반대쪽 공간 쓰기 좋더라'],
   ['후반에 교체할 수비수랑 미드필더도 같이 봤으면 좋겠음','경기 밀린 상황에 수비적인 카드만 남으면 답답하지'],
   ['공격할 때 양 풀백 다 올라가면 역습 맞기 쉬운데 커버 누가 할까','수미 한명 뒤에 남기는게 안정적이긴 해'],
   ['상대 내려앉는 경기면 공간 없을 때 볼터치 질이 중요해 보여','그럴때 짧은 패스로 삼각형 만들어주는게 필요함']
  ];
 }
 if(statusPrivate(f)){
  if(/-coach$/.test(f.id))return [['감독이 어떤 역할을 맡기려고 하는지 좀 봐야될듯','기회를 줄 때마다 잘 맞춰봐야 다음 출전도 있겠지'],['훈련에서 감독 기준 맞추는게 먼저긴 하지','경기에선 배운걸 보여주는게 중요함']];
  if(/-chem$/.test(f.id))return [['같이 뛰는 선수랑 경기 속도 맞춰가는게 먼저라고 봄','패스 타이밍 같은건 한두번 같이 뛰어서는 잘 안맞을수도 있어'],['동료가 어느 방향으로 움직이는지 익혀야 편해짐','꾸준히 같은 조합으로 뛰면 나아질듯']];
 }
 if(f.topic==='contract'||f.topic==='offer'||f.topic==='finance'){
  return [['연봉만 보지 말고 기간이랑 보장 조건부터 봐야지','인센은 조건 안 채우면 못 받는거니까 따로 보고'],['선수 입장에서 출전 기회 계속 받을 팀인지도 크다고 봄','당장 계약금 좋아도 몇년 지나면 또 계약해야 되니까'],['다른 조건이 비슷하다면 긴 계약도 괜찮음','몸 상태나 팀 사정은 중간에 바뀔수 있으니 부담도 있겠지'],...convo(f)];
 }
 if(f.topic==='depth'){
  return [
   [five?`${count}명이면 상대에 따라 출전 시간 엇갈리게 쓰는게 낫지 않을까?`:`${count}명 중에서 누가 컵경기까지 맡을수 있는지가 중요함`,five?'둘 같이 두는것도 가능하긴 한데 수비 매치업 봐야 함':'리그랑 컵대회 같이 있으면 교체 한번씩은 해줘야지'],
   [five?'같은 포지션이라고 다 똑같은 역할은 아니라서 세컨유닛 조합도 봐야됨':'수비적인 선수랑 공격에 가담하는 선수 한명씩 있으면 교체 옵션 괜찮음','포지션 안에서도 서로 장점 달라지는 게 크지'],
   [five?'주전 쉬는 구간에 스코어 관리할 수 있으면 백업은 제역할 하는거임':'주전 빠져도 원래 전술 유지되면 로테이션 성공이라고 봄','반드시 주전급이어야 하는건 아니니까'],
   [five?'가장 힘든건 백투백 때 한명씩 상태 안좋아질 때임':'경기가 몰릴때마다 같은 선수만 쓰면 결국 후반기에 퍼짐','그럴때 교체로 흐름 바꾸는게 감독 역량이기도 하지'],
   ...((positionTalk[f.sport]||{})[p]||[])
  ];
 }
 if(f.topic==='roster'||f.topic==='rookie'){
  const pairs=(positionTalk[f.sport]||{})[p]||[];

  if(/겹칠|역할분담|쉬는 날/.test(title)){
   if(p==='골키퍼')return [['키퍼는 동시출전 못하니까 리그랑 컵에서 나눠쓰는게 낫지','수비진 호흡 고려하면 리그 주전은 한명 정하는게 좋겠음'],...pairs];
   if(five)return [['공격에서 메인 핸들러를 한명 정하고 다른 선수는 받자마자 슛이나 컷인하는 쪽으로 역할 나눠야 할듯','수비에서 사이즈 안맞으면 출전시간을 엇갈리게 하면 되지'],['난 꼭 둘을 같이 쓸 필요는 없다고 봐. 주전 쉬는 구간에 나머지 한명 들어가서 풀어주면 됨','백투백 생각하면 그렇게 쓰는 것도 괜찮겠다'],...pairs];
   return [['같은 자리 등록이라고 무조건 겹치는건 아님. 수비형하고 전진형으로 역할 다르게 줄 수 있지','둘다 한쪽에 몰리면 빈자리 다른 선수가 메워줘야 함'],['동시에 선발로 박기보다는 상대 따라 번갈아 쓰는게 나아보임','전술적인 교체 카드로 남겨도 유용하지'],...pairs];
  }
  const factual=convo(f).filter(([q])=>!q.includes('조합 보고싶')&&!q.includes('조합은 좀 궁금')&&!q.includes('출전시간을 어떻게 나눌지'));
  if(stance==='analytical')return [
   ...pairs.map(([q,r])=>[`${q}. 결국 상대에 따라 역할이 달라질 수도 있다고 봅니다.`,r]),
   ...factual
  ];
  return [...pairs,...factual];
 }
 return convo(f);
};
const postType=(topic,i,kind)=>kind==='news'?topic==='offer'||topic==='draft'?'rumor':'official':topic==='free'?i%3?'daily':'joke':topic==='fan'?i%2?'question':'reaction':topic==='offer'?'rumor':pick(['discussion','question','analysis','review','reaction','joke'],i);
const boardOf=(type)=>['reaction','daily'].includes(type)?'chat':type==='joke'?'gallery':type==='question'||type==='analysis'||type==='review'||type==='rumor'?'forum':'fans';
// Generate all meaningful angles for a factual record; feed publication is capped to a useful
// rotation (at most two per current fact), not hundreds of duplicates on top of one event.
function oneVariant(fact,kind,seed,i){
 const topic=fact.topic,A=TOPIC_ANGLES[topic]||TOPIC_ANGLES.status,board=CAT[topic]||'story',who=subject(fact),angle=A[i],n=hash(`${seed}:${fact.id}:${kind}:${i}`);
 const forms=kind==='news'?ARTICLE_FORMS:THREAD_FORMS,form=pick(forms,hash(`${n}:form`)),x={fact,who,angle};
 const format=form.name,free=topic==='free',fan=topic==='fan',social=(free||fan)?socialPosts[topic][i%6]:null;let title=social?social.title:form.title(x),body=social?social.body:form.body(x);

  if(kind==='community'&&!free&&!fan){
   const m=fact.meta||{},w=nick(who),peer=nick(m.peer),partner=nick(m.partner);
   if((topic==='roster'||topic==='rookie')&&format==='토론'&&m.pos){
    const titles=fact.sport==='five'?[
     `${w} 중심으로 세컨 유닛 짠다면 어떤 조합일까요?`,
     `${fact.team}의 ${m.pos} 수비 매치업에 관한 생각`,
     `${w} 출전 시간 배분을 어떻게 가져가는 게 좋을까요?`,
     `${w} 볼 없이 움직이는 역할도 가능할까요?`,
     `${w}가 들어오는 조합, 템포를 높이는 게 좋을까요?`,
     `${w}와 함께 뛸 선수들의 스페이싱 문제`,
     `${w}의 공격 비중에 대해서는 어떻게 생각하시나요?`,
     `${fact.team}의 주전과 벤치 시간 배분 구상`
    ]:[
     `${w} 중심의 공격 전개를 가져갈 경우 생기는 문제`,
     `${fact.team}의 ${m.pos} 수비 위치에 관한 생각`,
     `${w}의 출전 시간 배분, 어떻게 보시나요?`,
     `${w}를 전방 압박에 활용하는 방식`,
     `${w} 근처에 지원해 줄 선수가 필요해 보입니다`,
     `${w}와 주변 선수들의 수비 전환 문제`,
     `${w}가 점유율 유지에 기여할 방법이 있을까요?`,
     `${fact.team}의 교체 카드 구성에 대한 생각`
    ];
    if(peer)titles.push(`${w}와 ${peer}의 역할을 분리하는 방향은 어떨까요?`,`${peer}와 ${w}가 동시에 뛰는 전술에 대한 의견`);
    title=pick(titles,hash(fact.id+':discussion-title:'+i));
    body=fact.sport==='five'?(peer?`같은 자리의 ${peer}와 동시에 뛰는 라인업도 한번 보고 싶습니다. 공격은 한 선수가 볼을 오래 잡게 하기보다는 다른 선수도 패스를 받을 수 있도록 움직이는 조합이 좋을 것 같아요. 수비 매치업이 어렵다면 출전 시간을 엇갈리게 쓰는 방법도 있겠죠.`:`${m.pos} 쪽에 어떤 자원을 같이 넣느냐에 따라 활용은 꽤 달라질 것 같습니다. 전환 공격에서 볼을 운반할 선수와 코너에서 공간을 확보할 선수가 따로 있으면 좋겠어요.`):(peer?`${peer}와 출전 시간을 나눌 것인지, 다른 포지션에 함께 배치할 것인지가 궁금합니다. 상대가 내려앉는 경기와 압박해 오는 경기에서 필요한 옵션이 달라질 텐데, 감독은 어느 쪽을 우선할까요?`:`${m.pos} 자리에만 국한해서 생각하기보다는 주변 선수들과의 역할 분담을 같이 보고 싶습니다. 공을 잃자마자 가까운 선수가 압박하고 그 뒤를 누가 커버해 주느냐가 중요할 것 같아요.`);
    if(fact.sport==='eleven'&&m.pos==='골키퍼'){
     title=pick([`${w} 빌드업 시 패스 선택에 대한 의견`,`${w} 수비라인 높게 올릴 때 어떨까요?`,`${w}와 센터백의 후방 전개 호흡`,`${fact.team} 골키퍼 교체 정책에 대한 생각`],hash(fact.id+':keeper-title:'+i));
     body=peer?`${w}는 리그에서 꾸준히 뛰게 하고 ${peer}는 컵대회에서 기회를 주는 방법도 생각해볼 만합니다. 다만 선발 자리가 바뀔 때 수비진과의 호흡이 흔들리지 않도록 해야겠죠. 특히 상대가 전방 압박을 할 때 키퍼가 공을 처리하는 방식까지 같이 보고 싶습니다.`:`${w}가 후방에서 언제 짧게 연결하고 언제 길게 넘겨야 하는지가 중요하다고 봅니다. 상대 전방 압박이 거세면 수비라인도 받을 위치를 잡아줘야죠.`;
    }

   }
   else if((topic==='roster'||topic==='rookie')&&format==='한줄 반응'&&n%3===0){
    title=fact.sport==='five'?`${fact.team}) ${w} 올해도 부상만 없었으면`:`${fact.team}) ${w} 시즌 내내 건강했으면 좋겠다`;
    body=m.rookie?'잘할때도 못할때도 있을테니 그냥 믿고 기다려볼래':'걍 건강하게 시즌 끝까지 뛰는게 먼저임';
   }
   else if(topic==='depth'&&format==='토론'&&m.pos){
    title=`${fact.team}의 ${m.pos} 뎁스, 어떻게 보시나요?`;
    body=fact.sport==='five'?`${m.names?.join(', ')}\n선발 둘을 동시에 두는 것이 나을지, 한 명을 세컨 유닛에 배치할지 궁금합니다. 특히 주 핸들러가 쉬는 시간에 공격을 누가 풀어줄지가 중요하다고 봅니다.`:`${m.names?.join(', ')}\n등록 인원이 충분한 것과 전술적으로 필요한 자원이 있다는 것은 별개인 것 같습니다. 시즌 중 일정이 겹치면 컵 경기에서 교체 선수가 어떤 역할을 할 수 있는지도 보고 싶습니다.`;
   }
   else if(topic==='fan'&&n%2===0){title=`${fact.team}) ${title}`;}
  }
  const m=fact.meta||{},type=kind==='community'&&!free&&!fan&&topic!=='offer'?({한줄반응:'reaction','한줄 반응':'reaction','찬반 토론':'discussion','질문글':'question','스탯 근거':'analysis','팬 응원':'reaction','전술 토론':'analysis','정리글':'review','신중론':'discussion','의견 비교':'analysis','가벼운 댓글 유도':'discussion','관전 일기':'review','자료 공유':'review','짧은 리뷰':'review','후속 전망':'discussion','팬 질문·답글':'question','짧은 유머':'joke'}[format]||postType(topic,i,kind)):postType(topic,i,kind);
  let stance=kind==='news'?'news':social?'social':(/건강했으면|부상만 없었으면/.test(title)||topic==='award')?'supportive':format==='토론'||type==='analysis'?'analytical':'question';
  if(kind==='community'&&statusPrivate(fact)&&/-(fame|cond)$/.test(fact.id)){stance='supportive';}
  if(kind==='community'&&statusPrivate(fact)&&/-(coach|chem)$/.test(fact.id)){stance='question';}
  if(kind==='community'&&!social&&((topic==='result'&&(m.l||0)>(m.w||0))||(topic==='depth'&&m.count===1&&n%3===0))){
   stance='critical';title=topic==='result'?`${fact.team||who} 이 성적 좀 답답하다 진짜 (${fact.value})`:`${fact.team} ${m.pos} 백업 한명도 없냐`;
   body=topic==='result'?`남은 경기는 좀 바꿔봤으면. ${fact.value} 이게 계속될까봐 걱정임`:'딱 한명 있는 자리인데 시즌 내내 어떻게 버틸건지 모르겠다';
  }

  if(kind==='community'&&topic==='result'&&(m.w||m.l||m.d)){
    const whoTeam=fact.team||who,loss=(m.l||0)>(m.w||0),win=(m.w||0)>(m.l||0),score=fact.value;
    if(win){stance='supportive';title=pick([whoTeam+' 요즘 성적 괜찮네',whoTeam+' 승수 보니까 기분 좋다',whoTeam+' 지금 페이스 좋음 ('+score+')'],n);body=score+'\n이 흐름만 잘 이어갔으면';}
    else if(loss){stance='critical';title=pick([whoTeam+' 요즘 성적 아쉽다',whoTeam+' 승패 보고 한숨 나옴',whoTeam+' 지금 성적 좀 답답함 ('+score+')'],n);body=score+'\n다음 경기부터 좀 달라졌으면';}
    else{stance='question';title=whoTeam+' 지금 성적 어떻게 봄? ('+score+')';body=score+'\n앞으로 승수 좀 더 쌓을수 있을까';}
    // Preserve distinct fact identities in the headline, even if cumulative and block results match.
    if(!title.includes(score))title+=' ('+score+')';
  }

  // A title naming a teammate is a constrained conversation: keep the same other player
  // throughout the body and every generated comment, rather than independently drawing a
  // second teammate from the roster as a new discussion subject.
  const peerName=nick(m.peer),partnerName=nick(m.partner),namedPeer=peerName&&title.includes(peerName),namedPartner=partnerName&&title.includes(partnerName);
  const focusPair=kind==='community'&&['roster','rookie'].includes(topic)?namedPeer?{name:peerName,raw:m.peer,exclude:partnerName,excludeRaw:m.partner,kind:'peer'}:namedPartner?{name:partnerName,raw:m.partner,exclude:peerName,excludeRaw:m.peer,kind:'partner'}:null:null;
  if(focusPair){
   const target=focusPair.name,whoName=nick(who),five=fact.sport==='five';
   if(focusPair.kind==='peer'){
    body=m.pos==='골키퍼'?`${whoName} 주전으로 두면 ${target}은 컵경기 위주로 기회 주는게 맞을까? 둘다 키퍼니까 출전시간을 어떻게 나눌지가 문제임`:five?`${whoName}하고 ${target} 같은 포지션이던데 한명 쉬는 시간에 나머지가 들어가는게 나을지 같이 써도 되는지 궁금함`:`${whoName}하고 ${target} 같은 자리라 상대에 따라 번갈아 써도 될거같은데. 동시에 넣으면 누가 앞으로 나가고 누가 뒷공간 볼지 정해줘야 하지 않음?`;
   }else{
    body=five?`${whoName} 옆에 ${target} 넣었을때 공 없는 선수가 어떻게 움직일지 궁금함. 둘이 역할만 겹치지 않으면 공격 옵션 늘어날듯`:`${whoName}하고 ${target} 같이 뛰면 서로 빈공간 메워줄 수 있을까? 공 있는 쪽에 둘다 몰리지만 않으면 좋겠음`;
   }
  }
  const responseFact=focusPair?{...fact,meta:{...m,...(focusPair.kind==='peer'?{partner:undefined}:{peer:undefined})}}:fact;
  const switchesSubject=text=>!!(focusPair?.exclude&&focusPair.exclude!==focusPair.name&&(String(text||'').includes(focusPair.exclude)||String(text||'').includes(focusPair.excludeRaw||'\u0000')));
  const forum=kind==='community'?(stance==='supportive'?'fans':stance==='critical'?'gallery':stance==='analytical'?'forum':stance==='question'&&format==='질문글'?'forum':boardOf(type)):board;
  if(kind==='community'&&stance==='question'&&!social&&forum==='chat'&&n%7===0&&['roster','depth','preview'].includes(topic))body='';
  const used=new Set(),comments=[];
  const cleanText=x=>String(x||'').replace(/[?!.,~]/g,'').trim();
  title=localize(title,fact,kind==='community');body=localize(body,fact,kind==='community');
  const postText=cleanText(title+' '+body);
  const collision=t=>used.has(cleanText(t))||postText.includes(cleanText(t));
  const poolByStance=kind==='community'&&!social?threadResponse(responseFact,title,body,stance).filter(([q,r])=>!switchesSubject(q)&&!switchesSubject(r)):[];
  const shortByStance=stance==='supportive'?['응원한다','제발 건강하자','고맙다','오래보자','파이팅']:stance==='critical'?['답답하네','하...','걱정됨','이건 좀','바꿔보자']:stance==='analytical'?['그 부분은 인정합니다','전술 따라 다르죠','조금 더 지켜봐야죠','말씀하신 부분 공감해요']:['ㄹㅇ','그건 맞음','ㅇㅇ','그럴수도'];
  for(let j=0;j<(social?4+n%3:kind==='news'?2+n%4:Math.min(4+n%8,Math.max(5,poolByStance.length+3)));j++){
   const y=makeComment(responseFact,angle,n,j);
   y.text=localize(y.text,fact,true);y.replies=y.replies.map(r=>({...r,text:localize(r.text,fact,true)}));
   if(social&&!y.sticker){const pair=social.pairs.find(([v])=>!collision(v));if(pair){y.text=pair[0];y.replies=hash(n+':social:'+j)%2===0?[{id:'r'+j,virtual:true,author:author(n,j+5),text:pair[1],role:'답글',replies:[]}]:[];}else{const responses=['ㄹㅇ','ㅋㅋㅋㅋ','그럴수도','나도','ㅇㅇ','그러게'];y.text=responses.find(v=>!collision(v))||'ㅇㅇ';y.replies=[];}}

   if(!social&&!y.sticker&&poolByStance.length){
    const candidates=poolByStance.filter(([q,r])=>!collision(localize(q,fact,true))&&(!r||!collision(localize(r,fact,true))));
    if(candidates.length){
     const pair=pick(candidates,hash(n+':stance:'+j));
     y.text=localize(pair[0],fact,true);
     y.replies=hash(n+':response:'+j)%3===0?[{id:'r'+j,virtual:true,author:author(n,j+5),text:localize(pair[1],fact,true),role:'답글',replies:[]}]:[];
    }else{const brief=shortByStance.filter(t=>!collision(t));if(!brief.length)continue;y.text=pick(brief,hash(n+':short:'+j));y.replies=[];}
   }else if(!social&&y.text&&collision(y.text)){
    const pairs=convo(responseFact).filter(([t,r])=>!collision(localize(t,fact,true))&&!switchesSubject(t)&&!switchesSubject(r));
    if(pairs.length){const pair=pick(pairs,hash(n+':pair-dedup:'+j));y.text=localize(pair[0],fact,true);y.replies=y.replies.map(r=>({...r,text:localize(pair[1],fact,true)}));}
    else{const pool=[...(fact.topic==='roster'||fact.topic==='rookie'?[]:linesFor(fact)),...brief].filter(t=>!collision(t));if(pool.length)y.text=pick(pool,hash(n+':dedup:'+j));y.replies=[];}
   }
   y.stance=stance;
   used.add(cleanText(y.text));
   if(switchesSubject(y.text)){const fallback=shortByStance.find(t=>!collision(t));if(!fallback)continue;y.text=fallback;y.replies=[];}
   y.replies=y.replies.filter(reply=>!collision(reply.text)&&!switchesSubject(reply.text));
   for(const reply of y.replies)used.add(cleanText(reply.text));
   comments.push(y);
  }
  return{id:`${fact.id}-${kind}-${i}`,virtual:true,kind,type,category:board,board:forum,boardName:kind==='community'?communityBoards(fact.sport).find(q=>q[0]===forum)?.[1]:label(board),topic,angle:i,format,stance,title,body,...(focusPair?{focusPair:focusPair.name,excludedPair:focusPair.exclude||''}:{}),season:fact.season,gp:fact.gp,sort:fact.sort,team:fact.team,players:fact.player?[fact.player]:[],tags:statusPrivate(fact)?[]:[...fact.tags,fact.value,koName(fact.player),nick(fact.player),...fact.tags.map(koName)],source:'게임 내 가상 커리어 자료',author:kind==='news'?pick(['스포츠데스크','리그뉴스','경기기록실'],n):author(n,i),comments,views:18+n%3400,likes:n%119,verified:fact.verified};
}
export function variantsForFact(fact,kind,seed=0){if(kind==='news'&&(!fact.verified||statusPrivate(fact)))return[];return (TOPIC_ANGLES[fact.topic]||TOPIC_ANGLES.status).map((_,i)=>oneVariant(fact,kind,seed,i));}
export function buildCareerFeed(c,p){
 const facts=careerFacts(c,p),seed=c?.seed||0,items=[];
 for(const fact of facts){for(const kind of ['news','community']){if(kind==='news'&&(!fact.verified||statusPrivate(fact)))continue;const size=(TOPIC_ANGLES[fact.topic]||TOPIC_ANGLES.status).length,i=hash(`${seed}:${fact.id}:${kind}`)%size;items.push(oneVariant(fact,kind,seed,i));if((fact.topic==='fan'||fact.topic==='free')&&kind==='community')for(let j=1;j<3;j++)items.push(oneVariant(fact,kind,seed,(i+j)%size));}}
 const sorted=items.sort((a,b)=>b.sort-a.sort||hash(a.id)-hash(b.id));
 // Editorial rotation within the same season: keep genuinely recent seasons first;
 // do not let dozens of same-template roster conversations crowd the next screen.
 const shape=x=>{
  let t=x.title.normalize('NFKC').replace(/\d+(?:[.,]\d+)*/g,'#').replace(/[.!?…]+$/,'');
  const names=[...(x.players||[]),x.team,...(x.players||[]).map(nick)].filter(n=>typeof n==='string'&&n.length>=2).sort((a,b)=>b.length-a.length);
  for(const n of new Set(names))t=t.split(n).join('<대상>');
  return t.replace(/\s+/g,' ').trim();
 };
 const comm=sorted.filter(x=>x.kind==='community'),ordered=[];
 for(const season of new Set(comm.map(x=>x.season))){
  const todo=comm.filter(x=>x.season===season),recent=[],counts=new Map();
  while(todo.length){
   if(recent.length>=48){const old=recent.shift();counts.set(old,(counts.get(old)||1)-1);}
   let index=todo.findIndex(x=>(counts.get(shape(x))||0)<2);
   if(index<0)index=0;
   const [x]=todo.splice(index,1),key=shape(x);ordered.push(x);recent.push(key);counts.set(key,(counts.get(key)||0)+1);
  }
 }
 let j=0;return sorted.map(x=>x.kind==='community'?ordered[j++]:x);
}
const norm=x=>String(x??'').normalize('NFKC').toLowerCase().trim();
const commentText=a=>a.flatMap(x=>[x.author,x.text,...commentText(x.replies||[])]);
export function filterCareerFeed(posts,{kind='all',category='all',board='all',type='all',team='all',query='',sort='new'}={}){
 const terms=norm(query).split(/\s+/).filter(Boolean);let y=posts.filter(x=>(kind==='all'||x.kind===kind)&&(category==='all'||x.category===category)&&(board==='all'||x.board===board)&&(type==='all'||x.type===type)&&(team==='all'||x.team===team));
 if(terms.length)y=y.filter(x=>{const hay=norm([x.title,x.body,x.author,x.board,x.boardName,label(x.category),POST_TYPES.find(q=>q[0]===x.type)?.[1],x.format,x.team,...x.players,...x.tags,...commentText(x.comments)].join(' '));return terms.every(t=>hay.includes(t));});
 if(sort==='comments')y.sort((a,b)=>b.comments.length-a.comments.length||b.likes-a.likes);if(sort==='popular')y.sort((a,b)=>b.likes-a.likes||b.views-a.views||b.sort-a.sort);return y;
}
