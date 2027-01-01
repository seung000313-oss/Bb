export const shellThemes=[['first','시그니처'],['classic','기존 테마'],['desk','중계석']];
const valid=v=>shellThemes.some(([k])=>k===v);
export function applyShellTheme(sport,value=null) {
  if(!['five','eleven'].includes(sport))return 'classic';
  const key='signature-'+sport+':canonical-theme:v1';
  let theme=value;try{if(!valid(theme))theme=localStorage.getItem(key);if(!valid(theme))theme='first';if(value)localStorage.setItem(key,theme);}catch{theme=valid(theme)?theme:'first';}
  document.documentElement.dataset.shellTheme=theme;return theme;
}
