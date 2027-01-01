(() => {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./sw.js', {scope:'./', updateViaCache:'none'}).then(reg=>reg.update()).catch(()=>{});
})();
