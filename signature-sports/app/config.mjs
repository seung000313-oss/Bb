export const GAME_ID = 'signature-sports';
export const GAME_NAME = '시그니처 스포츠';
// 배포 위치는 Bb/sports/다. 세 종목의 최신 본판은 항상 개별 링크를 사용한다.
export const LINKS = { nine: '/Bb/', eleven: '/Bb/sports/eleven/', five: '/Bb/sports/five/', oldEleven: '/Bb/sports/eleven/', oldFive: '/Bb/sports/five/', sources: '/Bb/sports/sources.html', portal: '/Bb/sports/' };
export const clubLink=(id,mode='')=>LINKS[id]+'club/'+(mode?'?mode='+mode:'');
