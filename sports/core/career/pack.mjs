// 종목별 육성 수치를 공용 값 위에 겹친다. 배열은 통째로 바꾼다.
export function overlay(base, top) {
  if (!top || typeof top !== 'object' || Array.isArray(top) || Array.isArray(base) || typeof base !== 'object') return top === undefined ? base : top;
  const out = { ...base }; for (const k in top) out[k] = k in base ? overlay(base[k], top[k]) : top[k]; return out;
}
