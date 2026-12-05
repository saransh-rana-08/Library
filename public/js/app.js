import { api, ApiError } from './api.js';
import { escapeHtml, formatCurrency, statusBadge, showToast } from './ui.js';
import { renderLandingView } from './views/landing.js';
import { renderAuthView } from './views/auth.js';
import { renderDashboardView } from './views/dashboard.js';
import { renderCatalogueView, renderAddBookView, openBookDetailsModal } from './views/books.js';
import {
  renderIssueBookView,
  renderIssuedBooksView,
  renderReturnBooksView,
  openReturnConfirmationModal
} from './views/circulation.js';
import { renderMembersView } from './views/members.js';
import {
  renderReportsView,
  renderSettingsView,
  renderSearchResultsView
} from './views/reportsSettings.js';

const VIEW_META = {
  dashboard: {
    title: 'Dashboard',
    subtitle: 'Library overview, circulation health, and recent activity'
  },
  catalogue: {
    title: 'Books Catalogue',
    subtitle: 'Browse, filter, sort, and manage all library books'
  },
  'add-book': {
    title: 'Add Book',
    subtitle: 'Register a new book title and inventory copies'
  },
  'issue-book': {
    title: 'Issue Book',
    subtitle: 'Loan an available book to an active student or member'
  },
  'issued-books': {
    title: 'Issued Books',
    subtitle: 'Track all issued, overdue, and returned circulation records'
  },
  'return-books': {
    title: 'Return Books',
    subtitle: 'Process book returns with automatic late fine calculation'
  },
  members: {
    title: 'Members / Students',
    subtitle: 'Manage registered borrowers and inspect loan histories'
  },
  reports: {
    title: 'Reports',
    subtitle: 'Borrowing analytics, overdue ledgers, and CSV exports'
  },
  settings: {
    title: 'Settings',
    subtitle: 'Configure late fine rates, loan durations, and policies'
  },
  search: {
    title: 'Search Results',
    subtitle: 'Matching books, members, and circulation records'
  }
};

const landingShell = document.getElementById('landingShell');
const authShell = document.getElementById('authShell');
const appShell = document.getElementById('appShell');
const mainContent = document.getElementById('mainContent');
const pageTitleEl = document.getElementById('pageTitle');
const pageSubtitleEl = document.getElementById('pageSubtitle');
const sidebarEl = document.getElementById('sidebar');
const sidebarBackdrop = document.getElementById('sidebarBackdrop');
const globalSearchInput = document.getElementById('globalSearchInput');
const globalSearchResults = document.getElementById('globalSearchResults');
const clearGlobalSearchBtn = document.getElementById('clearGlobalSearchBtn');

const ADMIN_ONLY_VIEWS = new Set([
  'add-book',
  'issue-book',
  'return-books',
  'members',
  'reports',
  'settings'
]);

let currentView = 'dashboard';
let currentParams = {};

const ctx = {
  user: null,

  isAdmin() {
    return this.user?.role === 'admin';
  },

  navigate(view, params = {}) {
    let target = VIEW_META[view] ? view : 'dashboard';
    if (!this.isAdmin() && ADMIN_ONLY_VIEWS.has(target)) {
      target = 'dashboard';
    }
    currentView = target;
    currentParams = params;
    closeMobileSidebar();
    renderCurrentView();
  },

  syncFromSettings(settings, summary = null) {
    if (settings) {
      const sym = settings.currency_symbol || '$';
      document.getElementById('sidebarLibraryName').textContent =
        settings.library_name || 'Athenaeum Library';
      document.getElementById('sidebarFineRate').textContent = `${formatCurrency(settings.fine_per_day, sym)} / day`;
      document.getElementById('sidebarLoanDays').textContent = `${settings.default_loan_days} days`;
    }
    if (summary) {
      updateBadges(summary);
    }
  },

  async refreshBadges() {
    try {
      const dash = await api.getDashboard();
      this.syncFromSettings(dash.settings, dash.summary);
    } catch (_) {
      // Non-critical background badge refresh
    }
  },

  openReturnModal(txId, onReturned) {
    openReturnConfirmationModal(txId, ctx, onReturned);
  }
};

