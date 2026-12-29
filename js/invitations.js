/* NovaUMKM Personal Invitations: one email, one code, one use. */
(() => {
  'use strict';
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function readUser() {
    try {
      if (typeof AuthAPI !== 'undefined' && typeof AuthAPI.getUser === 'function') {
        const u = AuthAPI.getUser(); if (u) return u;
      }
    } catch (_) {}
    try { return JSON.parse(localStorage.getItem('novaumkm_user') || 'null'); } catch (_) { return null; }
  }
  function call(action, method='GET', body=null) {
    if (typeof apiCall === 'function') return apiCall(action, method, body);
    if (typeof window.apiCall === 'function') return window.apiCall(action, method, body);
    throw new Error('Fungsi API tidak tersedia. Muat ulang halaman.');
  }
  function statusLabel(status) {
    return ({pending:'Menunggu',used:'Sudah digunakan',expired:'Kedaluwarsa',revoked:'Dicabut'})[status] || status;
  }
  function notificationLabel(status) {
    if (status === 'sent') return 'Email undangan sudah dikirim.';
    if (status === 'accepted' || status === 'duplicate') return 'Permintaan kirim diterima. Status email belum terkonfirmasi.';
    if (status === 'delivery_uncertain') return 'Status pengiriman email belum dapat dipastikan. Jangan membuat undangan baru untuk mengulang pengiriman.';
    if (status === 'rate_limited') return 'Batas pengiriman email tercapai. Kode undangan tetap dapat digunakan.';
    if (status === 'disabled') return 'Pengiriman email otomatis nonaktif.';
    return 'Email undangan belum dapat dikirim secara otomatis.';
  }
  function panelHTML() {
    return `
      <section id="novaumkm-invitation-panel" style="margin-top:22px;padding:24px;border:1px solid #e9e5f3;border-radius:20px;background:#fff;box-shadow:0 6px 25px #35305204;color:#282c49">
        <div style="display:flex;gap:12px;align-items:center;margin-bottom:8px">
          <div style="width:42px;height:42px;display:grid;place-items:center;border-radius:13px;background:#f1edfc;color:#806bc5;font-size:20px">✉</div>
          <div><h2 style="margin:0 0 4px;font-size:17px">Manajemen Undangan Pegawai</h2><p style="margin:0;color:#9292a8;font-size:12px">Buat undangan personal untuk satu pegawai.</p></div>
        </div>
        <p style="font-size:12px;line-height:1.7;color:#77788f;margin:14px 0">Setiap kode terikat pada satu alamat email dan hanya dapat digunakan satu kali. Pastikan email penerima benar.</p>
        <div style="display:grid;grid-template-columns:minmax(220px,2fr) minmax(130px,1fr);gap:12px">
          <label style="font-size:12px;color:#686981">Email pegawai
            <input id="novaumkmInviteEmail" type="email" maxlength="190" placeholder="pegawai@email.com" autocomplete="email" style="display:block;box-sizing:border-box;width:100%;margin-top:7px;padding:12px;border:1px solid #e5e2ef;border-radius:10px;background:#fff;color:#34334d">
          </label>
          <label style="font-size:12px;color:#686981">Masa berlaku
            <span style="display:block;margin-top:7px;padding:12px;color:#34334d">7 hari</span>
          </label>
        </div>
        <button id="novaumkmCreateInvite" type="button" style="margin-top:14px;padding:12px 18px;border:0;border-radius:10px;background:#6d59c8;color:#fff;font-weight:700;cursor:pointer">Buat Undangan</button>
        <div id="novaumkmInviteResult" aria-live="polite" style="margin-top:14px"></div>
        <div style="margin-top:24px;border-top:1px solid #eeeaf6;padding-top:18px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><h3 style="margin:0;font-size:15px">Riwayat Undangan</h3><button id="novaumkmRefreshInvites" type="button" style="padding:8px 12px;border:1px solid #e5e2ef;border-radius:9px;background:#fff;color:#5e50a0;cursor:pointer">Muat ulang</button></div>
          <div id="novaumkmInviteHistory" style="margin-top:12px;color:#85859a;font-size:12px">Memuat riwayat undangan...</div>
        </div>
      </section>`;
  }
  async function loadHistory(panel) {
    const host = panel.querySelector('#novaumkmInviteHistory');
    host.textContent = 'Memuat riwayat undangan...';
    try {
      const r = await call('my_invitations');
      if (!r?.ok) throw new Error(r?.message || 'Riwayat undangan gagal dimuat.');
      const rows = r.data || [];
      if (!rows.length) { host.textContent = 'Belum ada undangan yang dibuat.'; return; }
      host.innerHTML = `<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:12px;min-width:520px"><thead><tr style="text-align:left;color:#85859a"><th style="padding:10px 8px">Email pegawai</th><th style="padding:10px 8px">Status</th><th style="padding:10px 8px">Berlaku sampai</th><th style="padding:10px 8px">Aksi</th></tr></thead><tbody>${rows.map(row => {
        const canRevoke = row.invitation_status === 'pending';
        const expiry = row.expires_at ? new Date(String(row.expires_at).replace(' ','T')).toLocaleString('id-ID') : '-';
        return `<tr style="border-top:1px solid #f0edf6"><td style="padding:11px 8px;color:#393650">${esc(row.invited_email)}</td><td style="padding:11px 8px">${esc(statusLabel(row.invitation_status))}</td><td style="padding:11px 8px">${esc(expiry)}</td><td style="padding:11px 8px;white-space:nowrap"><button type="button" data-reveal="${Number(row.id)}" style="padding:6px 9px;border:1px solid #d8d1ef;border-radius:8px;background:#f8f6ff;color:#5e50a0;cursor:pointer;margin-right:5px">Lihat Kode</button>${canRevoke ? `<button type="button" data-revoke="${Number(row.id)}" style="padding:6px 9px;border:1px solid #f0cbd2;border-radius:8px;background:#fff7f8;color:#b34d62;cursor:pointer">Cabut</button>` : ''}</td></tr>`;
      }).join('')}</tbody></table></div>`;

      host.querySelectorAll('[data-reveal]').forEach(btn => btn.addEventListener('click', async () => {
        btn.disabled = true; const oldText = btn.textContent; btn.textContent = 'Mengambil...';
        try {
          const result = await call('reveal_invitation_code','POST',{invitation_id:Number(btn.dataset.reveal)});
          if (!result?.ok || !result?.data?.invitation_code) throw new Error(result?.message || 'Kode tidak bisa ditampilkan.');
          const code = String(result.data.invitation_code);
          const row = btn.closest('tr');
          let codeBox = row.nextElementSibling;
          if (!codeBox || !codeBox.dataset.invitationCodeRow) {
            codeBox = document.createElement('tr'); codeBox.dataset.invitationCodeRow = '1';
            codeBox.innerHTML = `<td colspan="4" style="padding:12px 8px;background:#f8f6ff;border-top:1px solid #e5def7"><strong style="font-size:17px;letter-spacing:2px;color:#4f428e">${esc(code)}</strong><button type="button" data-copy-revealed style="margin-left:10px;padding:6px 9px;border:1px solid #d8d1ef;border-radius:8px;background:#fff;color:#5e50a0;cursor:pointer">Salin Kode</button></td>`;
            row.after(codeBox);
          } else {
            codeBox.querySelector('strong').textContent = code;
          }
          codeBox.querySelector('[data-copy-revealed]').onclick = async () => {
            try { await navigator.clipboard.writeText(code); codeBox.querySelector('[data-copy-revealed]').textContent='Tersalin'; }
            catch (_) { prompt('Salin kode undangan:', code); }
          };
          btn.textContent = 'Kode Ditampilkan';
        } catch (e) { alert(e.message || 'Gagal mengambil kode.'); btn.textContent = oldText; }
        finally { btn.disabled = false; }
      }));
      host.querySelectorAll('[data-revoke]').forEach(btn => btn.addEventListener('click', async () => {
        if (!await confirmAction('Kode untuk email ini tidak akan bisa digunakan.', 'Cabut undangan?', 'Cabut undangan')) return;
        btn.disabled = true;
        try {
          const result = await call('revoke_invitation','POST',{invitation_id:Number(btn.dataset.revoke)});
          if (!result?.ok) throw new Error(result?.message || 'Undangan gagal dicabut.');
          await loadHistory(panel);
        } catch (e) { alert(e.message || 'Gagal mencabut undangan.'); btn.disabled = false; }
      }));
    } catch (e) { host.textContent = e.message || 'Riwayat undangan gagal dimuat.'; }
  }
  function mount() {
    const user = readUser();
    const role = String(user?.role || '').toLowerCase();
    const host = document.getElementById('umkm-summary-content');
    if (!host || host.getAttribute('aria-busy') === 'true' || role !== 'owner' || host.querySelector('#novaumkm-invitation-panel')) return;
    host.insertAdjacentHTML('beforeend', panelHTML());
    const panel = host.querySelector('#novaumkm-invitation-panel');
    panel.querySelector('#novaumkmCreateInvite').addEventListener('click', async () => {
      const emailInput = panel.querySelector('#novaumkmInviteEmail');
      const email = emailInput.value.trim().toLowerCase();
      const resultHost = panel.querySelector('#novaumkmInviteResult');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { resultHost.innerHTML = '<p style="color:#b34d62">Masukkan email pegawai yang valid.</p>'; emailInput.focus(); return; }
      const button = panel.querySelector('#novaumkmCreateInvite'); button.disabled = true; button.textContent = 'Membuat undangan'; button.classList.add('nv-dots'); button.setAttribute('aria-busy', 'true'); resultHost.innerHTML = '';
      try {
        const r = await call('create_invitation','POST',{invited_email:email});
        if (!r?.ok || !r?.data?.invitation_code) throw new Error(r?.message || 'Undangan gagal dibuat.');
        const code = String(r.data.invitation_code);
        resultHost.innerHTML = `<div style="padding:16px;border:1px solid #dcd5f4;border-radius:12px;background:#f8f6ff"><div style="font-size:11px;color:#8276a5;margin-bottom:8px">KODE UNTUK ${esc(email).toUpperCase()}</div><div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><strong style="font-size:24px;letter-spacing:2px;color:#4f428e">${esc(code)}</strong><button id="novaumkmCopyInvite" type="button" style="padding:9px 12px;border:1px solid #d8d1ef;border-radius:9px;background:#fff;color:#5e50a0;font-weight:700;cursor:pointer">Salin Kode</button></div><p style="margin:10px 0 0;color:#77748d;font-size:11px">Berlaku ${Number(r.data.expires_in_days)} hari. Hanya dapat digunakan satu kali oleh email penerima.</p><p style="margin:6px 0 0;color:#a15d65;font-size:11px">Kode dapat dibuka kembali melalui Riwayat Undangan. Kode yang sudah digunakan, dicabut, atau kedaluwarsa tetap tidak dapat dipakai untuk registrasi.</p></div>`;
        const notification = document.createElement('p');
        notification.textContent = 'Undangan berhasil dibuat. ' + notificationLabel(r.data.notification_status);
        resultHost.prepend(notification);
        panel.querySelector('#novaumkmCopyInvite').addEventListener('click', async () => { try { await navigator.clipboard.writeText(code); panel.querySelector('#novaumkmCopyInvite').textContent='Tersalin'; } catch (_) { prompt('Salin kode undangan:',code); } });
        emailInput.value = '';
        await loadHistory(panel);
      } catch (e) { resultHost.innerHTML = `<p style="margin:0;color:#b34d62;font-size:12px">${esc(e.message || e)}</p>`; }
      finally { button.disabled = false; button.textContent = 'Buat Undangan'; button.classList.remove('nv-dots'); button.setAttribute('aria-busy', 'false'); }
    });
    panel.querySelector('#novaumkmRefreshInvites').addEventListener('click', () => loadHistory(panel));
    loadHistory(panel);
  }
  function install() {
    if (typeof window.renderUmkmSummary === 'function' && !window.renderUmkmSummary.__novaumkmInvitationWrapped) {
      const original = window.renderUmkmSummary;
      const wrapped = async function (...args) { const out = await original.apply(this,args); mount(); return out; };
      wrapped.__novaumkmInvitationWrapped = true;
      window.renderUmkmSummary = wrapped;
    }
    mount();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install); else install();
})();
