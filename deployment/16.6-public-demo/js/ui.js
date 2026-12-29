/* Lucide icon paths. See THIRD_PARTY_NOTICES.md. */
const novaIcons = {
  activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  arrowRight: '<path d="M5 12h14m-7-7 7 7-7 7"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/>',
  building: '<rect width="16" height="20" x="4" y="2" rx="2"/><path d="M9 22v-4h6v4M9 6h.01M15 6h.01M9 10h.01M15 10h.01M9 14h.01M15 14h.01"/>',
  calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  chart: '<path d="M3 3v18h18M18 17V9M13 17V5M8 17v-3"/>',
  check: '<path d="m20 6-11 11-5-5"/>',
  clipboard: '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2m1 10 2 2 4-4"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Zm-1 0v6h6m-4 5H8m8 4H8"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3m.1 4h.01"/>',
  home: '<path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Zm6 11v-6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v6"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7Zm10 10-10 5-10-5m20 5-10 5-10-5"/>',
  logout: '<path d="m16 17 5-5-5-5m5 5H9m3 7v1a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h6a1 1 0 0 1 1 1v1"/>',
  panel: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/>',
  shield: '<path d="M12 22s8-4 8-11V6l-8-4-8 4v5c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4m-3-12a4 4 0 0 1 0 8"/><circle cx="9" cy="7" r="4"/>',
  x: '<path d="m18 6-12 12M6 6l12 12"/>'
};

function novaIcon(name) {
  return '<svg class="nv-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (novaIcons[name] || '') + '</svg>';
}

let confirmationPending = false;
function confirmAction(message, title = 'Konfirmasi tindakan', label = 'Lanjutkan') {
  const dialog = document.getElementById('nova-confirm');
  if (!dialog || typeof dialog.showModal !== 'function') return Promise.resolve(window.confirm(message));
  if (dialog.open || confirmationPending) return Promise.resolve(false);
  dialog.querySelector('h2').textContent = title;
  dialog.querySelector('p').textContent = message;
  dialog.querySelector('[value="confirm"]').textContent = label;
  dialog.returnValue = '';
  confirmationPending = true;
  return new Promise(resolve => {
    dialog.addEventListener('close', () => {
      confirmationPending = false;
      resolve(dialog.returnValue === 'confirm');
    }, { once: true });
    dialog.showModal();
  });
}

document.addEventListener('DOMContentLoaded', () => {
  for (const element of document.querySelectorAll('[data-nv-icon]')) {
    element.innerHTML = novaIcon(element.dataset.nvIcon);
  }
  const factors = document.querySelectorAll('.nv-factor[data-detail]');
  const description = document.getElementById('nv-factor-detail');
  for (const factor of factors) {
    factor.addEventListener('click', () => {
      for (const option of factors) option.setAttribute('aria-pressed', String(option === factor));
      description.textContent = factor.dataset.detail;
    });
  }
});

if (typeof Chart !== 'undefined') {
  Chart.defaults.color = '#475569';
  Chart.defaults.font.family = 'Inter, system-ui, sans-serif';
  Chart.defaults.borderColor = '#e2e8f0';
  Chart.defaults.plugins.tooltip.backgroundColor = '#0f172a';
  Chart.defaults.plugins.tooltip.padding = 10;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    Chart.defaults.animation = false;
  }
}
