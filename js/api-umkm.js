// ============================================================
// NOVAUMKM — Tambahan API: daftar UMKM untuk register pegawai
// File: js/api-umkm.js
// Muat SETELAH js/api.js dan SEBELUM js/auth.js.
// Tidak mengubah fungsi lama; hanya menambah AuthAPI.umkmOptions().
// ============================================================
(function () {
  if (typeof AuthAPI === 'undefined') return;

  AuthAPI.umkmOptions = async function (query = '') {
    const url =
      API_BASE + '?action=umkm_options' +
      (query ? '&q=' + encodeURIComponent(query) : '');

    const res = await fetch(url, { headers: { Accept: 'application/json' } });

    let json = null;
    try { json = await res.json(); } catch (error) { /* respons bukan JSON */ }

    // Bentuk hasil sama dengan AuthAPI.login/register: { ok, data, message }
    return {
      ok: Boolean(res.ok && json && json.success),
      data: json ? json.data : null,
      message: (json && json.message) || ''
    };
  };
})();
