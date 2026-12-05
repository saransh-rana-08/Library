import { api, ApiError } from '../api.js';
import {
  escapeHtml,
  validateIsbnClient,
  getBookCoverTheme,
  getBookMonogram,
  statusBadge,
  showToast,
  openModal,
  closeModal,
  confirmDialog,
  renderLoadingState,
  renderEmptyState
} from '../ui.js';

const SUGGESTED_CATEGORIES = [
  'Computer Science',
  'Software Engineering',
  'Literature & Fiction',
  'Science & Mathematics',
  'History & Biography',
  'Business & Economics',
  'Philosophy & Psychology',
  'Reference & Textbooks'
];

const catalogueState = {
  viewMode: 'cards',
  page: 1,
  limit: 8,
  search: '',
  category: 'all',
  availability: '',
  sort: 'newest'
};

export async function renderCatalogueView(container, ctx) {
  container.innerHTML = renderLoadingState('Loading books catalogue...');

  const [booksResp, catResp] = await Promise.all([
    api.getBooks({
      page: catalogueState.page,
      limit: catalogueState.limit,
      search: catalogueState.search,
      category: catalogueState.category === 'all' ? '' : catalogueState.category,
      availability: catalogueState.availability,
      sort: catalogueState.sort
    }),
    api.getCategories()
  ]);

  const books = booksResp.items;
  const pagination = booksResp.pagination;
  const categories = catResp.categories || [];

  container.innerHTML = `
    <div class="toolbar">
      <div class="toolbar-filters">
        <input
          id="catSearchInput"
          class="form-control toolbar-search"
          type="search"
          placeholder="Filter by title, author, ISBN..."
          value="${escapeHtml(catalogueState.search)}"
        />
        <select id="catCategorySelect" class="form-control" aria-label="Filter by category">
          <option value="all">All Categories</option>
          ${categories
            .map(
              (c) =>
                `<option value="${escapeHtml(c)}" ${catalogueState.category === c ? 'selected' : ''}>${escapeHtml(c)}</option>`
            )
            .join('')}
        </select>
        <select id="catAvailabilitySelect" class="form-control" aria-label="Filter by availability">
          <option value="" ${catalogueState.availability === '' ? 'selected' : ''}>All Statuses</option>
          <option value="available" ${catalogueState.availability === 'available' ? 'selected' : ''}>Available</option>
          <option value="unavailable" ${catalogueState.availability === 'unavailable' ? 'selected' : ''}>Out of Stock</option>
        </select>
        <select id="catSortSelect" class="form-control" aria-label="Sort books">
          <option value="newest" ${catalogueState.sort === 'newest' ? 'selected' : ''}>Recently Added</option>
          <option value="title_asc" ${catalogueState.sort === 'title_asc' ? 'selected' : ''}>Title (A–Z)</option>
          <option value="title_desc" ${catalogueState.sort === 'title_desc' ? 'selected' : ''}>Title (Z–A)</option>
          <option value="author_asc" ${catalogueState.sort === 'author_asc' ? 'selected' : ''}>Author (A–Z)</option>
          <option value="year_desc" ${catalogueState.sort === 'year_desc' ? 'selected' : ''}>Year (Newest)</option>
          <option value="year_asc" ${catalogueState.sort === 'year_asc' ? 'selected' : ''}>Year (Oldest)</option>
          <option value="available_desc" ${catalogueState.sort === 'available_desc' ? 'selected' : ''}>Most Available</option>
          <option value="available_asc" ${catalogueState.sort === 'available_asc' ? 'selected' : ''}>Least Available</option>
        </select>
      </div>

      <div style="display:flex;align-items:center;gap:10px;">
        <div class="view-toggle" role="group" aria-label="View mode">
          <button
            type="button"
            class="view-toggle-btn ${catalogueState.viewMode === 'cards' ? 'active' : ''}"
            data-mode="cards"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/>
              <rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>
            </svg>
            Cards
          </button>
          <button
            type="button"
            class="view-toggle-btn ${catalogueState.viewMode === 'list' ? 'active' : ''}"
            data-mode="list"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>
            </svg>
            List
          </button>
        </div>
        ${
          ctx.isAdmin()
            ? `<button id="catAddBookBtn" class="btn btn-primary btn-sm" type="button">+ Add Book</button>`
            : ''
        }
      </div>
    </div>

    ${
      books.length === 0
        ? `<div class="card">${renderEmptyState({
            title:
              catalogueState.search || catalogueState.category !== 'all' || catalogueState.availability
                ? 'No books match your filters'
                : 'Your library catalogue is empty',
            description:
              catalogueState.search || catalogueState.category !== 'all' || catalogueState.availability
                ? 'Try clearing your search query or adjusting the category and status filters.'
                : ctx.isAdmin()
                ? 'Add books to your catalogue to start managing inventory and issuing copies.'
                : 'No books have been catalogued in the library yet.',
            actionHtml:
              catalogueState.search || catalogueState.category !== 'all' || catalogueState.availability
                ? `<button id="resetCatalogueFiltersBtn" class="btn btn-secondary btn-sm" type="button">Clear Filters</button>`
                : ctx.isAdmin()
                ? `<button id="emptyAddBookBtn" class="btn btn-primary btn-sm" type="button">Add First Book</button>`
                : ''
          })}</div>`
        : catalogueState.viewMode === 'cards'
        ? renderBooksCards(books)
        : renderBooksTable(books, ctx.isAdmin())
    }

    ${books.length > 0 ? renderPagination(pagination) : ''}
  `;

  let searchTimer;
  const searchInput = container.querySelector('#catSearchInput');
  searchInput.addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      catalogueState.search = e.target.value.trim();
      catalogueState.page = 1;
      renderCatalogueView(container, ctx);
    }, 260);
  });

  container.querySelector('#catCategorySelect').addEventListener('change', (e) => {
    catalogueState.category = e.target.value;
    catalogueState.page = 1;
    renderCatalogueView(container, ctx);
  });

  container.querySelector('#catAvailabilitySelect').addEventListener('change', (e) => {
    catalogueState.availability = e.target.value;
    catalogueState.page = 1;
    renderCatalogueView(container, ctx);
  });

  container.querySelector('#catSortSelect').addEventListener('change', (e) => {
    catalogueState.sort = e.target.value;
    catalogueState.page = 1;
    renderCatalogueView(container, ctx);
  });

  container.querySelectorAll('.view-toggle-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      catalogueState.viewMode = btn.dataset.mode;
      renderCatalogueView(container, ctx);
    });
  });

  const catAddBookBtn = container.querySelector('#catAddBookBtn');
  if (catAddBookBtn) {
    catAddBookBtn.addEventListener('click', () => ctx.navigate('add-book'));
  }

  const resetBtn = container.querySelector('#resetCatalogueFiltersBtn');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      catalogueState.search = '';
      catalogueState.category = 'all';
      catalogueState.availability = '';
      catalogueState.page = 1;
      renderCatalogueView(container, ctx);
    });
  }

  const emptyAddBtn = container.querySelector('#emptyAddBookBtn');
  if (emptyAddBtn) {
    emptyAddBtn.addEventListener('click', () => ctx.navigate('add-book'));
  }

  container.querySelectorAll('[data-page]').forEach((btn) => {
    btn.addEventListener('click', () => {
      catalogueState.page = Number(btn.dataset.page);
      renderCatalogueView(container, ctx);
    });
  });

  container.querySelectorAll('[data-view-book]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openBookDetailsModal(Number(btn.dataset.viewBook), ctx, () =>
        renderCatalogueView(container, ctx)
      );
    });
  });

  container.querySelectorAll('[data-edit-book]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openEditBookModal(Number(btn.dataset.editBook), ctx, () =>
        renderCatalogueView(container, ctx)
      );
    });
  });

  container.querySelectorAll('[data-delete-book]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.dataset.deleteBook);
      const title = btn.dataset.bookTitle;
      const confirmed = await confirmDialog({
        title: 'Delete Book',
        message: `Are you sure you want to delete "${title}" from the catalogue? This action cannot be undone.`,
        confirmText: 'Delete Book',
        confirmVariant: 'danger'
      });
      if (!confirmed) return;

      try {
        await api.deleteBook(id);
        showToast('Book deleted', `"${title}" was removed from the catalogue.`, 'success');
        await ctx.refreshBadges();
        renderCatalogueView(container, ctx);
      } catch (err) {
        showToast('Cannot delete book', err.message, 'error');
      }
    });
  });
}

