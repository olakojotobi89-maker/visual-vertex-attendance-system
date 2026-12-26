(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let audits = [];

  async function init() {
    const auth = await window.VSASAuth.requireAuth();
    if (!auth) return;
    const role = String(auth.profile?.role || '').toLowerCase();
    if (!['admin','hr','manager','ceo','coo','cbo'].includes(role)) {
      document.querySelector('.dwa-review-main').innerHTML = '<div class="dwa-review-empty">You are not authorized to review staff daily work audits.</div>';
      return;
    }
    const now = new Date();
    $('dwaReviewDate').value = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
    $('dwaReviewDate').addEventListener('change', loadAudits);
    $('dwaReviewDepartment').addEventListener('change', renderAudits);
    $('dwaReviewClose').addEventListener('click', () => $('dwaReviewDetail').classList.remove('is-open'));
    await loadAudits();
  }

  async function loadAudits() {
    const list = $('dwaReviewList'); list.innerHTML = '<div class="dwa-review-empty">Loading daily work audits…</div>';
    const date = $('dwaReviewDate').value;
    let query = window.supabaseClient.from('daily_work_audits')
      .select('id,attendance_id,staff_id,work_date,department_snapshot,position_snapshot,activity_items,daily_summary,projects_worked_on,tasks_completed,ongoing_work,blockers,next_steps,evidence_paths,submitted_at,profiles!daily_work_audits_staff_id_fkey(first_name,last_name,department,position)')
      .order('submitted_at', { ascending: false }).limit(150);
    if (date) query = query.eq('work_date', date);
    const { data, error } = await query;
    if (error) { console.error('[VSAS DWA review]', error); list.innerHTML = '<div class="dwa-review-empty">Could not load audit submissions. Confirm the migration is applied and your account has management access.</div>'; return; }
    audits = data || [];
    const departments = [...new Set(audits.map(a => a.department_snapshot || a.profiles?.department).filter(Boolean))].sort();
    const select = $('dwaReviewDepartment'); const previous = select.value;
    select.innerHTML = '<option value="">All departments</option>' + departments.map(d => `<option value="${esc(d)}">${esc(d)}</option>`).join('');
    select.value = departments.includes(previous) ? previous : '';
    renderAudits();
  }

  function renderAudits() {
    const department = $('dwaReviewDepartment').value;
    const rows = audits.filter(a => !department || (a.department_snapshot || a.profiles?.department) === department);
    const list = $('dwaReviewList');
    if (!rows.length) { list.innerHTML = '<div class="dwa-review-empty">No daily work audits were submitted for this filter.</div>'; return; }
    list.innerHTML = rows.map((a, i) => {
      const p = a.profiles || {}; const name = `${p.first_name || ''} ${p.last_name || ''}`.trim() || 'Staff member';
      return `<article class="dwa-review-card"><div><h3>${esc(name)}</h3><div class="dwa-review-meta">${esc(a.position_snapshot || p.position || 'Staff')} · ${esc(a.department_snapshot || p.department || 'Unassigned')}<br>${esc(a.work_date)} · Submitted ${new Date(a.submitted_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}<br>${a.activity_items?.length || 0} activities · ${a.evidence_paths?.length || 0} evidence file(s)</div></div><div><span class="dwa-review-status">Submitted</span> <button class="dwa-review-open" data-audit-index="${i}">Review audit</button></div></article>`;
    }).join('');
    [...list.querySelectorAll('[data-audit-index]')].forEach(btn => btn.addEventListener('click', () => showDetail(rows[Number(btn.dataset.auditIndex)])));
  }

  async function showDetail(audit) {
    const p = audit.profiles || {}; const name = `${p.first_name || ''} ${p.last_name || ''}`.trim() || 'Staff member';
    const content = $('dwaReviewDetailContent');
    content.innerHTML = `<h2>${esc(name)} — Daily Work Audit</h2><p>${esc(audit.position_snapshot || p.position || 'Staff')} · ${esc(audit.department_snapshot || p.department || 'Unassigned')} · ${esc(audit.work_date)}</p><h3>Daily summary</h3><p>${esc(audit.daily_summary)}</p><h3>Projects worked on</h3><p>${esc(audit.projects_worked_on || 'Not specified')}</p><h3>Tasks completed</h3><p>${esc(audit.tasks_completed || 'Not specified')}</p><h3>Activities</h3><ol>${(audit.activity_items || []).map(item => `<li><strong>${esc(item.title)}</strong> (${esc(String(item.status || '').replace('_',' '))})<br>${esc(item.detail)}</li>`).join('')}</ol><h3>Work still in progress</h3><p>${esc(audit.ongoing_work || 'Not specified')}</p><h3>Challenges / blockers</h3><p>${esc(audit.blockers || 'Not specified')}</p><h3>Next steps</h3><p>${esc(audit.next_steps || 'Not specified')}</p><h3>Supporting evidence</h3><div class="dwa-review-evidence" id="dwaReviewEvidence">Preparing secure evidence links…</div>`;
    $('dwaReviewDetail').classList.add('is-open');
    const evidence = $('dwaReviewEvidence'); evidence.innerHTML = '';
    for (const path of (audit.evidence_paths || [])) {
      const { data, error } = await window.supabaseClient.storage.from('vsas-work-evidence').createSignedUrl(path, 300);
      if (error || !data?.signedUrl) { const span = document.createElement('span'); span.textContent = 'An evidence file could not be opened.'; evidence.appendChild(span); continue; }
      const link = document.createElement('a'); link.href = data.signedUrl; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = 'Open evidence image'; evidence.appendChild(link);
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
