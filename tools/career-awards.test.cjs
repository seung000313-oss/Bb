'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const R = require('../career/core/records.js');

const hitter = { g:143, pa:619, ab:540, h:178, hr:38, d2:40, d3:4, bb:65, rbi:109, war:7.8, wrcPlus:167 };
const ace = { g:28, gs:28, outs:585, w:18, er:54, so:200, war:7.5, eraPlus:170 };
const opts = (scope, more = {}) => Object.assign({ scope, games:143 }, more);

test('KBO Golden Glove groups outfielders and bases selection on overall position value', () => {
  const row = {bat:R.batBlock(hitter), position:'RF', season:1};
  assert.deepEqual(R.judgeHonors(row, opts('kbo', {field:{RF:{inn:800,n:120,out:77}}})),
    ['mvp:kbo','rookie:kbo','kbo_glove:kbo:OF']);
  assert.ok(!R.judgeHonors(row, opts('kbo')).includes('kbo_glove:kbo:OF'));
  assert.ok(R.judgeHonors({...row,position:'DH'}, opts('kbo')).includes('kbo_glove:kbo:DH'));
  assert.ok(R.judgeHonors({pit:R.pitBlock(ace)}, opts('kbo')).includes('choi:kbo'));
});
test('NPB: two league scopes plus cross-league Sawamura; Mitsui reads fielding only', () => {
  const row = {league:'jp', bat:{pa:520, war:0.2, wrcPlus:78}, position:'SS'};
  for (const league of ['CL','PL']) {
    const field = {SS:{inn:850,n:120,out:107}};
    assert.deepEqual(R.judgeHonors(row, opts(league, {field})), ['mitsui:' + league + ':SS']);
    assert.ok(!R.judgeHonors({...row,bat:R.batBlock(hitter)}, opts(league)).some(x=>x.startsWith('mitsui')));
    assert.ok(R.judgeHonors({league:'jp', pit:R.pitBlock(ace)}, opts(league)).includes('sawamura:NPB'));
  }
  const dh = {...row, bat:R.batBlock(hitter), position:'DH'};
  assert.deepEqual(R.cleanHonors(['best_nine:CL:DH','best_nine:PL:DH'], 'jp', 2026), ['best_nine:PL:DH']);
  assert.equal(R.cleanHonors(['best_nine:CL:DH'], 'jp', 2027).length,1);
  assert.ok(!R.judgeHonors({...dh,season:1},opts('CL')).includes('best_nine:CL:DH'));
  assert.ok(R.judgeHonors({...dh,season:2},opts('CL')).includes('best_nine:CL:DH'));
});
test('MLB awards are split by AL/NL; pitching, offense, and defense use their own opportunities', () => {
  for (const league of ['AL','NL']) {
    const row = {league:'us',bat:R.batBlock(hitter),position:'CF'};
    const field = { CF:{inn:820,n:125,out:114} };
    const a=R.judgeHonors(row, opts(league,{games:162,field}));
    for(const award of ['mvp:'+league,'slugger:'+league+':OF','mlb_glove:'+league+':CF','aaron:'+league]) assert.ok(a.includes(award), a);
    assert.ok(R.judgeHonors({league:'us',pit:R.pitBlock(ace)},opts(league,{games:162})).includes('cy:'+league));
    assert.ok(!R.judgeHonors(row,opts(league,{games:162,field:{CF:{inn:82,n:25,out:25}}})).some(x=>x.startsWith('mlb_glove')));
    assert.ok(!R.judgeHonors(row,opts('ALX',{field})).length);
  }
});
test('series MVP needs real final-series contributions and is not a substitute for merely winning', () => {
  const row = {league:'us', champ:true, post:{bat:R.batBlock(hitter),pit:R.pitBlock(ace)}};
  assert.deepEqual(R.judgeHonors(row, opts('AL')), []);
  let finals = R.addAwardFinal(null,{bat:{pa:5,h:3,hr:1,rbi:4}});
  assert.deepEqual(R.judgeHonors(row, opts('AL',{finals})), []);
  finals = R.addAwardFinal(finals,{bat:{pa:4,h:2,hr:1,rbi:3}});
  finals = R.addAwardFinal(finals,{bat:{pa:4,h:1,d2:1,rbi:1}});
  assert.deepEqual(R.judgeHonors(row, opts('AL',{finals})), ['ws:MLB']);
  assert.deepEqual(R.judgeHonors({...row,champ:false}, opts('AL',{finals})), []);
  assert.deepEqual(R.judgeHonors({...row,league:'jp'}, opts('PL',{finals})), ['js:NPB']);
  assert.deepEqual(R.judgeHonors({...row,league:undefined}, opts('kbo',{finals})), ['ks:kbo']);
});
test('rookie eligibility respects previous league stats and does not leak clubs or award ids across leagues', () => {
  const row = {league:'us',bat:R.batBlock(hitter),position:'CF',season:7};
  assert.ok(R.judgeHonors(row,opts('AL',{history:[{league:'jp',bat:hitter,season:6}]})).includes('rookie:AL'));
  assert.ok(!R.judgeHonors(row,opts('AL',{history:[{league:'us',bat:{ab:131},season:6}]})).includes('rookie:AL'));
  assert.ok(!R.judgeHonors(row,opts('AL',{history:[{league:'us',honors:['rookie:NL'],season:6}]})).includes('rookie:AL'));
  assert.deepEqual(R.cleanHonors(['__proto__:kbo','mvp:AL:x', 'mvp:kbo','mvp:AL','mvp:AL','mlb_glove:AL:DH','ws:MLB','ks:kbo', '<svg/onload>'],'us'), ['mvp:AL','ws:MLB']);
  assert.deepEqual(R.cleanHonors(null,'us'), []);
});
test('existing records retain titles, and new accolades stay in the correct record tab', () => {
  const row={league:'jp',season:3,age:21,titles:['hr'],honors:['mvp:CL','js:NPB'], pit:{nh:1}};
  assert.match(R.rowNote(row,'reg'), /홈런왕.*정규시즌 MVP.*센트럴리그.*노히트노런/);
  assert.doesNotMatch(R.rowNote(row,'reg'), /재팬시리즈/);
  assert.match(R.rowNote(row,'post'), /재팬시리즈 MVP.*NPB 통합/);
  assert.deepEqual(R.awardLog([row]).map(x=>x.title), ['홈런왕','정규시즌 MVP · 센트럴리그','재팬시리즈 MVP · NPB 통합','노히트노런']);
});