function renderBooksCards(books) {
  return `
    <div class="books-grid">
      ${books
        .map((book) => {
          const theme = getBookCoverTheme(book.category);
          const monogram = getBookMonogram(book.title);
          return `
            <article class="book-card">
              <div class="book-cover" style="background:${theme.bg};color:${theme.fg};">
                <div class="book-cover-top">
                  <span class="book-cover-category">${escapeHtml(book.category)}</span>
                  <span class="mono" style="font-size:11px;opacity:0.75;">${book.publication_year}</span>
                </div>
                <div style="display:flex;align-items:flex-end;justify-content:space-between;">
                  <span class="book-cover-monogram">${escapeHtml(monogram)}</span>
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" style="opacity:0.45;">
                    <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>
                  </svg>
                </div>
              </div>
              <div class="book-card-body">
                <h3 class="book-card-title" title="${escapeHtml(book.title)}">${escapeHtml(book.title)}</h3>
                <p class="book-card-author">${escapeHtml(book.author)}</p>
                <div class="book-card-meta">
                  <div class="book-card-row">
                    <span>ISBN</span>
                    <span class="mono">${escapeHtml(book.isbn)}</span>
                  </div>
                  <div class="book-card-row">
                    <span>Availability</span>
                    <strong class="tabular" style="color:var(--text);">${book.available_copies} / ${book.total_copies} copies</strong>
                  </div>
                </div>
              </div>
              <div class="book-card-footer">
                ${statusBadge(book.status)}
                <button class="btn btn-secondary btn-sm" data-view-book="${book.id}" type="button">View Details</button>
              </div>
            </article>
          `;
        })
        .join('')}
    </div>
  `;
}

