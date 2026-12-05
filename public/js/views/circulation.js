import { api, ApiError } from '../api.js';
import {
  escapeHtml,
  getTodayString,
  addDays,
  formatDate,
  formatCurrency,
  statusBadge,
  showToast,
  openModal,
  closeModal,
  renderLoadingState,
  renderEmptyState
} from '../ui.js';
import { openMemberFormModal } from './members.js';

const issuedState = {
  tab: 'all',
  search: ''
};

const returnState = {
  search: ''
};

export async function renderIssueBookView(container, ctx, params = {}) {
  container.innerHTML = renderLoadingState('Loading members and available books...');
  const [booksResp, membersResp, settings] = await Promise.all([
    api.getBooks({ limit: 100, sort: 'title_asc' }),
    api.getMembers({ status: 'Active' }),
    api.getSettings()
  ]);
  ctx.syncFromSettings(settings);

  const books = booksResp.items || [];
  const availableBooks = books.filter((b) => b.available_copies > 0);
  const members = membersResp.items || [];
  const today = getTodayString();
  const defaultDays = settings.default_loan_days || 14;
  const initialDueDate = addDays(today, defaultDays);

  container.innerHTML = `
    <div class="card form-card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Issue Book to Student / Member</h2>
          <p class="card-subtitle">Select an active member and an available book. Due date is calculated automatically.</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="quickAddMemberBtn">+ New Member</button>
      </div>
      <div class="card-body">
        ${
          members.length === 0
            ? `<div class="alert alert-warning">
                <div>No active students/members found. Add a member first before issuing a book.</div>
              </div>`
            : ''
        }
        ${
          books.length > 0 && availableBooks.length === 0
            ? `<div class="alert alert-warning">
                <div>All catalogued books currently have 0 available copies.</div>
              </div>`
            : ''
        }
        <div id="issueBanner" class="hidden"></div>

        <form id="issueBookForm" novalidate>
          <div class="form-grid">
            <div class="form-group full">
              <label class="form-label" for="issue_member_id">Student / Member <span class="required">*</span></label>
              <select id="issue_member_id" name="member_id" class="form-control" required>
                <option value="">Select a student or member...</option>
                ${members
                  .map(
                    (m) =>
                      `<option value="${m.id}" ${Number(params.memberId) === m.id ? 'selected' : ''}>${escapeHtml(m.full_name)} (${escapeHtml(m.member_code)})${m.department ? ` — ${escapeHtml(m.department)}` : ''}</option>`
                  )
                  .join('')}
              </select>
              <span class="form-error" data-error-for="member_id"></span>
            </div>

            <div class="form-group full">
              <label class="form-label" for="issue_book_id">Book (Available Catalogue) <span class="required">*</span></label>
              <select id="issue_book_id" name="book_id" class="form-control" required>
                <option value="">Select an available book...</option>
                ${books
                  .map((b) => {
                    const disabled = b.available_copies <= 0 ? 'disabled' : '';
                    const selected =
                      Number(params.bookId) === b.id && b.available_copies > 0 ? 'selected' : '';
                    return `<option value="${b.id}" data-avail="${b.available_copies}" data-total="${b.total_copies}" ${disabled} ${selected}>${escapeHtml(b.title)} — ${escapeHtml(b.author)} (${b.available_copies}/${b.total_copies} available)${b.available_copies === 0 ? ' [Out of Stock]' : ''}</option>`;
                  })
                  .join('')}
              </select>
              <span class="form-hint" id="issueBookAvailHint">Only books with at least 1 available copy can be issued.</span>
              <span class="form-error" data-error-for="book_id"></span>
            </div>

            <div class="form-group">
              <label class="form-label" for="issue_date">Issue Date <span class="required">*</span></label>
              <input id="issue_date" name="issue_date" class="form-control tabular" type="date" required value="${today}" />
              <span class="form-error" data-error-for="issue_date"></span>
            </div>

            <div class="form-group">
              <label class="form-label" for="issue_loan_days">Loan Period (Days)</label>
              <input id="issue_loan_days" name="loan_days" class="form-control tabular" type="number" min="1" max="365" value="${defaultDays}" />
              <span class="form-hint">Default policy: ${defaultDays} days.</span>
              <span class="form-error" data-error-for="loan_days"></span>
            </div>

            <div class="form-group full">
              <label class="form-label" for="issue_due_date">Expected Return Date (Auto-calculated) <span class="required">*</span></label>
              <input id="issue_due_date" name="due_date" class="form-control tabular" type="date" required value="${initialDueDate}" />
              <span class="form-hint" id="issueDueHint">Late fine after due date: ${escapeHtml(formatCurrency(settings.fine_per_day, settings.currency_symbol))}/day</span>
              <span class="form-error" data-error-for="due_date"></span>
            </div>

            <div class="form-group full">
              <label class="form-label" for="issue_notes">Notes <span style="color:var(--text-muted);font-weight:400;">(Optional)</span></label>
              <input id="issue_notes" name="notes" class="form-control" type="text" maxlength="300" placeholder="Optional condition note or remarks..." />
            </div>
          </div>

          <div class="form-actions">
            <button type="button" class="btn btn-secondary" id="issueCancelBtn">Cancel</button>
            <button type="submit" class="btn btn-primary" id="issueSubmitBtn">Confirm & Issue Book</button>
          </div>
        </form>
      </div>
    </div>
  `;

  const form = container.querySelector('#issueBookForm');
  const issueDateInput = form.querySelector('#issue_date');
  const loanDaysInput = form.querySelector('#issue_loan_days');
  const dueDateInput = form.querySelector('#issue_due_date');
  const bookSelect = form.querySelector('#issue_book_id');
  const submitBtn = form.querySelector('#issueSubmitBtn');
  const banner = container.querySelector('#issueBanner');

  function recalculateDueDate() {
    const base = issueDateInput.value;
    const days = Number(loanDaysInput.value);
    if (base && Number.isInteger(days) && days >= 1) {
      dueDateInput.value = addDays(base, days);
    }
  }

  issueDateInput.addEventListener('change', recalculateDueDate);
  loanDaysInput.addEventListener('input', recalculateDueDate);

  container.querySelector('#quickAddMemberBtn').addEventListener('click', () => {
    openMemberFormModal(null, () => renderIssueBookView(container, ctx, params));
  });

  container.querySelector('#issueCancelBtn').addEventListener('click', () => {
    ctx.navigate('catalogue');
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    banner.className = 'hidden';
    clearErrors(form);

    const memberId = Number(form.member_id.value);
    const bookId = Number(form.book_id.value);
    const issueDate = form.issue_date.value;
    const dueDate = form.due_date.value;
    const loanDays = Number(form.loan_days.value);
    const notes = form.notes.value.trim();

    const errors = {};
    if (!memberId) errors.member_id = 'Please select a student or member.';
    if (!bookId) errors.book_id = 'Please select an available book.';
    if (!issueDate) errors.issue_date = 'Issue date is required.';
    if (!dueDate) errors.due_date = 'Expected return date is required.';
    else if (issueDate && dueDate < issueDate) {
      errors.due_date = 'Expected return date cannot be before issue date.';
    }

    const selectedOpt = bookSelect.options[bookSelect.selectedIndex];
    if (selectedOpt && selectedOpt.dataset.avail !== undefined) {
      const avail = Number(selectedOpt.dataset.avail);
      if (avail <= 0) {
        errors.book_id = 'Cannot issue book: 0 copies are available.';
      }
    }

    if (Object.keys(errors).length > 0) {
      applyErrors(form, errors);
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Issuing Book...';

    try {
      const tx = await api.issueBook({
        member_id: memberId,
        book_id: bookId,
        issue_date: issueDate,
        due_date: dueDate,
        loan_days: loanDays,
        notes
      });
      showToast(
        'Book issued',
        `"${tx.book_title}" issued to ${tx.member_name}. Due ${formatDate(tx.due_date)}.`,
        'success'
      );
      await ctx.refreshBadges();
      renderIssueBookView(container, ctx);
    } catch (err) {
      if (err instanceof ApiError && err.details) {
        applyErrors(form, err.details);
      }
      banner.className = 'alert alert-danger';
      banner.textContent = err.message;
      showToast('Issue failed', err.message, 'error');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Confirm & Issue Book';
    }
  });
}

export async function renderIssuedBooksView(container, ctx) {
  container.innerHTML = renderLoadingState('Loading circulation records...');
  const [txResp, settings] = await Promise.all([
    api.getTransactions({
      status: issuedState.tab === 'all' ? '' : issuedState.tab,
      search: issuedState.search
    }),
    api.getSettings()
  ]);
  ctx.syncFromSettings(settings);

  const items = txResp.items || [];
  const sym = settings.currency_symbol || '$';

  container.innerHTML = `
    <div class="toolbar">
      <div class="tabs" role="tablist" aria-label="Filter transactions by status">
        ${['all', 'Issued', 'Overdue', 'Returned']
          .map(
            (tab) => `
            <button
              type="button"
              class="tab-btn ${issuedState.tab === tab ? 'active' : ''}"
              data-tab="${tab}"
            >${tab === 'all' ? 'All Records' : tab}</button>
          `
          )
          .join('')}
      </div>

      <div class="toolbar-filters" style="justify-content:flex-end;">
        <input
          id="issuedSearchInput"
          class="form-control toolbar-search"
          type="search"
          placeholder="Search by book, ISBN, or student..."
          value="${escapeHtml(issuedState.search)}"
        />
        ${
          ctx.isAdmin()
            ? `<button class="btn btn-primary btn-sm" id="issuedGoIssueBtn" type="button">+ Issue Book</button>`
            : ''
        }
      </div>
    </div>

    <div class="card">
      ${
        items.length === 0
          ? renderEmptyState({
              title: 'No circulation transactions found',
              description:
                issuedState.tab !== 'all' || issuedState.search
                  ? 'No transactions match the selected status filter or search query.'
                  : ctx.isAdmin()
                  ? 'Issue a book to a student or member to view circulation records here.'
                  : 'You do not have any borrowed book records yet.',
              actionHtml: ctx.isAdmin()
                ? `<button class="btn btn-primary btn-sm" id="emptyIssueBtn" type="button">Issue a Book</button>`
                : ''
            })
          : `
            <div class="table-responsive">
              <table>
                <thead>
                  <tr>
                    <th>Book Details</th>
                    <th>Student / Member</th>
                    <th>Issue Date</th>
                    <th>Due Date</th>
                    <th>Return Date</th>
                    <th>Status</th>
                    <th>Late Fine</th>
                    ${ctx.isAdmin() ? '<th>Action</th>' : ''}
                  </tr>
                </thead>
                <tbody>
                  ${items
                    .map((tx) => {
                      const isReturned = tx.status === 'Returned';
                      const fineVal = isReturned ? tx.fine_amount : tx.accrued_fine;
                      return `
                        <tr>
                          <td>
                            <div class="cell-primary">${escapeHtml(tx.book_title)}</div>
                            <div class="cell-secondary">${escapeHtml(tx.book_author)} · <span class="mono">${escapeHtml(tx.book_isbn)}</span></div>
                          </td>
                          <td>
                            <div class="cell-primary">${escapeHtml(tx.member_name)}</div>
                            <div class="cell-secondary">${escapeHtml(tx.member_code)}${tx.member_department ? ` · ${escapeHtml(tx.member_department)}` : ''}</div>
                          </td>
                          <td class="tabular">${formatDate(tx.issue_date)}</td>
                          <td class="tabular">${formatDate(tx.due_date)}</td>
                          <td class="tabular">${tx.actual_return_date ? formatDate(tx.actual_return_date) : '—'}</td>
                          <td>
                            ${statusBadge(tx.status)}
                            ${
                              tx.current_overdue_days > 0
                                ? `<div class="cell-secondary" style="color:var(--danger);font-weight:500;">${tx.current_overdue_days} day(s) late</div>`
                                : ''
                            }
                          </td>
                          <td class="tabular" style="font-weight:${fineVal > 0 ? '600' : '400'};color:${fineVal > 0 ? 'var(--danger)' : 'var(--text-secondary)'};">
                            ${escapeHtml(formatCurrency(fineVal, sym))}
                          </td>
                          ${
                            ctx.isAdmin()
                              ? `<td>
                                  ${
                                    isReturned
                                      ? `<span class="cell-secondary">Completed</span>`
                                      : `<button class="btn btn-primary btn-sm" data-return-tx="${tx.id}" type="button">Return Book</button>`
                                  }
                                </td>`
                              : ''
                          }
                        </tr>
                      `;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>
          `
      }
    </div>
  `;

  container.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      issuedState.tab = btn.dataset.tab;
      renderIssuedBooksView(container, ctx);
    });
  });

  let timer;
  container.querySelector('#issuedSearchInput').addEventListener('input', (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      issuedState.search = e.target.value.trim();
      renderIssuedBooksView(container, ctx);
    }, 250);
  });

  const goIssueBtn = container.querySelector('#issuedGoIssueBtn');
  if (goIssueBtn) {
    goIssueBtn.addEventListener('click', () => {
      ctx.navigate('issue-book');
    });
  }

  const emptyIssue = container.querySelector('#emptyIssueBtn');
  if (emptyIssue) {
    emptyIssue.addEventListener('click', () => ctx.navigate('issue-book'));
  }

  container.querySelectorAll('[data-return-tx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openReturnConfirmationModal(Number(btn.dataset.returnTx), ctx, () =>
        renderIssuedBooksView(container, ctx)
      );
    });
  });
}

