#!/usr/bin/env node
// Export through the game's actual loader, never reimplement CSV conversions.
const fs = require('node:fs');
const path = require('node:path');
const { browser } = require('./browser-harness.cjs');
async function main() {
  if (!process.argv.includes('--legacy')) throw Error('Use --legacy against an unmodified legacy page. This command never overwrites an existing catalog.');
  const target = path.resolve(__dirname, '../data/player-db.json');
  if (fs.existsSync(target)) throw Error('Catalog already exists; export it through the editor instead.');
  const chrome = await browser();
  try {
    const page = await chrome.newPage();
    await page.open(process.env.BB_URL || 'http://127.0.0.1:3000/', 1280, 900);
    await page.wait('DB.length > 1000', 'complete legacy DB');
    const result = await page.eval(`(() => {
      const seen = new Map();
      const players = DB.map(r => {
        const key = JSON.stringify([r.team, r.playerId || r.name, r.isP ? 'P' : 'B']);
        const count = seen.get(key) || 0; seen.set(key, count + 1);
        const view = {...r}; if(r.isP){delete view.contact;delete view.power}
        return {...r, dbId: key + (count ? '#' + count : ''), dbTraits: baseOf(view).slice(), dbTraitsExact: false};
      });
      for(const s of DEFAULT_SPECIALS) {
        const p = {...s, team:'와일드카드', isP:s.type==='P', sourceKind:'special',
          dbId:JSON.stringify(['special',s.name,s.type]), dbTraits:(s.traits || baseOf(s)).slice(), dbTraitsExact:false};
        if(p.isP){p.arsenal=p.ars || null;p.veloAvg=!!p.ars?.length;p.role=p.role||'';p.arm=p.arm||'over'}
        else p.nat=natOf(p.name,p.pos,'');
        players.push(p);
      }
      return {catalog:{schemaVersion:1,revision:0,players,teams:Object.fromEntries(clubs().map(c=>[c,{group:CLUB_GROUP[c],season:SEASON_META.get(c)||null}]))},schema:{
        pitches:PITCHES.map(p=>p.n),positions:FIELD_POS,maxPitches:5,
        traits:Object.entries(TRAIT_ENGINE).map(([name])=>({name,desc:TDESC(name),
          role:BOTH_T.includes(name)?'both':P_TRAITS.includes(name)?'P':'B',
          category:UNIQUE_T.includes(name)?'unique':SYN_T.includes(name)?'synergy':'normal',
          restriction:TRESTRICT[name]||null,requires:TREQ[name]?.source||null})),
        ranges:{speed:[20,99],contact:[1,99],power:[1,110],control:[1,99],stuff:[1,99],stamina:[1,99],
          velo:[60,175],pitchVelocity:[60,175],usage:[0,100],games:[0,1000],avg:[0,1],hr:[0,1000],era:[0,100]}
      }};
    })()`);
    for(const [key,val] of Object.entries(result)) {
      const name=key==='catalog'?'player-db.json':'player-db-schema.json';
      fs.writeFileSync(path.resolve(__dirname,'../data',name),JSON.stringify(val,null,2)+'\n',{flag:'wx'});
    }
    const ranges={};
    for(const key of ['contact','power','control','stuff','stamina','velo']) {
      const a=result.catalog.players.filter(p=>p.isP?['control','stuff','stamina','velo'].includes(key):['contact','power'].includes(key)).map(p=>p[key]).filter(Number.isFinite);
      ranges[key]=[Math.min(...a),Math.max(...a)];
    }
    console.log({players:result.catalog.players.length,traits:result.schema.traits.length,ranges});
    page.socket.close();
  } finally {chrome.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
