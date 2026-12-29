(() => {
  'use strict';

  const card = document.getElementById('owner-checklist');
  const dashboard = document.getElementById('dashboard-app');
  const home = document.getElementById('page-home');
  if (!card || !dashboard || !home) return;

  const status = card.querySelector('[data-checklist-status]');
  const meter = card.querySelector('[data-checklist-progress]');
  const progress = meter.querySelector('progress');
  const steps = document.getElementById('owner-checklist-steps');
  const retry = card.querySelector('[data-checklist-retry]');
  const toggle = card.querySelector('[data-checklist-toggle]');
  const id = value => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : null;
  let pending;
  let collapsedKey;
  let completedKey;
  let lastOwner;

  function currentOwner() {
    const user = AppState.currentUser;
    return dashboard.classList.contains('active') && user?.role === 'owner' ? id(user.user_id ?? user.id) : null;
  }

  function showStatus(message, canRetry = false) {
    status.textContent = message;
    meter.hidden = true;
    steps.hidden = true;
    steps.replaceChildren();
    toggle.hidden = true;
    retry.hidden = !canRetry;
  }

  function readSteps(summary, invitations, evaluation, ownerId) {
    const { umkm, members, current_period: current, latest_result: result } = summary;
    if (!Array.isArray(members) || !Array.isArray(invitations) ||
        !Object.hasOwn(summary, 'umkm') || !Object.hasOwn(summary, 'current_period') ||
        !Object.hasOwn(summary, 'latest_result') || !Object.hasOwn(evaluation, 'period') ||
        !Object.hasOwn(evaluation, 'submission')) throw new Error('Data checklist belum lengkap.');
    const periodId = id(current?.id);
    if ((current !== null && (!periodId || !['open', 'published', 'closed'].includes(current.status))) ||
        (current === null) !== (evaluation.period === null) ||
        periodId !== id(evaluation.period?.id) || current?.status !== evaluation.period?.status) {
      throw new Error('Periode berubah saat data dimuat.');
    }
    const active = periodId && ['open', 'published'].includes(current.status);
    const employees = members.filter(member => member.role === 'employee' && Number(member.is_active) === 1);
    const contact = value => String(value ?? '').trim().toLowerCase();
    const employeesByEmail = new Set(employees.map(member => contact(member.email)).filter(Boolean));
    const relevant = invitations.some(invite => invite.invitation_status === 'pending' ||
      (invite.invitation_status === 'used' && employeesByEmail.has(contact(invite.invited_email))));
    const owner = members.find(member => id(member.id) === ownerId && member.role === 'owner');
    const submission = evaluation.submission;
    const submitted = Boolean(active && submission && id(submission.period_id) === periodId &&
      id(submission.id) && id(owner?.submission_id) === id(submission.id) &&
      submission.status === 'validated' && owner.submission_status === 'validated' && Number(owner.validation_pass) === 1);
    const published = Boolean(active && id(result?.period_id) === periodId && result.status === 'published');
    const profile = Boolean(id(umkm?.id) && String(umkm.name ?? '').trim());
    const periodStatus = current?.status === 'closed' ? 'Periode ditutup' : 'Belum ada periode aktif';

    return { periodId, items: [
      ['Profil usaha tercatat', 'building', profile, profile ? 'Tercatat' : 'Profil belum tersedia', 'Lihat Profil', 'profile'],
      ['Undangan Pegawai', 'file', relevant, relevant ? 'Undangan relevan' : 'Belum ada undangan relevan', 'Kelola Undangan', 'umkmsummary'],
      ['Pegawai aktif bergabung', 'users', employees.length > 0, employees.length ? 'Pegawai Aktif' : 'Menunggu Pegawai', 'Lihat Tim', 'umkmsummary'],
      ['Evaluasi Owner tervalidasi', 'clipboard', submitted, submitted ? 'Tervalidasi' : !active ? periodStatus :
        submission?.status === 'rejected' ? 'Perlu Perbaikan' : submission ? 'Menunggu Validasi' : 'Belum Mengisi',
        current?.status === 'closed' ? 'Lihat Periode' : 'Buka Form Data', current?.status === 'closed' ? 'umkmsummary' : 'formdata'],
      ['Hasil evaluasi periode ini terbit', 'chart', published, published ? 'Terbit' : !active ? periodStatus :
        !submitted ? 'Menunggu Evaluasi Owner' : !employees.length ? 'Menunggu Pegawai' : 'Menunggu Hasil Gabungan',
        published ? 'Lihat Hasil' : 'Lihat Ringkasan', published ? 'result' : 'umkmsummary']
    ] };
  }

  function setCollapsed(collapsed) {
    steps.hidden = collapsed;
    toggle.textContent = collapsed ? 'Tampilkan langkah' : 'Ringkas';
    toggle.setAttribute('aria-expanded', String(!collapsed));
  }

  function render(summary, invitations, evaluation, ownerId) {
    const { periodId, items } = readSteps(summary, invitations, evaluation, ownerId);
    const count = items.filter(item => item[2]).length;
    const percentage = count * 20;
    completedKey = count === items.length ? ownerId + ':' + periodId : null;
    status.textContent = completedKey ? 'Bagus! Semua langkah untuk periode ini sudah selesai.' :
      'Progres diperbarui dari data akun dan periode evaluasi Anda.';
    progress.value = percentage;
    meter.querySelector('span').textContent = count + ' dari ' + items.length + ' selesai · ' + percentage + '%';
    meter.hidden = false;
    toggle.hidden = !completedKey;
    setCollapsed(Boolean(completedKey && collapsedKey === completedKey));
    // Labels and destinations are selected from local constants in readSteps.
    steps.innerHTML = items.map(([title, icon, done, state, action, page]) => `
      <li class="nv-onboarding-step${done ? ' is-done' : ''}">
        <span class="nv-onboarding-icon">${novaIcon(done ? 'check' : icon)}</span>
        <span class="nv-onboarding-label"><strong>${title}</strong><span>${state}</span></span>
        <button type="button" class="nv-btn nv-btn-plain" data-checklist-page="${page}">${action}</button>
      </li>`).join('');
  }

  async function refresh() {
    const ownerId = currentOwner();
    if (lastOwner !== ownerId) {
      lastOwner = ownerId;
      collapsedKey = null;
    }
    card.hidden = !ownerId;
    if (!ownerId) {
      pending = null;
      completedKey = null;
      card.removeAttribute('aria-busy');
      showStatus('');
      return;
    }
    if (!home.classList.contains('active') || pending?.ownerId === ownerId) return;
    const request = { ownerId };
    pending = request;
    card.setAttribute('aria-busy', 'true');
    showStatus('Memuat progres onboarding…');
    const isCurrent = () => pending === request && currentOwner() === ownerId;
    try {
      const responses = await Promise.all([DashboardAPI.getMyUmkm(), DashboardAPI.getInvitations(), FormAPI.getStatus()]);
      if (!isCurrent()) return;
      if (responses.some(response => !response?.ok || response.data == null)) throw new Error('API checklist gagal.');
      render(...responses.map(response => response.data), ownerId);
    } catch {
      if (isCurrent()) showStatus('Status belum tersedia. Coba muat ulang progres.', true);
    } finally {
      if (pending === request) {
        pending = null;
        card.removeAttribute('aria-busy');
      }
    }
  }

  retry.addEventListener('click', refresh);
  toggle.addEventListener('click', () => {
    if (!completedKey) return;
    collapsedKey = steps.hidden ? null : completedKey;
    setCollapsed(Boolean(collapsedKey));
  });
  steps.addEventListener('click', event => {
    const page = event.target.closest('[data-checklist-page]')?.dataset.checklistPage;
    if (!page) return;
    if (page !== 'result') {
      navigate(page);
      document.getElementById('main').focus({ preventScroll: true });
      return;
    }
    const result = home.querySelector('.home-score-panel');
    if (result) {
      result.tabIndex = -1;
      result.focus({ preventScroll: true });
      result.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    }
  });
  new MutationObserver(() => {
    if (!dashboard.classList.contains('active')) refresh();
  }).observe(dashboard, { attributes: true, attributeFilter: ['class'] });
  window.addEventListener('focus', () => {
    if (home.classList.contains('active')) refresh();
  });
  window.OwnerGettingStarted = { refresh };
})();
