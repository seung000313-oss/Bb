#!/usr/bin/env node
'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {createStore,StoreError}=require('./player-db-store.cjs');
const {createLoginGuard}=require('./login-guard.cjs');
const guard=createLoginGuard();   // 편집 키 5번 틀리면 15분 잠금
const ROOT=path.resolve(process.env.BB_ROOT||path.join(__dirname,'..'));
const store=createStore(ROOT),state=path.join(ROOT,'.player-db');
const keyFile=path.join(state,'editor-key');
if(!fs.existsSync(keyFile))fs.writeFileSync(keyFile,crypto.randomBytes(32).toString('base64url'),{mode:0o600,flag:'wx'});
const key=process.env.BB_EDITOR_TOKEN||fs.readFileSync(keyFile,'utf8').trim();
const sign=s=>crypto.createHmac('sha256',key).update(s).digest('base64url');
const same=(a,b)=>typeof a==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b));
const authorized=req=>same((req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('bb_editor='))?.slice(10),sign('session'));
function json(res,status,value){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value))}
async function body(req){let size=0,parts=[];for await(const part of req){size+=part.length;if(size>65536)throw new StoreError(413,'데이터가 너무 큽니다.');parts.push(part)}let v;try{v=JSON.parse(Buffer.concat(parts).toString())}catch{throw new StoreError(400,'올바른 JSON이 필요합니다.')}
  if(!v||typeof v!=='object'||Array.isArray(v))throw new StoreError(400,'JSON 객체가 필요합니다.');return v}   // 서버에서 입력 형식 검사
function checkOrigin(req){
  const origin=req.headers.origin;
  const codespace=process.env.CODESPACE_NAME;
  const domain=process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN;
  const codespaceOrigin=codespace&&domain?`https://${codespace}-${process.env.PORT||3000}.${domain}`:null;
  const expected=process.env.BB_EDITOR_ORIGIN||codespaceOrigin;
  if(!origin||!(origin===expected||new URL(origin).host===req.headers.host))throw new StoreError(403,'같은 앱 화면에서 저장해 주세요.');
}
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.csv':'text/csv; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon'};
const app=http.createServer(async(req,res)=>{
  try{
    const u=new URL(req.url,'http://localhost');
    if(u.pathname.startsWith('/api/')){
      if(req.method!=='GET'){checkOrigin(req);if(req.headers['content-type']?.split(';')[0]!=='application/json')throw new StoreError(415,'JSON 요청이 필요합니다.')}
      if(u.pathname==='/api/editor/session'){
        if(req.method==='POST') {const ip=req.socket.remoteAddress||'?',wait=guard.locked(ip);if(wait){res.setHeader('Retry-After',String(Math.ceil(wait/1000)));throw new StoreError(429,'편집 키를 5번 틀려 잠겼습니다. '+Math.ceil(wait/60000)+'분 뒤에 다시 시도하세요.')}
          const b=await body(req);if(!same(b.key,key)){const n=guard.fail(ip);throw new StoreError(401,n>=5?'편집 키를 5번 틀려 15분 동안 잠겼습니다.':'편집 키가 올바르지 않습니다. (남은 시도 '+(5-n)+'번)')}guard.success(ip);res.setHeader('Set-Cookie','bb_editor='+sign('session')+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000'+((req.socket.encrypted||req.headers['x-forwarded-proto']==='https')?'; Secure':''));return json(res,200,{authorized:true,csrf:sign('csrf')})}
        if(req.method==='GET')return json(res,200,{authorized:authorized(req),csrf:authorized(req)?sign('csrf'):null});
      }
      if(u.pathname==='/api/player-db'&&req.method==='GET'){const {catalog,version}=store.read();
        const etag='"'+version+'"';
        res.setHeader('ETag',etag);
        if(req.headers['if-none-match']===etag){res.writeHead(304);return res.end()}
        return json(res,200,{...catalog,version})}
      if(!authorized(req))throw new StoreError(401,'편집 키로 잠금을 해제하세요.');
      if(req.method!=='GET'&&!same(req.headers['x-bb-csrf'],sign('csrf')))throw new StoreError(403,'편집 세션이 만료되었습니다. 다시 열어 주세요.');
      if(u.pathname==='/api/player-db'&&req.method==='PATCH'){
        const b=await body(req),result=store.patch(b.id,b.patch,b.version);
        return json(res,200,{player:result.catalog.players.find(p=>p.dbId===b.id),version:result.version,revision:result.catalog.revision,backup:result.backup});
      }
      if(u.pathname==='/api/player-db/clear-traits'&&req.method==='POST'){
        const {version}=await body(req);
        const result=store.clearTraits(version);
        return json(res,200,{version:result.version,count:result.catalog.players.length,backup:result.backup});
      }
      if(u.pathname==='/api/backups'&&req.method==='GET')return json(res,200,{backups:store.listBackups()});
      if(u.pathname==='/api/backups/restore'&&req.method==='POST'){const b=await body(req),r=store.restore(b.backup,b.version);return json(res,200,{version:r.version,backup:r.backup})}
      throw new StoreError(404,'지원하지 않는 API입니다.');
    }
    if(!['GET','HEAD'].includes(req.method))throw new StoreError(405,'지원하지 않는 요청입니다.');
    const name=decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname);
    if(!/^\/(index\.html|manifest\.json|sw\.js|(?:assets|data|icons|motion|versions)\/[^\0]+)$/.test(name)||name.split('/').some(p=>p.startsWith('.')))throw new StoreError(404,'파일이 없습니다.');
    const file=path.resolve(ROOT,'.'+name);
    if(!file.startsWith(ROOT+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()||!fs.realpathSync(file).startsWith(ROOT+path.sep))throw new StoreError(404,'파일이 없습니다.');
    res.writeHead(200,{'Content-Type':MIME[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
    if(req.method==='HEAD')return res.end();fs.createReadStream(file).pipe(res);
  }catch(e){if(!res.headersSent)json(res,e.status||500,{error:e.status?e.message:'저장 작업에 실패했습니다. 서버 로그를 확인하세요.'});else res.end();if(!e.status)console.error(e)}
});
app.listen(process.env.PORT===undefined?3000:Number(process.env.PORT),process.env.HOST||'127.0.0.1',()=>{
 console.log('Player DB server listening on port '+app.address().port);
 console.log('Editor key: '+keyFile+' (private file; not served over HTTP)');
 console.log('Open /?editor=1 and enter this key once, or use #editor-key=<key> on your private URL.');
});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{app.close(()=>process.exit(0));app.closeAllConnections()});
