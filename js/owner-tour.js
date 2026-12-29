(() => {
  'use strict';

  const startButton = document.getElementById('owner-tour-start');
  const dashboard = document.getElementById('dashboard-app');
  const main = document.getElementById('main');
  if (!startButton || !dashboard || !main) return;

  const steps = [
    { page: 'home', target: '.home-welcome', title: 'Kenali Beranda',
      text: 'Beranda merangkum identitas usaha dan perkembangan evaluasi Anda.' },
    { page: 'umkmsummary', target: '#novaumkm-invitation-panel h2', fallback: '#page-umkmsummary .page-header',
      title: 'Kelola tim UMKM',
      text: 'Ringkasan UMKM menampilkan status anggota. Gunakan bagian Manajemen Undangan Pegawai untuk mengundang anggota tim.' },
    { page: 'formdata', target: '#page-formdata .page-header', title: 'Isi Form Data',
      text: 'Isi penilaian enam faktor sesuai peran Anda. Simpan evaluasi setelah semua jawaban siap.' },
    { page: 'home', target: '.home-score-panel .chart-title', fallback: '#home-health-score',
      title: 'Lihat hasil evaluasi',
      text: 'Skor kesehatan tampil di Beranda setelah hasil evaluasi terbit. Jika hasil belum tersedia, Anda bisa kembali ke Form Data atau Ringkasan UMKM.' }
  ];
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const dismissed = new Set();
  let ownerKey;
  let stepIndex = 0;
  let target;
  let frame = 0;
  let returnFocus;

  const dialog = document.createElement('dialog');
  dialog.className = 'nv-tour';
  dialog.setAttribute('aria-labelledby', 'nv-tour-title');
  dialog.setAttribute('aria-describedby', 'nv-tour-description');
  dialog.innerHTML = `
    <div class="nv-tour-spotlight" aria-hidden="true" hidden></div>
    <section class="nv-tour-panel">
      <div class="nv-tour-caption"><span>Tur NovaUMKM</span><span data-tour-count></span></div>
      <progress aria-label="Progres tur" max="${steps.length}" value="1"></progress>
      <h2 id="nv-tour-title" tabindex="-1"></h2>
      <p id="nv-tour-description"></p>
      <div class="nv-tour-controls">
        <button type="button" class="nv-btn nv-btn-quiet" data-tour-action="skip">Lewati</button>
        <div>
          <button type="button" class="nv-btn nv-btn-plain" data-tour-action="back">Kembali</button>
          <button type="button" class="nv-btn nv-btn-primary" data-tour-action="next">Lanjut</button>
        </div>
      </div>
    </section>`;
  document.body.append(dialog);
  const spot = dialog.querySelector('.nv-tour-spotlight');
  const panel = dialog.querySelector('.nv-tour-panel');
  const title = dialog.querySelector('h2');
  const description = dialog.querySelector('p');
  const back = dialog.querySelector('[data-tour-action="back"]');
  const next = dialog.querySelector('[data-tour-action="next"]');
  const changes = new MutationObserver(schedulePosition);
  const targetSize = new ResizeObserver(schedulePosition);

  function hasSeenTour(key) {
    if (dismissed.has(key)) return true;
    try { return ['completed', 'skipped'].includes(localStorage.getItem(key)); }
    catch { return false; }
  }

  function remember(status) {
    if (!ownerKey) return;
    dismissed.add(ownerKey);
    try { localStorage.setItem(ownerKey, status); } catch { /* Keep the current page usable. */ }
    startButton.textContent = 'Ulangi tur';
  }

  function visibleTarget(selector) {
    const element = selector && main.querySelector(selector);
    if (!element?.closest('.page.active') || !element.getClientRects().length) return null;
    return element;
  }

  function schedulePosition() {
    if (dialog.open && !frame) frame = requestAnimationFrame(position);
  }

  function position() {
    frame = 0;
    if (!dialog.open) return;
    const step = steps[stepIndex];
    const selected = visibleTarget(step.target) || visibleTarget(step.fallback);
    const mobile = matchMedia('(max-width: 600px)').matches;
    if (selected !== target) {
      targetSize.disconnect();
      target = selected;
      targetSize.observe(panel);
      if (target) {
        targetSize.observe(target);
        const bounds = target.getBoundingClientRect();
        const usableHeight = innerHeight - (mobile ? Math.min(panel.offsetHeight, innerHeight * 0.52) + 16 : 0);
        if (bounds.top < 12 || bounds.bottom > usableHeight - 12) {
          window.scrollBy({ top: bounds.top + Math.min(bounds.height, usableHeight) / 2 - usableHeight / 2,
            behavior: reducedMotion.matches ? 'instant' : 'smooth' });
        }
      }
    }

    const rect = target?.getBoundingClientRect();
    const left = Math.max(6, (rect?.left ?? 0) - 6);
    const top = Math.max(6, (rect?.top ?? 0) - 6);
    const right = Math.min(innerWidth - 6, (rect?.right ?? 0) + 6);
    const bottom = Math.min(innerHeight - 6, (rect?.bottom ?? 0) + 6);
    const highlighted = Boolean(rect && right > left && bottom > top);
    dialog.classList.toggle('nv-tour-no-target', !highlighted);
    spot.hidden = !highlighted;
    if (highlighted) {
      Object.assign(spot.style, { left: left + 'px', top: top + 'px',
        width: (right - left) + 'px', height: (bottom - top) + 'px' });
    }
    if (mobile) return;

    const width = panel.offsetWidth;
    const height = panel.offsetHeight;
    const x = highlighted ? left : (innerWidth - width) / 2;
    const y = !highlighted ? (innerHeight - height) / 2 :
      bottom + height + 18 <= innerHeight ? bottom + 12 : top - height - 12;
    panel.style.left = Math.max(12, Math.min(x, innerWidth - width - 12)) + 'px';
    panel.style.top = Math.max(12, Math.min(y, innerHeight - height - 12)) + 'px';
  }

  function showStep(index) {
    stepIndex = index;
    const step = steps[index];
    if (!document.getElementById('page-' + step.page)?.classList.contains('active')) navigate(step.page);
    dialog.querySelector('[data-tour-count]').textContent = (index + 1) + ' / ' + steps.length;
    dialog.querySelector('progress').value = index + 1;
    title.textContent = step.title;
    description.textContent = step.text;
    back.disabled = index === 0;
    next.textContent = index === steps.length - 1 ? 'Selesai' : 'Lanjut';
    title.focus({ preventScroll: true });
    panel.scrollTop = 0;
    schedulePosition();
  }

  function start(opener = document.activeElement) {
    if (!ownerKey || !dashboard.classList.contains('active') || dialog.open) return;
    returnFocus = opener;
    dialog.showModal();
    changes.observe(main, { childList: true, subtree: true });
    targetSize.observe(panel);
    window.addEventListener('resize', schedulePosition);
    window.addEventListener('scroll', schedulePosition, { passive: true, capture: true });
    showStep(0);
  }

  function stop(status) {
    if (!dialog.open) return;
    if (status) remember(status);
    dialog.close();
    changes.disconnect();
    targetSize.disconnect();
    window.removeEventListener('resize', schedulePosition);
    window.removeEventListener('scroll', schedulePosition, true);
    cancelAnimationFrame(frame);
    frame = 0;
    target = null;
    if (dashboard.classList.contains('active')) {
      const focus = returnFocus?.getClientRects().length && returnFocus !== document.body ? returnFocus : main;
      focus.focus({ preventScroll: true });
    }
    returnFocus = null;
  }

  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    stop('skipped');
  });
  dialog.addEventListener('click', event => {
    switch (event.target.closest('[data-tour-action]')?.dataset.tourAction) {
      case 'skip': stop('skipped'); break;
      case 'back': if (stepIndex > 0) showStep(stepIndex - 1); break;
      case 'next':
        if (stepIndex === steps.length - 1) stop('completed');
        else showStep(stepIndex + 1);
        break;
    }
  });
  startButton.addEventListener('click', () => start(startButton));
  new MutationObserver(() => {
    if (!dashboard.classList.contains('active')) {
      stop();
      ownerKey = undefined;
      startButton.hidden = true;
    }
  }).observe(dashboard, { attributes: true, attributeFilter: ['class'] });

  window.OwnerWelcomeTour = {
    dashboardReady(user) {
      const userId = Number(user?.user_id ?? user?.id);
      const nextKey = dashboard.classList.contains('active') && user?.role === 'owner' &&
        Number.isSafeInteger(userId) && userId > 0 ? 'novaumkm.owner-tour.v1.' + userId : undefined;
      if (ownerKey !== nextKey) stop();
      ownerKey = nextKey;
      startButton.hidden = !ownerKey;
      if (!ownerKey) return;

      const seen = hasSeenTour(ownerKey);
      startButton.textContent = seen ? 'Ulangi tur' : 'Mulai tur';
      if (!seen && document.getElementById('page-home')?.classList.contains('active')) start();
    }
  };
})();
