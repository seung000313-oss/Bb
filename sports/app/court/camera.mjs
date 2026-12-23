// 코트 좌표(m)를 화면 좌표로 바꾼다. 카메라는 하프라인 쪽 위에서 림을 내려다본다.
const LOOK = { x: 0, y: 6.4, z: 0.6 };
// 화면에 늘 들어와야 하는 곳: 양쪽 코너, 백보드 위, 가장 먼 공격 시작점
const KEEP = [[-7.5, 1.4, 0], [7.5, 1.4, 0], [-7.7, 7, 0], [7.7, 7, 0], [0, 1.2, 4.1], [0, 12.6, 0], [-4, 12, 2.2], [4, 12, 2.2]];
export function createCamera() {
  const c = { w: 1, h: 1, cx: 0, cy: 0, f: 1, sin: 0, cos: 1, ex: 0, ey: 0, ez: 0, zoom: 1, zx: 0, zy: 0, shake: 0, size: 1.2 };
  const raw = (x, y, z) => { const dy = c.ey - y, dz = c.ez - z, d = dy * c.cos + dz * c.sin; return [(x - c.ex) / d, -(dy * c.sin - dz * c.cos) / d, d]; };
  function fit(w, h, top, bottom) {
    const tall = h / w, deg = Math.min(52, Math.max(27, 20 + tall * 15)), DIST = 21, a = (deg * Math.PI) / 180;
    Object.assign(c, { w, h, size: tall > 1.2 ? 1.42 : 1.22, sin: Math.sin(a), cos: Math.cos(a), ex: LOOK.x, ey: LOOK.y + Math.cos(a) * DIST, ez: LOOK.z + Math.sin(a) * DIST });
    const ps = KEEP.map((p) => raw(...p)), xs = ps.map((p) => Math.abs(p[0])), ys = ps.map((p) => p[1]), lo = Math.min(...ys), hi = Math.max(...ys);
    const room = h - top - bottom;
    c.f = Math.min((w / 2 - 4) / Math.max(...xs), room / (hi - lo));
    c.cx = w / 2; c.cy = top + (room - (hi - lo) * c.f) * 0.5 - lo * c.f;
  }
  /** [화면x, 화면y, 1m가 차지하는 px] */
  function at(x, y, z = 0) {
    const [u, v, d] = raw(x, y, z), k = c.zoom;
    return [(c.cx + u * c.f - c.zx) * k + c.zx, (c.cy + v * c.f - c.zy) * k + c.zy + c.shake, (c.f / d) * k];
  }
  /** 화면 점이 가리키는 바닥 좌표 */
  function ground(sx, sy) {
    const u = ((sx - c.zx) / c.zoom + c.zx - c.cx) / c.f, v = ((sy - c.shake - c.zy) / c.zoom + c.zy - c.cy) / c.f;
    const den = c.sin + v * c.cos; if (den <= 0.05) return null; // 관중석 위쪽
    const dy = (c.ez * (c.cos - v * c.sin)) / den, d = dy * c.cos + c.ez * c.sin;
    return { x: c.ex + u * d, y: c.ey - dy };
  }
  return { c, fit, at, ground };
}