function updateBadges(summary) {
  const issuedBadge = document.getElementById('navIssuedBadge');
  const overdueBadge = document.getElementById('navOverdueBadge');

  if (summary.issued_books > 0) {
    issuedBadge.textContent = String(summary.issued_books);
    issuedBadge.classList.remove('hidden');
  } else {
    issuedBadge.classList.add('hidden');
  }

  if (summary.overdue_books > 0) {
    overdueBadge.textContent = String(summary.overdue_books);
    overdueBadge.classList.remove('hidden');
  } else {
    overdueBadge.classList.add('hidden');
  }
}

async function renderCurrentView() {
  if (!ctx.user) return;
  const meta = VIEW_META[currentView] || VIEW_META.dashboard;
  pageTitleEl.textContent =
    !ctx.isAdmin() && currentView === 'issued-books'
      ? 'My Borrowed Books'
      : meta.title;
  pageSubtitleEl.textContent =
    !ctx.isAdmin() && currentView === 'dashboard'
      ? 'Your borrowed books, due dates, and library availability'
      : !ctx.isAdmin() && currentView === 'issued-books'
      ? 'Track your active, overdue, and returned books'
      : meta.subtitle;

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === currentView);
  });

  try {
    switch (currentView) {
      case 'dashboard':
        await renderDashboardView(mainContent, ctx);
        break;
      case 'catalogue':
        await renderCatalogueView(mainContent, ctx);
        break;
      case 'add-book':
        await renderAddBookView(mainContent, ctx);
        break;
      case 'issue-book':
        await renderIssueBookView(mainContent, ctx, currentParams);
        break;
      case 'issued-books':
        await renderIssuedBooksView(mainContent, ctx);
        break;
      case 'return-books':
        await renderReturnBooksView(mainContent, ctx);
        break;
      case 'members':
        await renderMembersView(mainContent, ctx);
        break;
      case 'reports':
        await renderReportsView(mainContent, ctx);
        break;
      case 'settings':
        await renderSettingsView(mainContent, ctx);
        break;
      case 'search':
        await renderSearchResultsView(mainContent, ctx, currentParams);
        break;
      default:
        await renderDashboardView(mainContent, ctx);
    }
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      enterUnauthenticatedState();
      showToast('Session expired', 'Please sign in again.', 'info');
      return;
    }
    showToast('Error loading view', err.message, 'error');
    mainContent.innerHTML = `
      <div class="card">
        <div class="card-body">
          <div class="alert alert-danger" style="margin-bottom:12px;">${escapeHtml(err.message)}</div>
          <button id="retryViewBtn" class="btn btn-primary btn-sm" type="button">Retry</button>
        </div>
      </div>
    `;
    mainContent.querySelector('#retryViewBtn').addEventListener('click', renderCurrentView);
  }
}

// Sidebar Navigation Events
document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
  btn.addEventListener('click', () => ctx.navigate(btn.dataset.view));
});

document.querySelectorAll('[data-nav]').forEach((btn) => {
  btn.addEventListener('click', () => ctx.navigate(btn.dataset.nav));
});

// Mobile Drawer
function openMobileSidebar() {
  sidebarEl.classList.add('open');
  sidebarBackdrop.classList.remove('hidden');
}

function closeMobileSidebar() {
  sidebarEl.classList.remove('open');
  sidebarBackdrop.classList.add('hidden');
}

document.getElementById('openSidebarBtn').addEventListener('click', openMobileSidebar);
document.getElementById('closeSidebarBtn').addEventListener('click', closeMobileSidebar);
sidebarBackdrop.addEventListener('click', closeMobileSidebar);

// Global Search Bar
let searchDebounce;

function hideSearchDropdown() {
  globalSearchResults.classList.add('hidden');
  globalSearchResults.innerHTML = '';
}

