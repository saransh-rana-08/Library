export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getTodayString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateStr, days) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + Number(days || 0)));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function formatDate(dateStr) {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return escapeHtml(dateStr);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC'
  });
}

export function formatCurrency(amount, symbol = '$') {
  const num = Number(amount || 0);
  return `${symbol}${num.toFixed(2)}`;
}

export function validateIsbnClient(raw) {
  const cleaned = String(raw || '').trim().replace(/[-\s]/g, '').toUpperCase();
  if (!cleaned) return { valid: false, message: 'ISBN number is required.' };
  if (!/^[0-9X]+$/.test(cleaned)) {
    return { valid: false, message: 'ISBN can only contain digits, hyphens, spaces, or X.' };
  }
  if (cleaned.length === 10) {
    if (!/^\d{9}[\dX]$/.test(cleaned)) {
      return { valid: false, message: 'Invalid ISBN-10 format.' };
    }
    let sum = 0;
    for (let i = 0; i < 10; i++) {
      sum += (cleaned[i] === 'X' ? 10 : Number(cleaned[i])) * (10 - i);
    }
    return sum % 11 === 0
      ? { valid: true }
      : { valid: false, message: 'Invalid ISBN-10 checksum.' };
  }
  if (cleaned.length === 13) {
    if (!/^\d{13}$/.test(cleaned)) {
      return { valid: false, message: 'Invalid ISBN-13 format.' };
    }
    let sum = 0;
    for (let i = 0; i < 12; i++) {
      const digit = Number(cleaned[i]);
      sum += i % 2 === 0 ? digit : digit * 3;
    }
    const check = (10 - (sum % 10)) % 10;
    return check === Number(cleaned[12])
      ? { valid: true }
      : { valid: false, message: 'Invalid ISBN-13 checksum.' };
  }
  return { valid: false, message: 'ISBN must be 10 or 13 digits.' };
}

const COVER_THEMES = [
  { bg: '#eef2ff', fg: '#3730a3' },
  { bg: '#ecfdf5', fg: '#065f46' },
  { bg: '#f0f9ff', fg: '#075985' },
  { bg: '#fffbeb', fg: '#92400e' },
  { bg: '#fdf2f8', fg: '#9d174d' },
  { bg: '#f1f5f9', fg: '#334155' }
];

export function getBookCoverTheme(category = '') {
  let hash = 0;
  for (let i = 0; i < category.length; i++) {
    hash = (hash * 31 + category.charCodeAt(i)) >>> 0;
  }
  return COVER_THEMES[hash % COVER_THEMES.length];
}

export function getBookMonogram(title = '') {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'BK';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function statusBadge(status) {
  const map = {
    Available: 'badge-success',
    'Out of Stock': 'badge-danger',
    Issued: 'badge-info',
    Returned: 'badge-success',
    Overdue: 'badge-danger',
    Active: 'badge-success',
    Inactive: 'badge-neutral'
  };
  const cls = map[status] || 'badge-neutral';
  return `<span class="badge ${cls}">${escapeHtml(status)}</span>`;
}

export function showToast(title, message = '', type = 'info') {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const icons = {
    success: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/></svg>`,
    error: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/></svg>`,
    info: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>`
  };

  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `
    <span class="toast-icon">${icons[type] || icons.info}</span>
    <div class="toast-content">
      <div class="toast-title">${escapeHtml(title)}</div>
      ${message ? `<div class="toast-message">${escapeHtml(message)}</div>` : ''}
    </div>
    <button type="button" class="icon-btn" aria-label="Dismiss notification">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
    </button>
  `;

  const remove = () => {
    if (el.parentNode) el.parentNode.removeChild(el);
  };
  el.querySelector('button').addEventListener('click', remove);
  container.appendChild(el);
  setTimeout(remove, 4500);
}

const modalOverlay = document.getElementById('modalOverlay');
const modalTitle = document.getElementById('modalTitle');
const modalBody = document.getElementById('modalBody');
const modalFooter = document.getElementById('modalFooter');
const modalCloseBtn = document.getElementById('modalCloseBtn');

export function closeModal() {
  modalOverlay.classList.add('hidden');
  modalBody.innerHTML = '';
  modalFooter.innerHTML = '';
  modalFooter.classList.add('hidden');
}

modalCloseBtn.addEventListener('click', closeModal);
modalOverlay.addEventListener('click', (e) => {
  if (e.target === modalOverlay) closeModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !modalOverlay.classList.contains('hidden')) {
    closeModal();
  }
});

export function openModal({ title, bodyHtml, footerHtml = '', onMount }) {
  modalTitle.textContent = title;
  modalBody.innerHTML = bodyHtml;
  if (footerHtml) {
    modalFooter.innerHTML = footerHtml;
    modalFooter.classList.remove('hidden');
  } else {
    modalFooter.innerHTML = '';
    modalFooter.classList.add('hidden');
  }
  modalOverlay.classList.remove('hidden');
  if (typeof onMount === 'function') {
    onMount({ body: modalBody, footer: modalFooter, close: closeModal });
  }
}

export function confirmDialog({
  title = 'Confirm Action',
  message,
  confirmText = 'Confirm',
  confirmVariant = 'danger'
}) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      closeModal();
      resolve(val);
    };

    openModal({
      title,
      bodyHtml: `<p style="margin:0;color:var(--text-secondary);">${escapeHtml(message)}</p>`,
      footerHtml: `
        <button type="button" class="btn btn-secondary" id="confirmCancelBtn">Cancel</button>
        <button type="button" class="btn btn-${confirmVariant}" id="confirmOkBtn">${escapeHtml(confirmText)}</button>
      `,
      onMount: ({ footer }) => {
        footer.querySelector('#confirmCancelBtn').addEventListener('click', () => finish(false));
        footer.querySelector('#confirmOkBtn').addEventListener('click', () => finish(true));
      }
    });

    const onEsc = (e) => {
      if (e.key === 'Escape') {
        document.removeEventListener('keydown', onEsc);
        finish(false);
      }
    };
    document.addEventListener('keydown', onEsc);
  });
}

export function renderLoadingState(text = 'Loading data...') {
  return `
    <div class="loading-state">
      <div class="spinner"></div>
      <span>${escapeHtml(text)}</span>
    </div>
  `;
}

export function renderEmptyState({ title, description, actionHtml = '' }) {
  return `
    <div class="empty-state">
      <div class="empty-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>
        </svg>
      </div>
      <h3>${escapeHtml(title)}</h3>
      <p>${escapeHtml(description)}</p>
      ${actionHtml ? `<div style="margin-top:8px;">${actionHtml}</div>` : ''}
    </div>
  `;
}

export function downloadCsv(filename, headers, rows) {
  const escapeCell = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    return `"${s.replace(/"/g, '""')}"`;
  };
  const lines = [
    headers.map(escapeCell).join(','),
    ...rows.map((r) => r.map(escapeCell).join(','))
  ];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
