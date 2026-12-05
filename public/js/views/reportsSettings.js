import { api, ApiError } from '../api.js';
import {
  escapeHtml,
  formatCurrency,
  formatDate,
  statusBadge,
  showToast,
  renderLoadingState,
  renderEmptyState,
  downloadCsv
} from '../ui.js';
import { openBookDetailsModal } from './books.js';

export async function renderReportsView(container, ctx) {
  container.innerHTML = renderLoadingState('Generating library reports...');
  const data = await api.getReports();
  ctx.syncFromSettings(data.settings, data.summary);

  const s = data.summary;
  const sym = data.settings.currency_symbol || '$';

  container.innerHTML = `
    <div class="toolbar">
      <div>
        <h2 class="card-title" style="margin:0;">Library Circulation & Inventory Reports</h2>
        <p class="card-subtitle">Real-time operational analytics and downloadable CSV exports</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button id="exportBooksCsvBtn" class="btn btn-secondary btn-sm" type="button">Export Books CSV</button>
        <button id="exportTxCsvBtn" class="btn btn-primary btn-sm" type="button">Export Transactions CSV</button>
      </div>
    </div>

    <div class="dashboard-grid-equal">
      <section class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Most Borrowed Books</h3>
            <p class="card-subtitle">Top titles ranked by total circulation count</p>
          </div>
        </div>
        ${
          data.top_borrowed_books.length === 0
            ? renderEmptyState({
                title: 'No circulation data yet',
                description: 'Borrowing statistics will appear once books are issued.'
              })
            : `
              <div class="table-responsive">
                <table>
                  <thead>
                    <tr>
                      <th>Book</th>
                      <th>Category</th>
                      <th>Available</th>
                      <th>Times Borrowed</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${data.top_borrowed_books
                      .map(
                        (b) => `
                        <tr>
                          <td>
                            <div class="cell-primary">${escapeHtml(b.title)}</div>
                            <div class="cell-secondary">${escapeHtml(b.author)}</div>
                          </td>
                          <td><span class="badge badge-neutral">${escapeHtml(b.category)}</span></td>
                          <td class="tabular">${b.available_copies} / ${b.total_copies}</td>
                          <td class="tabular"><strong>${b.borrow_count}</strong></td>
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

      <section class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Most Active Members</h3>
            <p class="card-subtitle">Students/members ranked by total books borrowed</p>
          </div>
        </div>
        ${
          data.top_members.length === 0
            ? renderEmptyState({
                title: 'No member activity yet',
                description: 'Member borrowing rankings appear after issuing books.'
              })
            : `
              <div class="table-responsive">
                <table>
                  <thead>
                    <tr>
                      <th>Member</th>
                      <th>Active Loans</th>
                      <th>Total Borrowed</th>
                      <th>Fines Paid</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${data.top_members
                      .map(
                        (m) => `
                        <tr>
                          <td>
                            <div class="cell-primary">${escapeHtml(m.full_name)}</div>
                            <div class="cell-secondary">${escapeHtml(m.member_code)}</div>
                          </td>
                          <td class="tabular">${m.active_loans}</td>
                          <td class="tabular"><strong>${m.total_borrowed}</strong></td>
                          <td class="tabular">${escapeHtml(formatCurrency(m.total_fines, sym))}</td>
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
    </div>

    <div class="dashboard-grid-equal">
      <section class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Category Inventory Breakdown</h3>
            <p class="card-subtitle">${s.total_books} unique titles across ${data.category_breakdown.length} categories</p>
          </div>
        </div>
        ${
          data.category_breakdown.length === 0
            ? renderEmptyState({
                title: 'No categories yet',
                description: 'Add books to populate category breakdowns.'
              })
            : `
              <div class="table-responsive">
                <table>
                  <thead>
                    <tr>
                      <th>Category</th>
                      <th>Titles</th>
                      <th>Total Copies</th>
                      <th>Available</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${data.category_breakdown
                      .map(
                        (c) => `
                        <tr>
                          <td class="cell-primary">${escapeHtml(c.category)}</td>
                          <td class="tabular">${c.title_count}</td>
                          <td class="tabular">${c.total_copies}</td>
                          <td class="tabular">${c.available_copies}</td>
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

      <section class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Overdue & Late Fine Ledger</h3>
            <p class="card-subtitle">Total collected fines: ${escapeHtml(formatCurrency(s.total_fine_collected, sym))}</p>
          </div>
        </div>
        ${
          data.fine_transactions.length === 0
            ? renderEmptyState({
                title: 'No fines or overdue records',
                description: 'Late return fines and overdue accounts will be listed here.'
              })
            : `
              <div class="table-responsive">
                <table>
                  <thead>
                    <tr>
                      <th>Book & Member</th>
                      <th>Due Date</th>
                      <th>Status</th>
                      <th>Overdue</th>
                      <th>Fine</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${data.fine_transactions
                      .map((tx) => {
                        const fineVal = tx.status === 'Returned' ? tx.fine_amount : tx.accrued_fine;
                        return `
                          <tr>
                            <td>
                              <div class="cell-primary">${escapeHtml(tx.book_title)}</div>
                              <div class="cell-secondary">${escapeHtml(tx.member_name)} (${escapeHtml(tx.member_code)})</div>
                            </td>
                            <td class="tabular">${formatDate(tx.due_date)}</td>
                            <td>${statusBadge(tx.status)}</td>
                            <td class="tabular">${tx.current_overdue_days}d</td>
                            <td class="tabular" style="font-weight:600;color:var(--danger);">${escapeHtml(formatCurrency(fineVal, sym))}</td>
                          </tr>
                        `;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>
            `
        }
      </section>
    </div>
  `;

  container.querySelector('#exportBooksCsvBtn').addEventListener('click', async () => {
    const resp = await api.getBooks({ limit: 100 });
    downloadCsv(
      'library-books.csv',
      ['ID', 'Title', 'Author', 'ISBN', 'Category', 'Publisher', 'Year', 'Total Copies', 'Available Copies', 'Status'],
      resp.items.map((b) => [
        b.id,
        b.title,
        b.author,
        b.isbn,
        b.category,
        b.publisher,
        b.publication_year,
        b.total_copies,
        b.available_copies,
        b.status
      ])
    );
    showToast('Export complete', 'Downloaded library-books.csv.', 'success');
  });

  container.querySelector('#exportTxCsvBtn').addEventListener('click', async () => {
    const resp = await api.getTransactions();
    downloadCsv(
      'library-transactions.csv',
      ['Transaction ID', 'Book Title', 'ISBN', 'Member Name', 'Member ID', 'Issue Date', 'Due Date', 'Return Date', 'Status', 'Overdue Days', 'Fine Amount'],
      resp.items.map((t) => [
        t.id,
        t.book_title,
        t.book_isbn,
        t.member_name,
        t.member_code,
        t.issue_date,
        t.due_date,
        t.actual_return_date || '',
        t.status,
        t.current_overdue_days,
        t.status === 'Returned' ? t.fine_amount : t.accrued_fine
      ])
    );
    showToast('Export complete', 'Downloaded library-transactions.csv.', 'success');
  });
}

export async function renderSettingsView(container, ctx) {
  container.innerHTML = renderLoadingState('Loading library settings...');
  const settings = await api.getSettings();
  ctx.syncFromSettings(settings);

  container.innerHTML = `
    <div class="card form-card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Library Circulation & System Settings</h2>
          <p class="card-subtitle">Configure late fine rates, default loan periods, and borrowing limits</p>
        </div>
      </div>
      <div class="card-body">
        <div id="settingsBanner" class="hidden"></div>
        <form id="settingsForm" novalidate>
          <div class="form-grid">
            <div class="form-group">
              <label class="form-label" for="set_library_name">Library Name <span class="required">*</span></label>
              <input id="set_library_name" name="library_name" class="form-control" type="text" required maxlength="120" value="${escapeHtml(settings.library_name)}" />
              <span class="form-error" data-error-for="library_name"></span>
            </div>

            <div class="form-group">
              <label class="form-label" for="set_currency">Currency Symbol <span class="required">*</span></label>
              <input id="set_currency" name="currency_symbol" class="form-control" type="text" required maxlength="5" value="${escapeHtml(settings.currency_symbol)}" />
              <span class="form-error" data-error-for="currency_symbol"></span>
            </div>

            <div class="form-group">
              <label class="form-label" for="set_fine_per_day">Late Fine Per Overdue Day <span class="required">*</span></label>
              <input id="set_fine_per_day" name="fine_per_day" class="form-control tabular" type="number" required min="0" max="1000" step="0.25" value="${settings.fine_per_day}" />
              <span class="form-hint">Applied via Late Fine = Overdue Days × Fine Per Day.</span>
              <span class="form-error" data-error-for="fine_per_day"></span>
            </div>

            <div class="form-group">
              <label class="form-label" for="set_loan_days">Default Loan Period (Days) <span class="required">*</span></label>
              <input id="set_loan_days" name="default_loan_days" class="form-control tabular" type="number" required min="1" max="365" step="1" value="${settings.default_loan_days}" />
              <span class="form-hint">Used to auto-calculate expected return date when issuing books.</span>
              <span class="form-error" data-error-for="default_loan_days"></span>
            </div>

            <div class="form-group">
              <label class="form-label" for="set_max_books">Max Active Books Per Member <span class="required">*</span></label>
              <input id="set_max_books" name="max_books_per_member" class="form-control tabular" type="number" required min="1" max="50" step="1" value="${settings.max_books_per_member}" />
              <span class="form-error" data-error-for="max_books_per_member"></span>
            </div>
          </div>

          <div class="form-actions">
            <button type="submit" class="btn btn-primary" id="saveSettingsBtn">Save Settings</button>
          </div>
        </form>
      </div>
    </div>
  `;

  const form = container.querySelector('#settingsForm');
  const saveBtn = container.querySelector('#saveSettingsBtn');
  const banner = container.querySelector('#settingsBanner');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    form.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
    form.querySelectorAll('[data-error-for]').forEach((el) => (el.textContent = ''));
    banner.className = 'hidden';

    const payload = {
      library_name: form.library_name.value.trim(),
      currency_symbol: form.currency_symbol.value.trim(),
      fine_per_day: Number(form.fine_per_day.value),
      default_loan_days: Number(form.default_loan_days.value),
      max_books_per_member: Number(form.max_books_per_member.value)
    };

    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';
    try {
      const updated = await api.updateSettings(payload);
      ctx.syncFromSettings(updated);
      banner.className = 'alert alert-success';
      banner.textContent = 'Library settings updated and applied across circulation workflows.';
      showToast('Settings saved', 'Circulation rules updated.', 'success');
    } catch (err) {
      if (err instanceof ApiError && err.details) {
        for (const [field, msg] of Object.entries(err.details)) {
          const inp = form.querySelector(`[name="${field}"]`);
          const errEl = form.querySelector(`[data-error-for="${field}"]`);
          if (inp) inp.classList.add('is-invalid');
          if (errEl) errEl.textContent = msg;
        }
      }
      banner.className = 'alert alert-danger';
      banner.textContent = err.message;
      showToast('Save failed', err.message, 'error');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save Settings';
    }
  });
}

export async function renderSearchResultsView(container, ctx, params = {}) {
  const q = String(params.q || '').trim();
  if (!q) {
    container.innerHTML = `<div class="card">${renderEmptyState({
      title: 'Enter a search term',
      description: 'Search by book title, author, ISBN, category, or student/member name using the top search bar.'
    })}</div>`;
    return;
  }

  container.innerHTML = renderLoadingState(`Searching for "${q}"...`);
  const results = await api.globalSearch(q);
  const totalMatches =
    results.books.length + results.members.length + results.transactions.length;

  if (totalMatches === 0) {
    container.innerHTML = `<div class="card">${renderEmptyState({
      title: `No results found for "${q}"`,
      description: 'No books, authors, ISBNs, categories, or students matched your search query.',
      actionHtml: `<button class="btn btn-secondary btn-sm" id="searchBackDashBtn" type="button">Back to Dashboard</button>`
    })}</div>`;
    container
      .querySelector('#searchBackDashBtn')
      .addEventListener('click', () => ctx.navigate('dashboard'));
    return;
  }

  container.innerHTML = `
    <div style="margin-bottom:16px;font-size:13px;color:var(--text-secondary);">
      Found <strong>${totalMatches}</strong> matching result(s) for "<strong>${escapeHtml(q)}</strong>"
    </div>

    ${
      results.books.length > 0
        ? `
          <section class="card" style="margin-bottom:20px;">
            <div class="card-header">
              <h2 class="card-title">Books (${results.books.length})</h2>
            </div>
            <div class="table-responsive">
              <table>
                <thead>
                  <tr>
                    <th>Title & Author</th>
                    <th>ISBN</th>
                    <th>Category</th>
                    <th>Available</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  ${results.books
                    .map(
                      (b) => `
                      <tr>
                        <td>
                          <div class="cell-primary">${escapeHtml(b.title)}</div>
                          <div class="cell-secondary">${escapeHtml(b.author)}</div>
                        </td>
                        <td class="mono">${escapeHtml(b.isbn)}</td>
                        <td><span class="badge badge-neutral">${escapeHtml(b.category)}</span></td>
                        <td class="tabular">${b.available_copies} / ${b.total_copies}</td>
                        <td>${statusBadge(b.status)}</td>
                        <td><button class="btn btn-secondary btn-sm" data-search-book="${b.id}" type="button">View Details</button></td>
                      </tr>
                    `
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </section>
        `
        : ''
    }

    ${
      results.members.length > 0
        ? `
          <section class="card" style="margin-bottom:20px;">
            <div class="card-header">
              <h2 class="card-title">Students / Members (${results.members.length})</h2>
            </div>
            <div class="table-responsive">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Member ID</th>
                    <th>Department</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  ${results.members
                    .map(
                      (m) => `
                      <tr>
                        <td>
                          <div class="cell-primary">${escapeHtml(m.full_name)}</div>
                          <div class="cell-secondary">${escapeHtml(m.email)}</div>
                        </td>
                        <td class="mono">${escapeHtml(m.member_code)}</td>
                        <td>${escapeHtml(m.department || '—')}</td>
                        <td>${statusBadge(m.status)}</td>
                      </tr>
                    `
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </section>
        `
        : ''
    }

    ${
      results.transactions.length > 0
        ? `
          <section class="card">
            <div class="card-header">
              <h2 class="card-title">Related Transactions (${results.transactions.length})</h2>
            </div>
            <div class="table-responsive">
              <table>
                <thead>
                  <tr>
                    <th>Book</th>
                    <th>Member</th>
                    <th>Issued</th>
                    <th>Due Date</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  ${results.transactions
                    .map(
                      (tx) => `
                      <tr>
                        <td>${escapeHtml(tx.book_title)}</td>
                        <td>${escapeHtml(tx.member_name)} (${escapeHtml(tx.member_code)})</td>
                        <td class="tabular">${formatDate(tx.issue_date)}</td>
                        <td class="tabular">${formatDate(tx.due_date)}</td>
                        <td>${statusBadge(tx.status)}</td>
                      </tr>
                    `
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </section>
        `
        : ''
    }
  `;

  container.querySelectorAll('[data-search-book]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openBookDetailsModal(Number(btn.dataset.searchBook), ctx, () =>
        renderSearchResultsView(container, ctx, params)
      );
    });
  });
}
