import { api } from '../api.js';
import {
  escapeHtml,
  formatCurrency,
  statusBadge,
  openModal,
  closeModal,
  showToast,
  renderLoadingState
} from '../ui.js';

const BOOK_PALETTES = [
  { bg: 'linear-gradient(155deg, #7f1d1d 0%, #450a0a 100%)', accent: '#fca5a5' },
  { bg: 'linear-gradient(155deg, #0f172a 0%, #1e293b 100%)', accent: '#93c5fd' },
  { bg: 'linear-gradient(155deg, #14532d 0%, #052e16 100%)', accent: '#86efac' },
  { bg: 'linear-gradient(155deg, #78350f 0%, #451a03 100%)', accent: '#fcd34d' },
  { bg: 'linear-gradient(155deg, #3b0764 0%, #1e1b4b 100%)', accent: '#d8b4fe' },
  { bg: 'linear-gradient(155deg, #164e63 0%, #083344 100%)', accent: '#67e8f9' }
];

function getBookPalette(seed = '') {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return BOOK_PALETTES[h % BOOK_PALETTES.length];
}

function getWeekDays(weekOffset = 0, dueDateSet = new Set()) {
  const now = new Date();
  const base = new Date(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + weekOffset * 7)
  );
  const dayOfWeek = base.getUTCDay(); // 0 = Sun
  const sunday = new Date(base.getTime() - dayOfWeek * 86400000);
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const labels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const days = [];

  for (let i = 0; i < 7; i++) {
    const d = new Date(sunday.getTime() + i * 86400000);
    const iso = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
      d.getUTCDate()
    ).padStart(2, '0')}`;
    days.push({
      label: labels[i],
      dateNum: d.getUTCDate(),
      iso,
      isToday: iso === todayStr,
      isDue: dueDateSet.has(iso),
      isSun: i === 0
    });
  }
  return days;
}

const landingState = {
  search: '',
  weekOffset: 0
};

export async function renderLandingView(container, { onOpenAuth }) {
  container.innerHTML = `<div style="margin:auto;">${renderLoadingState('Loading Athenaeum Library...')}</div>`;

  let data;
  try {
    data = await api.getPublicLanding(landingState.search);
  } catch (err) {
    data = {
      query: landingState.search,
      totals: { total_books: 0, total_copies: 0, available_books: 0 },
      popular_books: [],
      recent_books: [],
      featured_book: null,
      settings: {
        library_name: 'Athenaeum Library',
        default_loan_days: 14,
        fine_per_day: 2,
        currency_symbol: '$'
      }
    };
  }

  renderLandingContent(container, data, { onOpenAuth });
}

function renderLandingContent(container, data, { onOpenAuth }) {
  const { popular_books, recent_books, featured_book, totals, settings } = data;
  const sym = settings.currency_symbol || '$';
  const weekDays = getWeekDays(landingState.weekOffset);
  const featuredPalette = getBookPalette(featured_book?.category || featured_book?.title || 'Athenaeum');

  container.innerHTML = `
    <!-- Slim Editorial Icon Rail -->
    <aside class="editorial-rail" aria-label="Quick Navigation">
      <button type="button" class="editorial-rail-brand" id="railBrandBtn" title="Athenaeum Library">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>
          <path d="M8 7h8M8 11h6"/>
        </svg>
      </button>

      <nav class="editorial-rail-nav">
        <button type="button" class="editorial-rail-btn active" id="railHomeBtn" title="Home">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
            <polyline points="9 22 9 12 15 12 15 22"/>
          </svg>
        </button>
        <button type="button" class="editorial-rail-btn" id="railCatalogueBtn" title="Search Catalogue">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>
          </svg>
        </button>
        <button type="button" class="editorial-rail-btn" data-require-auth="login" title="Issued & Loan History">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <circle cx="12" cy="12" r="9"/>
            <polyline points="12 7 12 12 15 14"/>
          </svg>
        </button>
        <button type="button" class="editorial-rail-btn" data-require-auth="login" title="My Reading List">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>
          </svg>
        </button>
        <button type="button" class="editorial-rail-btn" data-require-auth="admin" title="Admin Settings">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <circle cx="12" cy="12" r="3"/>
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
          </svg>
        </button>
      </nav>

      <button type="button" class="editorial-rail-btn" id="railMenuSignInBtn" title="Sign In">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <line x1="4" y1="7" x2="20" y2="7"/>
          <line x1="4" y1="12" x2="14" y2="12"/>
          <line x1="4" y1="17" x2="18" y2="17"/>
        </svg>
      </button>
    </aside>

    <!-- Main Split Editorial Content -->
    <div class="editorial-main">
      <!-- Left Editorial Showcase -->
      <section class="editorial-left">
        <div class="editorial-topbar-left">
          <div class="editorial-search-wrap">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="11" cy="11" r="8"/>
              <path d="m21 21-4.3-4.3"/>
            </svg>
            <input
              id="landingSearchInput"
              class="editorial-search-input"
              type="search"
              placeholder="Search book name, author, ISBN, category..."
              value="${escapeHtml(landingState.search)}"
              aria-label="Search library books"
            />
          </div>
        </div>

        <div class="editorial-hero">
          <div>
            <h1 class="editorial-greeting">
              Happy reading,<br />Reader
            </h1>
            <p class="editorial-subcopy">
              Explore ${escapeHtml(settings.library_name)}'s collection in real time. Browse available titles, check copies on the shelf, and start borrowing today.
            </p>
            <button type="button" id="landingStartBtn" class="editorial-cta-pill">
              <span>Start reading</span>
              <span>↗</span>
            </button>
          </div>

          <div class="open-book-spread" aria-hidden="true">
            <div class="open-book-page-left">
              <span style="font-size:8px;font-weight:700;letter-spacing:0.06em;color:#8b857b;text-transform:uppercase;">
                ${escapeHtml(featured_book ? featured_book.category : 'Catalogue')}
              </span>
              <div class="open-book-lines">
                <span style="width:92%;"></span>
                <span style="width:86%;"></span>
                <span style="width:95%;"></span>
                <span style="width:74%;"></span>
                <span style="width:88%;"></span>
                <span style="width:80%;"></span>
                <span style="width:90%;"></span>
                <span style="width:62%;"></span>
                <span style="width:85%;"></span>
                <span style="width:70%;"></span>
              </div>
            </div>
            <div class="open-book-page-right" style="background:${featuredPalette.bg};">
              <span style="font-size:8px;text-transform:uppercase;letter-spacing:0.08em;color:${featuredPalette.accent};">
                ${featured_book ? escapeHtml(featured_book.isbn) : 'Athenaeum'}
              </span>
              <div>
                <div class="editorial-serif" style="font-size:13px;font-weight:600;line-height:1.2;margin-bottom:4px;">
                  ${escapeHtml(featured_book ? featured_book.title : 'Ready to Read')}
                </div>
                <div style="font-size:9px;opacity:0.8;">
                  ${escapeHtml(featured_book ? featured_book.author : 'Sign in to explore')}
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Popular Now Grid -->
        <div class="editorial-section-head">
          <h2 class="editorial-section-title">
            ${landingState.search ? `Search Results (${popular_books.length})` : 'Popular Now'}
          </h2>
          <button type="button" class="editorial-dots-btn" id="landingViewMoreBtn" title="Sign in to browse full catalogue">••</button>
        </div>

        ${
          popular_books.length === 0
            ? `
              <div style="background:#fbfaf7;border:1px dashed #d9d2c4;border-radius:12px;padding:28px 22px;margin-bottom:26px;text-align:center;">
                <div class="editorial-serif" style="font-size:18px;color:#232220;margin-bottom:6px;">
                  ${landingState.search ? `No books matched "${escapeHtml(landingState.search)}"` : 'No books catalogued yet'}
                </div>
                <p style="margin:0 0 14px;font-size:12.5px;color:#6b655c;">
                  ${landingState.search ? 'Try another title, author, category, or ISBN.' : 'Sign in as Administrator to add books to the library catalogue.'}
                </p>
                ${
                  landingState.search
                    ? `<button type="button" id="landingClearSearchBtn" class="editorial-auth-btn">Clear Search</button>`
                    : `<button type="button" id="landingEmptyAdminBtn" class="editorial-auth-btn primary">Admin Sign In</button>`
                }
              </div>
            `
            : `
              <div class="editorial-books-row">
                ${popular_books
                  .slice(0, 4)
                  .map((book) => {
                    const pal = getBookPalette(book.category + book.title);
                    return `
                      <button type="button" class="editorial-book-tile" data-landing-book="${book.id}">
                        <div class="editorial-book-cover" style="background:${pal.bg};color:#ffffff;">
                          <div style="font-size:9px;text-transform:uppercase;letter-spacing:0.06em;color:${pal.accent};padding-left:6px;">
                            ${escapeHtml(book.category)}
                          </div>
                          <div style="padding-left:6px;">
                            <div class="editorial-serif" style="font-size:14px;font-weight:600;line-height:1.2;margin-bottom:6px;">
                              ${escapeHtml(book.title)}
                            </div>
                            <div style="font-size:10px;opacity:0.8;">
                              ${escapeHtml(book.author)}
                            </div>
                          </div>
                        </div>
                        <div>
                          <div class="editorial-book-title">${escapeHtml(book.title)}</div>
                          <div class="editorial-book-sub">${book.available_copies}/${book.total_copies} available</div>
                        </div>
                      </button>
                    `;
                  })
                  .join('')}
              </div>
            `
        }

        <!-- Recently Added Collection Strip -->
        <div class="editorial-section-head">
          <h2 class="editorial-section-title">New Library Collection</h2>
          <button type="button" class="editorial-dots-btn" id="landingCollectionMoreBtn" title="View collection">••</button>
        </div>

        <div class="editorial-collection-card" id="landingCollectionRow">
          <div style="display:flex;align-items:center;gap:14px;">
            <div class="editorial-collection-thumbs">
              ${
                recent_books.length > 0
                  ? recent_books
                      .slice(0, 2)
                      .map((b) => {
                        const pal = getBookPalette(b.title);
                        return `<div class="editorial-collection-thumb" style="background:${pal.bg};"></div>`;
                      })
                      .join('')
                  : `<div class="editorial-collection-thumb" style="background:linear-gradient(155deg,#1e293b,#0f172a);"></div>
                     <div class="editorial-collection-thumb" style="background:linear-gradient(155deg,#7f1d1d,#450a0a);"></div>`
              }
            </div>
            <div>
              <div style="font-size:13.5px;font-weight:600;color:#232220;">
                ${recent_books.length > 0 ? escapeHtml(recent_books.map((b) => b.title).slice(0, 2).join(' & ')) : `${escapeHtml(settings.library_name)} Catalogue`}
              </div>
              <div class="editorial-book-sub">
                ${totals.available_books} copies currently ready to borrow
              </div>
            </div>
          </div>
          <span class="tabular" style="font-size:12.5px;font-weight:600;color:#4f4b44;">
            ${totals.total_books} titles
          </span>
        </div>
      </section>

      <!-- Right Editorial Panel -->
      <aside class="editorial-right">
        <div class="editorial-topbar-right">
          <button type="button" class="editorial-auth-btn" id="landingSignInBtn">Sign In</button>
          <button type="button" class="editorial-auth-btn primary" id="landingSignUpBtn">Student Sign Up</button>
        </div>

        <div class="editorial-featured-box">
          <h2 class="editorial-featured-title">
            ${escapeHtml(featured_book ? featured_book.title : settings.library_name)}
          </h2>
          <div class="editorial-featured-progress tabular">
            ${
              featured_book
                ? `<span class="accent">${featured_book.available_copies}</span> / ${featured_book.total_copies} copies available`
                : `<span class="accent">${totals.available_books}</span> / ${totals.total_copies} total copies`
            }
          </div>
          <p class="editorial-featured-desc">
            ${
              featured_book
                ? escapeHtml(
                    featured_book.description ||
                      `Published by ${featured_book.publisher} (${featured_book.publication_year}). Available in the ${featured_book.category} collection.`
                  )
                : 'Sign in as a Student to borrow books and track due dates, or sign in as Administrator to manage the library catalogue and circulation.'
            }
          </p>
          <div class="editorial-featured-author">
            ${featured_book ? `- ${escapeHtml(featured_book.author)}` : `- ${escapeHtml(settings.library_name)}`}
          </div>
        </div>

        <!-- Schedule Reading Week Strip -->
        <div class="editorial-section-head" style="margin-bottom:12px;">
          <h2 class="editorial-section-title">Schedule Reading</h2>
          <div style="display:flex;gap:6px;">
            <button type="button" class="editorial-dots-btn" id="prevWeekBtn" aria-label="Previous week">&lt;</button>
            <button type="button" class="editorial-dots-btn" id="nextWeekBtn" aria-label="Next week">&gt;</button>
          </div>
        </div>

        <div class="schedule-week-grid">
          ${weekDays
            .map(
              (d) => `
              <div class="schedule-day ${d.isToday ? 'today' : ''} ${d.isSun ? 'sun' : ''}">
                <span>${d.label}</span>
                <strong class="tabular">${d.dateNum}</strong>
              </div>
            `
            )
            .join('')}
        </div>

        <!-- Library Policy & Highlights Feed -->
        <div class="editorial-section-head" style="margin-bottom:14px;">
          <h2 class="editorial-section-title">Library Highlights</h2>
          <button type="button" class="editorial-dots-btn" id="landingHighlightsBtn" title="Sign in">••</button>
        </div>

        <div class="editorial-feed-list">
          <div class="editorial-feed-item">
            <div class="editorial-feed-avatar">LP</div>
            <div style="flex:1;">
              <div class="editorial-feed-name">Borrowing Policy</div>
              <div class="editorial-feed-quote">
                Standard lending term is ${settings.default_loan_days} days with automatic due date reminders.
              </div>
              <div class="editorial-feed-meta">
                <span>✓ On-time returns: ${formatCurrency(0, sym)} fine</span>
                <span style="color:#9a948a;">Active</span>
              </div>
            </div>
          </div>

          <div class="editorial-feed-item">
            <div class="editorial-feed-avatar">LF</div>
            <div style="flex:1;">
              <div class="editorial-feed-name">Late Return Rate</div>
              <div class="editorial-feed-quote">
                Overdue returns accrue ${formatCurrency(settings.fine_per_day, sym)} per overdue day to keep books circulating fairly.
              </div>
              <div class="editorial-feed-meta">
                <span>✓ Instant calculation</span>
                <span style="color:#9a948a;">Policy</span>
              </div>
            </div>
          </div>
        </div>
      </aside>
    </div>
  `;

  // Wire interactions
  const goAuth = (mode = 'login', role = 'student') => onOpenAuth({ mode, role });

  container.querySelector('#landingSignInBtn').addEventListener('click', () => goAuth('login', 'student'));
  container.querySelector('#landingSignUpBtn').addEventListener('click', () => goAuth('signup', 'student'));
  container.querySelector('#landingStartBtn').addEventListener('click', () => goAuth('login', 'student'));
  container.querySelector('#railMenuSignInBtn').addEventListener('click', () => goAuth('login', 'student'));
  container.querySelector('#landingViewMoreBtn').addEventListener('click', () => goAuth('login', 'student'));
  container.querySelector('#landingCollectionMoreBtn').addEventListener('click', () => goAuth('login', 'student'));
  container.querySelector('#landingCollectionRow').addEventListener('click', () => goAuth('login', 'student'));
  container.querySelector('#landingHighlightsBtn').addEventListener('click', () => goAuth('login', 'student'));

  const emptyAdminBtn = container.querySelector('#landingEmptyAdminBtn');
  if (emptyAdminBtn) {
    emptyAdminBtn.addEventListener('click', () => goAuth('login', 'admin'));
  }

  const clearSearchBtn = container.querySelector('#landingClearSearchBtn');
  if (clearSearchBtn) {
    clearSearchBtn.addEventListener('click', () => {
      landingState.search = '';
      renderLandingView(container, { onOpenAuth });
    });
  }

  container.querySelectorAll('[data-require-auth]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetRole = btn.dataset.requireAuth === 'admin' ? 'admin' : 'student';
      showToast('Sign in required', 'Sign in to access your library account and loans.', 'info');
      goAuth('login', targetRole);
    });
  });

  const searchInput = container.querySelector('#landingSearchInput');
  container.querySelector('#railCatalogueBtn').addEventListener('click', () => searchInput.focus());
  container.querySelector('#railHomeBtn').addEventListener('click', () => {
    if (landingState.search) {
      landingState.search = '';
      renderLandingView(container, { onOpenAuth });
    }
  });
  container.querySelector('#railBrandBtn').addEventListener('click', () => {
    landingState.search = '';
    renderLandingView(container, { onOpenAuth });
  });

  let searchTimer;
  searchInput.addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(async () => {
      landingState.search = e.target.value.trim();
      const updated = await api.getPublicLanding(landingState.search);
      renderLandingContent(container, updated, { onOpenAuth });
      const newInput = container.querySelector('#landingSearchInput');
      if (newInput) {
        newInput.focus();
        newInput.setSelectionRange(newInput.value.length, newInput.value.length);
      }
    }, 240);
  });

  container.querySelector('#prevWeekBtn').addEventListener('click', () => {
    landingState.weekOffset -= 1;
    renderLandingContent(container, data, { onOpenAuth });
  });

  container.querySelector('#nextWeekBtn').addEventListener('click', () => {
    landingState.weekOffset += 1;
    renderLandingContent(container, data, { onOpenAuth });
  });

  container.querySelectorAll('[data-landing-book]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.landingBook);
      const book = [...popular_books, ...recent_books].find((b) => b.id === id);
      if (!book) return;
      openModal({
        title: book.title,
        bodyHtml: `
          <div class="detail-grid">
            <div class="detail-item">
              <span class="detail-label">Author</span>
              <span class="detail-value">${escapeHtml(book.author)}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">ISBN</span>
              <span class="detail-value mono">${escapeHtml(book.isbn)}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Category</span>
              <span class="detail-value">${escapeHtml(book.category)}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Availability</span>
              <span class="detail-value">${statusBadge(book.status)} (${book.available_copies}/${book.total_copies})</span>
            </div>
            <div class="detail-item full">
              <span class="detail-label">Description</span>
              <span class="detail-value" style="font-weight:400;color:var(--text-secondary);">
                ${escapeHtml(book.description || `Published by ${book.publisher} (${book.publication_year}).`)}
              </span>
            </div>
          </div>
        `,
        footerHtml: `
          <button type="button" class="btn btn-secondary" id="lpCloseModalBtn">Close</button>
          <button type="button" class="btn btn-primary" id="lpSignInBorrowBtn">Sign In to Borrow</button>
        `,
        onMount: ({ footer }) => {
          footer.querySelector('#lpCloseModalBtn').addEventListener('click', closeModal);
          footer.querySelector('#lpSignInBorrowBtn').addEventListener('click', () => {
            closeModal();
            goAuth('login', 'student');
          });
        }
      });
    });
  });
}