function renderBooksTable(books, isAdmin = true) {
  return `
    <div class="card">
      <div class="table-responsive">
        <table>
          <thead>
            <tr>
              <th>Book Title</th>
              <th>Author</th>
              <th>ISBN</th>
              <th>Category</th>
              <th>Total Copies</th>
              <th>Available Copies</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${books
              .map(
                (book) => `
                <tr>
                  <td>
                    <div class="cell-primary">${escapeHtml(book.title)}</div>
                    <div class="cell-secondary">${escapeHtml(book.publisher)} (${book.publication_year})</div>
                  </td>
                  <td>${escapeHtml(book.author)}</td>
                  <td class="mono">${escapeHtml(book.isbn)}</td>
                  <td><span class="badge badge-neutral">${escapeHtml(book.category)}</span></td>
                  <td class="tabular">${book.total_copies}</td>
                  <td class="tabular">${book.available_copies}</td>
                  <td>${statusBadge(book.status)}</td>
                  <td>
                    <div class="table-actions">
                      <button class="btn btn-ghost btn-sm" data-view-book="${book.id}" type="button">View</button>
                      ${
                        isAdmin
                          ? `
                            <button class="btn btn-ghost btn-sm" data-edit-book="${book.id}" type="button">Edit</button>
                            <button
                              class="btn btn-ghost btn-sm"
                              style="color:var(--danger);"
                              data-delete-book="${book.id}"
                              data-book-title="${escapeHtml(book.title)}"
                              type="button"
                            >
                              Delete
                            </button>
                          `
                          : ''
                      }
                    </div>
                  </td>
                </tr>
              `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderPagination(pagination) {
  const { page, total_pages, total, limit } = pagination;
  const start = (page - 1) * limit + 1;
  const end = Math.min(total, page * limit);

  const pageButtons = [];
  for (let p = 1; p <= total_pages; p++) {
    if (p === 1 || p === total_pages || Math.abs(p - page) <= 1) {
      pageButtons.push(
        `<button type="button" class="btn btn-sm ${p === page ? 'btn-primary' : 'btn-secondary'}" data-page="${p}">${p}</button>`
      );
    } else if (pageButtons[pageButtons.length - 1] !== '<span>…</span>') {
      pageButtons.push('<span>…</span>');
    }
  }

  return `
    <div class="pagination-bar">
      <span class="pagination-info tabular">Showing ${start}–${end} of ${total} books</span>
      <div class="pagination-controls">
        <button type="button" class="btn btn-secondary btn-sm" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>Previous</button>
        ${pageButtons.join('')}
        <button type="button" class="btn btn-secondary btn-sm" data-page="${page + 1}" ${page >= total_pages ? 'disabled' : ''}>Next</button>
      </div>
    </div>
  `;
}

export async function openBookDetailsModal(bookId, ctx, onUpdated) {
  openModal({
    title: 'Book Details',
    bodyHtml: renderLoadingState('Loading book details...')
  });

  try {
    const book = await api.getBook(bookId);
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
            <span class="detail-label">Category / Genre</span>
            <span class="detail-value">${escapeHtml(book.category)}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Publisher & Year</span>
            <span class="detail-value">${escapeHtml(book.publisher)} (${book.publication_year})</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Inventory</span>
            <span class="detail-value tabular">${book.available_copies} available of ${book.total_copies} total copies</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Availability Status</span>
            <span class="detail-value">${statusBadge(book.status)}</span>
          </div>
          <div class="detail-item full">
            <span class="detail-label">Description</span>
            <span class="detail-value" style="font-weight:400;color:var(--text-secondary);">
              ${book.description ? escapeHtml(book.description) : 'No description provided.'}
            </span>
          </div>
        </div>
      `,
      footerHtml: ctx.isAdmin()
        ? `
          <button type="button" class="btn btn-secondary" id="detailEditBtn">Edit Book</button>
          ${
            book.available_copies > 0
              ? `<button type="button" class="btn btn-primary" id="detailIssueBtn">Issue This Book</button>`
              : `<button type="button" class="btn btn-primary" disabled>Out of Stock</button>`
          }
        `
        : `<button type="button" class="btn btn-secondary" id="detailCloseBtn">Close</button>`,
      onMount: ({ footer }) => {
        const closeBtn = footer.querySelector('#detailCloseBtn');
        if (closeBtn) closeBtn.addEventListener('click', closeModal);
        const editBtn = footer.querySelector('#detailEditBtn');
        if (editBtn) {
          editBtn.addEventListener('click', () => {
            openEditBookModal(book.id, ctx, onUpdated);
          });
        }
        const issueBtn = footer.querySelector('#detailIssueBtn');
        if (issueBtn) {
          issueBtn.addEventListener('click', () => {
            closeModal();
            ctx.navigate('issue-book', { bookId: book.id });
          });
        }
      }
    });
  } catch (err) {
    closeModal();
    showToast('Failed to load book', err.message, 'error');
  }
}