export async function renderReturnBooksView(container, ctx) {
  container.innerHTML = renderLoadingState('Loading active issued books...');
  const [txResp, settings] = await Promise.all([
    api.getTransactions({ status: 'active', search: returnState.search }),
    api.getSettings()
  ]);
  ctx.syncFromSettings(settings);

  const items = txResp.items || [];
  const sym = settings.currency_symbol || '$';

  container.innerHTML = `
    <div class="alert alert-info">
      <div>
        <strong>Late Fine Policy:</strong> Overdue returns accrue
        <strong>${escapeHtml(formatCurrency(settings.fine_per_day, sym))} per day</strong> past the due date
        (<span class="mono">Late Fine = Overdue Days × Fine Per Day</span>). On-time returns incur zero fine.
      </div>
    </div>

    <div class="toolbar">
      <div class="toolbar-filters">
        <input
          id="returnSearchInput"
          class="form-control toolbar-search"
          type="search"
          placeholder="Search active loans by book title, ISBN, or student name..."
          value="${escapeHtml(returnState.search)}"
        />
      </div>
      <div style="font-size:13px;color:var(--text-muted);" class="tabular">
        ${items.length} active loan${items.length === 1 ? '' : 's'} pending return
      </div>
    </div>

    <div class="card">
      ${
        items.length === 0
          ? renderEmptyState({
              title: returnState.search ? 'No matching active loans' : 'All books have been returned',
              description: returnState.search
                ? 'No currently issued books match your search query.'
                : 'There are no pending issued or overdue books awaiting return.'
            })
          : `
            <div class="table-responsive">
              <table>
                <thead>
                  <tr>
                    <th>Book</th>
                    <th>Student / Member</th>
                    <th>Issued</th>
                    <th>Due Date</th>
                    <th>Status</th>
                    <th>Overdue Days</th>
                    <th>Calculated Fine</th>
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
                          <div class="cell-secondary mono">${escapeHtml(tx.book_isbn)}</div>
                        </td>
                        <td>
                          <div class="cell-primary">${escapeHtml(tx.member_name)}</div>
                          <div class="cell-secondary">${escapeHtml(tx.member_code)}</div>
                        </td>
                        <td class="tabular">${formatDate(tx.issue_date)}</td>
                        <td class="tabular">${formatDate(tx.due_date)}</td>
                        <td>${statusBadge(tx.status)}</td>
                        <td class="tabular" style="color:${tx.current_overdue_days > 0 ? 'var(--danger)' : 'var(--text-muted)'};font-weight:${tx.current_overdue_days > 0 ? '600' : '400'};">
                          ${tx.current_overdue_days}
                        </td>
                        <td class="tabular" style="font-weight:600;color:${tx.accrued_fine > 0 ? 'var(--danger)' : 'var(--success)'};">
                          ${escapeHtml(formatCurrency(tx.accrued_fine, sym))}
                        </td>
                        <td>
                          <button class="btn btn-primary btn-sm" data-process-return="${tx.id}" type="button">
                            Process Return
                          </button>
                        </td>
                      </tr>
                    `
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          `
      }
    </div>
  `;

  let timer;
  container.querySelector('#returnSearchInput').addEventListener('input', (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      returnState.search = e.target.value.trim();
      renderReturnBooksView(container, ctx);
    }, 250);
  });

  container.querySelectorAll('[data-process-return]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openReturnConfirmationModal(Number(btn.dataset.processReturn), ctx, () =>
        renderReturnBooksView(container, ctx)
      );
    });
  });
}

export async function openReturnConfirmationModal(txId, ctx, onReturned) {
  const today = getTodayString();
  openModal({
    title: 'Confirm Book Return',
    bodyHtml: renderLoadingState('Calculating return and fine details...')
  });

  try {
    const [preview, settings] = await Promise.all([
      api.getReturnPreview(txId, today),
      api.getSettings()
    ]);
    const sym = settings.currency_symbol || '$';

    openModal({
      title: 'Confirm Book Return',
      bodyHtml: `
        <div class="detail-grid" style="margin-bottom:16px;">
          <div class="detail-item">
            <span class="detail-label">Book Title</span>
            <span class="detail-value">${escapeHtml(preview.book_title)}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Student / Member</span>
            <span class="detail-value">${escapeHtml(preview.member_name)} (${escapeHtml(preview.member_code)})</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Issue Date</span>
            <span class="detail-value tabular">${formatDate(preview.issue_date)}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Due Date</span>
            <span class="detail-value tabular">${formatDate(preview.due_date)}</span>
          </div>
        </div>

        <form id="returnConfirmForm">
          <div class="form-grid" style="margin-bottom:14px;">
            <div class="form-group">
              <label class="form-label" for="return_date_input">Actual Return Date <span class="required">*</span></label>
              <input id="return_date_input" name="return_date" type="date" class="form-control tabular" min="${preview.issue_date}" value="${preview.return_date}" required />
            </div>
            <div class="form-group">
              <label class="form-label" for="return_notes_input">Return Remarks (Optional)</label>
              <input id="return_notes_input" name="notes" type="text" class="form-control" maxlength="300" placeholder="Book condition notes..." />
            </div>
          </div>

          <div id="returnFineBreakdown" class="summary-box">
            ${renderFineBreakdownHtml(preview, sym)}
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary" id="cancelReturnBtn">Cancel</button>
        <button type="submit" form="returnConfirmForm" class="btn btn-primary" id="confirmReturnBtn">Confirm Return</button>
      `,
      onMount: ({ body, footer }) => {
        footer.querySelector('#cancelReturnBtn').addEventListener('click', closeModal);
        const dateInput = body.querySelector('#return_date_input');
        const breakdownEl = body.querySelector('#returnFineBreakdown');
        const confirmBtn = footer.querySelector('#confirmReturnBtn');
        const form = body.querySelector('#returnConfirmForm');

        dateInput.addEventListener('change', async () => {
          if (!dateInput.value) return;
          try {
            const updatedPreview = await api.getReturnPreview(txId, dateInput.value);
            breakdownEl.innerHTML = renderFineBreakdownHtml(updatedPreview, sym);
            confirmBtn.disabled = false;
          } catch (err) {
            breakdownEl.innerHTML = `<div style="color:var(--danger);font-size:13px;">${escapeHtml(err.message)}</div>`;
            confirmBtn.disabled = true;
          }
        });

        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          confirmBtn.disabled = true;
          confirmBtn.textContent = 'Processing...';
          try {
            const result = await api.returnBook(txId, {
              return_date: dateInput.value,
              notes: body.querySelector('#return_notes_input').value.trim()
            });
            closeModal();
            showToast(
              'Book returned',
              result.fine_amount > 0
                ? `"${result.book_title}" returned with ${formatCurrency(result.fine_amount, sym)} late fine.`
                : `"${result.book_title}" returned on time with no late fine.`,
              'success'
            );
            await ctx.refreshBadges();
            if (typeof onReturned === 'function') onReturned();
          } catch (err) {
            showToast('Return failed', err.message, 'error');
            confirmBtn.disabled = false;
            confirmBtn.textContent = 'Confirm Return';
          }
        });
      }
    });
  } catch (err) {
    closeModal();
    showToast('Unable to preview return', err.message, 'error');
  }
}

function renderFineBreakdownHtml(preview, sym) {
  return `
    <div class="summary-row">
      <span>Overdue Days</span>
      <strong class="tabular" style="color:${preview.overdue_days > 0 ? 'var(--danger)' : 'var(--success)'};">
        ${preview.overdue_days} day(s)
      </strong>
    </div>
    <div class="summary-row">
      <span>Configured Fine Per Day</span>
      <span class="tabular">${escapeHtml(formatCurrency(preview.fine_per_day, sym))}</span>
    </div>
    <div class="summary-row total">
      <span>Total Late Fine (${preview.overdue_days} × ${escapeHtml(formatCurrency(preview.fine_per_day, sym))})</span>
      <span class="tabular" style="color:${preview.fine_amount > 0 ? 'var(--danger)' : 'var(--success)'};">
        ${escapeHtml(formatCurrency(preview.fine_amount, sym))}
      </span>
    </div>
  `;
}

function clearErrors(form) {
  form.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
  form.querySelectorAll('[data-error-for]').forEach((el) => (el.textContent = ''));
}

function applyErrors(form, errors) {
  clearErrors(form);
  for (const [field, msg] of Object.entries(errors)) {
    const input = form.querySelector(`[name="${field}"]`);
    const errEl = form.querySelector(`[data-error-for="${field}"]`);
    if (input) input.classList.add('is-invalid');
    if (errEl) errEl.textContent = msg;
  }
}
