import { api } from '../api.js';
import {
  escapeHtml,
  formatCurrency,
  formatDate,
  statusBadge,
  renderLoadingState,
  renderEmptyState
} from '../ui.js';

export async function renderDashboardView(container, ctx) {
  container.innerHTML = renderLoadingState('Loading library dashboard...');
  const data = await api.getDashboard();
  ctx.syncFromSettings(data.settings, data.summary);

  if (!ctx.isAdmin()) {
    renderStudentDashboard(container, ctx, data);
    return;
  }

  const s = data.summary;
  const sym = data.settings.currency_symbol || '$';
  const totalCopies = Math.max(1, s.total_copies);
  const availPct = Math.round((s.available_books / totalCopies) * 100);
  const issuedOnly = Math.max(0, s.issued_books - s.overdue_books);
  const issuedPct = Math.round((issuedOnly / totalCopies) * 100);
  const overduePct = Math.round((s.overdue_books / totalCopies) * 100);

  container.innerHTML = `
    <section class="stats-grid" aria-label="Library Summary Metrics">
      <div class="stat-card">
        <div class="stat-top">
          <span class="stat-label">Total Books</span>
          <span class="stat-icon indigo">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>
            </svg>
          </span>
        </div>
        <div class="stat-value">${s.total_books}</div>
        <div class="stat-meta tabular">${s.total_copies} total copies</div>
      </div>

      <div class="stat-card">
        <div class="stat-top">
          <span class="stat-label">Available Books</span>
          <span class="stat-icon emerald">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/>
            </svg>
          </span>
        </div>
        <div class="stat-value">${s.available_books}</div>
        <div class="stat-meta tabular">${s.total_copies ? `${availPct}% of inventory` : 'No inventory yet'}</div>
      </div>

      <div class="stat-card">
        <div class="stat-top">
          <span class="stat-label">Issued Books</span>
          <span class="stat-icon sky">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M5 12h14M13 6l6 6-6 6"/>
            </svg>
          </span>
        </div>
        <div class="stat-value">${s.issued_books}</div>
        <div class="stat-meta tabular">${s.returned_books} returned to date</div>
      </div>

      <div class="stat-card">
        <div class="stat-top">
          <span class="stat-label">Overdue Books</span>
          <span class="stat-icon rose">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>
            </svg>
          </span>
        </div>
        <div class="stat-value">${s.overdue_books}</div>
        <div class="stat-meta">Past due date</div>
      </div>

      <div class="stat-card">
        <div class="stat-top">
          <span class="stat-label">Total Members</span>
          <span class="stat-icon slate">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>
            </svg>
          </span>
        </div>
        <div class="stat-value">${s.total_members}</div>
        <div class="stat-meta tabular">${s.active_members} active members</div>
      </div>

      <div class="stat-card">
        <div class="stat-top">
          <span class="stat-label">Total Fine Collected</span>
          <span class="stat-icon amber">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>
            </svg>
          </span>
        </div>
        <div class="stat-value">${escapeHtml(formatCurrency(s.total_fine_collected, sym))}</div>
        <div class="stat-meta tabular">Rate: ${escapeHtml(formatCurrency(data.settings.fine_per_day, sym))}/day</div>
      </div>
    </section>

    <div class="dashboard-grid-2">
      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Recent Issue & Return Transactions</h2>
            <p class="card-subtitle">Latest circulation activity across members and titles</p>
          </div>
          <button class="btn btn-secondary btn-sm" data-go="issued-books" type="button">View All</button>
        </div>
        ${renderRecentTransactions(data.recent_transactions, sym)}
      </section>

      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Book Circulation Statistics</h2>
            <p class="card-subtitle">Inventory allocation and top categories</p>
          </div>
          <button class="btn btn-secondary btn-sm" data-go="reports" type="button">Full Report</button>
        </div>
        <div class="card-body">
          <div class="stat-bars">
            <div class="stat-bar-item">
              <div class="stat-bar-head">
                <span>Available on Shelf</span>
                <strong class="tabular">${s.available_books} copies (${s.total_copies ? availPct : 0}%)</strong>
              </div>
              <div class="stat-bar-track">
                <div class="stat-bar-fill emerald" style="width:${s.total_copies ? availPct : 0}%"></div>
              </div>
            </div>
            <div class="stat-bar-item">
              <div class="stat-bar-head">
                <span>On Time Issued</span>
                <strong class="tabular">${issuedOnly} copies (${s.total_copies ? issuedPct : 0}%)</strong>
              </div>
              <div class="stat-bar-track">
                <div class="stat-bar-fill sky" style="width:${s.total_copies ? issuedPct : 0}%"></div>
              </div>
            </div>
            <div class="stat-bar-item">
              <div class="stat-bar-head">
                <span>Overdue Loans</span>
                <strong class="tabular">${s.overdue_books} copies (${s.total_copies ? overduePct : 0}%)</strong>
              </div>
              <div class="stat-bar-track">
                <div class="stat-bar-fill rose" style="width:${s.total_copies ? overduePct : 0}%"></div>
              </div>
            </div>
          </div>

          <div style="margin-top:22px;padding-top:16px;border-top:1px solid var(--border);">
            <div class="stat-label" style="margin-bottom:10px;">Copies by Category</div>
            ${
              data.circulation_stats.categories.length === 0
                ? `<p class="cell-secondary">Add books to view category statistics.</p>`
                : `<div class="stat-bars">
                    ${data.circulation_stats.categories
                      .slice(0, 5)
                      .map((cat) => {
                        const pct = Math.round((cat.total_copies / totalCopies) * 100);
                        return `
                          <div class="stat-bar-item">
                            <div class="stat-bar-head">
                              <span>${escapeHtml(cat.category)}</span>
                              <span class="tabular" style="color:var(--text-muted);">${cat.available_copies}/${cat.total_copies} avail</span>
                            </div>
                            <div class="stat-bar-track">
                              <div class="stat-bar-fill" style="width:${pct}%"></div>
                            </div>
                          </div>
                        `;
                      })
                      .join('')}
                  </div>`
            }
          </div>
        </div>
      </section>
    </div>

    <div class="dashboard-grid-equal">
      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Overdue Books</h2>
            <p class="card-subtitle">Active loans past their expected return date</p>
          </div>
          <button class="btn btn-secondary btn-sm" data-go="return-books" type="button">Process Returns</button>
        </div>
        ${renderOverdueSection(data.overdue_books, sym)}
      </section>

      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Recently Added Books</h2>
            <p class="card-subtitle">Newest titles catalogued in the library</p>
          </div>
          <button class="btn btn-secondary btn-sm" data-go="catalogue" type="button">Open Catalogue</button>
        </div>
        ${renderRecentBooks(data.recently_added_books)}
      </section>
    </div>
  `;

  container.querySelectorAll('[data-go]').forEach((btn) => {
    btn.addEventListener('click', () => ctx.navigate(btn.dataset.go));
  });

  container.querySelectorAll('[data-return-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ctx.openReturnModal(Number(btn.dataset.returnId), () => renderDashboardView(container, ctx));
    });
  });
}

