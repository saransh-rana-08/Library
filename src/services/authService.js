const crypto = require('node:crypto');
const { withTransaction } = require('../db/database');
const { AppError } = require('../utils/http');
const { cleanString, validateMemberPayload } = require('../utils/validators');

const FIXED_ADMIN_ID = (process.env.ADMIN_ID || 'admin').trim();
const FIXED_ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin@123';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const SESSION_COOKIE_NAME = 'lms_session';

function safeEquals(a, b) {
  const hashA = crypto.createHash('sha256').update(String(a)).digest();
  const hashB = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (typeof storedHash !== 'string' || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  } catch (_) {
    return false;
  }
}

function parseCookies(req) {
  const header = req.headers.cookie;
  const cookies = {};
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch (_) {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

function extractToken(req) {
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    const bearer = auth.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookies(req);
  return cookies[SESSION_COOKIE_NAME] || null;
}

function setSessionCookie(res, token) {
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}`
  );
}

function clearSessionCookie(res) {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`
  );
}

function createAuthService(db) {
  function createSessionRecord({ role, username, display_name, member_id = null }) {
    const token = crypto.randomBytes(32).toString('hex');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

    db.prepare(
      `INSERT INTO sessions (token, role, username, display_name, member_id, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(token, role, username, display_name, member_id, expiresAt, now.toISOString());

    return token;
  }

  function signupStudent(payload) {
    if (payload.role && cleanString(payload.role).toLowerCase() === 'admin') {
      throw new AppError(
        403,
        'Administrator sign up is not allowed. Please sign in using the fixed administrator credentials.'
      );
    }

    const errors = {};
    let memberData;
    try {
      memberData = validateMemberPayload({ ...payload, status: 'Active' });
    } catch (err) {
      if (err instanceof AppError && err.details) {
        Object.assign(errors, err.details);
      } else {
        throw err;
      }
    }

    const password = typeof payload.password === 'string' ? payload.password : '';
    const confirmPassword =
      payload.confirm_password !== undefined ? String(payload.confirm_password) : null;

    if (!password) {
      errors.password = 'Password is required.';
    } else if (password.length < 6) {
      errors.password = 'Password must be at least 6 characters long.';
    } else if (password.length > 128) {
      errors.password = 'Password must be 128 characters or fewer.';
    }

    if (confirmPassword !== null && confirmPassword !== password) {
      errors.confirm_password = 'Passwords do not match.';
    }

    if (Object.keys(errors).length > 0) {
      throw new AppError(400, 'Validation failed for student registration.', errors);
    }

    const result = withTransaction(db, () => {
      const dupCode = db
        .prepare('SELECT id FROM members WHERE UPPER(member_code) = ?')
        .get(memberData.member_code);
      if (dupCode) {
        throw new AppError(409, 'A student with this Student / Member ID is already registered.', {
          member_code: 'This Student ID is already registered.'
        });
      }

      const dupEmail = db
        .prepare('SELECT id FROM members WHERE LOWER(email) = ?')
        .get(memberData.email);
      if (dupEmail) {
        throw new AppError(409, 'An account with this email address already exists.', {
          email: 'This email address is already registered.'
        });
      }

      const dupUser = db
        .prepare('SELECT id FROM users WHERE UPPER(username) = ? OR LOWER(email) = ?')
        .get(memberData.member_code, memberData.email);
      if (dupUser) {
        throw new AppError(409, 'An account with these credentials already exists.');
      }

      const now = new Date().toISOString();
      const memberRes = db
        .prepare(
          `INSERT INTO members (member_code, full_name, email, phone, department, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'Active', ?, ?)`
        )
        .run(
          memberData.member_code,
          memberData.full_name,
          memberData.email,
          memberData.phone,
          memberData.department,
          now,
          now
        );

      const memberId = Number(memberRes.lastInsertRowid);
      const passwordHash = hashPassword(password);

      db.prepare(
        `INSERT INTO users (username, email, password_hash, role, member_id, created_at, updated_at)
         VALUES (?, ?, ?, 'student', ?, ?, ?)`
      ).run(memberData.member_code, memberData.email, passwordHash, memberId, now, now);

      const token = createSessionRecord({
        role: 'student',
        username: memberData.member_code,
        display_name: memberData.full_name,
        member_id: memberId
      });

      return {
        token,
        user: {
          role: 'student',
          username: memberData.member_code,
          member_code: memberData.member_code,
          full_name: memberData.full_name,
          email: memberData.email,
          department: memberData.department,
          member_id: memberId
        }
      };
    });

    return result;
  }

  function login(payload) {
    const role = cleanString(payload.role || 'student').toLowerCase();
    const identifier = cleanString(payload.identifier || payload.username || payload.admin_id || '');
    const password = typeof payload.password === 'string' ? payload.password : '';

    if (!['admin', 'student'].includes(role)) {
      throw new AppError(400, 'Role must be either admin or student.');
    }

    const errors = {};
    if (!identifier) {
      errors.identifier =
        role === 'admin' ? 'Administrator ID is required.' : 'Student ID or Email is required.';
    }
    if (!password) {
      errors.password = 'Password is required.';
    }
    if (Object.keys(errors).length > 0) {
      throw new AppError(400, 'Please enter your login credentials.', errors);
    }

    if (role === 'admin') {
      const idMatch = safeEquals(identifier, FIXED_ADMIN_ID);
      const passMatch = safeEquals(password, FIXED_ADMIN_PASSWORD);
      if (!idMatch || !passMatch) {
        throw new AppError(401, 'Invalid administrator ID or password.');
      }

      const token = createSessionRecord({
        role: 'admin',
        username: FIXED_ADMIN_ID,
        display_name: 'Administrator',
        member_id: null
      });

      return {
        token,
        user: {
          role: 'admin',
          username: FIXED_ADMIN_ID,
          full_name: 'Administrator',
          member_id: null
        }
      };
    }

    // Student login by Student ID (member_code) or Email
    const userRow = db
      .prepare(
        `SELECT u.*, m.member_code, m.full_name, m.email AS member_email,
                m.department, m.status AS member_status
         FROM users u
         JOIN members m ON m.id = u.member_id
         WHERE u.role = 'student'
           AND (UPPER(u.username) = UPPER(?) OR LOWER(u.email) = LOWER(?))`
      )
      .get(identifier, identifier);

    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      throw new AppError(401, 'Invalid Student ID / Email or password.');
    }

    if (userRow.member_status !== 'Active') {
      throw new AppError(
        403,
        'Your student account is currently inactive. Please contact the administrator.'
      );
    }

    const token = createSessionRecord({
      role: 'student',
      username: userRow.member_code,
      display_name: userRow.full_name,
      member_id: userRow.member_id
    });

    return {
      token,
      user: {
        role: 'student',
        username: userRow.member_code,
        member_code: userRow.member_code,
        full_name: userRow.full_name,
        email: userRow.member_email,
        department: userRow.department,
        member_id: userRow.member_id
      }
    };
  }

  function getSession(token) {
    if (!token || typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
      return null;
    }

    const session = db.prepare('SELECT * FROM sessions WHERE token = ?').get(token);
    if (!session) return null;

    if (session.expires_at <= new Date().toISOString()) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
      return null;
    }

    if (session.role === 'admin') {
      return {
        token: session.token,
        role: 'admin',
        username: session.username,
        full_name: 'Administrator',
        member_id: null
      };
    }

    const member = db
      .prepare('SELECT id, member_code, full_name, email, department, status FROM members WHERE id = ?')
      .get(session.member_id);

    if (!member || member.status !== 'Active') {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
      return null;
    }

    return {
      token: session.token,
      role: 'student',
      username: member.member_code,
      member_code: member.member_code,
      full_name: member.full_name,
      email: member.email,
      department: member.department,
      member_id: member.id
    };
  }

  function logout(token) {
    if (token) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    }
  }

  return {
    FIXED_ADMIN_ID,
    signupStudent,
    login,
    getSession,
    logout
  };
}

module.exports = {
  createAuthService,
  extractToken,
  setSessionCookie,
  clearSessionCookie,
  FIXED_ADMIN_ID,
  FIXED_ADMIN_PASSWORD
};
