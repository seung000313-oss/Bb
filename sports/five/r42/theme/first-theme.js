/* Three existing/new appearances. Do not touch player data, controls or saves. */
(() => {
  'use strict';
  const root=document.documentElement, choice=document.querySelector('#fiveTheme'), legacy=document.querySelector('.desk-theme');
  if(!choice||!legacy)return;
  const key='signature-five:first-theme:v1', deskKey='signature-sports:broadcast-style:v1';
  let base='first';
  try{if(localStorage.getItem(key)==='classic')base='classic'}catch{}
  const sync=()=>{root.dataset.fiveTheme=base;choice.value=root.hasAttribute('data-broadcast-desk')?'desk':base;};
  sync(); choice.closest('label').hidden=false;root.dataset.fiveThemePicker='1';
  choice.addEventListener('change',()=>{
    if(choice.value!=='desk'){
      base=choice.value==='classic'?'classic':'first';
      try{localStorage.setItem(key,base)}catch{}
      if(root.hasAttribute('data-broadcast-desk'))legacy.click();
    }else if(!root.hasAttribute('data-broadcast-desk'))legacy.click();
    sync();
  });
  window.addEventListener('storage',e=>{
    if(e.key===key){base=e.newValue==='classic'?'classic':'first';sync();}
    else if(e.key===deskKey)sync();
  });
})();
