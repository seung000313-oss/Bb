(() => {
  'use strict';
  const button = document.querySelector('.portal-refresh');
  if (!button) return;
  button.addEventListener('click', () => window.location.reload());
  button.hidden = false;
})();