globalSearchInput.addEventListener('input', (e) => {
  const q = e.target.value.trim();
  clearGlobalSearchBtn.classList.toggle('hidden', q.length === 0);

  clearTimeout(searchDebounce);
  if (!q) {
    hideSearchDropdown();
    return;
  }

  searchDebounce = setTimeout(async () => {
    try {
      const res = await api.globalSearch(q);
      if (globalSearchInput.value.trim() !== q) return;
      renderSearchDropdown(res);
    } catch (_) {
      hideSearchDropdown();
    }
  }, 220);
});

globalSearchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    const q = globalSearchInput.value.trim();
    if (q) {
      e.preventDefault();
      hideSearchDropdown();
      ctx.navigate('search', { q });
    }
  } else if (e.key === 'Escape') {
    hideSearchDropdown();
    globalSearchInput.blur();
  }
});

clearGlobalSearchBtn.addEventListener('click', () => {
  globalSearchInput.value = '';
  clearGlobalSearchBtn.classList.add('hidden');
  hideSearchDropdown();
  globalSearchInput.focus();
});

document.addEventListener('click', (e) => {
  if (!document.getElementById('globalSearchWrapper').contains(e.target)) {
    hideSearchDropdown();
  }
});

document.addEventListener('keydown', (e) => {
  if (
    e.key === '/' &&
    !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)
  ) {
    e.preventDefault();
    globalSearchInput.focus();
  }
});

function renderSearchDropdown(res) {
  const { books, members, transactions, query } = res;
  const hasAny = books.length > 0 || members.length > 0 || transactions.length > 0;

  if (!hasAny) {
    globalSearchResults.innerHTML = `
      <div class="search-empty">
        No books, authors, ISBNs, categories, or members matched "<strong>${escapeHtml(query)}</strong>".
      </div>
    `;
    globalSearchResults.classList.remove('hidden');
    return;
  }

  const sections = [];

  if (books.length > 0) {
    sections.push(`<div class="search-section-label">Books (${books.length})</div>`);
    books.slice(0, 5).forEach((b) => {
      sections.push(`
        <button type="button" class="search-result-item" data-sr-book="${b.id}">
          <div class="search-result-main">
            <div class="search-result-title">${escapeHtml(b.title)}</div>
            <div class="search-result-meta">${escapeHtml(b.author)} · ${escapeHtml(b.category)} · <span class="mono">${escapeHtml(b.isbn)}</span></div>
          </div>
          ${statusBadge(b.status)}
        </button>
      `);
    });
  }

  if (members.length > 0) {
    sections.push(`<div class="search-section-label">Members (${members.length})</div>`);
    members.slice(0, 4).forEach((m) => {
      sections.push(`
        <button type="button" class="search-result-item" data-sr-member="${m.id}">
          <div class="search-result-main">
            <div class="search-result-title">${escapeHtml(m.full_name)}</div>
            <div class="search-result-meta">${escapeHtml(m.member_code)} · ${escapeHtml(m.department || m.email)}</div>
          </div>
          ${statusBadge(m.status)}
        </button>
      `);
    });
  }

  if (transactions.length > 0) {
    sections.push(`<div class="search-section-label">Transactions (${transactions.length})</div>`);
    transactions.slice(0, 3).forEach((tx) => {
      sections.push(`
        <button type="button" class="search-result-item" data-sr-tx="${tx.id}">
          <div class="search-result-main">
            <div class="search-result-title">${escapeHtml(tx.book_title)}</div>
            <div class="search-result-meta">Issued to ${escapeHtml(tx.member_name)} (${escapeHtml(tx.member_code)})</div>
          </div>
          ${statusBadge(tx.status)}
        </button>
      `);
    });
  }

  sections.push(`
    <button type="button" class="search-result-item" id="srViewAllBtn" style="justify-content:center;color:var(--primary);font-weight:600;">
      View all search results for "${escapeHtml(query)}"
    </button>
  `);

  globalSearchResults.innerHTML = sections.join('');
  globalSearchResults.classList.remove('hidden');

  globalSearchResults.querySelectorAll('[data-sr-book]').forEach((btn) => {
    btn.addEventListener('click', () => {
      hideSearchDropdown();
      openBookDetailsModal(Number(btn.dataset.srBook), ctx, renderCurrentView);
    });
  });

  globalSearchResults.querySelectorAll('[data-sr-member]').forEach((btn) => {
    btn.addEventListener('click', () => {
      hideSearchDropdown();
      ctx.navigate('members');
    });
  });

  globalSearchResults.querySelectorAll('[data-sr-tx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      hideSearchDropdown();
      ctx.navigate('issued-books');
    });
  });

  const viewAll = globalSearchResults.querySelector('#srViewAllBtn');
  if (viewAll) {
    viewAll.addEventListener('click', () => {
      hideSearchDropdown();
      ctx.navigate('search', { q: query });
    });
  }
}

