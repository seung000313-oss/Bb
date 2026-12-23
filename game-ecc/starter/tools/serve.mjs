#!/usr/bin/env node
// 로컬 확인용 정적 서버. 사용: npm start [-- dist] , PORT로 포트 변경
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg' };
export async function serve(dir, port = 0) {
  const root = path.resolve(dir);
  const server = http.createServer(async (q, s) => {
    try {
      const p = path.resolve(root, '.' + decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
      if (!p.startsWith(root + path.sep)) throw Error('밖의 경로');
      const body = await fs.readFile(p);
      s.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(body);
    } catch { s.writeHead(404).end(); }
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => { server.closeAllConnections(); server.close(); } };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  console.log((await serve(path.join(root, process.argv[2] || '.'), Number(process.env.PORT) || 3000)).url);
}
