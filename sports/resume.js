(()=>{const KEY='sig_last_sport',MAP={baseball:'시그니처 나인',football:'시그니처 일레븐',basketball:'시그니처 파이브'};
const links=document.querySelectorAll('.game[data-sport]');
links.forEach(a=>a.addEventListener('click',()=>{try{localStorage.setItem(KEY,a.dataset.sport)}catch(e){}}));
let last=null;try{last=localStorage.getItem(KEY)}catch(e){}
if(!Object.prototype.hasOwnProperty.call(MAP,last))return;
const src=document.querySelector('.game[data-sport="'+last+'"]'),box=document.getElementById('resume');if(!src||!box)return;
box.querySelector('.resume-name').textContent=MAP[last];
const go=box.querySelector('.resume-go');go.href=src.href;go.setAttribute('aria-label',MAP[last]+' 이어서 하기');
go.addEventListener('click',()=>{try{localStorage.setItem(KEY,last)}catch(e){}});
box.hidden=false;document.querySelector('.dispatch').classList.add('has-resume');
src.closest('.tile').classList.add('is-last');
})();
