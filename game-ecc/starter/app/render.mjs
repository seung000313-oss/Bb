// 그리기만 한다. 공과 골키퍼 위치는 core/physics.mjs에서 받는다.
import { ballAt, keeperAt } from '../core/physics.mjs';

export function createRenderer(canvas, B) {
  const g = canvas.getContext('2d');
  let W = 0, H = 0, S = 1, D = 1, hy = 0;
  const Z = B.field.distance, gw = B.goal.halfWidth, gh = B.goal.height, EYE = 1.7;
  const crowd = Array.from({ length: 420 }, (_, i) => [(i * 0.61803) % 1, (i * 0.41421) % 1, (i * 47) % 360]);

  function resize() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    S = Math.min((W * 0.86) / (gw * 2), (H * 0.34) / gh); // 골대가 화면에 꽉 차는 배율(px/m)
    hy = H * 0.4;
    D = Z / (Math.max(1.4, (H * 0.8 - hy) / (EYE * S)) - 1); // 공이 화면 아래 80%에 오는 카메라 거리
  }
  const at = (x, y, z) => {
    const s = (S * (Z + D)) / (z + D);
    return { x: W / 2 + x * s, y: hy - (y - EYE) * s, s };
  };
  // 화면 터치 위치를 골대 면의 좌표(m)로 바꾼다.
  const toGoal = (px, py) => ({ x: (px - W / 2) / S, y: EYE - (py - hy) / S });
  const line = (a, b) => { g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); };

  function field(color) {
    const sky = g.createLinearGradient(0, 0, 0, hy);
    sky.addColorStop(0, '#0a1420'); sky.addColorStop(1, '#1f3a56');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    const back = at(0, 0, Z + 7).y, top = back - H * 0.3;
    g.fillStyle = '#132233'; g.fillRect(0, top, W, back - top);
    for (const [cx, cy, hue] of crowd) {
      g.fillStyle = `hsl(${hue} 45% ${38 + (hue % 25)}%)`;
      g.beginPath(); g.arc(cx * W, top + 8 + cy * (back - top - 34), 3, 0, 7); g.fill();
    }
    g.fillStyle = color; g.fillRect(0, back - 20, W, 20);
    g.fillStyle = '#0003'; for (let x = 0; x < W; x += 90) g.fillRect(x, back - 20, 45, 20);
    const grass = g.createLinearGradient(0, back, 0, H);
    grass.addColorStop(0, '#2c7a4b'); grass.addColorStop(1, '#1d5a37');
    g.fillStyle = grass; g.fillRect(0, back, W, H - back);
    g.fillStyle = '#ffffff0d';
    for (let z = Z + 6; z > 0; z -= 4) { const a = at(0, 0, z).y, b = at(0, 0, Math.max(0, z - 2)).y; g.fillRect(0, a, W, b - a); }
    g.strokeStyle = '#ffffffb0'; g.lineWidth = 2;
    line(at(-30, 0, Z), at(30, 0, Z));
    for (const sx of [-1, 1]) line(at(sx * 9, 0, Z), at(sx * 9, 0, Z - 5.5));
    line(at(-9, 0, Z - 5.5), at(9, 0, Z - 5.5));
  }
  function goalFrame(shake) {
    g.strokeStyle = '#ffffff40'; g.lineWidth = 1;
    const sway = Math.sin(shake * 30) * shake * 0.35;
    for (let i = 0; i <= 14; i++) {
      const x = -gw + (gw * 2 * i) / 14;
      line(at(x, gh, Z), at(x * 0.96 + sway, gh * 0.9, Z + 1.6)); line(at(x * 0.96 + sway, gh * 0.9, Z + 1.6), at(x * 0.96, 0, Z + 1.9));
    }
    for (let j = 0; j <= 6; j++) line(at(-gw * 0.96, (gh * 0.9 * j) / 6, Z + 1.7), at(gw * 0.96, (gh * 0.9 * j) / 6, Z + 1.7));
    g.strokeStyle = '#fff'; g.lineWidth = Math.max(4, S * 0.12); g.lineJoin = 'round';
    const a = at(-gw, 0, Z), b = at(-gw, gh, Z), c = at(gw, gh, Z), d = at(gw, 0, Z);
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(c.x, c.y); g.lineTo(d.x, d.y); g.stroke();
  }
  function person(hand, color, active, time) {
    // 손 위치(hand)가 판정 기준이다. 몸은 손에서 거꾸로 그린다.
    const reach = Math.min(1, Math.abs(hand.x) / 1.6), dir = Math.sign(hand.x) || 1;
    const bob = active ? 0 : Math.sin(time * 5) * 0.03;
    const hip = { x: hand.x - dir * reach * 0.95, y: 0.85 + bob - reach * 0.15 + Math.max(0, hand.y - 1.2) * 0.5 * reach };
    const neck = { x: hip.x + (hand.x - hip.x) * 0.55 * reach, y: hip.y + 0.58 * (1 - reach * 0.55) };
    const p = (o) => at(o.x, Math.max(0.05, o.y), Z - 0.1);
    const limb = (a, b, w, c) => { g.strokeStyle = c; g.lineWidth = w * S; g.lineCap = 'round'; line(p(a), p(b)); };
    const sh = at(hip.x, 0, Z - 0.1);
    g.fillStyle = '#0005'; g.beginPath(); g.ellipse(sh.x, sh.y, S * 0.6, S * 0.1, 0, 0, 7); g.fill();
    for (const k of [-1, 1]) limb(hip, { x: hip.x - dir * reach * 0.75 + k * 0.24, y: 0.05 + reach * (k > 0 ? 0.5 : 0.1) }, 0.19, '#20303f');
    limb(hip, neck, 0.42, color);
    for (const k of [-1, 1]) {
      const h = active ? { x: hand.x, y: hand.y + k * 0.13 } : { x: k * 0.62, y: 1.0 + bob };
      limb(neck, h, 0.14, color);
      const q = p(h); g.fillStyle = '#fff'; g.beginPath(); g.arc(q.x, q.y, S * 0.13, 0, 7); g.fill();
    }
    const head = p({ x: neck.x + (hand.x - hip.x) * 0.12, y: neck.y + 0.42 - reach * 0.1 });
    g.fillStyle = '#f0c8a0'; g.beginPath(); g.arc(head.x, head.y, S * 0.17, 0, 7); g.fill();
    g.fillStyle = '#2b211b'; g.beginPath(); g.arc(head.x, head.y - S * 0.03, S * 0.175, Math.PI, 0); g.fill();
  }
  function ball(b, spin) {
    const q = at(b.x, b.y, b.z), r = Math.max(3, B.ball.radius * q.s), sh = at(b.x, 0, b.z);
    g.fillStyle = '#0005'; g.beginPath(); g.ellipse(sh.x, sh.y, r, r * 0.3, 0, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(q.x, q.y, r, 0, 7); g.fill();
    g.fillStyle = '#2a3440';
    for (let i = 0; i < 5; i++) { const a = spin * 14 + i * 1.257; g.beginPath(); g.arc(q.x + Math.cos(a) * r * 0.62, q.y + Math.sin(a) * r * 0.62, r * 0.2, 0, 7); g.fill(); }
  }

  /** v: {time, color, aim, kick, dive, t, tEnd, outcome, mine, calm} */
  function draw(v) {
    const after = v.kick ? Math.max(0, v.t - v.tEnd) : 0;
    const hit = v.outcome && v.outcome !== 'miss' ? Math.max(0, 0.3 - after) : 0;
    g.save();
    if (!v.calm && hit) g.translate(Math.sin(v.time * 90) * hit * 22, Math.cos(v.time * 70) * hit * 14);
    field(v.color);
    goalFrame(v.outcome === 'goal' && !v.calm ? Math.max(0, 0.8 - after) : 0);
    const t = v.kick ? Math.min(v.t, v.tEnd) : 0;
    const drawBall = () => {
      let b = v.kick ? ballAt(v.kick, t, B) : { x: 0, y: B.ball.radius, z: 0 };
      // 결과가 정해진 뒤의 움직임은 연출이다. 판정에는 영향이 없다.
      if (after && (v.outcome === 'goal' || v.outcome === 'miss')) b = { x: b.x * (1 + after * 0.08), y: Math.max(B.ball.radius, b.y - after * after * 9), z: b.z + Math.min(v.outcome === 'goal' ? 1.4 : 5, after * 9) };
      else if (after) b = { x: b.x + Math.sign(b.x || 1) * after * 4, y: Math.max(B.ball.radius, b.y + after - after * after * 6), z: b.z - after * 6 };
      ball(b, v.kick ? v.t : 0);
    };
    const behind = after > 0 && (v.outcome === 'goal' || v.outcome === 'miss');
    if (behind) drawBall();
    person(v.kick ? keeperAt(v.dive, t, B) : { x: 0, y: B.keeper.homeY }, v.mine ? '#ffd166' : v.color, !!(v.kick && v.dive && t > v.dive.t), v.time);
    if (!behind) drawBall();
    if (v.aim) {
      const a = at(v.aim.x, v.aim.y, Z), r = 14 + Math.sin(v.time * 6) * 2;
      g.strokeStyle = '#ffd166'; g.lineWidth = 3; g.beginPath(); g.arc(a.x, a.y, r, 0, 7); g.stroke();
      line({ x: a.x - r - 6, y: a.y }, { x: a.x - 5, y: a.y }); line({ x: a.x + 5, y: a.y }, { x: a.x + r + 6, y: a.y });
    }
    g.restore();
  }
  resize();
  addEventListener('resize', resize);
  return { draw, toGoal, toScreen: (x, y) => at(x, y, Z) };
}