export async function openEditBookModal(bookId, ctx, onUpdated) {
  openModal({
    title: 'Edit Book',
    bodyHtml: renderLoadingState('Loading book form...')
  });

  try {
    const [book, catResp] = await Promise.all([api.getBook(bookId), api.getCategories()]);
    const allCats = Array.from(new Set([...SUGGESTED_CATEGORIES, ...(catResp.categories || [])]));

    openModal({
      title: `Edit Book — ${book.title}`,
      bodyHtml: renderBookFormFields(book, allCats, 'editBookForm'),
      footerHtml: `
        <button type="button" class="btn btn-secondary" id="cancelEditBookBtn">Cancel</button>
        <button type="submit" form="editBookForm" class="btn btn-primary" id="saveEditBookBtn">Save Changes</button>
      `,
      onMount: ({ body, footer }) => {
        footer.querySelector('#cancelEditBookBtn').addEventListener('click', closeModal);
        const form = body.querySelector('#editBookForm');
        const saveBtn = footer.querySelector('#saveEditBookBtn');

        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const payload = extractAndValidateBookForm(form);
          if (!payload) return;

          saveBtn.disabled = true;
          saveBtn.textContent = 'Saving...';
          try {
            await api.updateBook(book.id, payload);
            closeModal();
            showToast('Book updated', `"${payload.title}" has been updated.`, 'success');
            await ctx.refreshBadges();
            if (typeof onUpdated === 'function') onUpdated();
          } catch (err) {
            if (err instanceof ApiError && err.details) {
              applyFormErrors(form, err.details);
            }
            showToast('Update failed', err.message, 'error');
          } finally {
            saveBtn.disabled = false;
            saveBtn.textContent = 'Save Changes';
          }
        });
      }
    });
  } catch (err) {
    closeModal();
    showToast('Failed to load book', err.message, 'error');
  }
}

