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
  const diagnostics = [];

  function auditLog(stage, operation, result, details) {
    const payload = {
      stage,
      operation,
      result,
      ...(details || {})
    };
    diagnostics.push(payload);
    console.info('[AUDIT]', payload);
  }

  function auditError(stage, operation, error, extra) {
    console.error('[AUDIT]', {
      stage,
      operation,
      result: 'failed',
      message: error?.message || null,
      code: error?.code || error?.error_code || null,
      status: error?.status || error?.statusCode || null,
      ...(extra || {})
    });
    diagnostics.push({
      stage,
      operation,
      result: 'failed',
      message: error?.message || null,
      code: error?.code || error?.error_code || null,
      status: error?.status || error?.statusCode || null,
      ...(extra || {})
    });
  }

  function createObjectId() {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
      return globalThis.crypto.randomUUID();
    }
    if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      globalThis.crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = [...bytes].map(value => value.toString(16).padStart(2, '0')).join('');
      return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, char => {
      const value = Math.random() * 16 | 0;
      const random = char === 'x' ? value : (value & 0x3) | 0x8;
      return random.toString(16);
    });
  }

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
    row.dataset.activityNumber = String(index + 1);
    row.innerHTML = `
      <div class="vsas-dwa-activity-head"><strong>Activity ${index + 1}</strong><button type="button" class="vsas-dwa-remove" aria-label="Remove activity">Remove</button></div>
      <div class="vsas-dwa-grid">
        <div class="vsas-dwa-field"><label for="dwaActivityTitle${index + 1}">Task / activity <b>*</b></label><input id="dwaActivityTitle${index + 1}" class="dwa-activity-title" maxlength="180" placeholder="e.g. Prepared and scheduled Instagram content" aria-describedby="dwaActivityTitleError${index + 1}"><span class="vsas-dwa-field-error" id="dwaActivityTitleError${index + 1}" role="alert"></span></div>
        <div class="vsas-dwa-field"><label for="dwaActivityStatus${index + 1}">Outcome / status <b>*</b></label><select id="dwaActivityStatus${index + 1}" class="dwa-activity-status" aria-describedby="dwaActivityStatusError${index + 1}"><option value="completed" selected>Completed</option><option value="in_progress">In progress</option><option value="follow_up">Follow-up required</option><option value="blocked">Blocked</option></select><span class="vsas-dwa-field-error" id="dwaActivityStatusError${index + 1}" role="alert"></span></div>
      </div>
      <div class="vsas-dwa-field"><label for="dwaActivityDetail${index + 1}">What did you do? <b>*</b></label><textarea id="dwaActivityDetail${index + 1}" class="dwa-activity-detail" minlength="10" maxlength="1500" rows="2" placeholder="Describe the work performed and its result..." aria-describedby="dwaActivityDetailError${index + 1}"></textarea><span class="vsas-dwa-field-error" id="dwaActivityDetailError${index + 1}" role="alert"></span></div>`;
    row.querySelector('.vsas-dwa-remove').addEventListener('click', () => {
      if (container.children.length <= 1) {
        showError(container.closest('.vsas-dwa-modal'), 'Activity 1 must remain. You can remove the other activities, but at least one activity is required.');
        return;
      }
      row.remove();
      renumberActivities(container);
    });
    container.appendChild(row);
    row.querySelectorAll('input, textarea, select').forEach(field => {
      field.addEventListener('input', () => clearActivityFieldError(field));
      field.addEventListener('change', () => clearActivityFieldError(field));
    });
  }

  function renumberActivities(container) {
    [...container.children].forEach((row, i) => {
      const number = i + 1;
      row.dataset.activityNumber = String(number);
      row.querySelector('.vsas-dwa-activity-head strong').textContent = `Activity ${number}`;
      const fields = [
        row.querySelector('.dwa-activity-title'),
        row.querySelector('.dwa-activity-status'),
        row.querySelector('.dwa-activity-detail')
      ];
      fields.forEach(field => {
        const suffix = field.classList.contains('dwa-activity-title')
          ? 'Title'
          : field.classList.contains('dwa-activity-status')
            ? 'Status'
            : 'Detail';
        field.id = `dwaActivity${suffix}${number}`;
        field.setAttribute('aria-describedby', `dwaActivity${suffix}Error${number}`);
        const label = field.closest('.vsas-dwa-field')?.querySelector('label');
        label?.setAttribute('for', field.id);
        const error = field.closest('.vsas-dwa-field')?.querySelector('.vsas-dwa-field-error');
        if (error) error.id = `dwaActivity${suffix}Error${number}`;
      });
    });
  }

  function collectActivities(modal) {
    return [...modal.querySelectorAll('.vsas-dwa-activity')].map((row) => ({
      title: row.querySelector('.dwa-activity-title').value.trim(),
      status: row.querySelector('.dwa-activity-status').value,
      detail: row.querySelector('.dwa-activity-detail').value.trim()
    }));
  }

  function clearActivityFieldError(field) {
    field.classList.remove('is-invalid');
    field.removeAttribute('aria-invalid');
    const error = field.closest('.vsas-dwa-field')?.querySelector('.vsas-dwa-field-error');
    if (error) error.textContent = '';
  }

  function validateActivities(modal) {
    const validStatuses = new Set(['completed', 'in_progress', 'follow_up', 'blocked']);
    const rows = [...modal.querySelectorAll('.vsas-dwa-activity')];
    if (!rows.length) {
      return { valid: false, message: 'Activity 1: Please add at least one work activity.', field: null, row: null };
    }

    for (let index = 0; index < rows.length; index += 1) {
      const number = index + 1;
      const row = rows[index];
      const title = row.querySelector('.dwa-activity-title');
      const status = row.querySelector('.dwa-activity-status');
      const detail = row.querySelector('.dwa-activity-detail');
      row.querySelectorAll('.is-invalid').forEach(field => clearActivityFieldError(field));

      if (!title.value.trim()) {
        return showActivityFieldError(row, title, number, 'Please enter an activity title.');
      }
      if (!status.value || !validStatuses.has(status.value)) {
        return showActivityFieldError(row, status, number, 'Please select an activity status.');
      }
      if (!detail.value.trim()) {
        return showActivityFieldError(row, detail, number, 'Please enter an activity description.');
      }
    }

    return { valid: true, activities: collectActivities(modal) };
  }

  function showActivityFieldError(row, field, number, message) {
    field.classList.add('is-invalid');
    field.setAttribute('aria-invalid', 'true');
    const error = field.closest('.vsas-dwa-field')?.querySelector('.vsas-dwa-field-error');
    if (error) error.textContent = `Activity ${number}: ${message}`;
    row.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => field.focus(), 180);
    return { valid: false, message: `Activity ${number}: ${message}`, field, row };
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
      const path = `${userId}/${date}/${createObjectId()}.${extension}`;
      auditLog('C', 'Supabase Storage upload', 'started', { bucket: BUCKET, path, mimeType: file.type, size: file.size });
      const { data, error } = await window.supabaseClient.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
      if (error) {
        auditError('C', 'Supabase Storage upload', error, { bucket: BUCKET, path });
        throw error;
      }
      const uploadedPath = data?.path || path;
      auditLog('C', 'Supabase Storage upload', 'success', { bucket: BUCKET, path: uploadedPath });
      auditLog('D', 'Verify uploaded Storage object', 'started', { bucket: BUCKET, path: uploadedPath });
      const { data: signed, error: signedError } = await window.supabaseClient.storage
        .from(BUCKET).createSignedUrl(uploadedPath, 60);
      if (signedError || !signed?.signedUrl) {
        auditError('D', 'Verify uploaded Storage object', signedError || new Error('Signed URL was not created'), { bucket: BUCKET, path: uploadedPath });
        throw signedError || new Error('Evidence verification failed');
      }
      auditLog('D', 'Verify uploaded Storage object', 'success', { bucket: BUCKET, path: uploadedPath });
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
        auditLog('G', 'Retry existing-audit attendance checkout', 'started', { attendanceId, staffId: user.id, checkOut: checkoutTime });
        const { data: checkedOut, error: retryCheckoutError } = await window.supabaseClient
          .from('attendance').update({ check_out: checkoutTime })
          .eq('id', attendanceId).eq('user_id', user.id).is('check_out', null)
          .select('check_out').maybeSingle();
        active = false;
        if (retryCheckoutError || !checkedOut?.check_out) {
          auditError('G', 'Retry existing-audit attendance checkout', retryCheckoutError || new Error('Checkout confirmation was not returned'), { attendanceId, staffId: user.id });
          throw new Error('Your audit is saved, but checkout is still pending. Please try again.');
        }
        auditLog('G', 'Retry existing-audit attendance checkout', 'success', { attendanceId, checkOut: checkedOut.check_out });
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
        auditLog('A', 'Form validation', 'started', { attendanceId, userId: user.id });
        const submit = modal.querySelector('#vsasDwaSubmit');
        if (submit.disabled) return;
        const activityValidation = validateActivities(modal);
        if (!activityValidation.valid) {
          auditError('A', 'Required activity validation', new Error(activityValidation.message), {
            attendanceId,
            missingField: activityValidation.field?.className || null
          });
          return showError(modal, activityValidation.message);
        }
        const activities = activityValidation.activities;
        const files = [...selectedFiles];
        const summary = modal.querySelector('#vsasDwaSummary').value.trim();
        const projects = modal.querySelector('#vsasDwaProjects').value.trim();
        const tasks = modal.querySelector('#vsasDwaTasks').value.trim();
        if (summary.length < 20) {
          auditError('A', 'Daily summary validation', new Error('Summary shorter than 20 characters'));
          return showError(modal, 'Please provide a more detailed daily work summary (at least 20 characters).');
        }
        if (projects.length < 3) {
          auditError('A', 'Projects validation', new Error('Projects field incomplete'));
          return showError(modal, 'Please list the projects you worked on today.');
        }
        if (tasks.length < 3) {
          auditError('A', 'Tasks validation', new Error('Tasks field incomplete'));
          return showError(modal, 'Please list the tasks you completed today.');
        }
        if (!files.length) {
          auditError('A', 'Evidence selection validation', new Error('No actual File objects selected'));
          return showError(modal, 'At least one supporting screenshot or image is required.');
        }
        if (files.length > MAX_FILES) {
          auditError('A', 'Evidence file count validation', new Error('More than 8 files selected'));
          return showError(modal, `You can upload a maximum of ${MAX_FILES} evidence files.`);
        }
        if (files.some(f => !ALLOWED_TYPES.includes(f.type) || f.size > MAX_FILE_BYTES || f.size === 0)) {
          auditError('A', 'Evidence file type/size validation', new Error('Invalid image file'));
          return showError(modal, 'One or more files are invalid. Use JPG, PNG or WEBP images up to 8 MB each.');
        }
        auditLog('A', 'Form validation', 'success', { activityCount: activities.length, evidenceCount: files.length });
        auditLog('B', 'Retrieve selected evidence File objects', 'success', {
          evidenceCount: files.length,
          files: files.map(file => ({ name: file.name, type: file.type, size: file.size }))
        });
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
          if (priorAuditError) {
            auditError('F', 'Retrieve earlier audit', priorAuditError, { table: 'public.daily_work_audits', attendanceId });
            throw priorAuditError;
          }
          if (priorAudit) {
            const checkoutTime = new Date().toISOString();
            const { data: checkedOut, error: retryCheckoutError } = await window.supabaseClient.from('attendance')
              .update({ check_out: checkoutTime }).eq('id', attendanceId).eq('user_id', user.id).is('check_out', null)
              .select('check_out').maybeSingle();
            if (retryCheckoutError || !checkedOut?.check_out) throw new Error('Your audit is saved, but checkout is still pending. Please try again.');
            close(); resolve(true); return;
          }
          const evidencePaths = await uploadEvidence(files, user.id, date, uploadedEvidence);
          if (!evidencePaths.length) {
            auditError('D', 'Evidence path verification', new Error('No uploaded evidence paths returned'), { bucket: BUCKET });
            throw new Error('No uploaded evidence paths returned');
          }
          const payload = {
            attendance_id: attendanceId,
            staff_id: user.id,
            work_date: date,
            department_snapshot: profile?.department || null,
            position_snapshot: profile?.position || null,
            activity_items: activities,
            daily_summary: `${summary}\n\nProjects worked on:\n${projects}\n\nTasks completed:\n${tasks}`,
            ongoing_work: modal.querySelector('#vsasDwaPending').value.trim() || null,
            blockers: modal.querySelector('#vsasDwaBlockers').value.trim() || null,
            next_steps: modal.querySelector('#vsasDwaNext').value.trim() || null,
            evidence_paths: evidencePaths,
            status: 'submitted'
          };
          auditLog('E', 'Audit database insertion', 'started', {
            table: 'public.daily_work_audits',
            attendanceId,
            staffId: user.id,
            workDate: date,
            evidencePathCount: evidencePaths.length
          });
          const { data: savedAudit, error: auditError } = await window.supabaseClient
            .from('daily_work_audits').insert(payload).select('id').maybeSingle();
          if (auditError) {
            auditError('E', 'Audit database insertion', auditError, { table: 'public.daily_work_audits', attendanceId, staffId: user.id, workDate: date });
            throw auditError;
          }
          auditLog('E', 'Audit database insertion', 'success', { auditId: savedAudit?.id, table: 'public.daily_work_audits' });
          if (!savedAudit?.id) {
            auditError('F', 'Audit verification', new Error('Saved audit ID was not returned'), { table: 'public.daily_work_audits', attendanceId });
            throw new Error('The audit could not be verified after submission.');
          }
          auditLog('F', 'Audit verification', 'success', { auditId: savedAudit.id, attendanceId, staffId: user.id });
          const checkoutTime = new Date().toISOString();
          auditLog('G', 'Attendance checkout', 'started', { table: 'public.attendance', attendanceId, staffId: user.id, checkOut: checkoutTime });
          const { data: checkedOut, error: checkoutError } = await window.supabaseClient
            .from('attendance').update({ check_out: checkoutTime })
            .eq('id', attendanceId).eq('user_id', user.id).is('check_out', null)
            .select('check_out').maybeSingle();
          if (checkoutError) {
            auditError('G', 'Attendance checkout', checkoutError, { table: 'public.attendance', attendanceId, staffId: user.id });
            throw checkoutError;
          }
          if (!checkedOut?.check_out) {
            auditError('G', 'Attendance checkout', new Error('No updated check_out returned'), { table: 'public.attendance', attendanceId, staffId: user.id });
            throw new Error('Checkout confirmation was not returned.');
          }
          auditLog('G', 'Attendance checkout', 'success', { attendanceId, checkOut: checkedOut.check_out });
          auditLog('H', 'Checkout confirmation and dashboard refresh', 'success', { attendanceId, checkOut: checkedOut.check_out });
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

  window.VSASDailyWorkAudit = {
    completeCheckout,
    roleContext,
    showSuccessToast,
    getDiagnostics: () => diagnostics.map(item => ({ ...item }))
  };
})();
