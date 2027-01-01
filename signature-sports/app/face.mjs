// 선수 얼굴. 고른 값으로 그리는 도형 그림이며 실제 인물을 닮게 만들지 않는다.
import { h, inkOn, mixHex } from './ui.mjs';
export const SKIN = ['#f3cfb0', '#e0ac82', '#c1845a', '#8f5a3a', '#5f3b28'], HAIR = ['#17130f', '#3b2417', '#6d4526', '#c08a3e', '#8d8f94'];
export const HAIRS = ['민머리', '짧게', '각진 머리', '둥근 머리', '땋은 머리', '옆 가르마', '묶은 머리'], BEARDS = ['없음', '콧수염', '턱수염', '짧은 수염'], BANDS = ['없음', '흰 띠', '주황 띠', '검은 띠'];
export const BAND = [null, '#f7f8fa', '#f2641e', '#14181d'];
const p = (d, fill, o) => h('path', { d, fill, ...o });
export function face(look, kit = ['#2b3a4a', '#ffffff'], no = null, options = null) {
  if(options?.sport==='eleven')return footballFace(look,kit,no,options);
  const s = SKIN[look.skin], sh = mixHex(s, '#3a1c14', 0.22), c = HAIR[look.color], hair = {
    1: [p('M31 48C29 24 45 15 60 15s31 9 29 33c-3-9-7-14-11-17-11 4-25 4-36 0-4 3-8 8-11 17z', c)],
    2: [p('M31 46V20c0-6 5-9 11-9h36c6 0 11 3 11 9v26c-2-7-4-11-7-14H38c-3 3-5 7-7 14z', c)],
    3: [p('M27 47c-9-9-7-22 2-28C36 7 49 4 60 4s24 3 31 15c9 6 11 19 2 28-2-8-6-13-11-15H38c-5 2-9 7-11 15z', c)],
    4: [p('M31 46C28 22 44 13 60 13s32 9 29 33c-4-9-9-13-14-15H45c-5 2-10 6-14 15z', c), ...[26, 32, 86, 92].map((x, i) => h('line', { x1: x + 1, y1: 36, x2: x + (i < 2 ? -1 : 3), y2: 76, stroke: c, 'stroke-width': 5.5, 'stroke-linecap': 'round' }))],
    5: [p('M30 48C26 22 44 12 63 13c18 1 28 11 26 33-3-8-7-12-11-14-14 1-27-3-33-9-1 8-9 14-15 25z', c)],
    6: [h('circle', { cx: 60, cy: 9, r: 9, fill: c }), p('M31 47C29 24 45 15 60 15s31 9 29 32c-4-8-8-12-13-15H44c-5 3-9 7-13 15z', c)],
  }[look.hair] || [];
  const beard = { 1: [p('M49 71c4-4 18-4 22 0-5 2-17 2-22 0z', c)], 2: [p('M46 77c4 13 24 13 28 0-3 5-7 6-14 6s-11-1-14-6z', c), p('M50 70c4-3 16-3 20 0-5 2-15 2-20 0z', c)], 3: [p('M32 57c1 22 14 35 28 35s27-13 28-35c-4 10-9 13-14 12-6-3-22-3-28 0-5 1-10-2-14-12z', c, { opacity: 0.72 }), p('M52 74h16c-3 5-13 5-16 0z', s)] }[look.beard] || [];
  return h('svg', { viewBox: '0 0 120 140', class: 'face', role: 'img', 'aria-label': '선수 얼굴' },
    p('M4 140c0-30 14-39 38-43h36c24 4 38 13 38 43z', kit[0]), p('M42 97c4 13 32 13 36 0l-4-3H46z', s), p('M40 97c5 18 35 18 40 0', 'none', { stroke: kit[1], 'stroke-width': 3.5 }),
    no != null && h('text', { x: 60, y: 136, 'text-anchor': 'middle', 'font-size': 19, 'font-family': 'BHS', fill: inkOn(kit[0]) }, no),
    p('M47 80h26v18c-6 8-20 8-26 0z', sh), h('ellipse', { cx: 30, cy: 56, rx: 5.5, ry: 8, fill: sh }), h('ellipse', { cx: 90, cy: 56, rx: 5.5, ry: 8, fill: sh }),
    p('M32 44c0-17 13-24 28-24s28 7 28 24c0 27-10 47-28 47S32 71 32 44z', s), beard,
    p('M40 48q7-5 14-1', 'none', { stroke: look.skin > 3 ? '#1a100b' : c, 'stroke-width': 3, 'stroke-linecap': 'round' }), p('M66 47q7-4 14 1', 'none', { stroke: look.skin > 3 ? '#1a100b' : c, 'stroke-width': 3, 'stroke-linecap': 'round' }),
    ...[47, 73].flatMap((x) => [h('ellipse', { cx: x, cy: 55, rx: 4.6, ry: 3.4, fill: '#fff' }), h('circle', { cx: x, cy: 55, r: 2.7, fill: '#1b1410' })]),
    p('M60 56c-1 6-5 9-4 11 2 2 6 2 8 0', 'none', { stroke: sh, 'stroke-width': 2.6, 'stroke-linecap': 'round' }), p('M52 77q8 5 16-1', 'none', { stroke: '#6e2f27', 'stroke-width': 2.8, 'stroke-linecap': 'round' }),
    hair, look.band > 0 && p('M31 41c10-7 48-7 58 0v-8c-12-7-46-7-58 0z', BAND[look.band]));
}


