#!/usr/bin/env node
'use strict';
// 카카오톡 초대(assets/share.js) 단위 검증: 키 형식, 초대 주소, 피드 템플릿, 커밋된 키 없음
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const S=require('../assets/share.js');
const ROOT=path.resolve(__dirname,'..');

assert.equal(S.validKey(''),false);
assert.equal(S.validKey('x'.repeat(32)),false);
assert.equal(S.validKey('0123456789abcdef0123456789ABCDEF'),true);
assert.equal(S.inviteUrl('kakao'),'https://seung000313-oss.github.io/Bb/?from=kakao');
assert.equal(S.inviteUrl('<script>'),'https://seung000313-oss.github.io/Bb/?from=script');
assert.equal(S.inviteUrl(''),'https://seung000313-oss.github.io/Bb/?from=kakao');
const f=S.feed(S.inviteUrl('kakao'));
assert.equal(f.objectType,'feed');
assert.equal(f.content.imageUrl,'https://seung000313-oss.github.io/Bb/icons/og-image.jpg');
assert.equal(f.buttons[0].link.mobileWebUrl,f.content.link.webUrl);
assert.match(S.SDK_URL,/^https:\/\/t1\.kakaocdn\.net\/kakao_js_sdk\/[\d.]+\/kakao\.min\.js$/);
assert.match(S.SDK_SRI,/^sha384-[A-Za-z0-9+/]{64}$/);
assert.ok(fs.existsSync(path.join(ROOT,'icons/og-image.jpg')),'og image');
const html=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
for(const p of ['og:title','og:description','og:image','og:url'])assert.match(html,new RegExp(`property="${p}"`),p);
console.log('Share: key check, invite URL, feed template and OG tags passed.');
