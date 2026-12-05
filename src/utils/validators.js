const { AppError } = require('./http');

function cleanString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeIsbn(isbn) {
  return cleanString(isbn).replace(/[-\s]/g, '').toUpperCase();
}

function isValidIsbn10(cleaned) {
  if (!/^\d{9}[\dX]$/.test(cleaned)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const ch = cleaned[i];
    const val = ch === 'X' ? 10 : Number(ch);
    sum += val * (10 - i);
  }
  return sum % 11 === 0;
}

function isValidIsbn13(cleaned) {
  if (!/^\d{13}$/.test(cleaned)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = Number(cleaned[i]);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  const check = (10 - (sum % 10)) % 10;
  return check === Number(cleaned[12]);
}

function validateIsbn(isbn) {
  const raw = cleanString(isbn);
  if (!raw) {
    return { valid: false, message: 'ISBN number is required.' };
  }
  if (!/^[0-9Xx\-\s]+$/.test(raw)) {
    return { valid: false, message: 'ISBN can only contain digits, hyphens, spaces, or X.' };
  }
  const cleaned = normalizeIsbn(raw);
  if (cleaned.length === 10) {
    if (!isValidIsbn10(cleaned)) {
      return { valid: false, message: 'Invalid ISBN-10 checksum or format.' };
    }
    return { valid: true, normalized: cleaned, formatted: raw.toUpperCase() };
  }
  if (cleaned.length === 13) {
    if (!isValidIsbn13(cleaned)) {
      return { valid: false, message: 'Invalid ISBN-13 checksum or format.' };
    }
    return { valid: true, normalized: cleaned, formatted: raw };
  }
  return { valid: false, message: 'ISBN must be a valid 10-digit or 13-digit ISBN.' };
}

function isValidDateString(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function getTodayDateString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysToDate(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d + days);
  const dt = new Date(utc);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function diffDays(laterDateStr, earlierDateStr) {
  const [y1, m1, d1] = laterDateStr.split('-').map(Number);
  const [y2, m2, d2] = earlierDateStr.split('-').map(Number);
  const utc1 = Date.UTC(y1, m1 - 1, d1);
  const utc2 = Date.UTC(y2, m2 - 1, d2);
  return Math.floor((utc1 - utc2) / (1000 * 60 * 60 * 24));
}

function validateBookPayload(payload, { isUpdate = false } = {}) {
  const errors = {};
  const currentYear = new Date().getFullYear();

  const title = cleanString(payload.title);
  const author = cleanString(payload.author);
  const isbnRaw = cleanString(payload.isbn);
  const category = cleanString(payload.category);
  const publisher = cleanString(payload.publisher);
  const description = typeof payload.description === 'string' ? payload.description.trim() : '';

  if (!title) errors.title = 'Book title is required.';
  else if (title.length > 200) errors.title = 'Book title must be 200 characters or fewer.';

  if (!author) errors.author = 'Author name is required.';
  else if (author.length > 150) errors.author = 'Author name must be 150 characters or fewer.';

  const isbnResult = validateIsbn(isbnRaw);
  if (!isbnResult.valid) {
    errors.isbn = isbnResult.message;
  }

  if (!category) errors.category = 'Category / Genre is required.';
  else if (category.length > 80) errors.category = 'Category must be 80 characters or fewer.';

  if (!publisher) errors.publisher = 'Publisher is required.';
  else if (publisher.length > 150) errors.publisher = 'Publisher must be 150 characters or fewer.';

  const yearNum = Number(payload.publication_year);
  if (
    payload.publication_year === undefined ||
    payload.publication_year === null ||
    payload.publication_year === '' ||
    !Number.isInteger(yearNum)
  ) {
    errors.publication_year = 'Publication year must be a valid whole year.';
  } else if (yearNum < 1000 || yearNum > currentYear + 1) {
    errors.publication_year = `Publication year must be between 1000 and ${currentYear + 1}.`;
  }

  const copiesNum = Number(payload.total_copies);
  if (
    payload.total_copies === undefined ||
    payload.total_copies === null ||
    payload.total_copies === '' ||
    !Number.isInteger(copiesNum) ||
    copiesNum < 1
  ) {
    errors.total_copies = 'Total copies must be a positive integer (at least 1).';
  } else if (copiesNum > 10000) {
    errors.total_copies = 'Total copies cannot exceed 10,000.';
  }

  if (description.length > 2000) {
    errors.description = 'Description must be 2000 characters or fewer.';
  }

  if (Object.keys(errors).length > 0) {
    throw new AppError(400, 'Validation failed for book data.', errors);
  }

  return {
    title,
    author,
    isbn: isbnResult.formatted,
    normalizedIsbn: isbnResult.normalized,
    category,
    publisher,
    publication_year: yearNum,
    total_copies: copiesNum,
    description,
    isUpdate
  };
}

function validateMemberPayload(payload) {
  const errors = {};
  const memberCode = cleanString(payload.member_code).toUpperCase();
  const fullName = cleanString(payload.full_name);
  const email = cleanString(payload.email).toLowerCase();
  const phone = cleanString(payload.phone);
  const department = cleanString(payload.department);
  const status = payload.status ? cleanString(payload.status) : 'Active';

  if (!memberCode) {
    errors.member_code = 'Student / Member ID is required.';
  } else if (!/^[A-Z0-9\-_]{2,32}$/.test(memberCode)) {
    errors.member_code = 'Member ID must be 2-32 alphanumeric characters, hyphens, or underscores.';
  }

  if (!fullName) {
    errors.full_name = 'Full name is required.';
  } else if (fullName.length > 150) {
    errors.full_name = 'Full name must be 150 characters or fewer.';
  }

  if (!email) {
    errors.email = 'Email address is required.';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'Please provide a valid email address.';
  }

  if (phone && !/^[+\d\s\-()]{6,25}$/.test(phone)) {
    errors.phone = 'Please provide a valid phone number.';
  }

  if (department.length > 100) {
    errors.department = 'Department must be 100 characters or fewer.';
  }

  if (!['Active', 'Inactive'].includes(status)) {
    errors.status = 'Status must be Active or Inactive.';
  }

  if (Object.keys(errors).length > 0) {
    throw new AppError(400, 'Validation failed for member data.', errors);
  }

  return {
    member_code: memberCode,
    full_name: fullName,
    email,
    phone,
    department,
    status
  };
}

function validateSettingsPayload(payload) {
  const errors = {};
  const result = {};

  if (payload.library_name !== undefined) {
    const name = cleanString(payload.library_name);
    if (!name || name.length > 120) {
      errors.library_name = 'Library name is required and must be 120 characters or fewer.';
    } else {
      result.library_name = name;
    }
  }

  if (payload.fine_per_day !== undefined) {
    const fine = Number(payload.fine_per_day);
    if (Number.isNaN(fine) || fine < 0 || fine > 1000) {
      errors.fine_per_day = 'Fine per day must be a valid number between 0 and 1000.';
    } else {
      result.fine_per_day = fine.toFixed(2);
    }
  }

  if (payload.default_loan_days !== undefined) {
    const days = Number(payload.default_loan_days);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      errors.default_loan_days = 'Default loan period must be a whole number between 1 and 365 days.';
    } else {
      result.default_loan_days = String(days);
    }
  }

  if (payload.max_books_per_member !== undefined) {
    const maxBooks = Number(payload.max_books_per_member);
    if (!Number.isInteger(maxBooks) || maxBooks < 1 || maxBooks > 50) {
      errors.max_books_per_member = 'Max books per member must be a whole number between 1 and 50.';
    } else {
      result.max_books_per_member = String(maxBooks);
    }
  }

  if (payload.currency_symbol !== undefined) {
    const sym = cleanString(payload.currency_symbol);
    if (!sym || sym.length > 5) {
      errors.currency_symbol = 'Currency symbol must be 1 to 5 characters.';
    } else {
      result.currency_symbol = sym;
    }
  }

  if (Object.keys(errors).length > 0) {
    throw new AppError(400, 'Validation failed for settings.', errors);
  }

  return result;
}

module.exports = {
  cleanString,
  normalizeIsbn,
  validateIsbn,
  isValidDateString,
  getTodayDateString,
  addDaysToDate,
  diffDays,
  validateBookPayload,
  validateMemberPayload,
  validateSettingsPayload
};
