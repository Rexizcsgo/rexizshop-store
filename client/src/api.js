const TOKEN_KEY = 'rexizshop_admin_token';
const USER_TOKEN_KEY = 'rexizshop_user_token';

export function getAdminToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setAdminToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function getUserToken() {
  return localStorage.getItem(USER_TOKEN_KEY) || '';
}

export function setUserToken(token) {
  if (token) localStorage.setItem(USER_TOKEN_KEY, token);
  else localStorage.removeItem(USER_TOKEN_KEY);
}

async function request(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.auth) {
    const token = getAdminToken() || getUserToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  } else if (options.userAuth) {
    const token = getUserToken();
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
    err.data = data && typeof data === 'object' ? data : {};
    throw err;
  }
  return data;
}

export const api = {
  // Public
  getPublicSettings: () => request('/api/public/settings'),
  getRecentSales: () => request('/api/public/recent-sales'),
  getRecentRestocks: () => request('/api/public/recent-restocks'),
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
  getPosts: (type = '') =>
    request(`/api/posts${type ? `?type=${encodeURIComponent(type)}` : ''}`),

  // Customer Auth & Wallet
  userRegister: (username, email, password, turnstile_token = '') =>
    request('/api/auth/register', { method: 'POST', json: { username, email, password, turnstile_token } }),
  userLogin: (username, password, turnstile_token = '') =>
    request('/api/auth/login', { method: 'POST', json: { username, password, turnstile_token } }),
  userForgotPassword: (email, turnstile_token = '') =>
    request('/api/auth/forgot-password', { method: 'POST', json: { email, turnstile_token } }),
  userResetPassword: (email, otp, new_password) =>
    request('/api/auth/reset-password', { method: 'POST', json: { email, otp, new_password } }),
  userMe: () => request('/api/auth/me', { userAuth: true }),
  userUpdateProfile: (email) =>
    request('/api/auth/profile', { method: 'PUT', userAuth: true, json: { email } }),
  userChangePassword: (current_password, new_password) =>
    request('/api/auth/change-password', {
      method: 'POST',
      userAuth: true,
      json: { current_password, new_password },
    }),
  topupSlip: async (file) => {
    const fd = new FormData();
    fd.append('slip', file);
    return request('/api/topup/slip', { method: 'POST', userAuth: true, body: fd });
  },
  topupTrueMoney: (voucher_url) =>
    request('/api/topup/truemoney', { method: 'POST', userAuth: true, json: { voucher_url } }),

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
    for (const f of fileList || []) {
      const rel = f.webkitRelativePath ? f.webkitRelativePath.replace(/[\\/]+/g, '__') : f.name;
      fd.append('files', f, rel || 'file');
    }
    return request('/api/admin/listings/bulk-import', { method: 'POST', auth: true, body: fd });
  },
  syncListingsStatusJson: (raw_json) =>
    request('/api/admin/listings/sync-status', { method: 'POST', auth: true, json: { raw_json } }),
  getAdminUsers: () => request('/api/admin/users', { auth: true }),
  getAdminUserDetails: (userId) => request(`/api/admin/users/${userId}/details`, { auth: true }),
  deleteAdminOrder: (orderId) =>
    request(`/api/admin/orders/${orderId}`, { method: 'DELETE', auth: true }),
  updateAdminUser: (userId, payload) =>
    request(`/api/admin/users/${userId}`, { method: 'PATCH', auth: true, json: payload }),
  updateUserRole: (userId, role) =>
    request(`/api/admin/users/${userId}/role`, { method: 'PATCH', auth: true, json: { role } }),
  adjustUserPoints: (userId, delta, note = '') =>
    request(`/api/admin/users/${userId}/points`, { method: 'POST', auth: true, json: { delta, note } }),

  // Customer TFT Instant Purchase
  buyTftChibi: (chibi_id) =>
    request('/api/tft/buy', { method: 'POST', userAuth: true, json: { chibi_id } }),
  buyFlashSaleItem: (flash_item_id) =>
    request('/api/flash-sale/buy', { method: 'POST', userAuth: true, json: { flash_item_id } }),

  // Customer Roblox R+ Automation
  getRplusStatus: () => request('/api/rplus/status'),
  lookupRobloxUser: (q) => request(`/api/roblox/lookup?q=${encodeURIComponent(q)}`),
  createRplusOrder: (payload) =>
    request('/api/rplus/orders', { method: 'POST', userAuth: true, json: payload }),
  getRplusOrder: (id) => request(`/api/rplus/orders/${encodeURIComponent(id)}`, { userAuth: true }),
  getMyRplusOrders: () => request('/api/rplus/my-orders', { userAuth: true }),

  // Admin Roblox R+ Automation
  getAdminRplusOverview: (refresh = false) =>
    request(`/api/admin/rplus/overview${refresh ? '?refresh=1' : ''}`, { auth: true }),
  setAdminRplusPause: (paused) =>
    request('/api/admin/rplus/pause', { method: 'POST', auth: true, json: { paused } }),
  setAdminRplusWorkerSecret: (secret) =>
    request('/api/admin/rplus/worker-secret', { method: 'POST', auth: true, json: { secret } }),
  saveAdminRplusProviderConfig: (payload) =>
    request('/api/admin/rplus/provider-config', { method: 'POST', auth: true, json: payload }),
  testAdminRplusMystrix: () =>
    request('/api/admin/rplus/mystrix-test', { method: 'POST', auth: true }),
  resolveAdminRplusJob: (id, action, reason_th = '') =>
    request(`/api/admin/rplus/jobs/${encodeURIComponent(id)}/resolve`, {
      method: 'POST',
      auth: true,
      json: { action, reason_th },
    }),

  // Admin TFT Sync & Stock/Price Manager
  syncRiotChibis: () => request('/api/admin/tft/sync-riot', { method: 'POST', auth: true }),
  syncGoogleSheet: (csv_url) =>
    request('/api/admin/tft/sync-sheet', {
      method: 'POST',
      auth: true,
      json: csv_url ? { csv_url } : {},
    }),
  importTftJson: ({ raw_json, mode = 'add', default_price = null }) =>
    request('/api/admin/tft/import-json', {
      method: 'POST',
      auth: true,
      json: { raw_json, mode, default_price },
    }),
  getAdminTftChibis: () => request('/api/admin/tft/chibis', { auth: true }),
  updateAdminTftChibi: (id, payload) =>
    request(`/api/admin/tft/chibis/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      auth: true,
      json: payload,
    }),
  bulkUpdateTftPrices: (payload) =>
    request('/api/admin/tft/chibis/bulk-price', {
      method: 'POST',
      auth: true,
      json: payload,
    }),
  exportAdminTftStock: ({ q = '', chibi_id = '', status = 'available', ids = [] } = {}) => {
    const qs = new URLSearchParams();
    if (q) qs.set('q', q);
    if (chibi_id) qs.set('chibi_id', chibi_id);
    if (status) qs.set('status', status);
    if (Array.isArray(ids) && ids.length > 0) qs.set('ids', ids.join(','));
    return request(`/api/admin/tft/stock/export${qs.toString() ? `?${qs}` : ''}`, { auth: true });
  },
  getAdminTftStock: ({ q = '', chibi_id = '', status = 'all' } = {}) => {
    const qs = new URLSearchParams();
    if (q) qs.set('q', q);
    if (chibi_id) qs.set('chibi_id', chibi_id);
    if (status && status !== 'all') qs.set('status', status);
    return request(`/api/admin/tft/stock${qs.toString() ? `?${qs}` : ''}`, { auth: true });
  },
  deleteAdminTftStockItem: (itemId) =>
    request(`/api/admin/tft/stock/${encodeURIComponent(itemId)}`, { method: 'DELETE', auth: true }),
  clearTftStock: (chibiId = '') =>
    request(
      `/api/admin/tft/stock${chibiId ? `?chibi_id=${encodeURIComponent(chibiId)}` : ''}`,
      { method: 'DELETE', auth: true }
    ),
  getAdminTftUnmatched: () => request('/api/admin/tft/unmatched', { auth: true }),
  assignAdminTftUnmatched: (itemId, chibi_id) =>
    request(`/api/admin/tft/unmatched/${encodeURIComponent(itemId)}/assign`, {
      method: 'POST',
      auth: true,
      json: { chibi_id },
    }),
  deleteAdminTftUnmatched: (itemId) =>
    request(`/api/admin/tft/unmatched/${encodeURIComponent(itemId)}`, {
      method: 'DELETE',
      auth: true,
    }),
  clearAdminTftUnmatched: () =>
    request('/api/admin/tft/unmatched', { method: 'DELETE', auth: true }),

  // Admin Posts (Events & Articles)
  getAdminPosts: () => request('/api/admin/posts', { auth: true }),
  createPost: (payload) =>
    request('/api/admin/posts', { method: 'POST', auth: true, json: payload }),
  updatePost: (id, payload) =>
    request(`/api/admin/posts/${id}`, { method: 'PUT', auth: true, json: payload }),
  deletePost: (id) =>
    request(`/api/admin/posts/${id}`, { method: 'DELETE', auth: true }),

  // Admin Sales & Profit Dashboard
  getAdminDashboard: (month = '', date = '') => {
    const qs = new URLSearchParams();
    if (month) qs.set('month', month);
    if (date) qs.set('date', date);
    const s = qs.toString();
    return request(`/api/admin/dashboard${s ? `?${s}` : ''}`, {
      auth: true,
    });
  },
  createSaleRecord: (payload) =>
    request('/api/admin/sales', { method: 'POST', auth: true, json: payload }),
  deleteSaleRecord: (id) =>
    request(`/api/admin/sales/${id}`, { method: 'DELETE', auth: true }),
  createMonthlyExpense: (payload) =>
    request('/api/admin/expenses', { method: 'POST', auth: true, json: payload }),
  deleteMonthlyExpense: (id) =>
    request(`/api/admin/expenses/${id}`, { method: 'DELETE', auth: true }),
  blacklistSlip: async ({ file = null, trans_ref = '', note = '' }) => {
    const fd = new FormData();
    if (file) fd.append('slip', file);
    if (trans_ref) fd.append('trans_ref', trans_ref);
    if (note) fd.append('note', note);
    return request('/api/admin/topup/blacklist-slip', { method: 'POST', auth: true, body: fd });
  },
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

export function formatPoints(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0 บาท';
  return `${num.toLocaleString('th-TH')} บาท`;
}

export function isInstallmentAllowed(listing, minInstallmentPrice = 3000) {
  if (!listing) return false;
  if (listing.allow_installment === true) return true;
  if (listing.allow_installment === false) return false;
  return Number(listing.price_cash || 0) >= Number(minInstallmentPrice || 0);
}

export function getYoutubeEmbedUrl(rawUrl = '') {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    let videoId = '';
    if (host === 'youtu.be') {
      videoId = u.pathname.replace(/^\/+/, '').split('/')[0];
    } else if (host === 'youtube.com' || host === 'm.youtube.com') {
      if (u.pathname === '/watch') {
        videoId = u.searchParams.get('v') || '';
      } else if (u.pathname.startsWith('/embed/') || u.pathname.startsWith('/shorts/')) {
        videoId = u.pathname.split('/')[2] || '';
      }
    }
    if (/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      return `https://www.youtube-nocookie.com/embed/${videoId}`;
    }
  } catch {
    // ignore invalid URL
  }
  return '';
}
