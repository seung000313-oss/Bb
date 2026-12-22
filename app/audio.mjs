let ctx = null, on = true;
export const setSound = (v) => { on = v; if (ctx) (v ? ctx.resume() : ctx.suspend()); };
export function unlock() { // iOS는 첫 터치 안에서만 소리를 켤 수 있다
  if (!on) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx ||= new AC();
  if (ctx.state === 'suspended') ctx.resume();
}
function play(node, gain, dur) {
  const g = ctx.createGain(), t = ctx.currentTime;
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  node.connect(g).connect(ctx.destination);
  node.onended = () => { node.disconnect(); g.disconnect(); }; // 안 떼면 오래 켠 휴대폰에서 메모리가 쌓인다
  node.start(t); node.stop(t + dur);
}
function tone(freq, to, dur, gain = 0.2, type = 'sine') {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, ctx.currentTime);
  o.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + dur);
  play(o, gain, dur);
}
let noiseBuf = null;
function noise(dur, gain) {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf; s.loop = true;
  play(s, gain, dur);
}
const SFX = {
  tap: () => tone(520, 640, 0.07, 0.08),
  kick: () => { tone(170, 48, 0.16, 0.6); noise(0.05, 0.18); },
  goal: () => { noise(1.4, 0.14); tone(523, 1046, 0.3, 0.12, 'triangle'); },
  save: () => { tone(120, 60, 0.14, 0.5); noise(0.5, 0.07); },
  post: () => { tone(1500, 1350, 0.4, 0.2, 'triangle'); },
  miss: () => noise(0.6, 0.05),
};
export const sfx = (name) => { if (on && ctx && ctx.state === 'running') SFX[name]?.(); };
