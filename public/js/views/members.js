import { api, ApiError } from '../api.js';
import {
  escapeHtml,
  formatCurrency,
  formatDate,
  statusBadge,
  showToast,
  openModal,
  closeModal,
  confirmDialog,
  renderLoadingState,
  renderEmptyState
} from '../ui.js';

const membersState = {
  search: '',
  status: 'all'
};

export async function renderMembersView(container, ctx) {
  container.innerHTML = renderLoadingState('Loading members directory...');
  const [resp, settings] = await Promise.all([
    api.getMembers({
      search: membersState.search,
      status: membersState.status === 'all' ? '' : membersState.status
    }),
    api.getSettings()
  ]);
  const members = resp.items || [];
  const sym = settings.currency_symbol || '$';

  container.innerHTML = `
    <div class="toolbar">
      <div class="toolbar-filters">
        <input
          id="memberSearchInput"
          class="form-control toolbar-search"
          type="search"
          placeholder="Search by student ID, name, email, or department..."
          value="${escapeHtml(membersState.search)}"
        />
        <select id="memberStatusSelect" class="form-control" aria-label="Filter by member status">
          <option value="all" ${membersState.status === 'all' ? 'selected' : ''}>All Members</option>
          <option value="Active" ${membersState.status === 'Active' ? 'selected' : ''}>Active</option>
          <option value="Inactive" ${membersState.status === 'Inactive' ? 'selected' : ''}>Inactive</option>
        </select>
      </div>
      <button id="addMemberBtn" class="btn btn-primary btn-sm" type="button">+ Add Member / Student</button>
    </div>

    <div class="card">
      ${
        members.length === 0
          ? renderEmptyState({
              title: membersState.search || membersState.status !== 'all'
                ? 'No matching members found'
                : 'No members registered yet',
              description: membersState.search || membersState.status !== 'all'
                ? 'Try clearing your filters or search text.'
                : 'Add students or library members to issue books and track borrowing history.',
              actionHtml: `<button id="emptyAddMemberBtn" class="btn btn-primary btn-sm" type="button">Add First Member</button>`
            })
          : `
            <div class="table-responsive">
              <table>
                <thead>
                  <tr>
                    <th>Student / Member</th>
                    <th>Member ID</th>
                    <th>Department</th>
                    <th>Contact</th>
                    <th>Active Loans</th>
                    <th>Total Fines</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${members
                    .map(
                      (m) => `
                      <tr>
                        <td>
                          <div class="cell-primary">${escapeHtml(m.full_name)}</div>
                          <div class="cell-secondary">${escapeHtml(m.email)}</div>
                        </td>
                        <td class="mono">${escapeHtml(m.member_code)}</td>
                        <td>${m.department ? escapeHtml(m.department) : '—'}</td>
                        <td class="tabular">${m.phone ? escapeHtml(m.phone) : '—'}</td>
                        <td class="tabular">${m.active_loans || 0}</td>
                        <td class="tabular">${escapeHtml(formatCurrency(m.total_fines || 0, sym))}</td>
                        <td>${statusBadge(m.status)}</td>
                        <td>
                          <div class="table-actions">
                            <button class="btn btn-ghost btn-sm" data-view-member="${m.id}" type="button">History</button>
                            <button class="btn btn-ghost btn-sm" data-edit-member="${m.id}" type="button">Edit</button>
                            <button class="btn btn-ghost btn-sm" style="color:var(--danger);" data-delete-member="${m.id}" data-member-name="${escapeHtml(m.full_name)}" type="button">Delete</button>
                          </div>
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
  container.querySelector('#memberSearchInput').addEventListener('input', (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      membersState.search = e.target.value.trim();
      renderMembersView(container, ctx);
    }, 250);
  });

  container.querySelector('#memberStatusSelect').addEventListener('change', (e) => {
    membersState.status = e.target.value;
    renderMembersView(container, ctx);
  });

  const openAdd = () =>
    openMemberFormModal(null, async () => {
      await ctx.refreshBadges();
      renderMembersView(container, ctx);
    });

  container.querySelector('#addMemberBtn').addEventListener('click', openAdd);
  const emptyBtn = container.querySelector('#emptyAddMemberBtn');
  if (emptyBtn) emptyBtn.addEventListener('click', openAdd);

  container.querySelectorAll('[data-view-member]').forEach((btn) => {
    btn.addEventListener('click', () =>
      openMemberHistoryModal(Number(btn.dataset.viewMember), sym, ctx)
    );
  });

  container.querySelectorAll('[data-edit-member]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const member = await api.getMember(Number(btn.dataset.editMember));
      openMemberFormModal(member, async () => {
        await ctx.refreshBadges();
        renderMembersView(container, ctx);
      });
    });
  });

  container.querySelectorAll('[data-delete-member]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.dataset.deleteMember);
      const name = btn.dataset.memberName;
      const confirmed = await confirmDialog({
        title: 'Delete Member',
        message: `Are you sure you want to delete member "${name}"?`,
        confirmText: 'Delete Member',
        confirmVariant: 'danger'
      });
      if (!confirmed) return;

      try {
        await api.deleteMember(id);
        showToast('Member deleted', `"${name}" was removed.`, 'success');
        await ctx.refreshBadges();
        renderMembersView(container, ctx);
      } catch (err) {
        showToast('Cannot delete member', err.message, 'error');
      }
    });
  });
}

export function openMemberFormModal(member = null, onSaved) {
  const isEdit = Boolean(member);
  openModal({
    title: isEdit ? `Edit Member — ${member.full_name}` : 'Add Student / Member',
    bodyHtml: `
      <form id="memberForm" novalidate>
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label" for="m_code">Student / Member ID <span class="required">*</span></label>
            <input id="m_code" name="member_code" class="form-control mono" type="text" required placeholder="e.g. STU-2026-001" value="${escapeHtml(member?.member_code || '')}" />
            <span class="form-error" data-error-for="member_code"></span>
          </div>

          <div class="form-group">
            <label class="form-label" for="m_status">Account Status</label>
            <select id="m_status" name="status" class="form-control">
              <option value="Active" ${(member?.status || 'Active') === 'Active' ? 'selected' : ''}>Active</option>
              <option value="Inactive" ${member?.status === 'Inactive' ? 'selected' : ''}>Inactive</option>
            </select>
            <span class="form-error" data-error-for="status"></span>
          </div>

          <div class="form-group full">
            <label class="form-label" for="m_name">Full Name <span class="required">*</span></label>
            <input id="m_name" name="full_name" class="form-control" type="text" required placeholder="e.g. Maya Lin" value="${escapeHtml(member?.full_name || '')}" />
            <span class="form-error" data-error-for="full_name"></span>
          </div>

          <div class="form-group">
            <label class="form-label" for="m_email">Email Address <span class="required">*</span></label>
            <input id="m_email" name="email" class="form-control" type="email" required placeholder="maya.lin@university.edu" value="${escapeHtml(member?.email || '')}" />
            <span class="form-error" data-error-for="email"></span>
          </div>

          <div class="form-group">
            <label class="form-label" for="m_phone">Phone Number</label>
            <input id="m_phone" name="phone" class="form-control" type="tel" placeholder="+1 555 234 5678" value="${escapeHtml(member?.phone || '')}" />
            <span class="form-error" data-error-for="phone"></span>
          </div>

          <div class="form-group full">
            <label class="form-label" for="m_dept">Department / Grade</label>
            <input id="m_dept" name="department" class="form-control" type="text" placeholder="e.g. Computer Science" value="${escapeHtml(member?.department || '')}" />
            <span class="form-error" data-error-for="department"></span>
          </div>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="memberCancelBtn">Cancel</button>
      <button type="submit" form="memberForm" class="btn btn-primary" id="memberSaveBtn">${isEdit ? 'Save Changes' : 'Add Member'}</button>
    `,
    onMount: ({ body, footer }) => {
      footer.querySelector('#memberCancelBtn').addEventListener('click', closeModal);
      const form = body.querySelector('#memberForm');
      const saveBtn = footer.querySelector('#memberSaveBtn');

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        form.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
        form.querySelectorAll('[data-error-for]').forEach((el) => (el.textContent = ''));

        const payload = {
          member_code: form.member_code.value.trim(),
          full_name: form.full_name.value.trim(),
          email: form.email.value.trim(),
          phone: form.phone.value.trim(),
          department: form.department.value.trim(),
          status: form.status.value
        };

        const errors = {};
        if (!payload.member_code) errors.member_code = 'Student / Member ID is required.';
        if (!payload.full_name) errors.full_name = 'Full name is required.';
        if (!payload.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) {
          errors.email = 'Valid email address is required.';
        }

        if (Object.keys(errors).length > 0) {
          for (const [f, msg] of Object.entries(errors)) {
            const inp = form.querySelector(`[name="${f}"]`);
            const err = form.querySelector(`[data-error-for="${f}"]`);
            if (inp) inp.classList.add('is-invalid');
            if (err) err.textContent = msg;
          }
          return;
        }

        saveBtn.disabled = true;
        saveBtn.textContent = 'Saving...';
        try {
          if (isEdit) {
            await api.updateMember(member.id, payload);
            showToast('Member updated', `${payload.full_name} updated successfully.`, 'success');
          } else {
            await api.createMember(payload);
            showToast('Member added', `${payload.full_name} added to directory.`, 'success');
          }
          closeModal();
          if (typeof onSaved === 'function') onSaved();
        } catch (err) {
          if (err instanceof ApiError && err.details) {
            for (const [f, msg] of Object.entries(err.details)) {
              const inp = form.querySelector(`[name="${f}"]`);
              const errEl = form.querySelector(`[data-error-for="${f}"]`);
              if (inp) inp.classList.add('is-invalid');
              if (errEl) errEl.textContent = msg;
            }
          }
          showToast('Save failed', err.message, 'error');
          saveBtn.disabled = false;
          saveBtn.textContent = isEdit ? 'Save Changes' : 'Add Member';
        }
      });
    }
  });
}

async function openMemberHistoryModal(memberId, sym, ctx) {
  openModal({
    title: 'Member Borrowing History',
    bodyHtml: renderLoadingState('Loading member history...')
  });

  try {
    const [member, txResp] = await Promise.all([
      api.getMember(memberId),
      api.getTransactions({ member_id: memberId })
    ]);
    const txs = txResp.items || [];

    openModal({
      title: `${member.full_name} (${member.member_code})`,
      bodyHtml: `
        <div class="detail-grid" style="margin-bottom:16px;">
          <div class="detail-item">
            <span class="detail-label">Email</span>
            <span class="detail-value">${escapeHtml(member.email)}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Department</span>
            <span class="detail-value">${escapeHtml(member.department || '—')}</span>
          </div>
        </div>
        ${
          txs.length === 0
            ? renderEmptyState({
                title: 'No borrowing history',
                description: 'This member has not borrowed any books yet.'
              })
            : `
              <div class="table-responsive">
                <table>
                  <thead>
                    <tr>
                      <th>Book</th>
                      <th>Issued</th>
                      <th>Due</th>
                      <th>Status</th>
                      <th>Fine</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${txs
                      .map(
                        (tx) => `
                        <tr>
                          <td>${escapeHtml(tx.book_title)}</td>
                          <td class="tabular">${formatDate(tx.issue_date)}</td>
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
            `
        }
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary" id="historyCloseBtn">Close</button>
        <button type="button" class="btn btn-primary" id="historyIssueBtn">Issue Book to Member</button>
      `,
      onMount: ({ footer }) => {
        footer.querySelector('#historyCloseBtn').addEventListener('click', closeModal);
        footer.querySelector('#historyIssueBtn').addEventListener('click', () => {
          closeModal();
          ctx.navigate('issue-book', { memberId: member.id });
        });
      }
    });
  } catch (err) {
    closeModal();
    showToast('Failed to load member history', err.message, 'error');
  }
}