export async function renderAddBookView(container, ctx) {
  let categories = SUGGESTED_CATEGORIES;
  try {
    const res = await api.getCategories();
    categories = Array.from(new Set([...SUGGESTED_CATEGORIES, ...(res.categories || [])]));
  } catch (_) {
    // Use suggested categories fallback
  }

  container.innerHTML = `
    <div class="card form-card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Add New Book</h2>
          <p class="card-subtitle">Enter bibliographic metadata and inventory copies to add a title to the catalogue</p>
        </div>
      </div>
      <div class="card-body">
        <div id="addBookBanner" class="hidden"></div>
        ${renderBookFormFields({}, categories, 'addBookForm')}
        <div class="form-actions">
          <button type="button" class="btn btn-secondary" id="resetAddBookBtn">Reset Form</button>
          <button type="submit" form="addBookForm" class="btn btn-primary" id="submitAddBookBtn">Add Book to Catalogue</button>
        </div>
      </div>
    </div>
  `;

  const form = container.querySelector('#addBookForm');
  const submitBtn = container.querySelector('#submitAddBookBtn');
  const banner = container.querySelector('#addBookBanner');

  container.querySelector('#resetAddBookBtn').addEventListener('click', () => {
    form.reset();
    clearFormErrors(form);
    banner.className = 'hidden';
    banner.innerHTML = '';
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    banner.className = 'hidden';
    const payload = extractAndValidateBookForm(form);
    if (!payload) return;

    submitBtn.disabled = true;
    submitBtn.textContent = 'Adding Book...';

    try {
      const created = await api.createBook(payload);
      showToast('Book added', `"${created.title}" is now available in the catalogue.`, 'success');
      banner.className = 'alert alert-success';
      banner.innerHTML = `
        <div>
          <strong>Book added successfully:</strong> "${escapeHtml(created.title)}" (ISBN: <span class="mono">${escapeHtml(created.isbn)}</span>, ${created.total_copies} copies).
        </div>
      `;
      form.reset();
      clearFormErrors(form);
      await ctx.refreshBadges();
    } catch (err) {
      if (err instanceof ApiError && err.details) {
        applyFormErrors(form, err.details);
      }
      banner.className = 'alert alert-danger';
      banner.textContent = err.message;
      showToast('Could not add book', err.message, 'error');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Add Book to Catalogue';
    }
  });
}

