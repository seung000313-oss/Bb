let ctx = null, on = true, crowd = null;
export const setSound = (v) => { on = v; if (ctx) (v ? ctx.resume() : ctx.suspend()); };
export const muteFor = (hidden) => { if (ctx && on) (hidden ? ctx.suspend() : ctx.resume()); };
export function unlock() { // iOS는 첫 터치 안에서만 소리를 켤 수 있다
  if (!on) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx ||= new AC();
  if (ctx.state === 'suspended') ctx.resume();
}
function play(node, gain, dur, at = 0, out = ctx.destination) {
  const g = ctx.createGain(), t = ctx.currentTime + at;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  node.connect(g).connect(out);
  node.onended = () => { node.disconnect(); g.disconnect(); }; // 안 떼면 오래 켠 휴대폰에서 메모리가 쌓인다
  node.start(t); node.stop(t + dur);
}
function tone(freq, to, dur, gain = 0.2, type = 'sine', at = 0) {
  const o = ctx.createOscillator(), t = ctx.currentTime + at;
  o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
  play(o, gain, dur, at);
}
let buf = null;
function source() {
  if (!buf) {
    buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; return s;
}
function noise(dur, gain, freq = 1800, q = 0.7, type = 'bandpass', at = 0) {
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; f.connect(ctx.destination);
  const s = source(); play(s, gain, dur, at, f); const end = s.onended; s.onended = () => { end(); f.disconnect(); };
}
const SFX = {
  tap: () => tone(520, 640, 0.06, 0.07),
  dribble: () => { tone(150, 62, 0.09, 0.34); noise(0.03, 0.05, 700); },
  squeak: () => tone(1900, 2600, 0.07, 0.035, 'triangle'),
  cross: () => { tone(170, 66, 0.09, 0.3); tone(2100, 1500, 0.09, 0.04, 'triangle', 0.03); },
  catch: () => { noise(0.05, 0.22, 900); tone(200, 90, 0.06, 0.2); },
  pass: () => noise(0.12, 0.07, 1400),
  release: () => noise(0.1, 0.05, 2400),
  perfect: () => { tone(880, 1320, 0.14, 0.09, 'triangle'); tone(1320, 1760, 0.16, 0.06, 'triangle', 0.07); },
  make: () => { noise(0.28, 0.3, 3200, 0.8, 'highpass'); cheer(1.9, 0.24); },
  miss: () => { tone(420, 360, 0.2, 0.14, 'square'); tone(1130, 1010, 0.26, 0.07, 'triangle'); groan(); },
  foeMake: () => { noise(0.24, 0.16, 3200, 0.8, 'highpass'); groan(); },
  stop: () => cheer(1.1, 0.18),
  block: () => { tone(130, 50, 0.16, 0.6); noise(0.09, 0.4, 600); cheer(1.4, 0.24); },
  steal: () => { noise(0.07, 0.3, 1000); cheer(1.2, 0.2); },
  lost: () => { noise(0.07, 0.2, 700); groan(); },
  buzzer: () => { tone(233, 230, 0.7, 0.12, 'sawtooth'); tone(311, 308, 0.7, 0.08, 'sawtooth'); },
  kick: () => { tone(190, 88, 0.07, 0.24); noise(0.04, 0.1, 900); },
  trap: () => tone(150, 96, 0.05, 0.12),
  shoot: () => { tone(170, 58, 0.12, 0.5); noise(0.07, 0.24, 700); },
  tackle: () => { noise(0.12, 0.26, 420); tone(120, 70, 0.08, 0.2); },
  save: () => { noise(0.06, 0.32, 1100); groan(); },
  groan: () => groan(),
  goal: () => { noise(0.22, 0.22, 2600, 0.8, 'highpass'); cheer(3.2, 0.34); },
  whistle: () => { tone(2350, 2300, 0.22, 0.07, 'square'); tone(2480, 2420, 0.22, 0.05, 'square'); },
  whistle2: () => { for (const t of [0, 0.32, 0.64]) tone(2350, 2300, t > 0.5 ? 0.6 : 0.2, 0.07, 'square', t); },
  win: () => { [523, 659, 784, 1046].forEach((f, i) => tone(f, f, 0.32, 0.12, 'triangle', i * 0.11)); cheer(3, 0.3); },
  loss: () => { [392, 349, 311].forEach((f, i) => tone(f, f * 0.99, 0.4, 0.1, 'triangle', i * 0.18)); },
  up: () => { tone(620, 930, 0.16, 0.09, 'triangle'); },
};
const cheer = (dur, g) => { noise(dur, g, 1100, 0.5); noise(dur * 0.8, g * 0.6, 2200, 0.8, 'bandpass', 0.05); };
const groan = () => noise(0.9, 0.12, 420, 0.8);
export const sfx = (name) => { if (on && ctx && ctx.state === 'running') SFX[name]?.(); };
/** 코트에 있는 동안 낮게 깔리는 관중 소리. level 0이면 끈다. */
export function ambience(level) {
  if (!ctx) return;
  if (!crowd && level > 0) {
    const s = source(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'bandpass'; f.frequency.value = 620; f.Q.value = 0.5; g.gain.value = 0.0001; s.connect(f).connect(g).connect(ctx.destination); s.start(); crowd = { s, f, g };
  }
  if (!crowd) return;
  crowd.g.gain.setTargetAtTime(Math.max(0.0001, level), ctx.currentTime, 0.4);
  if (!level) { const c = crowd; crowd = null; c.s.stop(ctx.currentTime + 1.5); c.s.onended = () => { c.s.disconnect(); c.f.disconnect(); c.g.disconnect(); }; }
}