function applyUserRoleShell(user) {
  ctx.user = user;
  const isAdmin = user.role === 'admin';

  document.querySelectorAll('[data-role="admin"]').forEach((el) => {
    el.classList.toggle('hidden', !isAdmin);
  });

  document.getElementById('sidebarRoleSubtitle').textContent = isAdmin
    ? 'Admin Workspace'
    : 'Student Portal';
  document.getElementById('navIssuedBooksLabel').textContent = isAdmin
    ? 'Issued Books'
    : 'My Borrowed Books';

  const displayName = user.full_name || user.username || 'User';
  const parts = displayName.trim().split(/\s+/);
  const initials =
    parts.length > 1
      ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
      : displayName.slice(0, 2).toUpperCase();

  document.getElementById('userAvatarInitials').textContent = initials;
  document.getElementById('currentUserName').textContent = displayName;
  document.getElementById('currentUserRole').textContent = isAdmin
    ? `Admin (${user.username})`
    : `Student · ${user.member_code || user.username}`;

  globalSearchInput.placeholder = isAdmin
    ? 'Search books, authors, ISBN, category, or student...'
    : 'Search books, authors, ISBN, or category...';

  landingShell.classList.add('hidden');
  authShell.classList.add('hidden');
  appShell.classList.remove('hidden');
}

function showAuthScreen({ mode = 'login', role = 'student' } = {}) {
  landingShell.classList.add('hidden');
  appShell.classList.add('hidden');
  authShell.classList.remove('hidden');
  renderAuthView(
    authShell,
    async (user) => {
      applyUserRoleShell(user);
      currentView = 'dashboard';
      await ctx.refreshBadges();
      await renderCurrentView();
    },
    {
      mode,
      role,
      onBack: () => enterUnauthenticatedState()
    }
  );
}

function enterUnauthenticatedState() {
  ctx.user = null;
  currentView = 'dashboard';
  currentParams = {};
  hideSearchDropdown();
  appShell.classList.add('hidden');
  authShell.classList.add('hidden');
  landingShell.classList.remove('hidden');
  renderLandingView(landingShell, {
    onOpenAuth: ({ mode, role }) => showAuthScreen({ mode, role })
  });
}

async function handleLogout() {
  try {
    await api.logout();
  } catch (_) {
    // Clear UI session regardless
  }
  showToast('Signed out', 'You have been signed out.', 'info');
  enterUnauthenticatedState();
}

document.getElementById('logoutBtn').addEventListener('click', handleLogout);
document.getElementById('topbarLogoutBtn').addEventListener('click', handleLogout);

// Initial boot
(async function init() {
  try {
    const auth = await api.getAuthMe();
    if (auth.authenticated && auth.user) {
      applyUserRoleShell(auth.user);
      await ctx.refreshBadges();
      await renderCurrentView();
    } else {
      enterUnauthenticatedState();
    }
  } catch (_) {
    enterUnauthenticatedState();
  }
})();
