(() => {
  'use strict';
  const button = document.querySelector('.desk-theme');
  if (!button) return;
  const sport = /\/five(?:\/|$)/.test(location.pathname) ? 'five' : /\/eleven(?:\/|$)/.test(location.pathname) ? 'eleven' : 'sports';
  const key = 'signature-' + sport + ':broadcast-style:v2';
  const apply = (on) => {
    document.documentElement.toggleAttribute('data-broadcast-desk', on);
    button.setAttribute('aria-pressed', String(on));
  };
  let on = false;
  try { on = localStorage.getItem(key) === '1'; } catch {}
  apply(on);
  button.hidden = false;
  button.addEventListener('click', () => {
    on = !on;
    apply(on);
    try { if (on) localStorage.setItem(key, '1'); else localStorage.removeItem(key); } catch {}
  });
  window.addEventListener('storage', (event) => {
    if (event.key !== key) return;
    on = event.newValue === '1';
    apply(on);
  });
})();
