// Match-only archive. Career and manager simulation always retain their modern base pack.
import { cleanGame as cleanEleven } from './game.mjs';
import { cleanGame as cleanFive } from '../five/game.mjs';

function exhibition(pack, teams, cleaner) {
  const x = { ...pack, teams };
  x.match = { ...pack.match, clean: (v) => cleaner(v, x) };
  return { ...pack, exhibition: x };
}
export function withLegends(pack, archive) {
  if (pack.id !== 'eleven' || !Array.isArray(archive?.teams)) return pack;
  const seen = new Set(pack.teams.map(t => t.id));
  const teams = archive.teams.filter(t => {
    if (!t.legend || typeof t.id !== 'string' || seen.has(t.id) || !Array.isArray(t.players) || t.players.length !== 30) return false;
    seen.add(t.id); return true;
  });
  return exhibition(pack, [...pack.teams, ...teams], cleanEleven);
}
export function withDepth(pack, archive, legends) {
  if (pack.id !== 'five' || !Array.isArray(archive?.teams)) return pack;
  const teams = pack.teams.map(t => {
    const data = archive.teams.find(x => x.id === t.id);
    const seen = new Set(t.players.map(p => p[0]));
    const players = [...t.players];
    for (const p of data?.players || []) {
      if (!Array.isArray(p) || p.length !== 13 || seen.has(p[0]) || !p.slice(1).every(Number.isFinite)) continue;
      seen.add(p[0]); players.push(p);
    }
    return { ...t, players };
  });
  const seen = new Set(teams.map(t=>t.id));
  for (const t of legends?.teams || []) {
    if (t.legend !== true || typeof t.id !== 'string' || seen.has(t.id) || !Array.isArray(t.players) || t.players.length < 10 || !t.players.every(p=>Array.isArray(p)&&p.length===13&&p.slice(1).every(Number.isFinite))) continue;
    seen.add(t.id); teams.push(t);
  }
  const out = exhibition(pack, teams, cleanFive);
  const expanded = out.exhibition;
  expanded.match.clean = v => {
    try { return cleanFive(v, expanded); }
    catch (error) {
      // Old version-1 saves contain precisely the original ten energy entries.
      // Validate the entire original game (including lineup/stat indices) before
      // appending full-energy bench entries; invalid short arrays still fail.
      const old = cleanFive(v, pack);
      const energy = [old.us, old.them].map((t, i) => {
        const missing = expanded.teams[t].players.length - old.energy[i].length;
        if (missing < 0) throw error;
        return [...old.energy[i], ...Array(missing).fill(1)];
      });
      return cleanFive({...old, energy}, expanded);
    }
  };
  return out;
}
