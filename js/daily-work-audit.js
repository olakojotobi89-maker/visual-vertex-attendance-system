/* VSAS Daily Work Audit — add-on module
 * Requires the existing window.supabaseClient and VSASAuth session.
 * This module deliberately does not replace the existing attendance UI.
 */
(function () {
  'use strict';

  const BUCKET = 'vsas-work-evidence';
  const MAX_FILES = 8;
  const MAX_FILE_BYTES = 8 * 1024 * 1024;
  const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  let active = false;

  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const todayLocal = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  };

  function roleContext(profile) {
    const role = `${profile?.position || ''} ${profile?.department || ''} ${profile?.role || ''}`.toLowerCase();
    if (/content|social media|community/.test(role)) return {
      title: 'Content & Social Media Work Audit',
      hint: 'Record posts published, platforms managed, content prepared, captions, scheduling, community engagement and analytics. If nothing was published, explain the preparation or other work completed and attach evidence.'
    };
    if (/business|commercial|cb[o]?/.test(role)) return {
      title: 'Business Development Work Audit',
      hint: 'Record prospects researched, clients contacted, follow-ups, meetings, proposals, partnerships and opportunities progressed. Attach redacted evidence such as outreach records or proposal activity.'
    };
    if (/operation|coo/.test(role)) return {
      title: 'Operations Work Audit',
      hint: 'Record project follow-ups, departmental coordination, staff support, delivery monitoring, operational decisions, issues escalated and resolutions. Attach relevant project or follow-up evidence.'
    };
    if (/cyber|security/.test(role)) return {
      title: 'Cybersecurity Work Audit',
      hint: 'Record assessments, investigations, monitoring, documentation, remediation and security recommendations. Attach sanitized evidence only; never upload passwords, private keys, tokens or exploitable sensitive details.'
    };
    if (/developer|software|web design|program/.test(role)) return {
      title: 'Development Work Audit',
      hint: 'Record features, code changes, bugs fixed, tests, reviews, deployments and technical documentation. Attach screenshots, test results, pull-request references or other work evidence.'
    };
    if (/graphic|design/.test(role)) return {
      title: 'Design Work Audit',
      hint: 'Record briefs handled, designs created, revisions, exports and pending creative work. Attach previews or exported work.'
    };
    if (/video|editor/.test(role)) return {
      title: 'Video Production Work Audit',
      hint: 'Record footage reviewed, edits completed, revisions, exports and pending production. Attach editing screenshots or preview frames.'
    };
    if (/photo/.test(role)) return {
      title: 'Photography Work Audit',
      hint: 'Record shoots, images captured, editing, selections and deliveries. Attach representative photo evidence.'
    };
    if (/market/.test(role)) return {
      title: 'Marketing Work Audit',
      hint: 'Record campaign work, research, content coordination, publishing, performance monitoring and campaign improvements. Attach campaign or analytics evidence.'
    };
    return {
      title: 'Daily Work Audit',
      hint: 'Record the actual company work you carried out today, the outcome, any work still in progress and the evidence supporting your report.'
    };
  }

  function ensureStyles() {
    if (document.getElementById('vsas-dwa-style')) return;
    const link = document.createElement('link');
    link.id = 'vsas-dwa-style'; link.rel = 'stylesheet'; link.href = 'css/daily-work-audit.css';
    document.head.appendChild(link);
  }

  function buildModal(profile) {
    ensureStyles();
    const context = roleContext(profile);
    const modal = document.createElement('div');
    modal.className = 'vsas-dwa-backdrop';
    modal.id = 'vsasDailyWorkAuditModal';
    modal.innerHTML = `
      <section class="vsas-dwa-modal" role="dialog" aria-modal="true" aria-labelledby="vsasDwaTitle">
        <header class="vsas-dwa-header">
          <div><span class="vsas-dwa-eyebrow">VSAS · END-OF-DAY REQUIREMENT</span><h2 id="vsasDwaTitle">${esc(context.title)}</h2><p>${esc(context.hint)}</p></div>
          <button type="button" class="vsas-dwa-close" data-dwa-close aria-label="Close audit">&times;</button>
        </header>
        <form id="vsasDailyWorkAuditForm" class="vsas-dwa-form" novalidate>
          <div class="vsas-dwa-section-title"><span>01</span><div><h3>Work activities</h3><p>List the actual tasks you worked on today. Add one entry for each meaningful activity.</p></div></div>
          <div id="vsasDwaActivities" class="vsas-dwa-activities"></div>
          <button type="button" class="vsas-dwa-add" id="vsasDwaAddActivity">+ Add another activity</button>
          <div class="vsas-dwa-field"><label for="vsasDwaSummary">Daily work summary <b>*</b></label><textarea id="vsasDwaSummary" required minlength="20" maxlength="5000" rows="4" placeholder="Give a clear account of the work you carried out today..."></textarea></div>
          <div class="vsas-dwa-grid">
            <div class="vsas-dwa-field"><label for="vsasDwaProjects">Projects worked on <b>*</b></label><textarea id="vsasDwaProjects" required minlength="3" maxlength="2500" rows="3" placeholder="List the projects you worked on today."></textarea></div>
            <div class="vsas-dwa-field"><label for="vsasDwaTasks">Tasks completed <b>*</b></label><textarea id="vsasDwaTasks" required minlength="3" maxlength="2500" rows="3" placeholder="List the tasks you completed today."></textarea></div>
          </div>
          <div class="vsas-dwa-grid">
            <div class="vsas-dwa-field"><label for="vsasDwaPending">Work still in progress</label><textarea id="vsasDwaPending" maxlength="2500" rows="3" placeholder="What remains unfinished and its current status?"></textarea></div>
            <div class="vsas-dwa-field"><label for="vsasDwaBlockers">Challenges / blockers</label><textarea id="vsasDwaBlockers" maxlength="2500" rows="3" placeholder="Mention delays, dependencies or write None."></textarea></div>
          </div>
          <div class="vsas-dwa-field"><label for="vsasDwaNext">Next steps</label><textarea id="vsasDwaNext" maxlength="2500" rows="2" placeholder="What will you continue or complete next working day?"></textarea></div>
          <div class="vsas-dwa-section-title"><span>02</span><div><h3>Supporting evidence</h3><p>Upload screenshots or work samples that support your report. At least one image is required.</p></div></div>
          <label class="vsas-dwa-upload" for="vsasDwaFiles"><span class="vsas-dwa-upload-icon">↑</span><strong>Select evidence files</strong><span>JPG, PNG or WEBP · Up to ${MAX_FILES} files · 8 MB each</span><input id="vsasDwaFiles" type="file" accept="image/jpeg,image/png,image/webp" multiple></label>
          <div id="vsasDwaFileList" class="vsas-dwa-file-list" aria-live="polite"></div>
          <p class="vsas-dwa-privacy">Only upload evidence related to company work. Hide client personal information and never upload passwords, access tokens, private keys or confidential security secrets.</p>
          <div id="vsasDwaError" class="vsas-dwa-error" role="alert" hidden></div>
          <footer class="vsas-dwa-footer"><button type="button" class="vsas-dwa-cancel" data-dwa-close>Back to Dashboard / Cancel</button><button type="submit" class="vsas-dwa-submit" id="vsasDwaSubmit">Submit audit &amp; check out</button></footer>
        </form>
      </section>`;
    document.body.appendChild(modal);
    return modal;
  }

  function addActivity(container, index) {
    const row = document.createElement('div');
    row.className = 'vsas-dwa-activity';
    row.innerHTML = `
      <div class="vsas-dwa-activity-head"><strong>Activity ${index + 1}</strong><button type="button" class="vsas-dwa-remove" aria-label="Remove activity">Remove</button></div>
      <div class="vsas-dwa-grid">
        <div class="vsas-dwa-field"><label>Task / activity <b>*</b></label><input class="dwa-activity-title" required maxlength="180" placeholder="e.g. Prepared and scheduled Instagram content"></div>
        <div class="vsas-dwa-field"><label>Outcome / status <b>*</b></label><select class="dwa-activity-status" required><option value="">Select status</option><option value="completed">Completed</option><option value="in_progress">In progress</option><option value="follow_up">Follow-up required</option><option value="blocked">Blocked</option></select></div>
      </div>
      <div class="vsas-dwa-field"><label>What did you do? <b>*</b></label><textarea class="dwa-activity-detail" required minlength="10" maxlength="1500" rows="2" placeholder="Describe the work performed and its result..."></textarea></div>`;
    row.querySelector('.vsas-dwa-remove').addEventListener('click', () => { row.remove(); renumberActivities(container); });
    container.appendChild(row);
  }

  function renumberActivities(container) {
    [...container.children].forEach((row, i) => row.querySelector('.vsas-dwa-activity-head strong').textContent = `Activity ${i + 1}`);
  }

  function collectActivities(modal) {
    return [...modal.querySelectorAll('.vsas-dwa-activity')].map((row) => ({
      title: row.querySelector('.dwa-activity-title').value.trim(),
      status: row.querySelector('.dwa-activity-status').value,
      detail: row.querySelector('.dwa-activity-detail').value.trim()
    }));
  }

  function showError(modal, message) {
    const el = modal.querySelector('#vsasDwaError'); el.textContent = message; el.hidden = false;
  }

  function evidenceFileKey(file) {
    return `${file.name}|${file.size}|${file.lastModified}|${file.type}`;
  }

  async function uploadEvidence(files, userId, date, uploadedEvidence) {
    const paths = [];
    for (const file of files) {
      const key = evidenceFileKey(file);
      if (uploadedEvidence?.has(key)) {
        paths.push(uploadedEvidence.get(key));
        continue;
      }
      const extension = file.type === 'image/jpeg' ? 'jpg' : file.type === 'image/png' ? 'png' : 'webp';
      const path = `${userId}/${date}/${crypto.randomUUID()}.${extension}`;
      const { error } = await window.supabaseClient.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
      if (error) throw new Error(`Evidence upload failed: ${error.message}`);
      paths.push(path);
      uploadedEvidence?.set(key, path);
    }
    return paths;
  }

  async function completeCheckout({ user, profile, attendanceId, attendanceDate }) {
    if (active) return false;
    if (!user?.id || !attendanceId) throw new Error('Your active attendance session could not be verified. Refresh the page and try again.');
    active = true;
    try {
      const { data: priorAudit, error: priorAuditError } = await window.supabaseClient
        .from('daily_work_audits').select('id').eq('attendance_id', attendanceId).maybeSingle();
      if (priorAuditError) throw new Error('We could not verify your existing audit. Please try again.');
      if (priorAudit) {
        const checkoutTime = new Date().toISOString();
        const { data: checkedOut, error: retryCheckoutError } = await window.supabaseClient
          .from('attendance').update({ check_out: checkoutTime })
          .eq('id', attendanceId).eq('user_id', user.id).is('check_out', null)
          .select('check_out').maybeSingle();
        active = false;
        if (retryCheckoutError || !checkedOut?.check_out) {
          throw new Error('Your audit is saved, but checkout is still pending. Please try again.');
        }
        return true;
      }
    } catch (error) {
      active = false;
      throw error;
    }
    const modal = buildModal(profile);
    const activityContainer = modal.querySelector('#vsasDwaActivities');
    addActivity(activityContainer, 0);
    const filesInput = modal.querySelector('#vsasDwaFiles');
    const fileList = modal.querySelector('#vsasDwaFileList');
    let selectedFiles = [];
    const previewUrls = [];
    const uploadedEvidence = new Map();
    const close = () => {
      previewUrls.splice(0).forEach(url => URL.revokeObjectURL(url));
      modal.remove();
      active = false;
    };
    modal.querySelectorAll('[data-dwa-close]').forEach((button) => button.addEventListener('click', close));
    modal.querySelector('#vsasDwaAddActivity').addEventListener('click', () => {
      if (activityContainer.children.length >= 15) return showError(modal, 'You can add a maximum of 15 activities.');
      addActivity(activityContainer, activityContainer.children.length);
    });
    const renderFileList = () => {
      previewUrls.splice(0).forEach(url => URL.revokeObjectURL(url));
      fileList.innerHTML = '';
      selectedFiles.forEach((file, index) => {
        const url = URL.createObjectURL(file);
        previewUrls.push(url);
        const item = document.createElement('div');
        item.className = 'vsas-dwa-file';
        item.innerHTML = `<img src="${url}" alt=""><span>${esc(file.name)} · ${(file.size / 1024 / 1024).toFixed(2)} MB</span><button type="button" aria-label="Remove ${esc(file.name)}">Remove</button>`;
        item.querySelector('button').addEventListener('click', () => {
          selectedFiles.splice(index, 1);
          renderFileList();
        });
        fileList.appendChild(item);
      });
    };
    filesInput.addEventListener('change', () => {
      const incoming = [...selectedFiles, ...filesInput.files];
      const unique = incoming.filter((file, index, all) => all.findIndex(f => f.name === file.name && f.size === file.size && f.lastModified === file.lastModified) === index);
      const invalid = unique.find(file => !ALLOWED_TYPES.includes(file.type) || file.size > MAX_FILE_BYTES || file.size === 0);
      if (invalid) {
        showError(modal, 'Only JPG, PNG or WEBP images up to 8 MB are allowed. Empty files are not accepted.');
        filesInput.value = '';
        renderFileList();
        return;
      }
      if (unique.length > MAX_FILES) {
        showError(modal, `You can upload a maximum of ${MAX_FILES} evidence files.`);
        selectedFiles = unique.slice(0, MAX_FILES);
      } else {
        selectedFiles = unique;
      }
      filesInput.value = '';
      const error = modal.querySelector('#vsasDwaError');
      if (error) error.hidden = true;
      renderFileList();
    });

    return new Promise((resolve, reject) => {
      modal.querySelector('#vsasDailyWorkAuditForm').addEventListener('submit', async (event) => {
        event.preventDefault();
        const submit = modal.querySelector('#vsasDwaSubmit');
        if (submit.disabled) return;
        const activities = collectActivities(modal);
        const files = [...selectedFiles];
        const summary = modal.querySelector('#vsasDwaSummary').value.trim();
        const projects = modal.querySelector('#vsasDwaProjects').value.trim();
        const tasks = modal.querySelector('#vsasDwaTasks').value.trim();
        if (!activities.length || activities.some(a => !a.title || !a.status || a.detail.length < 10)) return showError(modal, 'Complete every activity entry before submitting.');
        if (summary.length < 20) return showError(modal, 'Please provide a more detailed daily work summary (at least 20 characters).');
        if (projects.length < 3) return showError(modal, 'Please list the projects you worked on today.');
        if (tasks.length < 3) return showError(modal, 'Please list the tasks you completed today.');
        if (!files.length) return showError(modal, 'At least one supporting screenshot or image is required.');
        if (files.length > MAX_FILES) return showError(modal, `You can upload a maximum of ${MAX_FILES} evidence files.`);
        if (files.some(f => !ALLOWED_TYPES.includes(f.type) || f.size > MAX_FILE_BYTES || f.size === 0)) return showError(modal, 'One or more files are invalid. Use JPG, PNG or WEBP images up to 8 MB each.');
        submit.disabled = true; submit.textContent = 'Uploading evidence & submitting…';
        modal.querySelectorAll('[data-dwa-close]').forEach(b => b.disabled = true);
        filesInput.disabled = true;
        modal.querySelectorAll('.vsas-dwa-remove, .vsas-dwa-file button').forEach(button => { button.disabled = true; });
        try {
          const date = attendanceDate || todayLocal();
          // A previous attempt may have saved the audit but failed at checkout.
          // Reuse that immutable submission rather than creating a duplicate.
          const { data: priorAudit, error: priorAuditError } = await window.supabaseClient
            .from('daily_work_audits').select('id').eq('attendance_id', attendanceId).maybeSingle();
          if (priorAuditError) throw new Error(priorAuditError.message || 'Could not verify an earlier audit submission.');
          if (priorAudit) {
            const checkoutTime = new Date().toISOString();
            const { data: checkedOut, error: retryCheckoutError } = await window.supabaseClient.from('attendance')
              .update({ check_out: checkoutTime }).eq('id', attendanceId).eq('user_id', user.id).is('check_out', null)
              .select('check_out').maybeSingle();
            if (retryCheckoutError || !checkedOut?.check_out) throw new Error('Your audit is saved, but checkout is still pending. Please try again.');
            close(); resolve(true); return;
          }
          const evidencePaths = await uploadEvidence(files, user.id, date, uploadedEvidence);
          const payload = {
            attendance_id: attendanceId,
            staff_id: user.id,
            work_date: date,
            department_snapshot: profile?.department || null,
            position_snapshot: profile?.position || null,
            activity_items: activities,
            daily_summary: summary,
            projects_worked_on: projects,
            tasks_completed: tasks,
            ongoing_work: modal.querySelector('#vsasDwaPending').value.trim() || null,
            blockers: modal.querySelector('#vsasDwaBlockers').value.trim() || null,
            next_steps: modal.querySelector('#vsasDwaNext').value.trim() || null,
            evidence_paths: evidencePaths,
            status: 'submitted'
          };
          const { data: savedAudit, error: auditError } = await window.supabaseClient
            .from('daily_work_audits').insert(payload).select('id').maybeSingle();
          if (auditError) throw new Error('The daily work audit could not be saved. Your attendance remains checked in. Please try again.');
          if (!savedAudit?.id) throw new Error('The audit could not be verified after submission. Please try again.');
          const checkoutTime = new Date().toISOString();
          const { data: checkedOut, error: checkoutError } = await window.supabaseClient
            .from('attendance').update({ check_out: checkoutTime })
            .eq('id', attendanceId).eq('user_id', user.id).is('check_out', null)
            .select('check_out').maybeSingle();
          if (checkoutError || !checkedOut?.check_out) throw new Error('Audit submitted, but checkout was not completed. Please retry checkout; do not submit another audit.');
          close(); resolve(true);
        } catch (error) {
          console.error('[VSAS Daily Work Audit]', error);
          showError(modal, 'The audit could not be submitted or verified. Your attendance remains checked in. Please try again.');
          submit.disabled = false; submit.textContent = 'Submit audit & check out';
          modal.querySelectorAll('[data-dwa-close]').forEach(b => b.disabled = false);
          filesInput.disabled = false;
          modal.querySelectorAll('.vsas-dwa-remove, .vsas-dwa-file button').forEach(button => { button.disabled = false; });
        }
      });
      // The Promise resolves true only after the database accepts the checkout.
      // Closing the modal without submitting cancels the checkout.
      modal.addEventListener('dwa-cancel', () => resolve(false), { once: true });
      modal.querySelectorAll('[data-dwa-close]').forEach((button) => button.addEventListener('click', () => {
        modal.dispatchEvent(new Event('dwa-cancel'));
      }, { once: true }));
    });
  }

  function showSuccessToast(message) {
    const toast = document.createElement('div');
    toast.className = 'vsas-dwa-toast';
    toast.setAttribute('role', 'status');
    toast.textContent = message;
    document.body.appendChild(toast);
    window.setTimeout(() => toast.remove(), 4200);
  }

  window.VSASDailyWorkAudit = { completeCheckout, roleContext, showSuccessToast };
})();
