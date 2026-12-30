(() => {
  if (!('serviceWorker' in navigator)) return;
  const had = navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js', {scope:'./', updateViaCache:'none'}).then(reg=>reg.update()).catch(()=>{});
})();
