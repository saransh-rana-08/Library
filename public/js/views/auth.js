import { api, ApiError } from '../api.js';
import { showToast } from '../ui.js';

const authState = {
  mode: 'login', // 'login' | 'signup'
  loginRole: 'student' // 'student' | 'admin'
};

const EYE_ICON = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/>
    <circle cx="12" cy="12" r="3"/>
  </svg>
`;

const EYE_OFF_ICON = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
    <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/>
    <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/>
    <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/>
    <line x1="2" y1="2" x2="22" y2="22"/>
  </svg>
`;

export function renderAuthView(container, onAuthenticated, options = {}) {
  if (options.mode) authState.mode = options.mode;
  if (options.role) authState.loginRole = options.role;
  const onBack = options.onBack || null;

  const isLogin = authState.mode === 'login';
  const isAdminLogin = isLogin && authState.loginRole === 'admin';

  container.innerHTML = `
    <div class="auth-split">
      <!-- Left Dark Showcase Panel -->
      <section class="auth-hero" aria-label="Library Highlights">
        <div class="auth-hero-rings" aria-hidden="true">
          <span></span>
          <span></span>
        </div>

        <div class="auth-hero-tagline">
          Smart library access made simple — books, loans, and catalogues for you.
        </div>

        <h1 class="auth-hero-headline">
          Manage<br />your library
        </h1>

        <div class="auth-phone-stage" aria-hidden="true">
          <div class="auth-phone">
            <div class="auth-phone-screen">
              <div class="phone-top-card">
                <div class="phone-notch"></div>
                <div class="phone-meta-row">
                  <span>Circulation</span>
                  <span>Weekly Activity</span>
                </div>
                <div class="phone-stat-big tabular">1,240 <span style="font-size:12px;color:#64748b;font-weight:500;">Books</span></div>
                <div class="phone-bars">
                  <div class="phone-bar-col"><div class="phone-bar-fill" style="height:42%;"></div></div>
                  <div class="phone-bar-col"><div class="phone-bar-fill" style="height:56%;"></div></div>
                  <div class="phone-bar-col"><div class="phone-bar-fill" style="height:78%;"></div></div>
                  <div class="phone-bar-col"><div class="phone-bar-fill" style="height:64%;"></div></div>
                  <div class="phone-bar-col"><div class="phone-bar-fill" style="height:88%;"></div></div>
                  <div class="phone-bar-col"><div class="phone-bar-fill" style="height:52%;"></div></div>
                  <div class="phone-bar-col"><div class="phone-bar-fill" style="height:36%;"></div></div>
                </div>
              </div>
              <div class="phone-bottom-card">
                <div class="phone-bottom-label">Catalogue Status</div>
                <div class="phone-mini-tiles">
                  <div class="phone-mini-tile">
                    <strong>94%</strong>
                    <span>Available</span>
                  </div>
                  <div class="phone-mini-tile">
                    <strong>14d</strong>
                    <span>Loan Term</span>
                  </div>
                  <div class="phone-mini-tile">
                    <strong>24/7</strong>
                    <span>Access</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Right Rounded White Auth Panel -->
      <section class="auth-panel">
        <header class="auth-panel-header">
          <div style="display:flex;align-items:center;gap:12px;">
            ${
              onBack
                ? `<button type="button" id="authBackHomeBtn" class="auth-top-switch" title="Back to Landing Page" style="padding:6px 8px;">← Home</button>`
                : ''
            }
            <div class="auth-brand-mark">
              <span class="auth-brand-ring" aria-hidden="true"></span>
              <span>Athenaeum</span>
            </div>
          </div>

          <button
            type="button"
            class="auth-top-switch"
            id="authModeSwitchBtn"
            data-target-mode="${isLogin ? 'signup' : 'login'}"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
              <circle cx="9" cy="7" r="4"/>
              ${isLogin ? '<path d="M19 8v6M22 11h-6"/>' : '<path d="M16 11l2 2 4-4"/>'}
            </svg>
            <span>${isLogin ? 'Sign Up' : 'Sign In'}</span>
          </button>
        </header>

        <div class="auth-panel-main">
          <div class="auth-form-wrap ${isLogin ? '' : 'signup-wide'}">
            <h2 class="auth-title">${isLogin ? 'Sign In' : 'Student Sign Up'}</h2>

            <div id="authBanner" class="hidden"></div>

            ${
              isLogin
                ? `
                  <div class="role-switcher" role="group" aria-label="Select account role">
                    <button
                      type="button"
                      class="role-pill ${authState.loginRole === 'student' ? 'active' : ''}"
                      data-login-role="student"
                    >
                      Student
                    </button>
                    <button
                      type="button"
                      class="role-pill ${authState.loginRole === 'admin' ? 'active' : ''}"
                      data-login-role="admin"
                    >
                      Admin
                    </button>
                  </div>

                  <form id="loginForm" novalidate>
                    <div class="auth-field">
                      <div class="auth-input-wrap">
                        <input
                          id="login_identifier"
                          name="identifier"
                          class="auth-pill-input ${isAdminLogin ? 'mono' : ''}"
                          type="text"
                          required
                          autocomplete="username"
                          aria-label="${isAdminLogin ? 'Administrator ID' : 'Student ID or Email'}"
                          placeholder="${isAdminLogin ? 'Administrator ID (fixed)' : 'Student ID or Email'}"
                        />
                      </div>
                      <span class="form-error" style="padding-left:14px;" data-error-for="identifier"></span>
                    </div>

                    <div class="auth-field">
                      <div class="auth-input-wrap">
                        <input
                          id="login_password"
                          name="password"
                          class="auth-pill-input has-icon"
                          type="password"
                          required
                          autocomplete="current-password"
                          aria-label="Password"
                          placeholder="Password"
                        />
                        <button
                          type="button"
                          class="auth-eye-btn"
                          data-toggle-pw="login_password"
                          aria-label="Show password"
                        >
                          ${EYE_OFF_ICON}
                        </button>
                      </div>
                      <span class="form-error" style="padding-left:14px;" data-error-for="password"></span>
                    </div>

                    <div class="auth-aux-row">
                      <button type="button" id="authHelpLink" class="auth-coral-link">
                        ${isAdminLogin ? 'Fixed admin login info' : 'Forgot password?'}
                      </button>
                      ${
                        !isAdminLogin
                          ? `<button type="button" id="inlineSignupLink" class="auth-coral-link" style="color:#64748b;">New student?</button>`
                          : `<span style="font-size:12px;color:#94a3b8;">Admin sign-up disabled</span>`
                      }
                    </div>

                    <button type="submit" id="loginSubmitBtn" class="auth-gradient-btn">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/>
                        <polyline points="10 17 15 12 10 7"/>
                        <line x1="15" y1="12" x2="3" y2="12"/>
                      </svg>
                      <span>Sign In</span>
                    </button>
                  </form>
                `
                : `
                  <form id="signupForm" novalidate>
                    <div class="auth-signup-grid">
                      <div class="auth-field">
                        <input id="su_member_code" name="member_code" class="auth-pill-input mono" type="text" required aria-label="Student ID" placeholder="Student ID (e.g. STU-001)" />
                        <span class="form-error" style="padding-left:14px;" data-error-for="member_code"></span>
                      </div>

                      <div class="auth-field">
                        <input id="su_department" name="department" class="auth-pill-input" type="text" aria-label="Department" placeholder="Department (Optional)" />
                        <span class="form-error" style="padding-left:14px;" data-error-for="department"></span>
                      </div>

                      <div class="auth-field full">
                        <input id="su_full_name" name="full_name" class="auth-pill-input" type="text" required aria-label="Full Name" placeholder="Full Name" />
                        <span class="form-error" style="padding-left:14px;" data-error-for="full_name"></span>
                      </div>

                      <div class="auth-field">
                        <input id="su_email" name="email" class="auth-pill-input" type="email" required aria-label="Email Address" placeholder="Email Address" />
                        <span class="form-error" style="padding-left:14px;" data-error-for="email"></span>
                      </div>

                      <div class="auth-field">
                        <input id="su_phone" name="phone" class="auth-pill-input" type="tel" aria-label="Phone Number" placeholder="Phone (Optional)" />
                        <span class="form-error" style="padding-left:14px;" data-error-for="phone"></span>
                      </div>

                      <div class="auth-field">
                        <div class="auth-input-wrap">
                          <input id="su_password" name="password" class="auth-pill-input has-icon" type="password" required minlength="6" autocomplete="new-password" aria-label="Password" placeholder="Password (6+ chars)" />
                          <button type="button" class="auth-eye-btn" data-toggle-pw="su_password" aria-label="Show password">
                            ${EYE_OFF_ICON}
                          </button>
                        </div>
                        <span class="form-error" style="padding-left:14px;" data-error-for="password"></span>
                      </div>

                      <div class="auth-field">
                        <div class="auth-input-wrap">
                          <input id="su_confirm_password" name="confirm_password" class="auth-pill-input has-icon" type="password" required minlength="6" autocomplete="new-password" aria-label="Confirm Password" placeholder="Confirm Password" />
                          <button type="button" class="auth-eye-btn" data-toggle-pw="su_confirm_password" aria-label="Show password">
                            ${EYE_OFF_ICON}
                          </button>
                        </div>
                        <span class="form-error" style="padding-left:14px;" data-error-for="confirm_password"></span>
                      </div>
                    </div>

                    <button type="submit" id="signupSubmitBtn" class="auth-gradient-btn" style="margin-top:18px;">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
                        <circle cx="9" cy="7" r="4"/>
                        <path d="M19 8v6M22 11h-6"/>
                      </svg>
                      <span>Create Student Account</span>
                    </button>
                  </form>
                `
            }
          </div>
        </div>
      </section>
    </div>
  `;

  const backHomeBtn = container.querySelector('#authBackHomeBtn');
  if (backHomeBtn && typeof onBack === 'function') {
    backHomeBtn.addEventListener('click', onBack);
  }

  // Top-right Sign Up / Sign In toggle
  container.querySelector('#authModeSwitchBtn').addEventListener('click', (e) => {
    authState.mode = e.currentTarget.dataset.targetMode;
    renderAuthView(container, onAuthenticated, { onBack });
  });

  // Role pills under Sign In
  container.querySelectorAll('[data-login-role]').forEach((btn) => {
    btn.addEventListener('click', () => {
      authState.loginRole = btn.dataset.loginRole;
      renderAuthView(container, onAuthenticated, { onBack });
    });
  });

  // Show/hide password toggle
  container.querySelectorAll('[data-toggle-pw]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = container.querySelector(`#${btn.dataset.togglePw}`);
      if (!input) return;
      const showing = input.type === 'text';
      input.type = showing ? 'password' : 'text';
      btn.innerHTML = showing ? EYE_OFF_ICON : EYE_ICON;
      btn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
    });
  });

  const banner = container.querySelector('#authBanner');

  const helpLink = container.querySelector('#authHelpLink');
  if (helpLink) {
    helpLink.addEventListener('click', () => {
      banner.className = 'alert alert-info';
      banner.textContent = isAdminLogin
        ? 'Administrator login uses fixed system credentials configured on the server.'
        : 'Please contact your library administrator if you need help resetting your student password.';
    });
  }

  const inlineSignupLink = container.querySelector('#inlineSignupLink');
  if (inlineSignupLink) {
    inlineSignupLink.addEventListener('click', () => {
      authState.mode = 'signup';
      renderAuthView(container, onAuthenticated, { onBack });
    });
  }

  const loginForm = container.querySelector('#loginForm');
  if (loginForm) {
    const submitBtn = container.querySelector('#loginSubmitBtn');
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearFormErrors(loginForm);
      banner.className = 'hidden';

      const identifier = loginForm.identifier.value.trim();
      const password = loginForm.password.value;
      const errors = {};
      if (!identifier) {
        errors.identifier =
          authState.loginRole === 'admin'
            ? 'Administrator ID is required.'
            : 'Student ID or Email is required.';
      }
      if (!password) errors.password = 'Password is required.';

      if (Object.keys(errors).length > 0) {
        applyFormErrors(loginForm, errors);
        return;
      }

      submitBtn.disabled = true;
      submitBtn.querySelector('span').textContent = 'Signing In...';
      try {
        const res = await api.login({
          role: authState.loginRole,
          identifier,
          password
        });
        showToast('Welcome back', `Signed in as ${res.user.full_name}.`, 'success');
        onAuthenticated(res.user);
      } catch (err) {
        if (err instanceof ApiError && err.details) {
          applyFormErrors(loginForm, err.details);
        }
        banner.className = 'alert alert-danger';
        banner.textContent = err.message;
        submitBtn.disabled = false;
        submitBtn.querySelector('span').textContent = 'Sign In';
      }
    });
  }

  const signupForm = container.querySelector('#signupForm');
  if (signupForm) {
    const submitBtn = container.querySelector('#signupSubmitBtn');
    signupForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearFormErrors(signupForm);
      banner.className = 'hidden';

      const payload = {
        member_code: signupForm.member_code.value.trim(),
        full_name: signupForm.full_name.value.trim(),
        email: signupForm.email.value.trim(),
        department: signupForm.department.value.trim(),
        phone: signupForm.phone.value.trim(),
        password: signupForm.password.value,
        confirm_password: signupForm.confirm_password.value
      };

      const errors = {};
      if (!payload.member_code) errors.member_code = 'Student ID is required.';
      if (!payload.full_name) errors.full_name = 'Full name is required.';
      if (!payload.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) {
        errors.email = 'Valid email address is required.';
      }
      if (!payload.password || payload.password.length < 6) {
        errors.password = 'Password must be at least 6 characters.';
      }
      if (payload.confirm_password !== payload.password) {
        errors.confirm_password = 'Passwords do not match.';
      }

      if (Object.keys(errors).length > 0) {
        applyFormErrors(signupForm, errors);
        return;
      }

      submitBtn.disabled = true;
      submitBtn.querySelector('span').textContent = 'Creating Account...';
      try {
        const res = await api.signup(payload);
        showToast(
          'Account created',
          `Welcome, ${res.user.full_name}! Your student account is active.`,
          'success'
        );
        onAuthenticated(res.user);
      } catch (err) {
        if (err instanceof ApiError && err.details) {
          applyFormErrors(signupForm, err.details);
        }
        banner.className = 'alert alert-danger';
        banner.textContent = err.message;
        submitBtn.disabled = false;
        submitBtn.querySelector('span').textContent = 'Create Student Account';
      }
    });
  }
}

function clearFormErrors(form) {
  form.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
  form.querySelectorAll('[data-error-for]').forEach((el) => (el.textContent = ''));
}

function applyFormErrors(form, errors) {
  clearFormErrors(form);
  for (const [field, msg] of Object.entries(errors)) {
    const inp = form.querySelector(`[name="${field}"]`);
    const errEl = form.querySelector(`[data-error-for="${field}"]`);
    if (inp) inp.classList.add('is-invalid');
    if (errEl) errEl.textContent = msg;
  }
}