function renderRecentTransactions(items, sym) {
  if (!items.length) {
    return renderEmptyState({
      title: 'No circulation activity yet',
      description: 'Issue a book to a member to track active loans and return history here.'
    });
  }
  return `
    <div class="table-responsive">
      <table>
        <thead>
          <tr>
            <th>Book</th>
            <th>Member</th>
            <th>Due Date</th>
            <th>Status</th>
            <th>Fine</th>
          </tr>
        </thead>
        <tbody>
          ${items
            .map(
              (tx) => `
              <tr>
                <td>
                  <div class="cell-primary">${escapeHtml(tx.book_title)}</div>
                  <div class="cell-secondary mono">${escapeHtml(tx.book_isbn)}</div>
                </td>
                <td>
                  <div class="cell-primary">${escapeHtml(tx.member_name)}</div>
                  <div class="cell-secondary">${escapeHtml(tx.member_code)}</div>
                </td>
                <td class="tabular">${formatDate(tx.due_date)}</td>
                <td>${statusBadge(tx.status)}</td>
                <td class="tabular">${escapeHtml(formatCurrency(tx.status === 'Returned' ? tx.fine_amount : tx.accrued_fine, sym))}</td>
              </tr>
            `
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderOverdueSection(items, sym) {
  if (!items.length) {
    return renderEmptyState({
      title: 'No overdue books',
      description: 'All currently issued books are within their return due dates.'
    });
  }
  return `
    <div class="table-responsive">
      <table>
        <thead>
          <tr>
            <th>Book & Member</th>
            <th>Due Date</th>
            <th>Overdue</th>
            <th>Est. Fine</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          ${items
            .map(
              (tx) => `
              <tr>
                <td>
                  <div class="cell-primary">${escapeHtml(tx.book_title)}</div>
                  <div class="cell-secondary">${escapeHtml(tx.member_name)} (${escapeHtml(tx.member_code)})</div>
                </td>
                <td class="tabular">${formatDate(tx.due_date)}</td>
                <td class="tabular" style="color:var(--danger);font-weight:600;">${tx.current_overdue_days}d</td>
                <td class="tabular" style="font-weight:600;">${escapeHtml(formatCurrency(tx.accrued_fine, sym))}</td>
                <td>
                  <button class="btn btn-primary btn-sm" data-return-id="${tx.id}" type="button">Return</button>
                </td>
              </tr>
            `
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderRecentBooks(books) {
  if (!books.length) {
    return renderEmptyState({
      title: 'No books added yet',
      description: 'Start building your library inventory by adding your first book.'
    });
  }
  return `
    <div class="table-responsive">
      <table>
        <thead>
          <tr>
            <th>Title & Author</th>
            <th>Category</th>
            <th>Copies</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          ${books
            .map(
              (book) => `
              <tr>
                <td>
                  <div class="cell-primary">${escapeHtml(book.title)}</div>
                  <div class="cell-secondary">${escapeHtml(book.author)}</div>
                </td>
                <td><span class="badge badge-neutral">${escapeHtml(book.category)}</span></td>
                <td class="tabular">${book.available_copies} / ${book.total_copies}</td>
                <td>${statusBadge(book.status)}</td>
              </tr>
            `
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderStudentDashboard(container, ctx, data) {
  const s = data.summary;
  const sym = data.settings.currency_symbol || '$';
  const firstName = (ctx.user?.full_name || 'Reader').trim().split(/\s+/)[0];
  const activeTx = data.my_active_transactions[0] || null;
  const popularBooks = data.popular_books || data.recently_added_books || [];
  const featuredBook = activeTx
    ? {
        title: activeTx.book_title,
        author: activeTx.book_author,
        isbn: activeTx.book_isbn,
        category: activeTx.book_category,
        subtitle: `Due ${formatDate(activeTx.due_date)} · ${activeTx.status}`,
        description:
          activeTx.current_overdue_days > 0
            ? `Currently ${activeTx.current_overdue_days} day(s) overdue. Accrued late fine: ${formatCurrency(activeTx.accrued_fine, sym)}.`
            : `Checked out on ${formatDate(activeTx.issue_date)}. Return by ${formatDate(activeTx.due_date)} to avoid late fines.`
      }
    : popularBooks[0]
    ? {
        title: popularBooks[0].title,
        author: popularBooks[0].author,
        isbn: popularBooks[0].isbn,
        category: popularBooks[0].category,
        subtitle: `${popularBooks[0].available_copies} / ${popularBooks[0].total_copies} copies available`,
        description:
          popularBooks[0].description ||
          `Published by ${popularBooks[0].publisher} (${popularBooks[0].publication_year}).`
      }
    : null;

  const dueDates = new Set(data.my_active_transactions.map((t) => t.due_date));
  const now = new Date();
  const sunday = new Date(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() - now.getUTCDay())
  );
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(sunday.getTime() + i * 86400000);
    const iso = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
      d.getUTCDate()
    ).padStart(2, '0')}`;
    return {
      label: dayNames[i],
      dateNum: d.getUTCDate(),
      isToday: iso === todayIso,
      isDue: dueDates.has(iso),
      isSun: i === 0
    };
  });

  const paletteColors = [
    'linear-gradient(155deg, #7f1d1d 0%, #450a0a 100%)',
    'linear-gradient(155deg, #0f172a 0%, #1e293b 100%)',
    'linear-gradient(155deg, #14532d 0%, #052e16 100%)',
    'linear-gradient(155deg, #78350f 0%, #451a03 100%)'
  ];

  container.innerHTML = `
    <div class="editorial-main" style="border-radius:16px;overflow:hidden;border:1px solid #e6e0d4;">
      <section class="editorial-left">
        <div class="editorial-hero" style="margin-bottom:28px;">
          <div>
            <h2 class="editorial-greeting">
              Happy reading,<br />${escapeHtml(firstName)}
            </h2>
            <p class="editorial-subcopy">
              You have <strong>${s.my_active_loans}</strong> active borrowed book(s) and <strong>${s.available_books}</strong> copies available across ${s.total_books} titles.
            </p>
            <button type="button" class="editorial-cta-pill" data-go="catalogue">
              <span>Browse Catalogue</span>
              <span>↗</span>
            </button>
          </div>

          <div class="open-book-spread" aria-hidden="true">
            <div class="open-book-page-left">
              <span style="font-size:8px;font-weight:700;letter-spacing:0.06em;color:#8b857b;text-transform:uppercase;">
                ${escapeHtml(featuredBook ? featuredBook.category : 'Library')}
              </span>
              <div class="open-book-lines">
                <span style="width:92%;"></span>
                <span style="width:86%;"></span>
                <span style="width:95%;"></span>
                <span style="width:74%;"></span>
                <span style="width:88%;"></span>
                <span style="width:80%;"></span>
                <span style="width:90%;"></span>
              </div>
            </div>
            <div class="open-book-page-right" style="background:${paletteColors[0]};">
              <span style="font-size:8px;text-transform:uppercase;letter-spacing:0.08em;color:#fca5a5;">
                ${escapeHtml(featuredBook ? featuredBook.isbn : 'Athenaeum')}
              </span>
              <div>
                <div class="editorial-serif" style="font-size:13px;font-weight:600;line-height:1.2;margin-bottom:4px;">
                  ${escapeHtml(featuredBook ? featuredBook.title : 'Explore Books')}
                </div>
                <div style="font-size:9px;opacity:0.8;">
                  ${escapeHtml(featuredBook ? featuredBook.author : 'Athenaeum')}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="editorial-section-head">
          <h3 class="editorial-section-title">Popular Now</h3>
          <button type="button" class="editorial-dots-btn" data-go="catalogue" title="Open catalogue">••</button>
        </div>

        ${
          popularBooks.length === 0
            ? renderEmptyState({
                title: 'No books in catalogue yet',
                description: 'Books added by the library administrator will appear here.'
              })
            : `
              <div class="editorial-books-row">
                ${popularBooks
                  .slice(0, 4)
                  .map(
                    (b, idx) => `
                    <button type="button" class="editorial-book-tile" data-go="catalogue">
                      <div class="editorial-book-cover" style="background:${paletteColors[idx % paletteColors.length]};color:#ffffff;">
                        <div style="font-size:9px;text-transform:uppercase;letter-spacing:0.06em;opacity:0.85;padding-left:6px;">
                          ${escapeHtml(b.category)}
                        </div>
                        <div style="padding-left:6px;">
                          <div class="editorial-serif" style="font-size:14px;font-weight:600;line-height:1.2;margin-bottom:6px;">
                            ${escapeHtml(b.title)}
                          </div>
                          <div style="font-size:10px;opacity:0.8;">${escapeHtml(b.author)}</div>
                        </div>
                      </div>
                      <div>
                        <div class="editorial-book-title">${escapeHtml(b.title)}</div>
                        <div class="editorial-book-sub">${b.available_copies}/${b.total_copies} available</div>
                      </div>
                    </button>
                  `
                  )
                  .join('')}
              </div>
            `
        }

        <div class="editorial-section-head">
          <h3 class="editorial-section-title">My Active Borrowed Books</h3>
          <button type="button" class="editorial-dots-btn" data-go="issued-books" title="View all">••</button>
        </div>
        ${
          data.my_active_transactions.length === 0
            ? `<div style="font-size:13px;color:#6b655c;padding:10px 0;">You have no books currently checked out.</div>`
            : `
              <div class="table-responsive" style="background:#ffffff;border-radius:10px;border:1px solid #e7e1d5;">
                <table>
                  <thead>
                    <tr>
                      <th>Book</th>
                      <th>Due Date</th>
                      <th>Status</th>
                      <th>Est. Fine</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${data.my_active_transactions
                      .map(
                        (tx) => `
                        <tr>
                          <td>
                            <div class="cell-primary">${escapeHtml(tx.book_title)}</div>
                            <div class="cell-secondary">${escapeHtml(tx.book_author)}</div>
                          </td>
                          <td class="tabular">${formatDate(tx.due_date)}</td>
                          <td>${statusBadge(tx.status)}</td>
                          <td class="tabular">${escapeHtml(formatCurrency(tx.accrued_fine, sym))}</td>
                        </tr>
                      `
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>
            `
        }
      </section>

      <aside class="editorial-right">
        <div class="editorial-featured-box">
          <h3 class="editorial-featured-title">
            ${escapeHtml(featuredBook ? featuredBook.title : 'Ready to Borrow')}
          </h3>
          <div class="editorial-featured-progress">
            <span class="accent">${escapeHtml(featuredBook ? featuredBook.subtitle : `${s.available_books} copies available`)}</span>
          </div>
          <p class="editorial-featured-desc">
            ${escapeHtml(featuredBook ? featuredBook.description : 'Visit the Books Catalogue to explore available books in the library.')}
          </p>
          <div class="editorial-featured-author">
            ${featuredBook ? `- ${escapeHtml(featuredBook.author)}` : ''}
          </div>
        </div>

        <div class="editorial-section-head" style="margin-bottom:12px;">
          <h3 class="editorial-section-title">Schedule Reading</h3>
          <span style="font-size:11.5px;color:#8b857b;">Due dates marked</span>
        </div>

        <div class="schedule-week-grid">
          ${weekDays
            .map(
              (d) => `
              <div class="schedule-day ${d.isToday ? 'today' : ''} ${d.isDue ? 'due' : ''} ${d.isSun ? 'sun' : ''}">
                <span>${d.label}</span>
                <strong class="tabular">${d.dateNum}</strong>
              </div>
            `
            )
            .join('')}
        </div>

        <div class="editorial-section-head" style="margin-bottom:14px;">
          <h3 class="editorial-section-title">Account Summary</h3>
        </div>
        <div class="editorial-feed-list">
          <div class="editorial-feed-item">
            <div class="editorial-feed-avatar">LN</div>
            <div style="flex:1;">
              <div class="editorial-feed-name">Active Loans: ${s.my_active_loans}</div>
              <div class="editorial-feed-quote">${s.my_overdue_loans} overdue · ${s.my_returned_loans} returned in history</div>
            </div>
          </div>
          <div class="editorial-feed-item">
            <div class="editorial-feed-avatar">FN</div>
            <div style="flex:1;">
              <div class="editorial-feed-name">Fines: ${escapeHtml(formatCurrency(s.my_accrued_fines, sym))} accrued</div>
              <div class="editorial-feed-quote">${escapeHtml(formatCurrency(s.my_paid_fines, sym))} paid on completed returns</div>
            </div>
          </div>
        </div>
      </aside>
    </div>
  `;

  container.querySelectorAll('[data-go]').forEach((btn) => {
    btn.addEventListener('click', () => ctx.navigate(btn.dataset.go));
  });
}
