/* Original vector reaction set for fictional fan communities. No external artwork or URLs.
 * Shared verbatim between Nine's bundled UI and Five/Eleven. All geometry and labels are
 * compile-time literals; the only input is an allowlisted ID. */
(function(g){
  'use strict';
  const ink='#292633',cream='#fff4d7',red='#e65d5d',green='#abd66a',blue='#83c9e4',yellow='#f7cd61';
  const circle=(x,y,r,f=ink,s='none')=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+f+'" stroke="'+s+'"/>';
  const ellipse=(x,y,rx,ry,f,s=ink)=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+rx+'" ry="'+ry+'" fill="'+f+'" stroke="'+s+'"/>';
  const path=(d,f='none',s=ink)=>'<path d="'+d+'" fill="'+f+'" stroke="'+s+'"/>';
  const rect=(x,y,w,h,f,rx=3,s=ink)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+rx+'" fill="'+f+'" stroke="'+s+'"/>';
  const eyes=(x=34,y=40,dx=27)=>circle(x,y,3.2)+circle(x+dx,y,3.2);
  const flatEyes=()=>path('M29 40h10 M57 40h10');
  const cheeks=()=>ellipse(25,51,5,2.5,'#efaa98','none')+ellipse(71,51,5,2.5,'#efaa98','none');
  const bean=(f=cream)=>path('M16 65Q10 42 19 27Q28 17 39 19Q53 13 69 22Q84 30 81 53L85 69Q84 82 70 82L26 82Q13 82 16 65Z',f);
  const face=(mouth,eye=eyes(),f=cream)=>bean(f)+eye+cheeks()+mouth;
  const smile=path('M38 53Q48 66 59 53');
  const pout=path('M40 56Q49 48 59 56');
  const wide=ellipse(48,55,7,9,ink);
  const squint=path('M28 39l11 4-11 4 M67 39l-11 4 11 4');
  const brow=path('M27 35l12 4 M57 39l12-4');
  const sweat=path('M75 21q11 14 6 18q-9 5-11-3Z',blue);
  const hands=path('M18 68l-10-8q-5-8 1-10l12 6M80 68l11-9q6-8 0-10l-13 6',cream);
  const sparkle=path('M77 9v14M70 16h14M14 14v10M9 19h10','none','#d99b22');
  const catalog={
    shock:['깜짝 놀란 만두',face(wide,circle(34,39,5.1,'white',ink)+circle(62,39,5.1,'white',ink)+circle(35,39,1.5)+circle(61,39,1.5))+path('M9 14l7 8M22 7l2 10 M81 10l-5 9','none',red)],
    ok:['엄지 척',face(smile)+path('M67 69v-20q0-4 5-4l5-11q7-4 9 3v10h6q3 0 3 5l-4 14q-2 5-8 5Z',yellow)],
    laugh:['웃다 쓰러짐',face(path('M36 50q12 8 25 0q-1 20-13 17Q38 67 36 50Z',ink),squint)+path('M18 45q-13 12-8 16q8 2 12-9Z M78 45q13 12 8 16q-8 2-12-9Z',blue)],
    sigh:['한숨',face(path('M44 52h10'),flatEyes())+path('M71 54q15-5 15 5q9-1 9 6q-4 7-13 2q-7 2-11-3','white','#90a4b2')],
    cheer:['두 팔 번쩍',face(path('M35 51h26q-3 17-13 17q-10-1-13-17Z',red))+path('M21 59L9 38l-6 4 9 32M76 58l11-22 7 4-8 32',cream)+sparkle],
    cry:['폭풍 눈물',face(pout,flatEyes())+path('M27 43v23q0 8 10 10V43Z M59 43v31q11-1 11-9V43Z',blue,'#599abc')+pout],
    facepalm:['얼굴을 손으로 덮음',face(pout)+path('M26 73Q20 55 25 37l5-15q4-5 6 1v17l5-20q5-3 5 4l-2 18 6-14q6-1 5 6l-6 17 11-8q7-1 4 6L53 73Z','#e0aa83')],
    hush:['쉿',face(ellipse(48,55,4,5,ink))+path('M41 79V52Q42 44 47 45Q52 46 52 55V67l9-2q7 3 3 12Z',yellow)],
    think:['턱을 괴고 생각',face(pout,eyes())+path('M30 75l2-13q4-7 9-3l10 2 8-2q5 3 0 8l-9 3-1 9Z','#ddb382')+circle(77,18,3)+circle(85,9,2)],
    hmm:['못마땅한 표정',face(path('M42 56l14-3'),path('M29 42l13-4M56 38l13 4')+eyes())+sweat],
    nope:['아니라는 손짓',face(pout)+path('M16 11l14 14 M30 11L16 25','none',red)+path('M85 49l-9 5-11 21q-7 3-8-4l6-17-7 2q-5-3 0-6l19-9Z',cream)],
    clap:['박수',face(smile,flatEyes())+path('M18 70l10-19q5-3 7 2l-4 17 13-8q6 2 1 7L31 81Z',yellow)+path('M79 70L68 51q-5-3-7 2l4 17-13-8q-6 2-1 7l14 12Z',yellow)+sparkle],
    sleep:['졸고 있는 만두',face(path('M45 57h6'),path('M28 40q7 7 14 0 M55 40q7 7 14 0'))+ellipse(72,26,7,9,'#c6e9ef','#6e9bb0')+ellipse(84,15,4,5,'#c6e9ef','#6e9bb0')],
    rage:['분노',face(path('M35 62l7-8 6 3 6-3 7 8'),brow+eyes(),'#efb1a2')+path('M73 9l3 7 7-3 M84 20l-7 3 3 7','none',red)],
    shrug:['어깨 으쓱',face(path('M42 55h12'))+hands],
    awkward:['식은땀',face(path('M38 52q9 7 18 0v7H38Z','white'),eyes())+sweat+path('M9 25l5 5M16 13v8','none','#9aafbc')],
    watch:['지켜보는 눈',path('M8 76h80V46Q79 23 49 23Q18 22 8 46Z',green)+rect(7,65,82,20,'#477c78')+ellipse(33,46,16,13,'white')+ellipse(67,46,16,13,'white')+circle(38,44,6)+circle(72,44,6)],
    wait:['시계를 보는 만두',face(path('M41 55h13'),flatEyes())+circle(76,63,16,'white',ink)+path('M76 51v12l9 3','none',ink)],
    question:['고개를 갸웃',face(ellipse(48,55,4,5,'none',ink))+path('M73 7q13-7 16 4q1 6-7 10l-2 7','none','#466e9b')+circle(80,33,2.5,'#466e9b')],
    salute:['경례',face(path('M41 55q7 3 14 0'))+path('M62 38l13-17 15-6q6 4 1 9l-21 20Z',cream)],
    popcorn:['팝콘 구경',path('M15 33l9 51h48l9-51Z','white')+path('M25 47l8 37h8l-4-39M52 44l-4 40h9l7-38',red,'none')+circle(25,32,11,yellow,ink)+circle(43,24,13,cream,ink)+circle(60,29,13,yellow,ink)+circle(75,32,8,cream,ink)+eyes(39,42,18)+path('M41 55q7 5 14 0')],
    bread:['멍한 식빵',path('M23 78V43Q8 39 13 25Q19 11 49 15Q80 10 84 28Q85 41 73 43V78Z','#bc814f')+path('M29 71V38Q18 36 21 26Q25 19 49 23Q70 20 75 29Q77 35 66 38V71Z','#ffd99d')+eyes(35,44,26)+path('M43 57h10')],
    frog:['빤히 보는 개구리',ellipse(48,59,36,24,green)+circle(27,34,16,green,ink)+circle(69,34,16,green,ink)+circle(27,33,10,'white',ink)+circle(69,33,10,'white',ink)+circle(29,34,4)+circle(67,34,4)+path('M28 64h40')],
    duck:['시큰둥한 오리',ellipse(50,64,34,22,yellow)+circle(43,34,24,yellow,ink)+circle(46,31,3)+path('M57 34l28 4-16 10-11-4Z','#ee9a4d')+path('M35 63q15-7 24 2-10 10-25 5Z','#ecc04c')],
    cat:['완전히 관심 없는 고양이',path('M18 79Q7 55 16 37L15 15l24 13 17-1 25-14-2 27Q89 62 77 79Z','#c7b3d6')+path('M27 48l12 2 M58 50l12-2 M44 60h9 M48 61q-8 9-13 2 M49 61q8 9 13 2 M8 55l19 4 M72 59l17-4 M8 66l19-1 M72 65l17 1')],
    fish:['아무 말 없는 물고기',path('M66 42l23-16v42L66 53Q46 85 11 54Q5 46 11 38Q43 12 66 42Z',blue)+circle(25,42,4)+path('M31 61q10-9 8-17M49 23l-4-12-15 12')+circle(5,23,3,'none','#83c9e4')],
    potato:['싹 난 감자',path('M15 62Q5 37 24 25Q29 11 54 15Q70 18 77 38Q90 62 74 78Q38 93 15 62Z','#d1a276')+path('M56 22q-1-13 13-15q5 15-8 18M55 22q-17 1-20-10q14-2 20 10Z',green)+eyes(34,46,25)+circle(22,38,2,'#a77650')+circle(68,56,3,'#a77650')+path('M43 60h10')],
    rock:['그냥 바위',path('M10 67l9-25 17-20 33 3 17 24-6 27-25 8H30Z','#a1a1ad')+path('M20 42l31 13 19-30M51 55l4 29','none','#777988')+circle(34,53,2.8)+circle(62,54,2.8)+path('M43 65h11')],
    chair:['빈 의자',path('M23 13h40v37H23Z','#d9aa69')+path('M23 49h40l12 19H30Z','#ebbf80')+path('M29 69l-4 19 M68 68l8 21 M23 47l-8 38 M60 46l1 18','none','#68503d')],
    plant:['화분 속 풀',path('M32 60h35l-6 24H38Z','#cf7e5e')+rect(28,54,43,9,'#e79e79')+path('M49 54v-35Q29 7 20 20q4 24 24 27M49 49q7-28 29-30q3 24-23 31Z',green)+path('M49 54V20')],
    ufo:['뜬금없는 우주선',ellipse(48,51,39,13,'#b5b5c7')+path('M26 47Q25 15 48 15q22-1 24 32Z','#bdeaf1')+circle(45,34,2.8)+circle(55,34,2.8)+ellipse(50,53,35,8,'#8d9fb4')+circle(22,52,3,yellow)+circle(51,55,3,yellow)+circle(75,51,3,yellow)+path('M35 66l-10 16M62 66l12 16','none','#e6bd60')],
    snail:['느릿느릿 달팽이',path('M10 75q-1-15 18-20q17-8 39 5q8-1 8-19l-2-11 M77 39l10-12','none',ink)+path('M12 78Q11 59 37 58q20 7 36 1l4-24q9-6 13 12q5 34-13 34H13Z',blue)+circle(73,29,4.5,blue,ink)+circle(88,25,4.5,blue,ink)+circle(46,50,25,'#eab689',ink)+path('M36 63q-21-13-3-29q19-14 29 7q6 16-10 20q-13-1-10-13q3-7 8-1','none','#ad7758')]
  };
  Object.keys(catalog).forEach(k=>Object.freeze(catalog[k]));Object.freeze(catalog);
  const ids=Object.freeze(Object.keys(catalog));
  const has=id=>typeof id==='string'&&Object.prototype.hasOwnProperty.call(catalog,id);
  function describe(id){return has(id)?catalog[id][0]:'';}
  function src(id){
    if(!has(id))return '';
    const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.9"><g>'+catalog[id][1]+'</g></svg>';
    return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
  }
  Object.defineProperty(g,'SignatureReactionStickers',{value:Object.freeze({ids,has,describe,src}),configurable:true});
})(typeof globalThis!=='undefined'?globalThis:this);
