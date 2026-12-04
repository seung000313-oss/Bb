#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const ROOT=path.resolve(__dirname,'..');
function scanText(name,text,allowlist=[]){
  const hits=[];
  const patterns=[
    ['private-key',/-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/g],
    ['service-account',/"type"\s*:\s*"service_account"/g],
    ['github-token',/\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{50,})\b/g],
    ['server-api-key',/\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{32,}\b/g],
    ['aws-access-key',/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g],
    ['google-api-key',/\bAIza[A-Za-z0-9_-]{35}\b/g]
  ];
  if(/(?:^|\/)\.env(?:\..+)?$/.test(name)&&!name.endsWith('.example'))hits.push({file:name,line:1,kind:'environment-file'});
  for(const [kind,re] of patterns)for(const m of text.matchAll(re)){
    const digest=crypto.createHash('sha256').update(m[0]).digest('hex');
    if(kind==='google-api-key'&&allowlist.some(a=>a.sha256===digest&&a.paths.includes(name)))continue;
    hits.push({file:name,line:text.slice(0,m.index).split('\n').length,kind});
  }
  return hits;
}
function main(){
  const allowlist=JSON.parse(fs.readFileSync(path.join(ROOT,'security/public-client-config.json'),'utf8')).keys;
  const files=execFileSync('git',['ls-files','--cached','--others','--exclude-standard','-z'],{cwd:ROOT,encoding:'utf8'}).split('\0').filter(Boolean);
  const hits=files.flatMap(name=>{const file=path.join(ROOT,name);if(!fs.existsSync(file)||!fs.statSync(file).isFile())return[];
    const b=fs.readFileSync(file);return b.includes(0)?[]:scanText(name,b.toString('utf8'),allowlist)});
  if(hits.length){for(const h of hits)console.error(`${h.file}:${h.line}: ${h.kind} (value redacted)`);process.exitCode=1}
  else console.log(`Secret pattern scan passed (${files.length} files; Firebase exceptions are not a verification of Cloud restrictions).`);
}
if(require.main===module)main();
module.exports={scanText};
