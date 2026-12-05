const { withTransaction } = require('../db/database');
const { AppError } = require('../utils/http');
const {
  cleanString,
  normalizeIsbn,
  isValidDateString,
  getTodayDateString,
  addDaysToDate,
  diffDays,
  validateBookPayload,
  validateMemberPayload,
  validateSettingsPayload
} = require('../utils/validators');

function createLibraryService(db) {
  function syncOverdueStatuses() {
    const today = getTodayDateString();
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE transactions
       SET status = 'Overdue', updated_at = ?
       WHERE actual_return_date IS NULL AND due_date < ? AND status = 'Issued'`
    ).run(now, today);
  }

  function getSettings() {
    const rows = db.prepare('SELECT key, value FROM settings').all();
    const settings = {};
    for (const row of rows) {
      settings[row.key] = row.value;
    }
    return {
      library_name: settings.library_name || 'Athenaeum Library',
      fine_per_day: Number(settings.fine_per_day ?? 2),
      default_loan_days: Number(settings.default_loan_days ?? 14),
      max_books_per_member: Number(settings.max_books_per_member ?? 5),
      currency_symbol: settings.currency_symbol || '$'
    };
  }

  function updateSettings(payload) {
    const validated = validateSettingsPayload(payload);
    if (Object.keys(validated).length === 0) {
      throw new AppError(400, 'No valid settings fields provided.');
    }
    const now = new Date().toISOString();
    const stmt = db.prepare(
      `INSERT INTO settings (key, value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    );
    withTransaction(db, () => {
      for (const [key, value] of Object.entries(validated)) {
        stmt.run(key, value, now);
      }
    });
    return getSettings();
  }

  function listCategories() {
    const rows = db
      .prepare('SELECT DISTINCT category FROM books ORDER BY category COLLATE NOCASE ASC')
      .all();
    return rows.map((r) => r.category);
  }

  function listBooks(query = {}) {
    const search = cleanString(query.search || query.q || '');
    const category = cleanString(query.category || '');
    const availability = cleanString(query.availability || '');
    const sort = cleanString(query.sort || 'newest');

    const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 12));
    const offset = (page - 1) * limit;

    const conditions = [];
    const params = [];

    if (search) {
      const like = `%${search}%`;
      const normSearch = `%${normalizeIsbn(search)}%`;
      conditions.push(
        `(title LIKE ? COLLATE NOCASE OR author LIKE ? COLLATE NOCASE OR category LIKE ? COLLATE NOCASE OR publisher LIKE ? COLLATE NOCASE OR REPLACE(REPLACE(UPPER(isbn), '-', ''), ' ', '') LIKE ?)`
      );
      params.push(like, like, like, like, normSearch);
    }

    if (category && category !== 'all') {
      conditions.push('category = ? COLLATE NOCASE');
      params.push(category);
    }

    if (availability === 'available') {
      conditions.push('available_copies > 0');
    } else if (availability === 'unavailable') {
      conditions.push('available_copies = 0');
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const sortMap = {
      newest: 'created_at DESC, id DESC',
      oldest: 'created_at ASC, id ASC',
      title_asc: 'title COLLATE NOCASE ASC, id ASC',
      title_desc: 'title COLLATE NOCASE DESC, id DESC',
      author_asc: 'author COLLATE NOCASE ASC, id ASC',
      year_desc: 'publication_year DESC, title COLLATE NOCASE ASC',
      year_asc: 'publication_year ASC, title COLLATE NOCASE ASC',
      available_desc: 'available_copies DESC, title COLLATE NOCASE ASC',
      available_asc: 'available_copies ASC, title COLLATE NOCASE ASC'
    };
    const orderBy = sortMap[sort] || sortMap.newest;

    const countRow = db
      .prepare(`SELECT COUNT(*) AS total FROM books ${whereClause}`)
      .get(...params);
    const total = countRow ? countRow.total : 0;

    const items = db
      .prepare(
        `SELECT id, title, author, isbn, category, publisher, publication_year,
                total_copies, available_copies, description, created_at, updated_at
         FROM books
         ${whereClause}
         ORDER BY ${orderBy}
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset)
      .map(enrichBook);

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        total_pages: Math.max(1, Math.ceil(total / limit))
      }
    };
  }

  function enrichBook(book) {
    if (!book) return null;
    return {
      ...book,
      issued_copies: book.total_copies - book.available_copies,
      status: book.available_copies > 0 ? 'Available' : 'Out of Stock'
    };
  }

  function getBookById(id) {
    const bookId = Number(id);
    if (!Number.isInteger(bookId) || bookId <= 0) {
      throw new AppError(400, 'Invalid book ID.');
    }
    const book = db.prepare('SELECT * FROM books WHERE id = ?').get(bookId);
    if (!book) {
      throw new AppError(404, 'Book not found.');
    }
    return enrichBook(book);
  }

  function createBook(payload) {
    const data = validateBookPayload(payload);
    const duplicate = db
      .prepare(
        `SELECT id FROM books WHERE REPLACE(REPLACE(UPPER(isbn), '-', ''), ' ', '') = ?`
      )
      .get(data.normalizedIsbn);

    if (duplicate) {
      throw new AppError(409, 'A book with this ISBN already exists.', {
        isbn: 'A book with this ISBN already exists in the catalogue.'
      });
    }

    const now = new Date().toISOString();
    const result = db
      .prepare(
        `INSERT INTO books (
          title, author, isbn, category, publisher, publication_year,
          total_copies, available_copies, description, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        data.title,
        data.author,
        data.isbn,
        data.category,
        data.publisher,
        data.publication_year,
        data.total_copies,
        data.total_copies,
        data.description,
        now,
        now
      );

    return getBookById(Number(result.lastInsertRowid));
  }

  function updateBook(id, payload) {
    const bookId = Number(id);
    if (!Number.isInteger(bookId) || bookId <= 0) {
      throw new AppError(400, 'Invalid book ID.');
    }

    return withTransaction(db, () => {
      const existing = db.prepare('SELECT * FROM books WHERE id = ?').get(bookId);
      if (!existing) {
        throw new AppError(404, 'Book not found.');
      }

      const data = validateBookPayload(payload, { isUpdate: true });
      const duplicate = db
        .prepare(
          `SELECT id FROM books
           WHERE REPLACE(REPLACE(UPPER(isbn), '-', ''), ' ', '') = ? AND id != ?`
        )
        .get(data.normalizedIsbn, bookId);

      if (duplicate) {
        throw new AppError(409, 'Another book with this ISBN already exists.', {
          isbn: 'Another book with this ISBN already exists.'
        });
      }

      const currentlyIssued = existing.total_copies - existing.available_copies;
      if (data.total_copies < currentlyIssued) {
        throw new AppError(
          400,
          `Cannot reduce total copies below currently issued count (${currentlyIssued}).`,
          {
            total_copies: `At least ${currentlyIssued} copy/copies are currently issued.`
          }
        );
      }

      const newAvailable = data.total_copies - currentlyIssued;
      const now = new Date().toISOString();

      db.prepare(
        `UPDATE books
         SET title = ?, author = ?, isbn = ?, category = ?, publisher = ?,
             publication_year = ?, total_copies = ?, available_copies = ?,
             description = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        data.title,
        data.author,
        data.isbn,
        data.category,
        data.publisher,
        data.publication_year,
        data.total_copies,
        newAvailable,
        data.description,
        now,
        bookId
      );

      return enrichBook(db.prepare('SELECT * FROM books WHERE id = ?').get(bookId));
    });
  }

  function deleteBook(id) {
    const bookId = Number(id);
    if (!Number.isInteger(bookId) || bookId <= 0) {
      throw new AppError(400, 'Invalid book ID.');
    }

    return withTransaction(db, () => {
      const existing = db.prepare('SELECT * FROM books WHERE id = ?').get(bookId);
      if (!existing) {
        throw new AppError(404, 'Book not found.');
      }

      const activeLoan = db
        .prepare(
          'SELECT COUNT(*) AS count FROM transactions WHERE book_id = ? AND actual_return_date IS NULL'
        )
        .get(bookId);

      if (activeLoan.count > 0) {
        throw new AppError(
          409,
          'Cannot delete this book because one or more copies are currently issued.'
        );
      }

      const anyLoan = db
        .prepare('SELECT COUNT(*) AS count FROM transactions WHERE book_id = ?')
        .get(bookId);

      if (anyLoan.count > 0) {
        throw new AppError(
          409,
          'Cannot delete this book because it has historical circulation records.'
        );
      }

      db.prepare('DELETE FROM books WHERE id = ?').run(bookId);
      return { deleted: true, id: bookId };
    });
  }

  function listMembers(query = {}) {
    const search = cleanString(query.search || query.q || '');
    const status = cleanString(query.status || '');

    const conditions = [];
    const params = [];

    if (search) {
      const like = `%${search}%`;
      conditions.push(
        '(m.full_name LIKE ? COLLATE NOCASE OR m.member_code LIKE ? COLLATE NOCASE OR m.email LIKE ? COLLATE NOCASE OR m.department LIKE ? COLLATE NOCASE)'
      );
      params.push(like, like, like, like);
    }

    if (status && status !== 'all') {
      conditions.push('m.status = ?');
      params.push(status);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    return db
      .prepare(
        `SELECT m.*,
                SUM(CASE WHEN t.actual_return_date IS NULL AND t.id IS NOT NULL THEN 1 ELSE 0 END) AS active_loans,
                COALESCE(SUM(t.fine_amount), 0) AS total_fines
         FROM members m
         LEFT JOIN transactions t ON t.member_id = m.id
         ${whereClause}
         GROUP BY m.id
         ORDER BY m.created_at DESC, m.id DESC`
      )
      .all(...params);
  }

  function getMemberById(id) {
    const memberId = Number(id);
    if (!Number.isInteger(memberId) || memberId <= 0) {
      throw new AppError(400, 'Invalid member ID.');
    }
    const member = db
      .prepare(
        `SELECT m.*,
                SUM(CASE WHEN t.actual_return_date IS NULL AND t.id IS NOT NULL THEN 1 ELSE 0 END) AS active_loans,
                COALESCE(SUM(t.fine_amount), 0) AS total_fines
         FROM members m
         LEFT JOIN transactions t ON t.member_id = m.id
         WHERE m.id = ?
         GROUP BY m.id`
      )
      .get(memberId);
    if (!member) {
      throw new AppError(404, 'Member not found.');
    }
    return member;
  }

  function createMember(payload) {
    const data = validateMemberPayload(payload);
    const dupCode = db
      .prepare('SELECT id FROM members WHERE UPPER(member_code) = ?')
      .get(data.member_code);
    if (dupCode) {
      throw new AppError(409, 'A member with this Student / Member ID already exists.', {
        member_code: 'Duplicate Member ID.'
      });
    }

    const dupEmail = db
      .prepare('SELECT id FROM members WHERE LOWER(email) = ?')
      .get(data.email);
    if (dupEmail) {
      throw new AppError(409, 'A member with this email address already exists.', {
        email: 'Duplicate email address.'
      });
    }

    const now = new Date().toISOString();
    const res = db
      .prepare(
        `INSERT INTO members (member_code, full_name, email, phone, department, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        data.member_code,
        data.full_name,
        data.email,
        data.phone,
        data.department,
        data.status,
        now,
        now
      );

    return getMemberById(Number(res.lastInsertRowid));
  }

  function updateMember(id, payload) {
    const memberId = Number(id);
    if (!Number.isInteger(memberId) || memberId <= 0) {
      throw new AppError(400, 'Invalid member ID.');
    }
    const existing = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId);
    if (!existing) {
      throw new AppError(404, 'Member not found.');
    }

    const data = validateMemberPayload(payload);
    const dupCode = db
      .prepare('SELECT id FROM members WHERE UPPER(member_code) = ? AND id != ?')
      .get(data.member_code, memberId);
    if (dupCode) {
      throw new AppError(409, 'Another member already uses this Member ID.', {
        member_code: 'Duplicate Member ID.'
      });
    }

    const dupEmail = db
      .prepare('SELECT id FROM members WHERE LOWER(email) = ? AND id != ?')
      .get(data.email, memberId);
    if (dupEmail) {
      throw new AppError(409, 'Another member already uses this email address.', {
        email: 'Duplicate email address.'
      });
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE members
       SET member_code = ?, full_name = ?, email = ?, phone = ?, department = ?, status = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      data.member_code,
      data.full_name,
      data.email,
      data.phone,
      data.department,
      data.status,
      now,
      memberId
    );

    return getMemberById(memberId);
  }

  function deleteMember(id) {
    const memberId = Number(id);
    if (!Number.isInteger(memberId) || memberId <= 0) {
      throw new AppError(400, 'Invalid member ID.');
    }

    return withTransaction(db, () => {
      const existing = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId);
      if (!existing) {
        throw new AppError(404, 'Member not found.');
      }

      const active = db
        .prepare(
          'SELECT COUNT(*) AS count FROM transactions WHERE member_id = ? AND actual_return_date IS NULL'
        )
        .get(memberId);

      if (active.count > 0) {
        throw new AppError(
          409,
          'Cannot delete a member who currently has issued books.'
        );
      }

      const anyTx = db
        .prepare('SELECT COUNT(*) AS count FROM transactions WHERE member_id = ?')
        .get(memberId);

      if (anyTx.count > 0) {
        throw new AppError(
          409,
          'Cannot delete a member who has historical circulation records. Set status to Inactive instead.'
        );
      }

      db.prepare('DELETE FROM members WHERE id = ?').run(memberId);
      return { deleted: true, id: memberId };
    });
  }

  function formatTransactionRow(row, finePerDaySetting) {
    const today = getTodayDateString();
    const isReturned = row.actual_return_date !== null || row.status === 'Returned';
    const effectiveOverdueDays = isReturned
      ? row.overdue_days
      : Math.max(0, diffDays(today, row.due_date));
    const effectiveStatus = isReturned
      ? 'Returned'
      : effectiveOverdueDays > 0
      ? 'Overdue'
      : 'Issued';
    const currentFinePerDay = isReturned ? row.fine_per_day : finePerDaySetting;
    const accruedFine = isReturned
      ? row.fine_amount
      : Number((effectiveOverdueDays * currentFinePerDay).toFixed(2));

    return {
      ...row,
      status: effectiveStatus,
      current_overdue_days: effectiveOverdueDays,
      accrued_fine: accruedFine,
      fine_per_day_rate: currentFinePerDay
    };
  }

  function listTransactions(query = {}) {
    syncOverdueStatuses();
    const settings = getSettings();
    const status = cleanString(query.status || '');
    const search = cleanString(query.search || query.q || '');
    const memberId = query.member_id ? Number(query.member_id) : null;
    const bookId = query.book_id ? Number(query.book_id) : null;

    const conditions = [];
    const params = [];

    if (status === 'active') {
      conditions.push('t.actual_return_date IS NULL');
    } else if (status === 'Issued') {
      conditions.push("t.actual_return_date IS NULL AND t.status = 'Issued'");
    } else if (status === 'Overdue') {
      conditions.push("t.actual_return_date IS NULL AND t.status = 'Overdue'");
    } else if (status === 'Returned') {
      conditions.push('t.actual_return_date IS NOT NULL');
    }

    if (memberId && Number.isInteger(memberId)) {
      conditions.push('t.member_id = ?');
      params.push(memberId);
    }

    if (bookId && Number.isInteger(bookId)) {
      conditions.push('t.book_id = ?');
      params.push(bookId);
    }

    if (search) {
      const like = `%${search}%`;
      conditions.push(
        '(b.title LIKE ? COLLATE NOCASE OR b.author LIKE ? COLLATE NOCASE OR b.isbn LIKE ? COLLATE NOCASE OR m.full_name LIKE ? COLLATE NOCASE OR m.member_code LIKE ? COLLATE NOCASE)'
      );
      params.push(like, like, like, like, like);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const rows = db
      .prepare(
        `SELECT t.*,
                b.title AS book_title, b.author AS book_author, b.isbn AS book_isbn,
                b.category AS book_category, b.available_copies AS book_available_copies,
                m.full_name AS member_name, m.member_code, m.email AS member_email,
                m.department AS member_department
         FROM transactions t
         JOIN books b ON b.id = t.book_id
         JOIN members m ON m.id = t.member_id
         ${whereClause}
         ORDER BY
           CASE WHEN t.actual_return_date IS NULL THEN 0 ELSE 1 END ASC,
           t.due_date ASC,
           t.id DESC`
      )
      .all(...params);

    return rows.map((r) => formatTransactionRow(r, settings.fine_per_day));
  }

  function getTransactionById(id) {
    syncOverdueStatuses();
    const txId = Number(id);
    if (!Number.isInteger(txId) || txId <= 0) {
      throw new AppError(400, 'Invalid transaction ID.');
    }
    const settings = getSettings();
    const row = db
      .prepare(
        `SELECT t.*,
                b.title AS book_title, b.author AS book_author, b.isbn AS book_isbn,
                b.category AS book_category, b.available_copies AS book_available_copies,
                m.full_name AS member_name, m.member_code, m.email AS member_email,
                m.department AS member_department
         FROM transactions t
         JOIN books b ON b.id = t.book_id
         JOIN members m ON m.id = t.member_id
         WHERE t.id = ?`
      )
      .get(txId);

    if (!row) {
      throw new AppError(404, 'Transaction not found.');
    }
    return formatTransactionRow(row, settings.fine_per_day);
  }

  function issueBook(payload) {
    const errors = {};
    const bookId = Number(payload.book_id);
    const memberId = Number(payload.member_id);
    const issueDate = cleanString(payload.issue_date || getTodayDateString());
    const notes = typeof payload.notes === 'string' ? payload.notes.trim() : '';

    if (!Number.isInteger(bookId) || bookId <= 0) {
      errors.book_id = 'Please select a valid book.';
    }
    if (!Number.isInteger(memberId) || memberId <= 0) {
      errors.member_id = 'Please select a valid student/member.';
    }
    if (!isValidDateString(issueDate)) {
      errors.issue_date = 'Please provide a valid issue date (YYYY-MM-DD).';
    }

    const settings = getSettings();
    let loanDays = settings.default_loan_days;
    if (payload.loan_days !== undefined && payload.loan_days !== null && payload.loan_days !== '') {
      loanDays = Number(payload.loan_days);
      if (!Number.isInteger(loanDays) || loanDays < 1 || loanDays > 365) {
        errors.loan_days = 'Loan duration must be between 1 and 365 days.';
      }
    }

    let dueDate = payload.due_date ? cleanString(payload.due_date) : '';
    if (dueDate) {
      if (!isValidDateString(dueDate)) {
        errors.due_date = 'Please provide a valid due date (YYYY-MM-DD).';
      } else if (isValidDateString(issueDate) && dueDate < issueDate) {
        errors.due_date = 'Expected return date cannot be earlier than the issue date.';
      }
    } else if (isValidDateString(issueDate) && Number.isInteger(loanDays)) {
      dueDate = addDaysToDate(issueDate, loanDays);
    }

    if (Object.keys(errors).length > 0) {
      throw new AppError(400, 'Validation failed for issue book request.', errors);
    }

    const txId = withTransaction(db, () => {
      const member = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId);
      if (!member) {
        throw new AppError(404, 'Selected student/member not found.');
      }
      if (member.status !== 'Active') {
        throw new AppError(400, 'Cannot issue a book to an inactive member.', {
          member_id: 'Member account is inactive.'
        });
      }

      const activeCount = db
        .prepare(
          'SELECT COUNT(*) AS count FROM transactions WHERE member_id = ? AND actual_return_date IS NULL'
        )
        .get(memberId).count;

      if (activeCount >= settings.max_books_per_member) {
        throw new AppError(
          409,
          `Member has reached the maximum limit of ${settings.max_books_per_member} active borrowed books.`
        );
      }

      const book = db.prepare('SELECT * FROM books WHERE id = ?').get(bookId);
      if (!book) {
        throw new AppError(404, 'Selected book not found.');
      }
      if (book.available_copies <= 0) {
        throw new AppError(409, 'No copies of this book are currently available.', {
          book_id: 'Book is out of stock (0 available copies).'
        });
      }

      const now = new Date().toISOString();
      const decResult = db
        .prepare(
          `UPDATE books
           SET available_copies = available_copies - 1, updated_at = ?
           WHERE id = ? AND available_copies > 0`
        )
        .run(now, bookId);

      if (decResult.changes !== 1) {
        throw new AppError(409, 'No copies available to issue.');
      }

      const today = getTodayDateString();
      const initialStatus = dueDate < today ? 'Overdue' : 'Issued';

      const insertRes = db
        .prepare(
          `INSERT INTO transactions (
            book_id, member_id, issue_date, due_date, actual_return_date,
            status, fine_per_day, overdue_days, fine_amount, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, NULL, ?, ?, 0, 0, ?, ?, ?)`
        )
        .run(
          bookId,
          memberId,
          issueDate,
          dueDate,
          initialStatus,
          settings.fine_per_day,
          notes,
          now,
          now
        );

      return Number(insertRes.lastInsertRowid);
    });

    return getTransactionById(txId);
  }

  function calculateReturnDetails(tx, returnDate, finePerDay) {
    if (!isValidDateString(returnDate)) {
      throw new AppError(400, 'Please provide a valid return date (YYYY-MM-DD).', {
        return_date: 'Invalid return date format.'
      });
    }
    if (returnDate < tx.issue_date) {
      throw new AppError(400, 'Return date cannot be earlier than the issue date.', {
        return_date: 'Return date must be on or after the issue date.'
      });
    }

    const overdueDays = Math.max(0, diffDays(returnDate, tx.due_date));
    const fineAmount = Number((overdueDays * finePerDay).toFixed(2));

    return {
      transaction_id: tx.id,
      book_id: tx.book_id,
      book_title: tx.book_title,
      member_id: tx.member_id,
      member_name: tx.member_name,
      member_code: tx.member_code,
      issue_date: tx.issue_date,
      due_date: tx.due_date,
      return_date: returnDate,
      overdue_days: overdueDays,
      fine_per_day: finePerDay,
      fine_amount: fineAmount,
      is_overdue: overdueDays > 0
    };
  }

  function getReturnPreview(id, returnDateInput) {
    const tx = getTransactionById(id);
    if (tx.actual_return_date !== null || tx.status === 'Returned') {
      throw new AppError(409, 'This book has already been returned.');
    }
    const settings = getSettings();
    const returnDate = cleanString(returnDateInput || getTodayDateString());
    return calculateReturnDetails(tx, returnDate, settings.fine_per_day);
  }

  function returnBook(id, payload = {}) {
    const txId = Number(id);
    if (!Number.isInteger(txId) || txId <= 0) {
      throw new AppError(400, 'Invalid transaction ID.');
    }
    const returnDate = cleanString(payload.return_date || getTodayDateString());
    const notes = typeof payload.notes === 'string' ? payload.notes.trim() : '';

    withTransaction(db, () => {
      const tx = db
        .prepare(
          `SELECT t.*, b.title AS book_title, m.full_name AS member_name, m.member_code
           FROM transactions t
           JOIN books b ON b.id = t.book_id
           JOIN members m ON m.id = t.member_id
           WHERE t.id = ?`
        )
        .get(txId);

      if (!tx) {
        throw new AppError(404, 'Transaction not found.');
      }
      if (tx.actual_return_date !== null || tx.status === 'Returned') {
        throw new AppError(409, 'This book has already been returned. Duplicate returns are not allowed.');
      }

      const settings = getSettings();
      const calc = calculateReturnDetails(tx, returnDate, settings.fine_per_day);
      const now = new Date().toISOString();

      const updateTx = db
        .prepare(
          `UPDATE transactions
           SET actual_return_date = ?, status = 'Returned', fine_per_day = ?,
               overdue_days = ?, fine_amount = ?,
               notes = CASE WHEN ? != '' THEN ? ELSE notes END,
               updated_at = ?
           WHERE id = ? AND actual_return_date IS NULL`
        )
        .run(
          calc.return_date,
          calc.fine_per_day,
          calc.overdue_days,
          calc.fine_amount,
          notes,
          notes,
          now,
          txId
        );

      if (updateTx.changes !== 1) {
        throw new AppError(409, 'Transaction was already returned concurrently.');
      }

      db.prepare(
        `UPDATE books
         SET available_copies = MIN(total_copies, available_copies + 1), updated_at = ?
         WHERE id = ?`
      ).run(now, tx.book_id);
    });

    return getTransactionById(txId);
  }

  function getDashboardData() {
    syncOverdueStatuses();
    const settings = getSettings();
    const today = getTodayDateString();

    const bookTotals = db
      .prepare(
        `SELECT COUNT(*) AS total_titles,
                COALESCE(SUM(total_copies), 0) AS total_copies,
                COALESCE(SUM(available_copies), 0) AS available_copies
         FROM books`
      )
      .get();

    const txTotals = db
      .prepare(
        `SELECT
           SUM(CASE WHEN actual_return_date IS NULL THEN 1 ELSE 0 END) AS issued_count,
           SUM(CASE WHEN actual_return_date IS NULL AND due_date < ? THEN 1 ELSE 0 END) AS overdue_count,
           SUM(CASE WHEN actual_return_date IS NOT NULL THEN 1 ELSE 0 END) AS returned_count,
           COALESCE(SUM(fine_amount), 0) AS total_fine_collected
         FROM transactions`
      )
      .get(today);

    const memberTotals = db
      .prepare(
        `SELECT COUNT(*) AS total_members,
                SUM(CASE WHEN status = 'Active' THEN 1 ELSE 0 END) AS active_members
         FROM members`
      )
      .get();

    const recentlyAddedBooks = db
      .prepare(
        `SELECT id, title, author, isbn, category, publisher, publication_year,
                total_copies, available_copies, created_at
         FROM books
         ORDER BY created_at DESC, id DESC
         LIMIT 5`
      )
      .all()
      .map(enrichBook);

    const recentTransactions = db
      .prepare(
        `SELECT t.*,
                b.title AS book_title, b.author AS book_author, b.isbn AS book_isbn,
                b.category AS book_category, b.available_copies AS book_available_copies,
                m.full_name AS member_name, m.member_code, m.email AS member_email,
                m.department AS member_department
         FROM transactions t
         JOIN books b ON b.id = t.book_id
         JOIN members m ON m.id = t.member_id
         ORDER BY t.updated_at DESC, t.id DESC
         LIMIT 8`
      )
      .all()
      .map((r) => formatTransactionRow(r, settings.fine_per_day));

    const overdueBooks = db
      .prepare(
        `SELECT t.*,
                b.title AS book_title, b.author AS book_author, b.isbn AS book_isbn,
                b.category AS book_category, b.available_copies AS book_available_copies,
                m.full_name AS member_name, m.member_code, m.email AS member_email,
                m.department AS member_department
         FROM transactions t
         JOIN books b ON b.id = t.book_id
         JOIN members m ON m.id = t.member_id
         WHERE t.actual_return_date IS NULL AND t.due_date < ?
         ORDER BY t.due_date ASC, t.id ASC
         LIMIT 10`
      )
      .all(today)
      .map((r) => formatTransactionRow(r, settings.fine_per_day));

    const categoryStats = db
      .prepare(
        `SELECT category,
                COUNT(*) AS title_count,
                COALESCE(SUM(total_copies), 0) AS total_copies,
                COALESCE(SUM(available_copies), 0) AS available_copies
         FROM books
         GROUP BY category
         ORDER BY total_copies DESC, category ASC
         LIMIT 8`
      )
      .all();

    return {
      summary: {
        total_books: bookTotals.total_titles || 0,
        total_copies: bookTotals.total_copies || 0,
        available_books: bookTotals.available_copies || 0,
        issued_books: txTotals.issued_count || 0,
        overdue_books: txTotals.overdue_count || 0,
        returned_books: txTotals.returned_count || 0,
        total_members: memberTotals.total_members || 0,
        active_members: memberTotals.active_members || 0,
        total_fine_collected: Number((txTotals.total_fine_collected || 0).toFixed(2))
      },
      recently_added_books: recentlyAddedBooks,
      recent_transactions: recentTransactions,
      overdue_books: overdueBooks,
      circulation_stats: {
        available_copies: bookTotals.available_copies || 0,
        issued_copies: txTotals.issued_count || 0,
        overdue_copies: txTotals.overdue_count || 0,
        returned_total: txTotals.returned_count || 0,
        categories: categoryStats
      },
      settings
    };
  }

  function getStudentDashboardData(memberId) {
    syncOverdueStatuses();
    const settings = getSettings();
    const today = getTodayDateString();

    const bookTotals = db
      .prepare(
        `SELECT COUNT(*) AS total_titles,
                COALESCE(SUM(total_copies), 0) AS total_copies,
                COALESCE(SUM(available_copies), 0) AS available_copies
         FROM books`
      )
      .get();

    const myLoans = listTransactions({ member_id: memberId });
    const activeLoans = myLoans.filter((t) => t.status !== 'Returned');
    const overdueLoans = activeLoans.filter((t) => t.status === 'Overdue');
    const returnedLoans = myLoans.filter((t) => t.status === 'Returned');
    const paidFines = returnedLoans.reduce((sum, t) => sum + Number(t.fine_amount || 0), 0);
    const accruedFines = activeLoans.reduce((sum, t) => sum + Number(t.accrued_fine || 0), 0);

    const recentlyAddedBooks = db
      .prepare(
        `SELECT id, title, author, isbn, category, publisher, publication_year,
                total_copies, available_copies, description, created_at
         FROM books
         ORDER BY created_at DESC, id DESC
         LIMIT 5`
      )
      .all()
      .map(enrichBook);

    const popularBooks = db
      .prepare(
        `SELECT b.id, b.title, b.author, b.isbn, b.category, b.publisher, b.publication_year,
                b.total_copies, b.available_copies, b.description,
                COUNT(t.id) AS borrow_count
         FROM books b
         LEFT JOIN transactions t ON t.book_id = b.id
         GROUP BY b.id
         ORDER BY borrow_count DESC, b.created_at DESC, b.id DESC
         LIMIT 4`
      )
      .all()
      .map(enrichBook);

    return {
      summary: {
        total_books: bookTotals.total_titles || 0,
        available_books: bookTotals.available_copies || 0,
        my_active_loans: activeLoans.length,
        my_overdue_loans: overdueLoans.length,
        my_returned_loans: returnedLoans.length,
        my_paid_fines: Number(paidFines.toFixed(2)),
        my_accrued_fines: Number(accruedFines.toFixed(2)),
        issued_books: activeLoans.length,
        overdue_books: overdueLoans.length
      },
      my_active_transactions: activeLoans,
      my_recent_transactions: myLoans.slice(0, 8),
      recently_added_books: recentlyAddedBooks,
      popular_books: popularBooks,
      today,
      settings
    };
  }

  function getPublicLandingData(queryText = '') {
    const q = cleanString(queryText);
    const settings = getSettings();

    const totals = db
      .prepare(
        `SELECT COUNT(*) AS total_books,
                COALESCE(SUM(total_copies), 0) AS total_copies,
                COALESCE(SUM(available_copies), 0) AS available_books
         FROM books`
      )
      .get();

    let popularBooks;
    if (q) {
      const like = `%${q}%`;
      const normIsbnLike = `%${normalizeIsbn(q)}%`;
      popularBooks = db
        .prepare(
          `SELECT id, title, author, isbn, category, publisher, publication_year,
                  total_copies, available_copies, description, created_at
           FROM books
           WHERE title LIKE ? COLLATE NOCASE
              OR author LIKE ? COLLATE NOCASE
              OR category LIKE ? COLLATE NOCASE
              OR REPLACE(REPLACE(UPPER(isbn), '-', ''), ' ', '') LIKE ?
           ORDER BY title COLLATE NOCASE ASC
           LIMIT 8`
        )
        .all(like, like, like, normIsbnLike)
        .map(enrichBook);
    } else {
      popularBooks = db
        .prepare(
          `SELECT b.id, b.title, b.author, b.isbn, b.category, b.publisher, b.publication_year,
                  b.total_copies, b.available_copies, b.description,
                  COUNT(t.id) AS borrow_count
           FROM books b
           LEFT JOIN transactions t ON t.book_id = b.id
           GROUP BY b.id
           ORDER BY borrow_count DESC, b.created_at DESC, b.id DESC
           LIMIT 4`
        )
        .all()
        .map(enrichBook);
    }

    const recentBooks = db
      .prepare(
        `SELECT id, title, author, isbn, category, publisher, publication_year,
                total_copies, available_copies, description, created_at
         FROM books
         ORDER BY created_at DESC, id DESC
         LIMIT 4`
      )
      .all()
      .map(enrichBook);

    const featuredBook = popularBooks[0] || recentBooks[0] || null;

    return {
      query: q,
      totals: {
        total_books: totals.total_books || 0,
        total_copies: totals.total_copies || 0,
        available_books: totals.available_books || 0
      },
      popular_books: popularBooks,
      recent_books: recentBooks,
      featured_book: featuredBook,
      today: getTodayDateString(),
      settings
    };
  }

  function getReportsData() {
    syncOverdueStatuses();
    const dashboard = getDashboardData();
    const today = getTodayDateString();

    const topBorrowedBooks = db
      .prepare(
        `SELECT b.id, b.title, b.author, b.isbn, b.category, b.total_copies, b.available_copies,
                COUNT(t.id) AS borrow_count
         FROM books b
         LEFT JOIN transactions t ON t.book_id = b.id
         GROUP BY b.id
         HAVING borrow_count > 0
         ORDER BY borrow_count DESC, b.title ASC
         LIMIT 10`
      )
      .all();

    const topMembers = db
      .prepare(
        `SELECT m.id, m.member_code, m.full_name, m.department, m.status,
                COUNT(t.id) AS total_borrowed,
                SUM(CASE WHEN t.actual_return_date IS NULL THEN 1 ELSE 0 END) AS active_loans,
                COALESCE(SUM(t.fine_amount), 0) AS total_fines
         FROM members m
         LEFT JOIN transactions t ON t.member_id = m.id
         GROUP BY m.id
         HAVING total_borrowed > 0
         ORDER BY total_borrowed DESC, m.full_name ASC
         LIMIT 10`
      )
      .all();

    const fineTransactions = db
      .prepare(
        `SELECT t.*,
                b.title AS book_title, b.isbn AS book_isbn,
                m.full_name AS member_name, m.member_code
         FROM transactions t
         JOIN books b ON b.id = t.book_id
         JOIN members m ON m.id = t.member_id
         WHERE t.fine_amount > 0 OR (t.actual_return_date IS NULL AND t.due_date < ?)
         ORDER BY t.updated_at DESC
         LIMIT 25`
      )
      .all(today)
      .map((r) => formatTransactionRow(r, dashboard.settings.fine_per_day));

    return {
      summary: dashboard.summary,
      category_breakdown: dashboard.circulation_stats.categories,
      top_borrowed_books: topBorrowedBooks,
      top_members: topMembers,
      fine_transactions: fineTransactions,
      settings: dashboard.settings
    };
  }

  function globalSearch(queryText, memberScopeId = null) {
    syncOverdueStatuses();
    const q = cleanString(queryText);
    if (!q) {
      return { query: '', books: [], members: [], transactions: [] };
    }

    const like = `%${q}%`;
    const normIsbnLike = `%${normalizeIsbn(q)}%`;
    const settings = getSettings();

    const books = db
      .prepare(
        `SELECT id, title, author, isbn, category, publisher, publication_year,
                total_copies, available_copies
         FROM books
         WHERE title LIKE ? COLLATE NOCASE
            OR author LIKE ? COLLATE NOCASE
            OR category LIKE ? COLLATE NOCASE
            OR REPLACE(REPLACE(UPPER(isbn), '-', ''), ' ', '') LIKE ?
         ORDER BY title COLLATE NOCASE ASC
         LIMIT 15`
      )
      .all(like, like, like, normIsbnLike)
      .map(enrichBook);

    const members = memberScopeId
      ? []
      : db
          .prepare(
            `SELECT id, member_code, full_name, email, department, status
             FROM members
             WHERE full_name LIKE ? COLLATE NOCASE
                OR member_code LIKE ? COLLATE NOCASE
                OR email LIKE ? COLLATE NOCASE
                OR department LIKE ? COLLATE NOCASE
             ORDER BY full_name COLLATE NOCASE ASC
             LIMIT 10`
          )
          .all(like, like, like, like);

    const txScope = memberScopeId ? 't.member_id = ? AND ' : '';
    const txParams = memberScopeId
      ? [memberScopeId, like, like, like, like, like, like]
      : [like, like, like, like, like, like];

    const transactions = db
      .prepare(
        `SELECT t.*,
                b.title AS book_title, b.author AS book_author, b.isbn AS book_isbn,
                b.category AS book_category, b.available_copies AS book_available_copies,
                m.full_name AS member_name, m.member_code, m.email AS member_email,
                m.department AS member_department
         FROM transactions t
         JOIN books b ON b.id = t.book_id
         JOIN members m ON m.id = t.member_id
         WHERE ${txScope}(b.title LIKE ? COLLATE NOCASE
            OR b.author LIKE ? COLLATE NOCASE
            OR b.isbn LIKE ? COLLATE NOCASE
            OR b.category LIKE ? COLLATE NOCASE
            OR m.full_name LIKE ? COLLATE NOCASE
            OR m.member_code LIKE ? COLLATE NOCASE)
         ORDER BY t.id DESC
         LIMIT 10`
      )
      .all(...txParams)
      .map((r) => formatTransactionRow(r, settings.fine_per_day));

    return {
      query: q,
      books,
      members,
      transactions
    };
  }

  return {
    getSettings,
    updateSettings,
    listCategories,
    listBooks,
    getBookById,
    createBook,
    updateBook,
    deleteBook,
    listMembers,
    getMemberById,
    createMember,
    updateMember,
    deleteMember,
    listTransactions,
    getTransactionById,
    issueBook,
    getReturnPreview,
    returnBook,
    getDashboardData,
    getStudentDashboardData,
    getPublicLandingData,
    getReportsData,
    globalSearch
  };
}

module.exports = { createLibraryService };
