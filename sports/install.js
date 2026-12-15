(()=>{const group=document.querySelector('.reinstall-box');if(!group)return;const a=group.querySelector('.install-launch'), copy=group.querySelector('.install-copy'), fallback=group.querySelector('.install-copy-value'), msg=group.querySelector('.install-feedback');
const url=a.href;
if (/AppleWebKit/i.test(navigator.userAgent)&&(/iPad|iPhone|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1))){
 a.href='x-safari-'+url;a.removeAttribute('target');
}
copy.addEventListener('click',async()=>{
 try{await navigator.clipboard.writeText(url);fallback.hidden=true;msg.textContent='복사했어요. Safari 주소창에 붙여넣으세요.'}
 catch{fallback.hidden=false;fallback.focus();fallback.select();msg.textContent='주소를 길게 눌러 복사해 주세요.'}
});
})();
