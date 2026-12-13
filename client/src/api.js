const TOKEN_KEY = 'rexizshop_admin_token';

export function getAdminToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setAdminToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.auth) {
    const token = getAdminToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  if (options.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(options.json);
  }
  const res = await fetch(url, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();
  if (!res.ok) {
    const err = new Error((data && data.error) || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  // Public
  getPublicSettings: () => request('/api/public/settings'),
  getListings: (params = {}) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== '' && v !== null && v !== undefined && v !== false) {
        qs.set(k, String(v));
      }
    }
    return request(`/api/listings${qs.toString() ? `?${qs}` : ''}`);
  },
  getTftChibis: ({ show_all = false, q = '' } = {}) => {
    const qs = new URLSearchParams();
    if (show_all) qs.set('show_all', '1');
    if (q) qs.set('q', q);
    return request(`/api/tft/chibis${qs.toString() ? `?${qs}` : ''}`);
  },

  // Admin Auth
  adminLogin: (password, turnstile_token = '') =>
    request('/api/admin/login', { method: 'POST', json: { password, turnstile_token } }),
  adminMe: () => request('/api/admin/me', { auth: true }),
  adminChangePassword: (current_password, new_password) =>
    request('/api/admin/change-password', {
      method: 'POST',
      auth: true,
      json: { current_password, new_password },
    }),

  // Admin Settings
  getAdminSettings: () => request('/api/admin/settings', { auth: true }),
  saveAdminSettings: (payload) =>
    request('/api/admin/settings', { method: 'PUT', auth: true, json: payload }),

  // Admin Listings
  getAdminListings: () => request('/api/admin/listings', { auth: true }),
  createListing: (payload) =>
    request('/api/admin/listings', { method: 'POST', auth: true, json: payload }),
  updateListing: (id, payload) =>
    request(`/api/admin/listings/${id}`, { method: 'PUT', auth: true, json: payload }),
  updateListingStatus: (id, status) =>
    request(`/api/admin/listings/${id}/status`, {
      method: 'PATCH',
      auth: true,
      json: { status },
    }),
  deleteListing: (id) =>
    request(`/api/admin/listings/${id}`, { method: 'DELETE', auth: true }),

  // Admin Uploads & Parsers
  uploadImages: async (fileList) => {
    const fd = new FormData();
    for (const f of fileList) fd.append('images', f);
    return request('/api/admin/upload-images', { method: 'POST', auth: true, body: fd });
  },
  parseHandoffFiles: async (fileList, rawJson = '') => {
    const fd = new FormData();
    for (const f of fileList || []) fd.append('files', f);
    if (rawJson) fd.append('raw_json', rawJson);
    return request('/api/admin/parse-handoff', { method: 'POST', auth: true, body: fd });
  },
  bulkImportListings: async (fileList) => {
    const fd = new FormData();
    for (const f of fileList || []) fd.append('files', f);
    return request('/api/admin/listings/bulk-import', { method: 'POST', auth: true, body: fd });
  },

  // Admin TFT Sync
  syncRiotChibis: () => request('/api/admin/tft/sync-riot', { method: 'POST', auth: true }),
  syncGoogleSheet: (csv_url) =>
    request('/api/admin/tft/sync-sheet', {
      method: 'POST',
      auth: true,
      json: csv_url ? { csv_url } : {},
    }),
  downloadTftTemplate: async () => {
    const token = getAdminToken();
    const res = await fetch('/api/admin/tft/template.csv', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error('ดาวน์โหลดเทมเพลตไม่สำเร็จ');
    return res.blob();
  },
};

export function formatBaht(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '฿0';
  return `฿${num.toLocaleString('th-TH')}`;
}

export function isInstallmentAllowed(listing, minInstallmentPrice = 3000) {
  if (!listing) return false;
  if (listing.allow_installment === true) return true;
  if (listing.allow_installment === false) return false;
  return Number(listing.price_cash || 0) >= Number(minInstallmentPrice || 0);
}
