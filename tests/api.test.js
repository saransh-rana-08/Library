const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../server');
const { FIXED_ADMIN_ID, FIXED_ADMIN_PASSWORD } = require('../src/services/authService');

let server;
let baseUrl;
let adminToken = null;

async function apiReq(path, options = {}) {
  const token = options.token !== undefined ? options.token : adminToken;
  const authHeader = token ? { Authorization: `Bearer ${token}` } : {};
  const res = await fetch(`${baseUrl}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...authHeader,
      ...(options.headers || {})
    },
    method: options.method || 'GET',
    body:
      options.body && typeof options.body !== 'string'
        ? JSON.stringify(options.body)
        : options.body
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch (_) {
    json = text;
  }
  return { status: res.status, data: json, headers: res.headers };
}

before(async () => {
  server = createServer({ dbPath: ':memory:' });
  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  server.db.close();
});

describe('Library Management System Auth, RBAC & Core Workflows', () => {
  let bookId;
  let book2Id;
  let memberId;
  let issuedTxId;
  let studentToken;
  let studentMemberId;

  it('serves static HTML shell on / and blocks unauthenticated protected API requests', async () => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /Athenaeum/);
    assert.match(html, /authShell/);

    const meRes = await apiReq('/api/auth/me', { token: null });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.data.authenticated, false);

    const unauthBooks = await apiReq('/api/books', { token: null });
    assert.equal(unauthBooks.status, 401);

    const landingRes = await apiReq('/api/public/landing', { token: null });
    assert.equal(landingRes.status, 200);
    assert.equal(landingRes.data.totals.total_books, 0);
    assert.ok(Array.isArray(landingRes.data.popular_books));
  });

  it('enforces fixed admin credentials and blocks admin sign up', async () => {
    const badAdmin = await apiReq('/api/auth/login', {
      method: 'POST',
      token: null,
      body: { role: 'admin', identifier: FIXED_ADMIN_ID, password: 'wrong-password' }
    });
    assert.equal(badAdmin.status, 401);

    const adminSignup = await apiReq('/api/auth/signup', {
      method: 'POST',
      token: null,
      body: {
        role: 'admin',
        member_code: 'ADM-01',
        full_name: 'Fake Admin',
        email: 'fake@admin.edu',
        password: 'password123'
      }
    });
    assert.equal(adminSignup.status, 403);

    const okAdmin = await apiReq('/api/auth/login', {
      method: 'POST',
      token: null,
      body: {
        role: 'admin',
        identifier: FIXED_ADMIN_ID,
        password: FIXED_ADMIN_PASSWORD
      }
    });
    assert.equal(okAdmin.status, 200);
    assert.equal(okAdmin.data.user.role, 'admin');
    assert.ok(okAdmin.data.token);
    adminToken = okAdmin.data.token;
  });

  it('validates Add Book fields and ISBN checksums', async () => {
    const badRes = await apiReq('/api/books', {
      method: 'POST',
      body: {
        title: '',
        author: '',
        isbn: '12345',
        category: '',
        publisher: '',
        publication_year: 900,
        total_copies: 0
      }
    });
    assert.equal(badRes.status, 400);
    assert.ok(badRes.data.details.title);
    assert.ok(badRes.data.details.isbn);
    assert.ok(badRes.data.details.publication_year);
    assert.ok(badRes.data.details.total_copies);

    const badChecksum = await apiReq('/api/books', {
      method: 'POST',
      body: {
        title: 'Test Book',
        author: 'Test Author',
        isbn: '978-0-13-110362-0',
        category: 'Computer Science',
        publisher: 'Prentice Hall',
        publication_year: 1988,
        total_copies: 2
      }
    });
    assert.equal(badChecksum.status, 400);
    assert.ok(badChecksum.data.details.isbn);
  });

  it('creates books and prevents duplicate ISBN entries (with or without hyphens)', async () => {
    const createRes = await apiReq('/api/books', {
      method: 'POST',
      body: {
        title: 'The C Programming Language',
        author: 'Brian W. Kernighan & Dennis M. Ritchie',
        isbn: '978-0-13-110362-7',
        category: 'Computer Science',
        publisher: 'Prentice Hall',
        publication_year: 1988,
        total_copies: 2,
        description: 'Classic systems programming text.'
      }
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.data.available_copies, 2);
    assert.equal(createRes.data.status, 'Available');
    bookId = createRes.data.id;

    const dupRes = await apiReq('/api/books', {
      method: 'POST',
      body: {
        title: 'Duplicate C Book',
        author: 'Someone',
        isbn: '9780131103627',
        category: 'Computer Science',
        publisher: 'Test Pub',
        publication_year: 2000,
        total_copies: 1
      }
    });
    assert.equal(dupRes.status, 409);

    const create2 = await apiReq('/api/books', {
      method: 'POST',
      body: {
        title: 'Design Patterns',
        author: 'Erich Gamma',
        isbn: '0-201-63361-2',
        category: 'Software Engineering',
        publisher: 'Addison-Wesley',
        publication_year: 1994,
        total_copies: 1
      }
    });
    assert.equal(create2.status, 201);
    book2Id = create2.data.id;
  });

  it('supports catalogue pagination, category filter, and sorting', async () => {
    const filtered = await apiReq(
      '/api/books?category=Software%20Engineering&sort=title_asc&page=1&limit=5'
    );
    assert.equal(filtered.status, 200);
    assert.equal(filtered.data.items.length, 1);
    assert.equal(filtered.data.items[0].title, 'Design Patterns');
    assert.equal(filtered.data.pagination.total, 1);
  });

  it('registers a student via sign up, allows student login, and enforces student RBAC', async () => {
    const signupRes = await apiReq('/api/auth/signup', {
      method: 'POST',
      token: null,
      body: {
        member_code: 'STU-2026-009',
        full_name: 'Maya Lin',
        email: 'maya.lin@university.edu',
        department: 'Computer Science',
        phone: '+1 555 222 3333',
        password: 'StudentPass1',
        confirm_password: 'StudentPass1'
      }
    });
    assert.equal(signupRes.status, 201);
    assert.equal(signupRes.data.user.role, 'student');
    studentMemberId = signupRes.data.user.member_id;

    // Duplicate signup prevented
    const dupSignup = await apiReq('/api/auth/signup', {
      method: 'POST',
      token: null,
      body: {
        member_code: 'STU-2026-009',
        full_name: 'Maya Duplicate',
        email: 'maya2@university.edu',
        password: 'StudentPass1',
        confirm_password: 'StudentPass1'
      }
    });
    assert.equal(dupSignup.status, 409);

    // Student login by email
    const loginRes = await apiReq('/api/auth/login', {
      method: 'POST',
      token: null,
      body: {
        role: 'student',
        identifier: 'maya.lin@university.edu',
        password: 'StudentPass1'
      }
    });
    assert.equal(loginRes.status, 200);
    studentToken = loginRes.data.token;

    // Student can browse books & dashboard
    const studentBooks = await apiReq('/api/books', { token: studentToken });
    assert.equal(studentBooks.status, 200);
    assert.equal(studentBooks.data.items.length, 2);

    const studentDash = await apiReq('/api/dashboard', { token: studentToken });
    assert.equal(studentDash.status, 200);
    assert.equal(studentDash.data.summary.my_active_loans, 0);

    // Student is forbidden from admin actions
    const forbiddenCreateBook = await apiReq('/api/books', {
      method: 'POST',
      token: studentToken,
      body: {
        title: 'Unauthorized',
        author: 'No',
        isbn: '9780132350884',
        category: 'CS',
        publisher: 'Pub',
        publication_year: 2008,
        total_copies: 1
      }
    });
    assert.equal(forbiddenCreateBook.status, 403);

    const forbiddenMembers = await apiReq('/api/members', { token: studentToken });
    assert.equal(forbiddenMembers.status, 403);

    const forbiddenReports = await apiReq('/api/reports', { token: studentToken });
    assert.equal(forbiddenReports.status, 403);
  });

  it('creates and lists members/students as admin', async () => {
    const res = await apiReq('/api/members', {
      method: 'POST',
      body: {
        member_code: 'STU-101',
        full_name: 'Aarav Sharma',
        email: 'aarav@example.edu',
        phone: '+1 555 0101',
        department: 'Computer Science'
      }
    });
    assert.equal(res.status, 201);
    memberId = res.data.id;
  });

  it('issues a book, scopes student transactions, and blocks issuing when 0 copies remain', async () => {
    const issueRes = await apiReq('/api/transactions/issue', {
      method: 'POST',
      body: {
        member_id: memberId,
        book_id: book2Id,
        issue_date: '2026-11-01',
        loan_days: 10
      }
    });
    assert.equal(issueRes.status, 201);
    assert.equal(issueRes.data.due_date, '2026-11-11');
    issuedTxId = issueRes.data.id;

    // Student Maya cannot see Aarav's transactions
    const studentTxs = await apiReq('/api/transactions', { token: studentToken });
    assert.equal(studentTxs.status, 200);
    assert.equal(studentTxs.data.items.length, 0);

    const studentForbiddenTx = await apiReq(`/api/transactions/${issuedTxId}`, {
      token: studentToken
    });
    assert.equal(studentForbiddenTx.status, 403);

    const bookCheck = await apiReq(`/api/books/${book2Id}`);
    assert.equal(bookCheck.data.available_copies, 0);
    assert.equal(bookCheck.data.status, 'Out of Stock');

    const failIssue = await apiReq('/api/transactions/issue', {
      method: 'POST',
      body: {
        member_id: memberId,
        book_id: book2Id,
        issue_date: '2026-11-02'
      }
    });
    assert.equal(failIssue.status, 409);
  });

  it('calculates late fine accurately, prevents duplicate return, and restores availability', async () => {
    const setRes = await apiReq('/api/settings', {
      method: 'PUT',
      body: { fine_per_day: 3.5 }
    });
    assert.equal(setRes.status, 200);
    assert.equal(setRes.data.fine_per_day, 3.5);

    const onTimePreview = await apiReq(
      `/api/transactions/${issuedTxId}/return-preview?return_date=2026-11-11`
    );
    assert.equal(onTimePreview.status, 200);
    assert.equal(onTimePreview.data.overdue_days, 0);
    assert.equal(onTimePreview.data.fine_amount, 0);

    const latePreview = await apiReq(
      `/api/transactions/${issuedTxId}/return-preview?return_date=2026-11-15`
    );
    assert.equal(latePreview.status, 200);
    assert.equal(latePreview.data.overdue_days, 4);
    assert.equal(latePreview.data.fine_amount, 14);

    const returnRes = await apiReq(`/api/transactions/${issuedTxId}/return`, {
      method: 'POST',
      body: { return_date: '2026-11-15', notes: 'Slightly worn cover' }
    });
    assert.equal(returnRes.status, 200);
    assert.equal(returnRes.data.status, 'Returned');
    assert.equal(returnRes.data.actual_return_date, '2026-11-15');
    assert.equal(returnRes.data.overdue_days, 4);
    assert.equal(returnRes.data.fine_amount, 14);

    const bookCheck = await apiReq(`/api/books/${book2Id}`);
    assert.equal(bookCheck.data.available_copies, 1);

    const dupReturn = await apiReq(`/api/transactions/${issuedTxId}/return`, {
      method: 'POST',
      body: { return_date: '2026-11-15' }
    });
    assert.equal(dupReturn.status, 409);
  });

  it('cannot reduce total copies below currently issued copies and protects active loans on delete', async () => {
    const tx = await apiReq('/api/transactions/issue', {
      method: 'POST',
      body: {
        member_id: studentMemberId,
        book_id: bookId,
        issue_date: '2026-11-20',
        due_date: '2026-11-25'
      }
    });
    assert.equal(tx.status, 201);

    // Student Maya now sees her own 1 active loan
    const studentTxs = await apiReq('/api/transactions', { token: studentToken });
    assert.equal(studentTxs.data.items.length, 1);

    const delBook = await apiReq(`/api/books/${bookId}`, { method: 'DELETE' });
    assert.equal(delBook.status, 409);

    const badUpdate = await apiReq(`/api/books/${bookId}`, {
      method: 'PUT',
      body: {
        title: 'The C Programming Language',
        author: 'Kernighan & Ritchie',
        isbn: '978-0-13-110362-7',
        category: 'Computer Science',
        publisher: 'Prentice Hall',
        publication_year: 1988,
        total_copies: 0
      }
    });
    assert.equal(badUpdate.status, 400);

    const ret = await apiReq(`/api/transactions/${tx.data.id}/return`, {
      method: 'POST',
      body: { return_date: '2026-11-22' }
    });
    assert.equal(ret.status, 200);
    assert.equal(ret.data.fine_amount, 0);
  });

  it('returns accurate dashboard stats, reports, global search, and invalidates session on logout', async () => {
    const dash = await apiReq('/api/dashboard');
    assert.equal(dash.status, 200);
    assert.equal(dash.data.summary.total_books, 2);
    assert.equal(dash.data.summary.total_copies, 3);
    assert.equal(dash.data.summary.available_books, 3);
    assert.equal(dash.data.summary.issued_books, 0);
    assert.equal(dash.data.summary.total_members, 2);
    assert.equal(dash.data.summary.total_fine_collected, 14);

    const searchRes = await apiReq('/api/search?q=Aarav');
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.data.members.length, 1);
    assert.equal(searchRes.data.transactions.length, 1);

    // Student global search never exposes members list
    const studentSearch = await apiReq('/api/search?q=Aarav', { token: studentToken });
    assert.equal(studentSearch.status, 200);
    assert.equal(studentSearch.data.members.length, 0);
    assert.equal(studentSearch.data.transactions.length, 0);

    const reports = await apiReq('/api/reports');
    assert.equal(reports.status, 200);
    assert.ok(reports.data.top_borrowed_books.length >= 2);

    // Logout invalidates token
    const logoutRes = await apiReq('/api/auth/logout', {
      method: 'POST',
      token: studentToken
    });
    assert.equal(logoutRes.status, 200);

    const postLogout = await apiReq('/api/books', { token: studentToken });
    assert.equal(postLogout.status, 401);
  });
});
