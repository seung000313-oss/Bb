// Read-only, deterministic fictional sports desk. Every factual headline is derived from the
// saved career and the existing game simulation. Nothing is published or fetched externally.
import { leagueNow, table, seedRank, myOvr, minutesOf, averages } from './season.mjs';
export const BOARDS=Object.freeze([
 ['match','경기·전술'],['team','구단·선수'],['market','계약·이적'],['rank','순위·기록'],['growth','육성·훈련'],['award','시상·기록달성'],['story','시즌 소식'],['fan','팬 토론'],['free','잡담']
]);
const label=(id)=>BOARDS.find(x=>x[0]===id)?.[1]||id;
export const communityBoards=(sport)=>[['chat','한줄톡'],['forum',sport==='five'?'농구포럼':'축구포럼'],['fans','응원방'],['gallery',sport==='five'?'농구갤':'축구갤']];
export const POST_TYPES=[['official','확정·기록'],['rumor','미확정·제안'],['review','리뷰'],['discussion','토론'],['question','질문'],['reaction','반응'],['analysis','분석'],['joke','유머'],['daily','일상']];
const hash=s=>{let h=2166136261;for(const c of String(s)){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}return h>>>0;};
const pick=(a,n)=>a[(n>>>0)%a.length];
const fmt=n=>Number.isFinite(n)?Number(n.toFixed(1)).toLocaleString('ko-KR',{maximumFractionDigits:1}):'—';
const teamOf=(p,row)=>row.pro?p.teams[row.team]?.name||'구단':p.amTeams[row.am]||'학교';
const rec=(p,r)=>`${r.w}승 ${p.id==='eleven'?`${r.d||0}무 `:''}${r.l}패`;
const subject=x=>x.player||x.team||'리그';
const f=(name,q)=>({name,q});
// Each angle changes the actual subject of discussion, not merely an adjective in a generic headline.
// Angle responses select from explicit, topic-specific editorial lines; article facts remain unchanged.
export const TOPIC_ANGLES={
 start:[['개막 전망','첫 경기 전 확인해야 할 부분은?'],['목표 설정','전반기 목표를 어느 정도로 잡을까?'],['기회 확보','신인에게 출전 기회가 가장 중요하지 않나?'],['포지션 경쟁','같은 자리 선수와의 경쟁은 어떻게 볼까?'],['기초 체력','첫 시즌에 체력부터 올리는 게 맞을까?'],['입문 경험','첫 경기부터 욕심내기보다 적응하는 게 좋을까?']],
 result:[['성적표','승패만 놓고 보면 어떤 구간인가?'],['팀 기세','최근 흐름을 이어갈 수 있을까?'],['경기 분배','다음 구간은 체력 안배도 필요하지 않을까?'],['승점 관리','남은 경기에서 필요한 성적은 어느 정도일까?'],['상승·하락','단기 성적 변화를 너무 크게 해석하는 건 아닐까?'],['팬 반응','결과를 기록으로 놓고 봤을 때 만족스러운가?']],
 clutch:[['승부처 리뷰','결정적인 순간의 판단이 결과에 얼마나 영향을 줬을까?'],['공격 선택','승부처에서 득점 시도와 동료 활용 비중은 어땠을까?'],['수비 기여','기록에 남은 수비 기여를 더 봐야 하지 않을까?'],['전환 흐름','다음 승부처에는 어떤 템포가 좋을까?'],['멘탈','짧은 장면의 결과로 선수 전체를 평가해도 될까?'],['다음 기회','같은 상대를 만나면 어떤 준비가 필요할까?']],
 personal:[['기록 분석','이 부문을 어떻게 평가해야 할까?'],['경기당 기준','경기 수를 반드시 같이 봐야 하지 않을까?'],['역할 분담','이 기록이 현재 맡은 역할과 맞나?'],['동료 조합','팀 조합이 이 수치에 영향을 줬을까?'],['효율','단순 누적보다 경기당 효율을 더 봐야 할까?'],['추세','다음 시즌에도 이 수준을 유지할 수 있을까?']],
 ranking:[['순위 브리핑','현재 순위는 성적과 맞아 보이나?'],['경쟁 구도','상위권과 격차가 좁혀질 여지가 있을까?'],['하위권 반등','남은 경기에서 순위가 바뀔 가능성은?'],['일정 변수','지금부터 일정 관리가 중요하지 않을까?'],['승률 비교','순위 숫자 말고 승패도 같이 보자'],['대회 커트라인','진출권 경쟁에서 어떤 성적이 필요할까?']],
 depth:[['포지션 현황','같은 자리의 상위 자원과 백업을 어떻게 조합할까?'],['뎁스 점검','명단 숫자가 많아도 역할 겹침은 없는지 보자'],['전술 선택','어떤 포지션이 전술 변화에 더 유연할까?'],['경쟁 구조','선발 경쟁이 가장 치열한 자리는 어디일까?'],['보강 방향','인원만 아닌 능력치 분포를 같이 보자'],['로테이션','긴 시즌에는 백업 자원도 필요하지 않을까?']],
 preview:[['구단 전력','경기 시작 전 수치 기반 전망은 어느 정도 믿을까?'],['개막 준비','기록이 쌓이기 전에는 이 전력을 참고만 하자'],['스쿼드 구조','선수단의 강점은 어느 자리에 있을까?'],['리그 관찰','다른 구단 전력과 비교하면 어떤 그림일까?'],['시즌 계획','개막 이후 실제 게임 성적과 다시 비교하자'],['전력 분석','현재 명단의 종합 지표와 실제 경기력은 구분해야지']],
 roster:[['선수단 점검','이 선수의 현재 역할을 어떻게 쓰는 게 좋을까?'],['전술 조합','어떤 스타일의 선수와 조합이 잘 맞을까?'],['포지션 깊이','같은 자리 백업까지 챙겨야 하지 않을까?'],['주전 경쟁','지금 능력으로 경쟁력이 있다고 보나?'],['세대 교체','연령도 같이 보면 긴 시즌에 어떻게 활용할까?'],['성장 여지','현재 능력과 향후 성장 가능성은 구분해야 하지 않을까?']],
 rookie:[['새 얼굴','가상 신인에게 얼마나 기회를 줄까?'],['유망주 관찰','첫 시즌 평가는 일단 유보하는 게 맞을까?'],['육성 방향','어느 포지션 장점을 먼저 살리면 좋을까?'],['장기 계획','유망주에게 긴 성장 시간을 주는 팀이 좋지 않나?'],['초기 경쟁','팀 내에서 맡게 될 역할은 무엇일까?'],['기록 대기','실제 출전 기록이 쌓이면 다시 평가해 보자']],
 training:[['훈련 노트','이 훈련 방향이 실전 역할과 맞나?'],['약점 개선','약한 부분을 올리는 쪽이 더 나을까?'],['강점 집중','강점을 더 끌어올리는 게 효율적일까?'],['일정 조절','훈련과 휴식 비중을 어떻게 나누지?'],['실전 연결','훈련 효과가 다음 경기 기록에도 이어질까?'],['육성 목표','다음 단계에서 목표 능력치를 어디에 둘까?']],
 health:[['컨디션 점검','무리하지 않고 회복 시간을 주는 게 맞겠지?'],['출전 관리','결장 뒤 경기 수를 어떻게 관리할까?'],['로테이션','팀도 대체 역할을 준비할 필요가 있지 않을까?'],['무리 금지','부상 관련 세부 진단 대신 확인된 결장만 보자'],['회복 전망','다음 구간의 체력 수치부터 확인하자'],['긴 시즌','단기 성적보다 건강한 시즌을 우선하자는 의견']],
 contract:[['계약서 점검','계약 기간과 보수를 함께 보면 적절한가?'],['역할 기대','계약만으로 선발 역할을 단정할 순 없겠지?'],['시장 가치','기록이 다음 계약 협상에 어떤 영향을 줄까?'],['안정성','장기 계약과 짧은 계약 중 어떤 선택이 나을까?'],['인센티브','확정 급여와 조건부 보상은 분리해야 하지 않을까?'],['팀 계획','팀 경쟁력을 포함해 계약을 해석해 보자']],
 offer:[['협상 선택지','제안 단계와 최종 확정은 구분하자'],['연봉 비교','제안 간 보수 차이는 얼마나 중요할까?'],['기간 비교','남은 커리어에 맞는 계약 기간을 고르자'],['팀 선택','팀 전력과 출전 기회를 비교할 필요가 있다'],['이적 가능성','선택 전까지는 아직 이적이 확정된 게 아니다'],['조건부 보상','조건 달성 여부를 고려하면 어떤 제안이 좋을까?']],
 transfer:[['구단 이동','새 소속에서 맡을 역할은 어떻게 달라질까?'],['전 소속 회고','예전 팀에서 쌓은 기록도 기억하자'],['새 전술 적응','새 팀과의 호흡에 필요한 시간이 얼마나 될까?'],['선수 커리어','이동 시점 자체가 새로운 전환점이지 않나?'],['경쟁 구조','새 팀 선수단과 포지션 경쟁을 확인하자'],['팬 이야기','이번 이적을 어떻게 평가하나?']],
 draft:[['첫 프로 진입','신인의 첫 시즌 목표는 어느 수준이 좋을까?'],['팀 적응','지명·입단 뒤 팀 적응이 먼저 아닐까?'],['첫 계약','확정된 계약 조건을 차분히 확인하자'],['성장 계획','장기 육성 가능성을 보는 편이 좋겠다'],['첫 출전','출전 기회가 생기면 기록을 다시 보자'],['기대와 압박','초반부터 지나친 기대를 걸진 말자']],
 award:[['시상 브리핑','기록으로 확인된 수상은 축하할 만하다'],['업적 평가','다른 시즌 기록과 함께 평가해 볼까?'],['시상 기준','수상·우승을 구분해서 봐야 하지 않을까?'],['팀 기여','개인 상과 팀 성과 중 더 의미 있는 건 무엇일까?'],['후속 목표','같은 성과를 한 번 더 낼 수 있을까?'],['커리어 기록','가상 수상 기록을 통산 역사에 남겨 두자']],
 playoff:[['대진 분석','상대 전력을 고려하면 어떤 준비가 좋을까?'],['승부 관리','현재 시리즈 결과를 어떻게 해석할까?'],['다음 경기','다음 승부처에서 무엇을 우선할까?'],['체력 분배','일반 경기 때와 다른 준비가 필요하지 않을까?'],['팬 기대','단기 대회는 변수도 많으니 과신하지 말자'],['전술 선택','이 대진은 공격과 수비 중 어디가 중요할까?']],
 milestone:[['통산 이정표','누적 페이스를 어떻게 평가할까?'],['기록의 무게','여러 시즌 꾸준히 뛴 결과를 보자'],['목표까지 거리','다음 기준까지 남은 기록을 확인해 보자'],['현역 페이스','현재 페이스가 유지될지는 지켜봐야겠다'],['지속 가능성','나이와 출전 시간을 함께 생각할 필요가 있다'],['팬의 순간','기록 달성하면 기념할 만한 장면이겠다']],
 event:[['시즌 에피소드','이벤트가 실제로 열린 사실과 결과를 구분하자'],['선택의 순간','선수라면 어떤 결정을 내릴까?'],['팀 분위기','해당 경험이 팀 적응에 어떤 영향을 줄까?'],['커리어 체감','경기 밖 요소가 선수키우기의 재미인 것 같다'],['기록 확인','이벤트 내용만으로 실제 결과를 단정하지 말자'],['다음 이벤트','다른 선택이 나왔을 때도 비교해 보고 싶다']],
 status:[['선수 근황','현재 상태를 종합적으로 봐야 하지 않을까?'],['현재 평가','능력치와 경기력이 반드시 같진 않다'],['감독 신뢰','역할과 출전 시간이 연결되는지 지켜보자'],['호흡','팀워크 지표를 꾸준히 확인할 필요가 있다'],['인기 변화','관심도와 경기 성적을 구분해서 보자'],['성장 기록','다음 시즌에는 어떤 변화가 나올까?']],
 history:[['지난 시즌 회고','이 시즌은 커리어에서 어떤 의미였나?'],['전년 비교','이전과 이후의 기록을 같이 보자'],['출전 가치','경기 수를 무시하면 비교가 불공정하다'],['팀 기록','개인과 팀 성적을 구분해서 평가하자'],['장기 커리어','꾸준함이 드러나는 시즌 아니었을까?'],['추억 기록','이 시즌을 다시 돌아보는 팬이 있을 것 같다']],
 finance:[['수입 기록','확정된 수입과 예상 수익을 구분해서 보자'],['계약 보상','지급 조건을 충족한 항목만 인정하자'],['자산 관리','게임 속 자산 변화는 시즌 기록과 별도로 확인하자'],['긴 커리어','시즌마다 달라지는 수입을 장기적으로 보자'],['안정성','계약 금액이 곧 남은 현금이라는 뜻은 아니지'],['보상 기준','조건이 있는 금액은 달성 여부를 먼저 보자']],
 fan:[['팬 대화','가상의 커리어를 예상하는 자유로운 토론'],['전술 취향','빠른 템포와 차분한 빌드업 중 어떤 경기가 더 재밌나?'],['좋아하는 역할','득점형과 팀플레이형 중 어떤 선수를 응원하나?'],['기록 취향','한 가지 스탯을 오래 보는 편인가, 종합을 보는 편인가?'],['시즌 감상','고교부터 성장하는 이야기와 프로 이야기는 무엇이 더 재밌나?'],['응원 방식','좋은 플레이가 나왔을 때 어떤 응원 문구가 어울릴까?']],
 free:[['일상 잡담','오늘 간식은 따뜻한 빵 vs 차가운 아이스크림'],['가벼운 상상','원정 버스에서 듣기 좋은 장르는?'],['취미 대화','운동 끝나고 가볍게 할 취미 추천받음'],['오늘의 질문','비 오는 날 밖에 나가는 편인가?'],['소소한 투표','주말에는 늦잠 vs 산책'],['아무말','오늘 키보드가 유난히 잘 눌리는 듯 🍞']]
};
const CAT={start:'growth',result:'match',clutch:'match',personal:'rank',ranking:'rank',roster:'team',depth:'team',preview:'team',rookie:'team',training:'growth',health:'story',contract:'market',offer:'market',transfer:'market',draft:'market',award:'award',playoff:'match',milestone:'award',event:'story',status:'growth',history:'story',finance:'market',fan:'fan',free:'free'};
const MOODS=['데이터','관전','응원','회의론','전술','기록','유머','차분','질문','반박','공감','후속','비교','중립','추억'];
const HANDLES=['스코어노트','하프라인','원정석','기록덕후','벤치옆','스탯탐정','전술판','구역표','홈팬','기다리는중','플레이백','과몰입금지','오늘도관전','농축공','라커룸밖','새벽중계'];
const EMOJI=['😅','👏','🤔','😂','🙌','🫡','😮','🍞','🐢','🧃','🐈','🪴'];
export const COMMENT_BY_TOPIC={
 start:['첫 경기부터 성적 내는 건 쉽지 않음. 몸부터 만드는 게 우선.','고교 시절이면 여러 역할 해 보는 것도 좋겠다.','신인이 출전 기회를 잡아야 성장도 빨라질 듯.','선수 유형에 맞춰 첫 훈련부터 계획 짜는 재미가 있지.','아직 경기 기록 없이 평가하는 건 이름값 보는 거랑 다를 게 없잖아.'],
 result:['승패만으로 경기 내용까지 알 수는 없지.','단기 구간 성적보다 시즌 전체 누적도 같이 보자.','한 구간 쉬어 가더라도 다음 경기 체력이 남아야 함.','일정의 난이도까진 이 숫자에 포함 안 됐겠네.','팀 결과와 개인 기록의 흐름이 다를 수도 있음.'],
 clutch:['한 번의 결정적인 기회가 정말 부담됐을 듯.','공격만큼 수비에서 끊은 횟수도 중요함.','득점 못 해도 도움 많이 하면 기여한 거지.','결과가 좋다고 매번 같은 선택이 최선은 아니더라.','결정 장면에서 공을 오래 갖고 있는 게 꼭 좋진 않음.'],
 personal:['누적 기록이면 경기 수 먼저 확인해야 비교 가능함.','상대 난도도 들어가면 더 흥미로울 듯.','자리마다 요구되는 기록이 다른데 득점만 보긴 아쉽지.','평균과 통산은 가치를 다르게 봐야 함.','꾸준함을 보여 주려면 여러 시즌 기록이 있어야 한다고 봄.'],
 ranking:['아직 중간 순위면 우승 후보를 단정하지는 말자.','동률인 팀들은 승률이랑 승점 기준도 확인하자.','이대로라면 다음 구간에 순위표 바뀔 수도 있겠네.','순위권 경쟁이 치열하면 체력 배분이 어렵더라.','순위표는 동일 경기 수를 기준으로 비교해야 함.'],
 depth:['포지션별 인원하고 상위 능력치까지 같이 보는 게 좋다.','백업 선수가 여러 자리 소화하면 로테이션에 도움이 되겠네.','숫자가 많은 포지션과 실제 주전 경쟁은 또 다르지.','팀 내 역할 배분이 중요해 보이는 명단.','시즌 중에 이 포지션부터 보강할 수도 있겠다.'],
 preview:['현재 게임 전력 수치는 실제 팀 성적이 아님을 기억하자.','개막 뒤 기록이 쌓이면 추정치 대비 결과도 궁금하네.','전력 수치 하나만 보고 상대 팀을 무시하면 안 될 듯.','선수단 명단이 어떻게 구성돼 있는지 먼저 보자.','팀 간 전력 차이가 실제 경기에서 어느 정도 드러날까.'],
 roster:['능력치만 높은 선수보다 지금 역할에 맞는 선수가 필요함.','선수단 뎁스 상위만 보지 말고 백업도 챙기자.','이런 조합이면 감독이 어떤 전술을 쓸지가 궁금하다.','명단 봤으니 다음에는 실제 출전 시간도 확인해 보자.','체형이랑 포지션이 서로 보완되면 조합이 좋아지겠네.'],
 rookie:['생성 신인 이름을 처음 보면 은근 반가움.','신인은 몇 시즌 기다렸다가 평가해야 한다고 생각함.','팀 상황에 맞는 자리에 신인이 있으면 좋겠다.','초반 능력치가 전부는 아니니까 출전 기회부터.','세대 교체할 때 신인 비중이 중요한 듯.'],
 training:['특화 훈련만 반복하면 다른 능력치가 아쉬워질 수 있음.','체력 떨어진 상태에서 훈련 강행하는 건 비추천.','실전에서 필요한 포지션 능력부터 올려야겠지.','약점 보완도 좋지만 주력 스탯이 높으면 역할이 뚜렷해짐.','훈련 기록 다음 시즌에도 이어서 비교하고 싶네.'],
 health:['진단명은 확인되지 않았으니 부상 원인은 추측하지 말자.','결장 횟수만 실제 확인되는 기록이네.','복귀하더라도 한동안 체력 관리 우선.','주전 비중이 높을수록 휴식 때 팀 대체가 필요하지.','지금은 다음 경기 성적보다 회복에 집중했으면 함.'],
 contract:['연봉 계약금 인센티브 섞으면 안 됨.','기간 길다고 무조건 좋은 선택은 아닐 듯.','제안과 실제 서명된 계약을 구별해야지.','팀에서 맡을 역할까지 같이 고려하면 선택지가 달라짐.','조건부 지급은 달성 전까지 확정 수입 아님.'],
 offer:['제안만 나온 상태니까 이적 확정이라고 말하면 안 됨.','연봉 높아도 출전 못 하면 성장에 손해 아닐까.','짧게 계약하고 다음 시즌 다시 협상할 수도 있지.','팀 분위기와 나이도 같이 보자.','제안 받기 전 성적이 계약 조건에 반영되는지 궁금함.'],
 transfer:['소속 변경이 확정된 건 맞네.','전 소속 성적도 좋은 기억으로 남기면 됨.','이제 팀 호흡 올리는 게 먼저일 듯.','새 팀에서 경쟁할 선수 명단도 같이 보면 좋겠다.','다른 구단 팬 입장에서도 흥미로운 전환.'],
 draft:['첫 프로 계약이면 계약서 기간 확인하고 적응부터.','초반에 무리하게 큰 목표 설정할 필요 없다고 봄.','드래프트 순위가 커리어 끝까지 정해 주는 건 아니지.','입단 뒤 출전 기록이 쌓이는 게 더 궁금함.','지금부터 또 다른 시즌 이야기 시작이네.'],
 award:['우승과 개인상은 의미가 서로 다르지.','이전 시즌보다 기록이 성장한 결과인지도 보고 싶다.','그 시즌 기록도 다시 찾아보고 싶네.','다른 선수 역할도 우승에 기여했을 거라는 점은 잊지 말자.','기록실에 이런 한 줄 생기면 뿌듯함.'],
 playoff:['단기전은 정규시즌 기록으로 전부 설명이 안 되더라.','상대 에이스 막는 방법을 준비해야겠다.','다음 경기까지 체력 남기는 것도 실력이라고 봄.','대진 상황만 보면 아직 결과가 확정된 건 아니네.','우승까지 남은 경기 부담이 크겠지만 응원함.'],
 milestone:['통산 기록은 오래 뛰는 것도 실력임.','반올림된 평균으로 합산한 추정치라 소수점은 감안하자.','한 시즌 잘하는 것보다 꾸준함이 더 어려울 때가 있더라.','목표까지 남은 기록 보면서 시즌하는 재미가 있음.','출전 경기가 많아도 매년 페이스가 같진 않으니까.'],
 event:['이벤트 열린 것과 어떤 선택을 했는지는 다른 정보지.','경기 외부 이야기들도 재밌는 편.','선택 결과가 저장되기 전까지는 예상만 하자.','이번에 선택한 방향 다음 훈련에 연결할 수 있을 듯.','내가 할 땐 다른 이벤트 나올 수도 있겠다.'],
 status:['컨디션이랑 종합은 같은 수치가 아니니까 따로 봐야 함.','감독 신뢰도가 실제 출전 추정에 어떻게 반영되는지 보자.','인기 연봉 팀호흡은 각각 보는 편이 합리적임.','현재 수치 말고 시즌 끝 변화도 궁금하네.','이 상태만으로 실전 결과를 확정할 순 없음.'],
 history:['예전 시즌 표도 같이 보니까 성장 과정이 보인다.','소속 바뀌기 전 기록은 이전 팀에 남아 있어야지.','전성기만 보지 말고 초반부터 꾸준함도 보자.','경기당 기록과 경기 수 둘 다 같이 보는 게 좋음.','나중에 은퇴하면 이 시즌이 기억에 남을 것 같다.'],
 finance:['지출과 계약 수입을 따로 봐야 계산이 편함.','임대 수입이 있는 경우에도 실제 지급 기록만 계산해야지.','확정 연봉과 조건부 보상은 항목을 나눠 봐야 함.','순자산이랑 이번 시즌 수입은 같은 게 아님.','계약 조건 목표치 확인해서 플레이하면 재미있겠네.'],
 fan:['난 멋진 패스 나올 때 제일 신남.','경기 보다가 전술판 켜 보면 더 재밌더라.','요즘 기록실 숫자 하나씩 채우는 맛에 함.','팀플레이 좋은 선수가 있으면 응원하게 됨.','초반 성장 느려도 끝까지 키우는 편임.'],
 free:['아니 스포츠 커뮤에서 간식 이야기 누가 시작했냐 ㅋㅋ','나는 무조건 따뜻한 거.','🧃','오늘 바람 세서 산책은 포기.','🐢 거북이는 그냥 귀여움.','야식 먹고 잘지 고민 중.','빵 얘기 나오니까 갑자기 배고파졌다.','일단 창문 열고 환기함.']
};
const OFFTOPIC=['오늘 떡볶이 국물 미쳤다','🪿','옆집 고양이 지금 자는 중','☕','키보드 청소해야지','빨래 돌리고 옴','🐢','갑자기 붕어빵 먹고 싶네','🪴','비 끝났나?','아이스크림 두 개 남았음','🧃','노래 뭐 듣고 있음?','잠깐 산책 갔다 옴','🍞','이불 밖은 춥다'];
export const COMMENT_ROLES=[
 {name:'기록파',write:x=>`${x.v} 체크. ${x.snippet}`},{name:'팬',write:x=>`${x.a} 응원 중인데 ${x.snippet}`},{name:'반대',write:x=>`난 조금 다르게 봄. ${x.snippet}`},{name:'질문',write:x=>x.angle[1]},{name:'분석',write:x=>x.snippet},{name:'짧은 반응',write:x=>pick(['오 이건 몰랐네','ㅇㅇ 그러네','와 이건 봐야지','음 그렇구나','좋다','흠'],x.seed)},
 {name:'전술파',write:x=>`역할부터 보자. ${x.snippet}`},{name:'신중',write:x=>`일단 판단은 보류. ${x.snippet}`},{name:'비교',write:x=>`${x.fact.season}시즌 자료네. 다음에도 이 수치 같이 보자.`},{name:'농담',write:x=>pick(['과몰입 금지인데 또 보고 있음 ㅋㅋ','댓글부터 진지해지는 거 봐라 ㅋㅋ','운동은 안 하고 기록표만 봄','이런 글 때문에 시즌 못 끊겠네'],x.seed)},
 {name:'요약',write:x=>`핵심: ${x.v}.`},{name:'후속',write:x=>`${x.snippet} 다음 구간도 올려 줘.`},{name:'팬토론',write:x=>`이 팀 팬들 생각 궁금함. ${x.angle[1]}`},{name:'관전',write:x=>pick(x.base,x.seed)},{name:'공감',write:x=>`이 부분 공감. ${x.snippet}`},{name:'정정',write:x=>`${x.fact.topic==='offer'?'아직 제안 상태임. ':''}${x.snippet}`}
];
const makeComment=(fact,angle,n,i)=>{
 const a=subject(fact),v=fact.value||fact.detail,base=[
 `${a} 기록을 보니 ${v} 부분이 눈에 들어오네요.`,`${angle[1]} 숫자 하나로 판단하진 말자.`,`이건 ${fact.season}시즌 기준 기록이라 다음 구간은 또 달라질 수 있음.`,`${a} 응원하는 입장이라 더 지켜보려고요.`,`저는 이 글의 ${angle[0]} 관점에는 조금 다른 생각이 있음.`,`근거가 있는 부분과 기대는 구분해서 보면 좋겠네요.`,`${v}는 확인할 수 있는 내용이고 아직 모르는 부분은 기다려야지.`,`이 정도면 다음 기록 나올 때 비교할 만하겠네요.`,`다른 팀 팬도 의견 궁금합니다.`,`${a} 얘기는 이 주제에서 계속 보고 싶음.`,`성적을 말할 때 표본도 같이 보는 게 좋아요.`,`한 경기나 한 구간만 보고 결론내기엔 이르지 않나 싶다.`,`${angle[0]} 내용 정리 감사!`,`전 그냥 다음 경기 재미있게 보고 싶네요.`,`시즌마다 변하는 모습 따라가는 맛이 있네.`];
 const tc=COMMENT_BY_TOPIC[fact.topic]||[],code=hash(`${n}:${i}:role`),role=pick(COMMENT_ROLES,code),seed=hash(`${code}:content`),snippet=pick(tc.length?tc:base,seed);let text=fact.topic==='free'?snippet:role.write({fact,angle,a,v,snippet,base,seed});
 const unrelated=fact.topic!=='free'&&hash(`${n}:${i}:random`) % 1000<30;
 if(unrelated)text=pick(OFFTOPIC,seed);else if(seed%12===0)text+=` ${pick(EMOJI.slice(0,7),seed)}`;
 const replies=(n+i)%4===0?[{id:`r${i}-0`,author:`${pick(HANDLES,n+i+31)}_${(n+i)%77+1}`,text:pick(fact.topic==='free'?['ㅋㅋㅋ','나도 배고픔','거북이 왜 나와','산책 좋지']:['저도 다음 기록 나오면 비교해 보려고요.','그 관점은 생각 못 했네.','시즌 끝까지는 지켜봐야죠.','그건 맞지만 지금 확인된 수치는 여기까지인 듯.','ㅇㅇ 의견 다를 수 있지.'],n+i),replies:[]}]:[];
 return {id:`c${i}`,author:`${pick(HANDLES,n+i*67)}_${(n+i*41)%99+1}`,tone:unrelated?'잡담':role.name,role:role.name,unrelated,up:(n+i*17)%45,virtual:true,text,replies};
};
const finance=(p,v)=>`${fmt(v)} ${p.id==='five'?'백만 달러':'백만 유로'}`;
export function careerFacts(c,p){
 if(!c||!p)return[];
 const out=[],S=c.season,player=c.p.name,team=c.stage==='pro'?p.teams[c.team]?.name:p.amTeams[c.amTeam],sn=S.no,gp=S.gp,live=sn*1000+700+S.block*10;
 const add=(topic,id,detail,opt={})=>out.push({topic,sport:p.id,id:`${topic}-${id}`,detail,value:opt.value||detail,season:opt.season??sn,gp:opt.gp??gp,sort:opt.sort??live,team:opt.team??team,player:opt.player??player,tags:opt.tags||[],verified:topic!=='fan'&&topic!=='free'});
 add('start',`s${sn}`,`${team} 소속 ${player}, ${c.p.age}세·${sn}시즌. 포지션 ${p.sport.positions.find(q=>q.id===c.p.pos)?.label||c.p.pos}.`,{value:`${sn}시즌 ${c.p.age}세`});
 add('status',`${sn}-overall`,`${player} 종합 ${fmt(myOvr(c,p))}, 통산 최고 ${fmt(c.peak)}.`,{value:`종합 ${fmt(myOvr(c,p))}`});
 for(const [key,nm] of [['coach','감독 신뢰'],['chem','팀 호흡'],['fame','인기'],['cond','체력']])add('status',`${sn}-${key}`,`${player} 현재 ${nm} ${fmt(c.s[key])}/100.`,{value:`${nm} ${fmt(c.s[key])}`,tags:[nm]});
 if(S.w+S.l+(S.d||0)>0)add('result',`${sn}-total`,`${team} 이번 시즌 ${rec(p,S)}, 선수 출전 ${gp}경기.`,{value:rec(p,S)});
 if(c.last?.games){add('result',`${sn}-block${S.block}`,`지난 구간 ${c.last.games}경기, ${rec(p,c.last)}.`,{value:`지난 구간 ${rec(p,c.last)}`});if(c.last.miss||c.last.hurt)add('health',`${sn}-block${S.block}`,`지난 구간 ${c.last.miss||0}경기 결장${c.last.hurt?`, 부상 발생 ${c.last.hurt}경기 분량`:''}.`,{value:`결장 ${c.last.miss||0}경기`});}
 if(gp>0){const avg=averages(c,p);for(const [k,nm] of p.lineLabels){const value=p.id==='five'?`${nm} 경기당 ${fmt(avg[k])}`:`${nm} ${fmt(avg[k]*gp)} (경기당 ${fmt(avg[k])})`;add('personal',`${sn}-${k}`,`${player} 이번 시즌 ${gp}경기, ${value}.`,{value,tags:[nm]});}add('status',`${sn}-minutes`,`${player} 현재 출전시간 추정 ${fmt(minutesOf(c,p))}분. 실제 기록과 구분된 역할 추정치.`,{value:`출전시간 추정 ${fmt(minutesOf(c,p))}분`});}
 for(const g of p.sport.groups){const count=S.focus[g.id]||0; if(count)add('training',`${sn}-${g.id}`,`${player} 이번 시즌 ${g.label} 훈련 ${count}회. 관련 능력치 ${g.stats.map(k=>`${p.sport.stats.find(x=>x.id===k)?.label||k} ${fmt(c.p.st[k])}`).join(', ')}.`,{value:`${g.label} ${count}회`,tags:[g.label]});}
 for(const st of p.sport.stats){const diff=c.p.st[st.id]-(S.start?.[st.id]??c.p.st[st.id]);if(Math.abs(diff)>.09)add('training',`${sn}-diff${st.id}`,`${player} 시즌 시작 대비 ${st.label} ${diff>=0?'+':''}${fmt(diff)}, 현재 ${fmt(c.p.st[st.id])}.`,{value:`${st.label} ${diff>=0?'+':''}${fmt(diff)}`,tags:[st.label]});}
 for(const id of S.used||[]){const ev=p.events.find(e=>e.id===id);if(ev)add('event',`${sn}-${id}`,`이번 시즌에 '${ev.title}' 일정이 열렸다.`,{value:ev.title,tags:[ev.title]});}
 if(c.phase==='event'&&c.card?.pick!=null){const ev=p.events.find(x=>x.id===c.card.id);if(ev)add('event',`${sn}-${ev.id}-decision`,`'${ev.title}'에서 '${ev.choices[c.card.pick]?.label||'선택'}' 선택 완료. 결과 ${c.card.good?'긍정':'부정'}.`,{value:`${ev.title} 선택 완료`});}
 if(c.phase==='clutchEnd'&&c.card?.res){const r=c.card.res,opp=c.stage==='pro'?p.teams[c.card.opp]?.name:p.amTeams[c.card.opp],xs=Object.entries(r.box||{}).map(([k,n])=>`${p.lineLabels.find(q=>q[0]===k)?.[1]||({stops:'수비',shots:'슛',fgm:'야투 성공',fga:'야투 시도',tpm:'3점 성공',tpa:'3점 시도',tov:'턴오버'}[k])||k} ${n}`);add('clutch',`${sn}-${S.block}-${c.card.opp}`,`${team} 대 ${opp||'상대'}, 승부처 ${r.draw?'무승부':r.win?'승리':'패배'}. ${player} ${xs.join(', ')}.`,{value:`승부처 ${r.draw?'무승부':r.win?'승리':'패배'}`,tags:[opp||'상대']});}
 if(c.con){const x=c.con;add('contract',`${sn}-signed`,`${player} · ${team}, 남은 계약 ${x.years}년, 연봉 ${finance(p,x.pay)}.`,{value:`연봉 ${finance(p,x.pay)}`});if(x.bonus!=null)add('finance',`${sn}-bonus`,`${player} 계약금 ${finance(p,x.bonus)}.`,{value:`계약금 ${finance(p,x.bonus)}`});if(x.incentive)add('contract',`${sn}-incentive`,`${player} 계약 인센티브 조건: ${p.lineLabels.find(k=>k[0]===x.incentive.key)?.[1]||x.incentive.key} ${x.incentive.target} ${x.incentive.total?'누적':'평균'} 이상, 조건액 ${finance(p,x.incentive.amount)}. 달성 여부 별도.`,{value:'조건부 인센티브'});}
 if(c.phase==='draft'&&c.card){const d=c.card,t=p.teams[d.team]?.name;add('draft',`${sn}-${d.team}`,`${player}의 ${p.id==='five'?(d.pick?`전체 ${d.pick}순위 지명`:'미지명 계약 제안'):'프로 입단 제안'}, ${t}, ${d.years}년 ${finance(p,d.pay)}. 아직 선택 전.`,{team:t,value:p.id==='five'&&d.pick?`전체 ${d.pick}순위`:'첫 프로 입단'});}
 if(c.stage==='pro'&&c.pick!==undefined)add('draft',`${sn}-signed`,`${player}의 프로 입단 기록${c.pick?` · 전체 ${c.pick}순위 지명`:''}.`,{value:'프로 입단 기록'});
 if(c.phase==='offers')for(const [i,o] of (c.card?.list||[]).entries())add('offer',`${sn}-${i}`,`${p.teams[o.team]?.name}의 계약 제안: ${o.years}년, ${finance(p,o.pay)}. 제안 상태이며 이적 확정 아님.`,{team:p.teams[o.team]?.name,value:`${o.years}년 · ${finance(p,o.pay)}`});
 if(c.stage==='pro'){
  const prior=c.hist.filter(h=>h.pro).at(-1);if(prior&&prior.team!==c.team)add('transfer',`${sn}-${prior.team}-${c.team}`,`${player} 소속이 ${p.teams[prior.team]?.name}(${prior.no}시즌)에서 ${team}(${sn}시즌)으로 변경됐다.`,{tags:[p.teams[prior.team]?.name],value:`${p.teams[prior.team]?.name} → ${team}`});
  const rows=table(c,p);if(S.w+S.l+(S.d||0)>0){add('ranking',`${sn}-mine`,`${team} 현재 ${p.id==='five'?'컨퍼런스':'리그'} ${seedRank(c,p)}위, ${rec(p,S)}.`,{value:`${seedRank(c,p)}위`});for(let i=0;i<rows.length;i++){const r=rows[i],t=p.teams[r.i];if(r.i===c.team)continue;add('ranking',`${sn}-team${r.i}`,`${t.name} 현재 성적 ${rec(p,r)}${p.id==='eleven'?`, 리그 ${i+1}위`:', 전체 통합 정렬 참고'}.`,{team:t.name,player:'',value:rec(p,r),sort:live-20-i});}}
 }
 // A school athlete can still read the game's current simulated professional rosters.
 // Do not manufacture pro standings before the game has simulated any professional games.
 for(const lg of leagueNow(c,p)){
   const t=p.teams[lg.i],roster=[...lg.roster].sort((a,b)=>b.ovr-a.ovr),top=roster.slice(0,3);
   add('preview',`${sn}-${lg.i}`,`${t.name} 현재 명단 ${roster.length}명, 구단 전력 지수 ${fmt(lg.power)}. 상위 종합: ${top.map(r=>`${r.name} ${fmt(r.ovr)}`).join(', ')}. 전력 지수는 명단 능력치 기준이다.`,{team:t.name,player:'',value:`구단 전력 ${fmt(lg.power)}`,tags:top.map(r=>r.name),sort:live-70});
   for(const pos of p.sport.positions){const group=roster.filter(r=>r.pos===pos.id);if(!group.length)continue;add('depth',`${sn}-${lg.i}-${pos.id}`,`${t.name} ${pos.label} 명단 ${group.length}명. ${group.map(r=>`${r.name} ${fmt(r.ovr)}`).join(', ')}. 종합 능력치 순 배열이며 확정 선발 표가 아님.`,{team:t.name,player:'',value:`${pos.label} ${group.length}명`,tags:[pos.label,...group.map(r=>r.name)],sort:live-75});}
   for(const r of roster){const pos=p.sport.positions.find(x=>x.id===r.pos)?.label||r.pos,high=Object.entries(r.st||{}).sort((a,b)=>b[1]-a[1]).slice(0,2).map(([k,v])=>`${p.sport.stats.find(q=>q.id===k)?.label||k} ${fmt(v)}`);add(r.rookie?'rookie':'roster',`${sn}-${r.id}`,`${t.name} 선수단: ${r.name}, ${r.age}세 ${pos}, 종합 ${fmt(r.ovr)}${r.rookie?', 생성 신인':''}. 강점 수치 ${high.join(', ')}.`,{team:t.name,player:r.name,value:`종합 ${fmt(r.ovr)} · ${pos}`,tags:[pos,...high],sort:live-80});}
 }
 if(S.post){const x=S.post,opp=p.teams[x.opp]?.name;add('playoff',`${sn}-${x.round}`,`${p.id==='five'?'플레이오프':'챔피언스컵'} ${x.round+1}라운드, ${team} 상대 ${opp||'대진 완료'}, 기록 ${x.w}승 ${x.l}패${x.done?` · ${x.done==='champion'?'우승':'탈락'}`:''}.`,{value:`${x.w}승 ${x.l}패`,tags:[opp]});}
 for(const r of c.hist){const t=teamOf(p,r),sort=r.no*1000+990;add('history',`${r.no}`,`${player} ${r.no}시즌 ${t}, ${r.gp}경기, ${rec(p,r)}, 종합 ${fmt(r.ovr)}.`,{season:r.no,gp:r.gp,team:t,value:rec(p,r),sort});for(const [k,nm] of p.lineLabels){const value=p.id==='five'?`${nm} 경기당 ${fmt(r.avg[k])}`:`${nm} ${fmt(r.avg[k]*r.gp)}`;if(r.gp)add('personal',`hist-${r.no}-${k}`,`${player} ${r.no}시즌 ${r.gp}경기 · ${value}.`,{season:r.no,gp:r.gp,team:t,value,tags:[nm],sort:sort-1});}for(const a of r.aw)add('award',`${r.no}-${a.id}`,`${player} ${r.no}시즌 ${a.label} 수상 기록. 소속 ${t}.`,{season:r.no,gp:r.gp,team:t,value:a.label,tags:[a.label],sort:sort+1});if(r.rank)add('ranking',`hist-${r.no}`,`${t} ${r.no}시즌 최종 ${r.rank}위, ${rec(p,r)}.`,{season:r.no,gp:r.gp,team:t,value:`최종 ${r.rank}위`,sort:sort-2});if(r.incentive)add('finance',`${r.no}-incentive`,`${player} ${r.no}시즌 달성 인센티브 지급 기록 ${finance(p,r.incentive)}.`,{season:r.no,gp:r.gp,team:t,value:`지급 ${finance(p,r.incentive)}`,sort:sort-2});}
 for(const [k,goal] of p.milestones||[]){const nm=p.lineLabels.find(x=>x[0]===k)?.[1]||k,sum=c.hist.filter(r=>r.pro).reduce((a,r)=>a+(r.avg[k]||0)*r.gp,0);if(sum>0)add('milestone',`${sn}-${k}`,`${player} 프로 결산 누적 ${nm} 약 ${fmt(sum)} (${goal} 목표 대비 ${fmt(sum/goal*100)}%). 시즌 평균 반올림 기반 집계.`,{value:`${nm} 약 ${fmt(sum)}`,tags:[nm]});}
 // Purely fictional community conversation, explicitly no event/score assertion.
 add('fan',`${sn}-discussion`,`${team} 응원석에서 시즌 이야기를 나눠 보자.`,{value:'시즌 응원 이야기'});
 add('free',`${sn}-daily`,'잠깐 쉬어 가는 잡담.',{team:'',player:'',value:'일상 잡담',sort:live-11});
 return out;
}
const headline=(x,lead='')=>`${lead?lead+' ':''}${x.who} ${x.angle[0]} · ${x.fact.value} (${x.fact.season}시즌)`;
const stamp=x=>`${x.fact.season}시즌${x.fact.gp?` · ${x.fact.gp}경기`:''}`;
const focus=x=>x.fact.detail;
const factLine=x=>x.fact.value;
// Distinct layouts: headline brief, data strip, notebook, explanatory Q&A, timeline,
// tactical question, two-point summary, etc. None imply interviews or independent reporting.
export const ARTICLE_FORMS=[
 {name:'단신',title:x=>headline(x),body:x=>focus(x)},
 {name:'기록표',title:x=>headline(x,'[숫자]'),body:x=>`기준  ${stamp(x)}\n대상  ${x.who}\n핵심  ${factLine(x)}\n\n${focus(x)}`},
 {name:'분석노트',title:x=>headline(x,'[분석]'),body:x=>`${focus(x)}\n\n분석 포인트: ${x.angle[0]}. ${x.angle[1]}`},
 {name:'시즌 다이제스트',title:x=>headline(x,'[시즌]'),body:x=>`${stamp(x)} 요약\n\n${focus(x)}\n\n다음 체크: ${x.angle[0]}`},
 {name:'구단 체크',title:x=>headline(x,'[팀]'),body:x=>`${x.fact.team||x.who}\n\n${focus(x)}\n\n중점 항목 — ${x.angle[0]}`},
 {name:'한눈에',title:x=>headline(x,'[한눈에]'),body:x=>`• ${factLine(x)}\n\n• ${focus(x)}`},
 {name:'Q&A',title:x=>headline(x,'[Q&A]'),body:x=>`Q. ${x.who}의 ${x.angle[0]}, 현재 확인된 내용은?\nA. ${focus(x)}`},
 {name:'관전 포인트',title:x=>headline(x,'[포인트]'),body:x=>`${x.angle[1]}\n\n현재까지: ${focus(x)}`},
 {name:'타임라인',title:x=>headline(x,'[기록]'),body:x=>`${stamp(x)} ─ ${factLine(x)}\n\n${focus(x)}`},
 {name:'데이터 읽기',title:x=>headline(x,'[자료]'),body:x=>`${focus(x)}\n\n읽는 법: ${x.fact.topic==='preview'?'전력 지수는 명단 기준이다.':x.fact.topic==='depth'?'인원·종합 능력치 순이며 주전 확정표가 아니다.':x.fact.topic==='offer'?'협상 제안이며 계약 확정 전이다.':x.fact.topic==='milestone'?'반올림 평균을 합산한 추정치다.':`다른 시즌과 비교할 때 ${stamp(x)} 기준을 맞춘다.`}`},
 {name:'핵심 수치',title:x=>headline(x,'[메모]'),body:x=>`${factLine(x)}\n${'─'.repeat(8)}\n${focus(x)}`},
 {name:'편집노트',title:x=>headline(x,'[노트]'),body:x=>`${x.who} · ${x.angle[0]}\n\n${focus(x)}\n\n${x.angle[1]}`},
 {name:'기록 아카이브',title:x=>headline(x,'[보관]'),body:x=>`${focus(x)}\n\n분류: ${label(CAT[x.fact.topic])} / ${stamp(x)}`},
 {name:'오늘의 항목',title:x=>headline(x,'[브리핑]'),body:x=>`${x.angle[0]}\n\n${focus(x)}\n\n${x.fact.topic==='offer'?'제안 결과 추후 확인.':x.fact.topic==='draft'?'입단 절차와 계약 조건을 함께 확인한다.':`${factLine(x)} · ${stamp(x)}`}`}
];
const threadTitle=(x,lead='')=>`${lead?lead+' ':''}${x.who==='리그'?'':x.who+' '}${x.angle[0]} · ${factLine(x)} (${x.fact.season}시즌)`;
export const THREAD_FORMS=[
 {name:'한줄 반응',title:x=>threadTitle(x,'짧게'),body:x=>`${focus(x)} ${x.snippet}`},
 {name:'찬반 토론',title:x=>threadTitle(x,'찬반'),body:x=>`${focus(x)}\n\n${x.angle[1]} 반대 의견도 듣고 싶다.`},
 {name:'질문글',title:x=>threadTitle(x,'질문'),body:x=>`${x.angle[1]}\n\n지금 확인한 건 ${focus(x)}`},
 {name:'스탯 근거',title:x=>threadTitle(x,'스탯'),body:x=>`핵심 수치: ${factLine(x)}\n\n${focus(x)}\n\n${x.snippet}`},
 {name:'팬 응원',title:x=>threadTitle(x,'응원'),body:x=>`${x.who} 계속 응원하는 중.\n${focus(x)}\n${x.snippet}`},
 {name:'전술 토론',title:x=>threadTitle(x,'전술'),body:x=>`${focus(x)}\n\n${x.snippet} ${x.angle[1]}`},
 {name:'정리글',title:x=>threadTitle(x,'요약'),body:x=>`- ${factLine(x)}\n- ${stamp(x)}\n\n${focus(x)}`},
 {name:'신중론',title:x=>threadTitle(x,'잠깐'),body:x=>`${focus(x)}\n\n${x.fact.topic==='offer'?'확정된 건 아님. 선택 결과 나올 때까지 기다려 보자.':x.snippet}`},
 {name:'의견 비교',title:x=>threadTitle(x,'비교'),body:x=>`${x.angle[1]}\n\n내가 보는 쪽: ${x.snippet}\n지금 자료는 ${focus(x)}`},
 {name:'가벼운 댓글 유도',title:x=>threadTitle(x,'다들 어떻게 봄?'),body:x=>`${focus(x)}\n\n난 ${factLine(x)} 부분부터 봤음. 다들 다른 생각 있으면 ㄱㄱ`},
 {name:'관전 일기',title:x=>threadTitle(x,'기록 남김'),body:x=>`오늘 기록장에 적어 둔 것.\n${focus(x)}\n\n${x.snippet}`},
 {name:'자료 공유',title:x=>threadTitle(x,'자료 정리'),body:x=>`${stamp(x)}\n${focus(x)}\n\n${x.angle[0]} 얘기는 여기에서 계속하자.`},
 {name:'짧은 리뷰',title:x=>threadTitle(x,'리뷰'),body:x=>`${x.snippet}\n\n${focus(x)}`},
 {name:'후속 전망',title:x=>threadTitle(x,'다음 관전'),body:x=>`${focus(x)}\n\n다음에 ${x.angle[0]} 쪽도 확인하고 싶다. ${x.angle[1]}`},
 {name:'팬 질문·답글',title:x=>threadTitle(x,'궁금'),body:x=>`${focus(x)}\n${x.angle[1]}\n댓글로 얘기해 보자.`},
 {name:'짧은 유머',title:x=>threadTitle(x,'ㅋㅋ'),body:x=>`${focus(x)}\n\n기록표 보다가 또 시간 다 갔다 ㅋㅋ ${x.snippet}`}
];
const postType=(topic,i,kind)=>kind==='news'?topic==='offer'||topic==='draft'?'rumor':'official':topic==='free'?i%3?'daily':'joke':topic==='fan'?i%2?'question':'reaction':topic==='offer'?'rumor':pick(['discussion','question','analysis','review','reaction','joke'],i);
const boardOf=(type)=>['reaction','daily'].includes(type)?'chat':type==='joke'?'gallery':type==='question'||type==='analysis'||type==='review'||type==='rumor'?'forum':'fans';
// Generate all meaningful angles for a factual record; feed publication is capped to a useful
// rotation (at most two per current fact), not hundreds of duplicates on top of one event.
function oneVariant(fact,kind,seed,i){
 const topic=fact.topic,A=TOPIC_ANGLES[topic]||TOPIC_ANGLES.status,board=CAT[topic]||'story',who=subject(fact),angle=A[i],n=hash(`${seed}:${fact.id}:${kind}:${i}`);
 const forms=kind==='news'?ARTICLE_FORMS:THREAD_FORMS,form=pick(forms,hash(`${n}:form`)),tc=COMMENT_BY_TOPIC[topic]||COMMENT_BY_TOPIC.status,x={fact,who,angle,snippet:pick(tc,hash(`${n}:thread`))};
 const format=form.name,free=topic==='free',fan=topic==='fan',title=free?`${angle[0]} · ${angle[1]}`:fan?`${who} 팬: ${angle[0]} (${fact.season}시즌)` :form.title(x),body=free?`${fact.detail}\n\n${angle[1]}`:fan?`${fact.detail}\n\n${angle[1]}`:form.body(x);
  const comments=Array.from({length:kind==='news'?2+n%4:4+n%8},(_,j)=>makeComment(fact,angle,n,j));
  const type=kind==='community'&&!free&&!fan&&topic!=='offer'?({한줄반응:'reaction','한줄 반응':'reaction','찬반 토론':'discussion','질문글':'question','스탯 근거':'analysis','팬 응원':'reaction','전술 토론':'analysis','정리글':'review','신중론':'discussion','의견 비교':'analysis','가벼운 댓글 유도':'discussion','관전 일기':'review','자료 공유':'review','짧은 리뷰':'review','후속 전망':'discussion','팬 질문·답글':'question','짧은 유머':'joke'}[format]||postType(topic,i,kind)):postType(topic,i,kind),forum=kind==='community'?boardOf(type):board;return{id:`${fact.id}-${kind}-${i}`,virtual:true,kind,type,category:board,board:forum,boardName:kind==='community'?communityBoards(fact.sport).find(q=>q[0]===forum)?.[1]:label(board),topic,angle:i,format,title,body,season:fact.season,gp:fact.gp,sort:fact.sort,team:fact.team,players:fact.player?[fact.player]:[],tags:fact.tags,source:'게임 내 가상 커리어 자료',author:kind==='news'?pick(['리그 데스크','기록실 편집부','시즌 브리핑','데이터실','경기노트'],n):`${pick(HANDLES,n)}_${n%99+1}`,comments,views:18+n%3400,likes:n%119,verified:fact.verified};
}
export function variantsForFact(fact,kind,seed=0){if(kind==='news'&&!fact.verified)return[];return (TOPIC_ANGLES[fact.topic]||TOPIC_ANGLES.status).map((_,i)=>oneVariant(fact,kind,seed,i));}
export function buildCareerFeed(c,p){
 const facts=careerFacts(c,p),seed=c?.seed||0,items=[];
 for(const fact of facts){for(const kind of ['news','community']){if(kind==='news'&&!fact.verified)continue;const size=(TOPIC_ANGLES[fact.topic]||TOPIC_ANGLES.status).length,i=hash(`${seed}:${fact.id}:${kind}`)%size;items.push(oneVariant(fact,kind,seed,i));if((fact.topic==='fan'||fact.topic==='free')&&kind==='community')for(let j=1;j<3;j++)items.push(oneVariant(fact,kind,seed,(i+j)%size));}}
 return items.sort((a,b)=>b.sort-a.sort||hash(a.id)-hash(b.id));
}
const norm=x=>String(x??'').normalize('NFKC').toLowerCase().trim();
const commentText=a=>a.flatMap(x=>[x.author,x.text,...commentText(x.replies||[])]);
export function filterCareerFeed(posts,{kind='all',category='all',board='all',type='all',team='all',query='',sort='new'}={}){
 const terms=norm(query).split(/\s+/).filter(Boolean);let y=posts.filter(x=>(kind==='all'||x.kind===kind)&&(category==='all'||x.category===category)&&(board==='all'||x.board===board)&&(type==='all'||x.type===type)&&(team==='all'||x.team===team));
 if(terms.length)y=y.filter(x=>{const hay=norm([x.title,x.body,x.author,x.board,x.boardName,label(x.category),POST_TYPES.find(q=>q[0]===x.type)?.[1],x.format,x.team,...x.players,...x.tags,...commentText(x.comments)].join(' '));return terms.every(t=>hay.includes(t));});
 if(sort==='comments')y.sort((a,b)=>b.comments.length-a.comments.length||b.likes-a.likes);if(sort==='popular')y.sort((a,b)=>b.likes-a.likes||b.views-a.views||b.sort-a.sort);return y;
}
