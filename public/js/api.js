const loaderEl = document.getElementById('globalLoader');
let activeRequests = 0;

function setLoading(isLoading) {
  if (!loaderEl) return;
  if (isLoading) {
    activeRequests += 1;
    loaderEl.classList.remove('hidden');
  } else {
    activeRequests = Math.max(0, activeRequests - 1);
    if (activeRequests === 0) {
      loaderEl.classList.add('hidden');
    }
  }
}

export class ApiError extends Error {
  constructor(status, message, details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

async function request(url, options = {}) {
  setLoading(true);
  try {
    const config = {
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      },
      ...options
    };
    if (config.body && typeof config.body !== 'string') {
      config.body = JSON.stringify(config.body);
    }

    const res = await fetch(url, config);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new ApiError(res.status, data.error || `Request failed (${res.status})`, data.details || null);
    }
    return data;
  } finally {
    setLoading(false);
  }
}

function buildQuery(params = {}) {
  const sp = new URLSearchParams();
  for (const [key, val] of Object.entries(params)) {
    if (val !== undefined && val !== null && val !== '') {
      sp.set(key, String(val));
    }
  }
  const str = sp.toString();
  return str ? `?${str}` : '';
}

export const api = {
  getPublicLanding: (q = '') => request(`/api/public/landing${buildQuery({ q })}`),
  getAuthMe: () => request('/api/auth/me'),
  login: (payload) => request('/api/auth/login', { method: 'POST', body: payload }),
  signup: (payload) => request('/api/auth/signup', { method: 'POST', body: payload }),
  logout: () => request('/api/auth/logout', { method: 'POST' }),

  getDashboard: () => request('/api/dashboard'),
  globalSearch: (q) => request(`/api/search${buildQuery({ q })}`),
  getReports: () => request('/api/reports'),
  getSettings: () => request('/api/settings'),
  updateSettings: (payload) => request('/api/settings', { method: 'PUT', body: payload }),

  getCategories: () => request('/api/books/categories'),
  getBooks: (params) => request(`/api/books${buildQuery(params)}`),
  getBook: (id) => request(`/api/books/${id}`),
  createBook: (payload) => request('/api/books', { method: 'POST', body: payload }),
  updateBook: (id, payload) => request(`/api/books/${id}`, { method: 'PUT', body: payload }),
  deleteBook: (id) => request(`/api/books/${id}`, { method: 'DELETE' }),

  getMembers: (params) => request(`/api/members${buildQuery(params)}`),
  getMember: (id) => request(`/api/members/${id}`),
  createMember: (payload) => request('/api/members', { method: 'POST', body: payload }),
  updateMember: (id, payload) => request(`/api/members/${id}`, { method: 'PUT', body: payload }),
  deleteMember: (id) => request(`/api/members/${id}`, { method: 'DELETE' }),

  getTransactions: (params) => request(`/api/transactions${buildQuery(params)}`),
  issueBook: (payload) => request('/api/transactions/issue', { method: 'POST', body: payload }),
  getReturnPreview: (id, returnDate) =>
    request(`/api/transactions/${id}/return-preview${buildQuery({ return_date: returnDate })}`),
  returnBook: (id, payload) =>
    request(`/api/transactions/${id}/return`, { method: 'POST', body: payload })
};
