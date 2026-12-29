/**
 * NovaUMKM - Frontend API Client
 * Seluruh komunikasi frontend ke backend PHP.
 */
// Resolve relative to the deployed page so the app works at the domain root or in a project subfolder.
const API_BASE = new URL('backend/api.php', document.baseURI).toString();

function migrateStorageKey(storage, oldKey, newKey) {
  const oldValue = storage.getItem(oldKey);
  if (oldValue === null) return;
  if (storage.getItem(newKey) === null) storage.setItem(newKey, oldValue);
  storage.removeItem(oldKey);
}

try {
  // Pertahankan sesi browser yang sudah ada saat mengganti nama aplikasi.
  migrateStorageKey(localStorage, 'nexa_token', 'novaumkm_token');
  migrateStorageKey(localStorage, 'nexa_user', 'novaumkm_user');
} catch (_) {
  // Penyimpanan browser dapat ditolak oleh pengaturan privasi.
}

const TokenStore = {
  get() { return localStorage.getItem('novaumkm_token'); },
  set(token) { localStorage.setItem('novaumkm_token', token); },
  clear() { localStorage.removeItem('novaumkm_token'); },
  getUser() {
    try { return JSON.parse(localStorage.getItem('novaumkm_user') || 'null'); }
    catch { return null; }
  },
  setUser(user) { localStorage.setItem('novaumkm_user', JSON.stringify(user)); },
  clearUser() { localStorage.removeItem('novaumkm_user'); },
  clearAll() { this.clear(); this.clearUser(); }
};

async function apiCall(action, method = 'GET', body = null) {
  const headers = { Accept: 'application/json' };
  const token = TokenStore.get();
  const actionName = String(action).split('&')[0];
  const publicActions = ['login', 'register', 'umkm_options'];
  const sessionBound = !publicActions.includes(actionName);
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== null && method !== 'GET') headers['Content-Type'] = 'application/json';

  const url = `${API_BASE}?action=${action}`;
  const options = { method, headers, cache: 'no-store' };
  if (body !== null && method !== 'GET') options.body = JSON.stringify(body);

  try {
    const response = await fetch(url, options);
    let result;
    let invalidJson = false;
    try {
      result = await response.json();
    } catch {
      invalidJson = true;
    }
    if (sessionBound && TokenStore.get() !== token) {
      return { ok: false, success: false, status: 0, message: 'Sesi browser telah berubah.', data: null };
    }
    if (invalidJson) {
      return {
        ok: false,
        success: false,
        status: response.status,
        message: `Server mengembalikan respons yang bukan JSON. HTTP ${response.status}`,
        data: null
      };
    }

    if (response.status === 401 && sessionBound) {
      TokenStore.clearAll();
      window.dispatchEvent(new Event('novaumkm:auth-expired'));
    }

    return { ...result, ok: response.ok && result.success === true, status: response.status };
  } catch (error) {
    console.error('[NovaUMKM API Error]', error);
    return {
      ok: false,
      success: false,
      status: 0,
      message: 'Tidak dapat terhubung ke server. Periksa koneksi dan alamat backend.',
      data: null
    };
  }
}

const AuthAPI = {
  async register(payload) {
    const response = await apiCall('register', 'POST', payload);
    if (response.ok && response.data?.token) {
      TokenStore.set(response.data.token);
      TokenStore.setUser(response.data);
    }
    return response;
  },
  async login(payload) {
    const response = await apiCall('login', 'POST', payload);
    if (response.ok && response.data?.token) {
      TokenStore.set(response.data.token);
      TokenStore.setUser(response.data);
    }
    return response;
  },
  async umkmOptions() { return apiCall('umkm_options'); },
  logout() { TokenStore.clearAll(); },
  getUser() { return TokenStore.getUser(); },
  isLoggedIn() { return Boolean(TokenStore.get() && TokenStore.getUser()); }
};

const FormAPI = {
  async submit(answers) { return apiCall('submit', 'POST', answers); },
  async getStatus() { return apiCall('submission_status'); }
};

const DashboardAPI = {
  async getStats() { return apiCall('dashboard'); },
  async getUmkmList(opts = {}) {
    const limit = Number(opts.limit) || 15;
    const offset = Number(opts.offset) || 0;
    const search = opts.q || '';
    return apiCall('umkm_list&limit=' + encodeURIComponent(limit) +
      '&offset=' + encodeURIComponent(offset) + '&search=' + encodeURIComponent(search));
  },
  async getFactorAverages() { return apiCall('factor_averages'); },
  async getMe() { return apiCall('me'); },
  async getMyUmkm() { return apiCall('my_umkm'); },
  async setEmployeeStatus(userId, isActive) {
    return apiCall('set_employee_status', 'POST', {
      user_id: userId,
      is_active: isActive ? 1 : 0
    });
  },
  async getInvitations() { return apiCall('my_invitations'); },
  async createInvitation(email) {
    return apiCall('create_invitation', 'POST', { invited_email: email });
  },
  async revokeInvitation(invitationId) {
    return apiCall('revoke_invitation', 'POST', { invitation_id: invitationId });
  },
  async revealInvitation(invitationId) {
    return apiCall('reveal_invitation_code', 'POST', { invitation_id: invitationId });
  }
};
