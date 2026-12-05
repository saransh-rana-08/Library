const { AppError, sendJson, parseJsonBody } = require('../utils/http');
const { extractToken, setSessionCookie, clearSessionCookie } = require('../services/authService');

function requireAuth(authService, req) {
  const token = extractToken(req);
  const user = authService.getSession(token);
  if (!user) {
    throw new AppError(401, 'Authentication required. Please sign in to continue.');
  }
  return user;
}

function requireAdmin(user) {
  if (user.role !== 'admin') {
    throw new AppError(403, 'Administrator access is required for this action.');
  }
}

function createApiHandler(service, authService) {
  return async function handleApiRequest(req, res, parsedUrl) {
    const method = req.method.toUpperCase();
    const pathname = parsedUrl.pathname;
    const query = Object.fromEntries(parsedUrl.searchParams.entries());

    try {
      if (method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, { status: 'ok', timestamp: new Date().toISOString() });
      }

      if (method === 'GET' && pathname === '/api/public/landing') {
        return sendJson(res, 200, service.getPublicLandingData(query.q || ''));
      }

      // Auth Routes
      if (method === 'GET' && pathname === '/api/auth/me') {
        const token = extractToken(req);
        const user = authService.getSession(token);
        if (!user) {
          return sendJson(res, 200, { authenticated: false, user: null });
        }
        const { token: _ignored, ...safeUser } = user;
        return sendJson(res, 200, { authenticated: true, user: safeUser });
      }

      if (method === 'POST' && pathname === '/api/auth/login') {
        const body = await parseJsonBody(req);
        const result = authService.login(body);
        setSessionCookie(res, result.token);
        return sendJson(res, 200, { user: result.user, token: result.token });
      }

      if (method === 'POST' && pathname === '/api/auth/signup') {
        const body = await parseJsonBody(req);
        const result = authService.signupStudent(body);
        setSessionCookie(res, result.token);
        return sendJson(res, 201, { user: result.user, token: result.token });
      }

      if (method === 'POST' && pathname === '/api/auth/logout') {
        const token = extractToken(req);
        authService.logout(token);
        clearSessionCookie(res);
        return sendJson(res, 200, { logged_out: true });
      }

      // Protected Routes
      const user = requireAuth(authService, req);

      if (method === 'GET' && pathname === '/api/dashboard') {
        if (user.role === 'student') {
          return sendJson(res, 200, service.getStudentDashboardData(user.member_id));
        }
        return sendJson(res, 200, service.getDashboardData());
      }

      if (method === 'GET' && pathname === '/api/search') {
        const scopeMemberId = user.role === 'student' ? user.member_id : null;
        return sendJson(res, 200, service.globalSearch(query.q || '', scopeMemberId));
      }

      if (method === 'GET' && pathname === '/api/reports') {
        requireAdmin(user);
        return sendJson(res, 200, service.getReportsData());
      }

      if (pathname === '/api/settings') {
        if (method === 'GET') {
          return sendJson(res, 200, service.getSettings());
        }
        if (method === 'PUT' || method === 'PATCH') {
          requireAdmin(user);
          const body = await parseJsonBody(req);
          return sendJson(res, 200, service.updateSettings(body));
        }
      }

      if (method === 'GET' && pathname === '/api/books/categories') {
        return sendJson(res, 200, { categories: service.listCategories() });
      }

      if (pathname === '/api/books') {
        if (method === 'GET') {
          return sendJson(res, 200, service.listBooks(query));
        }
        if (method === 'POST') {
          requireAdmin(user);
          const body = await parseJsonBody(req);
          const created = service.createBook(body);
          return sendJson(res, 201, created);
        }
      }

      const bookIdMatch = pathname.match(/^\/api\/books\/(\d+)$/);
      if (bookIdMatch) {
        const id = bookIdMatch[1];
        if (method === 'GET') {
          return sendJson(res, 200, service.getBookById(id));
        }
        if (method === 'PUT' || method === 'PATCH') {
          requireAdmin(user);
          const body = await parseJsonBody(req);
          return sendJson(res, 200, service.updateBook(id, body));
        }
        if (method === 'DELETE') {
          requireAdmin(user);
          return sendJson(res, 200, service.deleteBook(id));
        }
      }

      if (pathname === '/api/members') {
        requireAdmin(user);
        if (method === 'GET') {
          return sendJson(res, 200, { items: service.listMembers(query) });
        }
        if (method === 'POST') {
          const body = await parseJsonBody(req);
          const created = service.createMember(body);
          return sendJson(res, 201, created);
        }
      }

      const memberIdMatch = pathname.match(/^\/api\/members\/(\d+)$/);
      if (memberIdMatch) {
        requireAdmin(user);
        const id = memberIdMatch[1];
        if (method === 'GET') {
          return sendJson(res, 200, service.getMemberById(id));
        }
        if (method === 'PUT' || method === 'PATCH') {
          const body = await parseJsonBody(req);
          return sendJson(res, 200, service.updateMember(id, body));
        }
        if (method === 'DELETE') {
          return sendJson(res, 200, service.deleteMember(id));
        }
      }

      if (method === 'GET' && pathname === '/api/transactions') {
        const scopedQuery =
          user.role === 'student' ? { ...query, member_id: user.member_id } : query;
        return sendJson(res, 200, { items: service.listTransactions(scopedQuery) });
      }

      if (method === 'POST' && pathname === '/api/transactions/issue') {
        requireAdmin(user);
        const body = await parseJsonBody(req);
        const created = service.issueBook(body);
        return sendJson(res, 201, created);
      }

      const returnPreviewMatch = pathname.match(/^\/api\/transactions\/(\d+)\/return-preview$/);
      if (method === 'GET' && returnPreviewMatch) {
        requireAdmin(user);
        return sendJson(
          res,
          200,
          service.getReturnPreview(returnPreviewMatch[1], query.return_date)
        );
      }

      const returnMatch = pathname.match(/^\/api\/transactions\/(\d+)\/return$/);
      if (method === 'POST' && returnMatch) {
        requireAdmin(user);
        const body = await parseJsonBody(req);
        return sendJson(res, 200, service.returnBook(returnMatch[1], body));
      }

      const txIdMatch = pathname.match(/^\/api\/transactions\/(\d+)$/);
      if (method === 'GET' && txIdMatch) {
        const tx = service.getTransactionById(txIdMatch[1]);
        if (user.role === 'student' && tx.member_id !== user.member_id) {
          throw new AppError(403, 'You can only view your own circulation records.');
        }
        return sendJson(res, 200, tx);
      }

      return sendJson(res, 404, { error: `API endpoint ${method} ${pathname} not found.` });
    } catch (err) {
      if (err instanceof AppError) {
        return sendJson(res, err.statusCode, {
          error: err.message,
          details: err.details || undefined
        });
      }
      console.error('Unhandled API error:', err);
      return sendJson(res, 500, { error: 'Internal server error.' });
    }
  };
}

module.exports = { createApiHandler };