/** Eleven-only illustration: a football kit and athletic silhouette, separate from the Five portrait.
 * Appearance selectors remain the exact saved numeric look values (including headband).
 * The view box crops the same design for the short profile card or shows the whole figure in creation.
 */
function footballFace(look,kit,no,{full=false,height=184,pos}={}){
  const s=SKIN[look.skin],shadow=mixHex(s,'#352018',.28),light=mixHex(s,'#fff3df',.20),hair=HAIR[look.color],
    main=kit[0],trim=kit[1],dark=mixHex(main,'#111923',.24),lit=mixHex(main,'#ffffff',.13),
    shorts=farColor(main,trim)>95?trim:mixHex(main,'#152629',.50),shortDark=mixHex(shorts,'#111923',.34),
    sock=main,boot='#222c32',bootLight='#56625e',ink=inkOn(main),footInk=inkOn(shorts),
    build=pos==='CB'||pos==='GK'?1.04:pos==='WG'||pos==='FB'?.94:1,
    tall=Math.min(1.055,Math.max(.94,(Number(height)||184)/184));
  // Football silhouette is narrower at waist and broader through the thighs than vest-style basketball.
  const headHair={
    1:[p('M48 27q-4-13 10-17 14-3 16 14l-4-6q-10 3-18 0z',hair)],
    2:[p('M48 26V14q3-7 13-7 11 0 13 7v12l-4-9H52z',hair),p('M50 14q12-5 21 0','none',{stroke:mixHex(hair,'#fff',.13),'stroke-width':.8})],
    3:[p('M47 25q-6-9-1-14 4-8 14-7 10-1 15 7 5 7-1 14l-5-8H52z',hair),...[49,54,60,66,71].map((x,i)=>h('circle',{cx:x,cy:i%2?9:11,r:3.2,fill:hair}))],
    4:[p('M48 26Q43 9 59 7q13-1 16 15l-5-6H52z',hair),...[47,50,73,76].map((x,i)=>h('line',{x1:x,y1:18,x2:x+(i<2?-1:1),y2:35,stroke:hair,'stroke-width':2,'stroke-linecap':'round'}))],
    5:[p('M47 26q-3-15 9-19 12-4 19 9l-1 10-4-9q-9 2-14-5-3 7-9 14z',hair)],
    6:[h('circle',{cx:63,cy:7,r:4.2,fill:hair}),p('M48 27q-5-15 11-19 14-1 16 18l-5-9H53z',hair)],
  }[look.hair]||[];
  const beard={
    1:[p('M55 29q5-3 10 0l-1 1.5h-8z',hair)],
    2:[p('M55 35q5 6 10 0l-1-3h-8z',hair),p('M55 29q5-2 10 0h-10z',hair)],
    3:[p('M49 29q3 6 8 3h6q6 3 9-3-2 12-12 13-10-1-11-13z',hair,{opacity:.72}),p('M56 33h8l-2 2h-4z',s)]
  }[look.beard]||[];
  const limbs=[
    p('M29 65q-6 12-8 26l-2 20q0 7 5 8 5-1 7-7l2-19 8-23z',shadow),
    p('M91 65q6 12 8 26l2 20q0 7-5 8-5-1-7-7l-2-19-8-23z',shadow),
    p('M30 67q-4 12-5 26l-1 19 3 1 4-20 8-21z',s),
    p('M90 67q4 12 5 26l1 19-3 1-4-20-8-21z',s),
    p('M36 119l18 1-2 21-6 11-11-1-2-12z',shadow),
    p('M66 120l19-1 1 19-4 14-11-1-5-10z',shadow),
    p('M39 122l14 0-3 19-6 10-6-1-2-10z',s),
    p('M67 122h15l1 17-2 11-8 0-5-10z',s),
    // shin guards inside knee-high football socks, narrow ankle taper.
    p('M35 145l14 1-3 19-1 13-10 1-1-19z',dark,{'data-kit':'sock'}),
    p('M35 145l12 1-3 20-1 11-7 1-1-18z',sock),
    p('M71 145l14-1 1 15-2 19-10-1-2-14z',dark,{'data-kit':'sock'}),
    p('M73 145l11-1 1 16-2 16-7-1-2-12z',sock),
    p('M35 146l14 1-.5 3-13.5-1z',trim),
    p('M71 146l14-1v3l-13 1z',trim),
    p('M35 152l12 1-1 2-11-1z',trim,{opacity:.75}),
    p('M72 153l13-1v2l-12 1z',trim,{opacity:.75}),
    p('M34 176q8 1 12 0l3 7q-2 4-10 4H23q-4-3 0-6z',boot,{'data-kit':'football-boot'}),
    p('M74 176q8 1 11 0l12 6q4 4-1 5H81q-10 0-10-4z',boot,{'data-kit':'football-boot'}),
    p('M21 185h28v3H21zM71 185h28v3H71z',bootLight),
    ...[24,32,43,74,84,95].map(x=>h('rect',{x,y:188,width:3,height:2.1,rx:.8,fill:boot})),
    p('M30 181l9 2m42 0 9-2','none',{stroke:'#f0eee5','stroke-width':1.1}),
  ];
  const clothes=[
    // Actual shorts instead of an all-in-one basketball top.
    p('M39 91h43l5 34-23 2-4-11-4 11-23-2z',shortDark,{'data-kit':'shorts'}),
    p('M39 94h42l4 29-20 1-5-13-5 13-19-1z',shorts),
    p('M39 122l16 1m10 0 19-1','none',{stroke:footInk,'stroke-width':.6,opacity:.55}),
    // Short sleeves: a distinct cuff and layered shoulder seam.
    p('M49 44l-17 6-13 18 14 10 9-8-3 26q19 4 42 0l-2-26 9 8 14-10-14-18-17-6z',dark,{'data-kit':'sleeved-jersey'}),
    p('M49 44l-14 7-14 17 12 8 10-13-2 31q18 3 38 0l-2-31 10 13 12-8-14-17-14-7z',main),
    p('M34 51l-13 17 12 8 3-5-8-5 10-14zM86 51l13 17-12 8-3-5 8-5-10-14z',lit),
    p('M21 68l12 8 2-3-12-8zM87 76l12-8-2-3-12 8z',trim,{'data-kit':'sleeve-cuff'}),
    p('M43 64l-2 30q4 1 8 1l-2-27zM77 64l2 30q-4 1-8 1l2-27z',dark,{opacity:.75}),
    p('M46 45q14 14 28 0l-6-3H52z',trim,{'data-kit':'collar'}),
    p('M51 44l9 7 9-7-3-3H54z',s),
    p('M36 51l10-4m28 0 10 4','none',{stroke:trim,'stroke-width':1.15,'stroke-linecap':'round'}),
    p('M67 56h7v5l-3.5 2-3.5-2z',trim,{'data-kit':'crest'}),
    p('M68.2 56.9h4.6v3.6l-2.3 1.3-2.3-1.3z',main),
    // The crest is a generic football shield, never a fabricated real team logo.
    p('M48 57h5m-5 2h3','none',{stroke:ink,'stroke-width':.9,opacity:.85}),
    no!=null&&h('text',{x:60,y:82,'text-anchor':'middle','font-size':13,'font-weight':700,'font-family':'BHS, sans-serif',fill:ink},no),
    no!=null&&h('text',{x:75,y:112,'text-anchor':'middle','font-size':8,'font-weight':700,'font-family':'BHS,sans-serif',fill:footInk},no)
  ];
  const head=[
    p('M54 35h12l1.5 9Q60 49 52.5 44z',shadow),
    h('ellipse',{cx:47.5,cy:25.2,rx:2.3,ry:3.5,fill:shadow}),
    h('ellipse',{cx:72.5,cy:25.2,rx:2.3,ry:3.5,fill:shadow}),
    p('M48 19Q49 9 60 9q11 0 12 10v8q-1 12-12 14-11-2-12-14z',s),
    p('M49 21q0-9 9-10l-5 13v8q-4-4-4-11z',light,{opacity:.64}),
    p('M69 21v7q-2 8-9 12 11-1 12-12v-8z',shadow,{opacity:.45}),
    beard,
    p('M51 22q3-2 7-.7m5 0q4-1.4 7 .6','none',{stroke:hair,'stroke-width':1.1,'stroke-linecap':'round'}),
    ...[55,65].flatMap(x=>[h('ellipse',{cx:x,cy:24.8,rx:2,ry:.95,fill:'#fff8e9'}),h('circle',{cx:x+.2,cy:24.8,r:.8,fill:'#1c211e'})]),
    p('M60 25l-1.3 4 2.6 .4','none',{stroke:shadow,'stroke-width':.8,'stroke-linejoin':'round'}),
    p('M56.5 33.5q3.5 1.8 7-.2','none',{stroke:mixHex(s,'#5b2f2d',.58),'stroke-width':1.0,'stroke-linecap':'round'}),
    headHair,
    look.band>0&&p('M48 20q12-3 24 0v2q-12-2-24 0z',BAND[look.band])
  ];
  const figure=h('g',{transform:full?`translate(60 190) scale(${build} ${tall}) translate(-60 -190)`:null},limbs,clothes,head);
  return h('svg',{viewBox:full?'9 0 102 194':'14 2 92 94',class:'face football-face',role:'img','aria-label':'축구 선수 이미지','data-sport':'eleven','data-view':full?'full':'bust'},
    full&&h('ellipse',{cx:60,cy:190,rx:44,ry:3,fill:'#142422',opacity:.16}),figure);
}
function farColor(a,b){const p=(x,s)=>(parseInt(x.slice(1),16)>>s)&255;return Math.hypot(...[16,8,0].map(s=>p(a,s)-p(b,s)));}
