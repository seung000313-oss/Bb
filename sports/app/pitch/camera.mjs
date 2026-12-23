// 경기장 좌표(m)를 화면 좌표로 바꾼다. 카메라는 공을 따라가며 위쪽(상대 골문 0)을 바라본다.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const VIEW = 24; // 세로 화면에 보이는 폭(m)
export function createCamera() {
  const c = { w: 1, h: 1, cx: 0, cy: 0, f: 1, sin: 0, cos: 1, ex: 0, ey: 0, ez: 0, size: 1.5, tx: 0, ty: 52, view: 28, dist: 46, tall: true, shake: 0 };
  function fit(w, h) {
    const tall = h > w, a = ((tall ? 51 : 40) * Math.PI) / 180; Object.assign(c, { w, h, tall, sin: Math.sin(a), cos: Math.cos(a), size: tall ? 1.6 : 1.5, view: tall ? VIEW : clamp(w / h, 1.2, 2.2) * 23, cx: w / 2, cy: tall ? h * 0.47 : h * 0.56 }); place(c.tx, c.ty);
  }
  function place(x, y, view = c.view) { c.tx = x; c.ty = y; c.f = (c.w * c.dist) / view; c.ex = x; c.ey = y + c.cos * c.dist; c.ez = c.sin * c.dist; }
  /** [화면x, 화면y, 1m가 차지하는 px] */
  function at(x, y, z = 0) { const dy = c.ey - y, dz = c.ez - z, d = dy * c.cos + dz * c.sin, k = c.f / d; return [c.cx + (x - c.ex) * k, c.cy - (dy * c.sin - dz * c.cos) * k + c.shake, k]; }
  /** 화면에 들어오는 세로 범위. 카메라 뒤쪽은 그리지 않는다. */
  const span = () => { const g = (v) => { const den = c.sin + v * c.cos; return den <= 0.08 ? -60 : c.ey - (c.ez * (c.cos - v * c.sin)) / den; }; return [Math.max(-40, g(-c.cy / c.f)), Math.min(150, g((c.h - c.cy) / c.f) + 1)]; };
  /** 공과 앞쪽 공간이 함께 보이는 곳으로 부드럽게 옮긴다 */
  function follow(x, y, dt, view) { const half = c.view / 2, k = dt ? 1 - Math.exp(-dt * 3.4) : 1, lim = Math.max(0, 38 - half), nx = clamp(x, -lim, lim); if (view) c.view += (view - c.view) * k; place(c.tx + (nx - c.tx) * k, c.ty + (clamp(y, 7, 97) - c.ty) * k); }
  return { c, fit, at, place, follow, span };
}