function renderBookFormFields(book = {}, categories = [], formId = 'bookForm') {
  const currentYear = new Date().getFullYear();
  const listId = `${formId}_categories`;
  return `
    <form id="${formId}" novalidate>
      <div class="form-grid">
        <div class="form-group">
          <label class="form-label" for="${formId}_title">Book Title <span class="required">*</span></label>
          <input id="${formId}_title" name="title" class="form-control" type="text" required maxlength="200" placeholder="e.g. Designing Data-Intensive Applications" value="${escapeHtml(book.title || '')}" />
          <span class="form-error" data-error-for="title"></span>
        </div>

        <div class="form-group">
          <label class="form-label" for="${formId}_author">Author Name <span class="required">*</span></label>
          <input id="${formId}_author" name="author" class="form-control" type="text" required maxlength="150" placeholder="e.g. Martin Kleppmann" value="${escapeHtml(book.author || '')}" />
          <span class="form-error" data-error-for="author"></span>
        </div>

        <div class="form-group">
          <label class="form-label" for="${formId}_isbn">ISBN Number <span class="required">*</span></label>
          <input id="${formId}_isbn" name="isbn" class="form-control mono" type="text" required placeholder="ISBN-10 or ISBN-13 (e.g. 978-0-13-110362-7)" value="${escapeHtml(book.isbn || '')}" />
          <span class="form-hint">Valid 10-digit or 13-digit ISBN; duplicates are prevented.</span>
          <span class="form-error" data-error-for="isbn"></span>
        </div>

        <div class="form-group">
          <label class="form-label" for="${formId}_category">Category / Genre <span class="required">*</span></label>
          <input id="${formId}_category" name="category" class="form-control" type="text" list="${listId}" required maxlength="80" placeholder="Select or type a category" value="${escapeHtml(book.category || '')}" />
          <datalist id="${listId}">
            ${categories.map((c) => `<option value="${escapeHtml(c)}"></option>`).join('')}
          </datalist>
          <span class="form-error" data-error-for="category"></span>
        </div>

        <div class="form-group">
          <label class="form-label" for="${formId}_publisher">Publisher <span class="required">*</span></label>
          <input id="${formId}_publisher" name="publisher" class="form-control" type="text" required maxlength="150" placeholder="e.g. O'Reilly Media" value="${escapeHtml(book.publisher || '')}" />
          <span class="form-error" data-error-for="publisher"></span>
        </div>

        <div class="form-group">
          <label class="form-label" for="${formId}_year">Publication Year <span class="required">*</span></label>
          <input id="${formId}_year" name="publication_year" class="form-control tabular" type="number" required min="1000" max="${currentYear + 1}" step="1" placeholder="${currentYear}" value="${book.publication_year ?? ''}" />
          <span class="form-error" data-error-for="publication_year"></span>
        </div>

        <div class="form-group">
          <label class="form-label" for="${formId}_copies">Total Number of Copies <span class="required">*</span></label>
          <input id="${formId}_copies" name="total_copies" class="form-control tabular" type="number" required min="1" max="10000" step="1" placeholder="e.g. 5" value="${book.total_copies ?? ''}" />
          <span class="form-error" data-error-for="total_copies"></span>
        </div>

        <div class="form-group full">
          <label class="form-label" for="${formId}_description">Book Description <span style="color:var(--text-muted);font-weight:400;">(Optional)</span></label>
          <textarea id="${formId}_description" name="description" class="form-control" maxlength="2000" placeholder="Short summary, edition notes, or shelf reference...">${escapeHtml(book.description || '')}</textarea>
          <span class="form-error" data-error-for="description"></span>
        </div>
      </div>
    </form>
  `;
}

function clearFormErrors(form) {
  form.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
  form.querySelectorAll('[data-error-for]').forEach((el) => {
    el.textContent = '';
  });
}

function applyFormErrors(form, errors) {
  clearFormErrors(form);
  for (const [field, message] of Object.entries(errors)) {
    const input = form.querySelector(`[name="${field}"]`);
    const errEl = form.querySelector(`[data-error-for="${field}"]`);
    if (input) input.classList.add('is-invalid');
    if (errEl) errEl.textContent = message;
  }
}

function extractAndValidateBookForm(form) {
  const fd = new FormData(form);
  const title = String(fd.get('title') || '').trim();
  const author = String(fd.get('author') || '').trim();
  const isbn = String(fd.get('isbn') || '').trim();
  const category = String(fd.get('category') || '').trim();
  const publisher = String(fd.get('publisher') || '').trim();
  const yearStr = String(fd.get('publication_year') || '').trim();
  const copiesStr = String(fd.get('total_copies') || '').trim();
  const description = String(fd.get('description') || '').trim();

  const errors = {};
  const currentYear = new Date().getFullYear();

  if (!title) errors.title = 'Book title is required.';
  if (!author) errors.author = 'Author name is required.';

  const isbnCheck = validateIsbnClient(isbn);
  if (!isbnCheck.valid) errors.isbn = isbnCheck.message;

  if (!category) errors.category = 'Category / Genre is required.';
  if (!publisher) errors.publisher = 'Publisher is required.';

  const yearNum = Number(yearStr);
  if (!yearStr || !Number.isInteger(yearNum) || yearNum < 1000 || yearNum > currentYear + 1) {
    errors.publication_year = `Enter a valid year between 1000 and ${currentYear + 1}.`;
  }

  const copiesNum = Number(copiesStr);
  if (!copiesStr || !Number.isInteger(copiesNum) || copiesNum < 1) {
    errors.total_copies = 'Total copies must be a positive whole number (at least 1).';
  }

  if (Object.keys(errors).length > 0) {
    applyFormErrors(form, errors);
    return null;
  }

  clearFormErrors(form);
  return {
    title,
    author,
    isbn,
    category,
    publisher,
    publication_year: yearNum,
    total_copies: copiesNum,
    description
  };
}
