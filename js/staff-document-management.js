(function () {
  "use strict";

  let profile = null;
  let user = null;
  let documents = [];
  let recipients = [];
  let departments = [];
  let channel = null;
  let initialized = false;
  let assignments = [];
  let managedDocumentId = null;

  function canManage() {
    return ["admin", "hr", "manager", "ceo"].includes(String(profile?.role || "").toLowerCase());
  }
  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c]));
  }
  function first(record, names, fallback = "") {
    for (const name of names) if (record?.[name] !== undefined && record[name] !== null) return record[name];
    return fallback;
  }
  function checkbox(name, value, label) {
    return `<label><input type="checkbox" name="${name}" value="${escapeHtml(value)}"> ${escapeHtml(label)}</label>`;
  }

  function selectTab(panelId) {
    document.querySelectorAll(".staff-workspace-tab").forEach(tab => {
      const active = tab.dataset.panel === panelId;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
    });
    document.querySelectorAll(".staff-workspace-panel").forEach(panel => {
      const active = panel.id === panelId;
      panel.classList.toggle("is-active", active);
      panel.hidden = !active;
    });
  }

  async function loadDocuments() {
    const rows = [];
    let from = 0;
    const pageSize = 1000;
    while (true) {
      const { data, error } = await window.supabaseClient
        .from("company_documents")
        .select("*")
        .order("created_at", { ascending: false })
        .range(from, from + pageSize - 1);
      if (error) throw error;
      if (!data?.length) break;
      rows.push(...data);
      if (data.length < pageSize) break;
      from += pageSize;
    }
    documents = rows;
    renderDocuments();
  }

  async function loadRecipients() {
    const profileResult = await window.supabaseClient.from("profiles").select("id, staff_id, first_name, last_name, department, department_id, role, is_active").order("first_name");
    if (profileResult.error) throw profileResult.error;
    recipients = (profileResult.data || []).filter(person => person.is_active !== false);

    const departmentResult = await window.supabaseClient.from("departments").select("id, name").order("name");
    if (departmentResult.error) throw departmentResult.error;
    departments = departmentResult.data || [];

    const assignmentResult = await window.supabaseClient
      .from("company_document_recipients")
      .select("document_id,user_id,department_id,role");
    if (assignmentResult.error) throw assignmentResult.error;
    assignments = assignmentResult.data || [];
    renderRecipientSelectors();
  }

  function renderRecipientSelectors() {
    const staff = document.getElementById("selectedStaffAudience");
    const interns = document.getElementById("selectedInternAudience");
    const departmentList = document.getElementById("selectedDepartmentAudience");
    const roles = document.getElementById("selectedRoleAudience");
    if (!staff || !interns || !departmentList) return;
    staff.innerHTML = recipients.filter(person => String(person.role).toLowerCase() !== "intern").map(person =>
      checkbox("selectedPeople", person.id, `${person.first_name || ""} ${person.last_name || ""}`.trim() || person.staff_id || "Staff member")).join("");
    interns.innerHTML = recipients.filter(person => String(person.role).toLowerCase() === "intern").map(person =>
      checkbox("selectedPeople", person.id, `${person.first_name || ""} ${person.last_name || ""}`.trim() || person.staff_id || "Intern")).join("");
    departmentList.innerHTML = departments.map(department => checkbox("selectedDepartments", department.id, department.name)).join("");
    if (roles) {
      roles.innerHTML = ["admin", "hr", "manager", "ceo", "staff", "intern"].map(role =>
        checkbox("selectedRoles", role, role === "ceo" ? "CEO" : role.charAt(0).toUpperCase() + role.slice(1))).join("");
    }
  }

  function renderDocuments() {
    const list = document.getElementById("adminDocumentList");
    if (!list) return;
    const search = document.getElementById("adminDocumentSearch")?.value.toLowerCase() || "";
    const category = document.getElementById("adminDocumentCategory")?.value || "All";
    const filtered = documents.filter(document => (category === "All" || first(document, ["category"]) === category) &&
      `${first(document, ["title", "name"])} ${first(document, ["description"])} ${first(document, ["category"])}`.toLowerCase().includes(search));
    list.innerHTML = filtered.length ? filtered.map(document => `
      <article class="admin-document-row"><div><h3>${escapeHtml(first(document, ["title", "name"]))}</h3><p>${escapeHtml(first(document, ["description"]))}</p>
      <p>${escapeHtml(first(document, ["category"], "Document"))} · ${escapeHtml(first(document, ["original_filename", "file_name", "filename", "name"], "File"))} · ${escapeHtml(first(document, ["status"], "Draft"))}</p></div>
      <div class="admin-document-actions">
        <button type="button" class="btn btn-secondary" data-preview-document="${escapeHtml(document.id)}">Preview</button>
        <button type="button" class="btn btn-secondary" data-download-document="${escapeHtml(document.id)}">Download</button>
        ${document.is_approved !== true ? `<button type="button" class="btn btn-secondary" data-status-document="${escapeHtml(document.id)}" data-status="approved">Approve</button>` : ""}
        ${document.is_approved === true && document.is_published !== true ? `<button type="button" class="btn btn-primary" data-status-document="${escapeHtml(document.id)}" data-status="published">Publish</button>` : ""}
        ${document.is_published === true ? `<button type="button" class="btn btn-secondary" data-status-document="${escapeHtml(document.id)}" data-status="approved">Unpublish</button>` : ""}
        <button type="button" class="btn btn-secondary" data-status-document="${escapeHtml(document.id)}" data-status="rejected">Reject</button>
        <button type="button" class="btn btn-secondary" data-manage-recipients="${escapeHtml(document.id)}">Manage audience</button>
        <button type="button" class="btn btn-secondary" data-delete-document="${escapeHtml(document.id)}">Delete</button>
      </div>
      ${managedDocumentId === document.id ? renderRecipientManager(document) : ""}
      </article>`).join("") :
      `<div class="table-state" style="display:block"><h3>No documents found</h3><p>Upload a document or adjust the search filter.</p></div>`;
  }

  function bindEvents() {
    document.querySelectorAll(".staff-workspace-tab").forEach(tab => tab.addEventListener("click", () => {
      selectTab(tab.dataset.panel);
      history.replaceState(null, "", tab.dataset.panel === "documentManagementPanel" ? "#documents" : "#staff");
    }));
    document.querySelectorAll('input[name="audience"]').forEach(input => input.addEventListener("change", () => {
      document.getElementById("selectedDocumentAudience").hidden = !document.querySelector('input[name="audience"][value="selected"]:checked');
    }));
    document.getElementById("adminDocumentSearch")?.addEventListener("input", renderDocuments);
    document.getElementById("adminDocumentCategory")?.addEventListener("change", renderDocuments);

    document.getElementById("adminDocumentUploadForm")?.addEventListener("submit", async event => {
      event.preventDefault();
      if (!canManage()) return;
      const form = event.target;
      const files = [...(form.file?.files || [])];
      if (!files.length) return alert("Select at least one file.");
      if (files.some(file => file.size > 25 * 1024 * 1024)) return alert("One or more selected files exceed the 25 MB limit.");

      const submit = form.querySelector('[type="submit"]');
      const audiences = [...form.querySelectorAll('[name="audience"]:checked')].map(input => input.value);
      if (!audiences.length) return alert("Select at least one document audience.");
      const selectedPeople = [...form.querySelectorAll('[name="selectedPeople"]:checked')].map(input => input.value);
      const selectedDepartments = [...form.querySelectorAll('[name="selectedDepartments"]:checked')].map(input => input.value);
      const selectedRoles = [...form.querySelectorAll('[name="selectedRoles"]:checked')].map(input => input.value);
      const approvalSelect = form.elements.approval_status;
      const finalStatus = approvalSelect ? approvalSelect.value : "draft";
      const isApproved = finalStatus === "approved";
      const isPublished = Boolean(form.elements.is_published?.checked);

      if (submit) { submit.disabled = true; submit.textContent = `Uploading ${files.length} file${files.length === 1 ? "" : "s"}…`; }
      const created = [];
      try {
        for (const file of files) {
          const safeName = file.name.replace(/[^a-zA-Z0-9_.-]/g, "_");
          const uniqueId = window.crypto?.randomUUID ? window.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
          const path = `${user.id}/${uniqueId}-${safeName}`;
          const upload = await window.supabaseClient.storage.from("vsas-documents").upload(path, file, {
            cacheControl: "300",
            upsert: false,
            contentType: file.type || "application/octet-stream"
          });
          if (upload.error) throw new Error(`Could not upload ${file.name}: ${upload.error.message}`);

          const { data: document, error } = await window.supabaseClient.from("company_documents").insert({
            title: files.length === 1 ? form.title.value.trim() : `${form.title.value.trim()} - ${file.name}`,
            description: form.description.value.trim(),
            category: form.category.value,
            audience: audiences.join(","),
            status: finalStatus,
            is_approved: isApproved,
            is_published: isPublished,
            approval_status: finalStatus,
            file_name: file.name,
            mime_type: file.type || "application/octet-stream",
            storage_path: path,
            uploaded_by: user.id,
            created_by: user.id,
            created_at: new Date().toISOString()
          }).select("id").single();

          if (error || !document) throw new Error(error?.message || `Could not save metadata for ${file.name}.`);
          created.push({ id: document.id, path });

          const recipientRows = [
            ...selectedPeople.map(id => ({ document_id: document.id, user_id: id })),
            ...selectedDepartments.map(id => ({ document_id: document.id, department_id: id })),
            ...selectedRoles.map(role => ({ document_id: document.id, role }))
          ];
          const uniqueRows = [...new Map(recipientRows.map(row => [JSON.stringify(row), row])).values()];
          if (uniqueRows.length) {
            const recipientInsert = await window.supabaseClient.from("company_document_recipients").insert(uniqueRows);
            if (recipientInsert.error) throw new Error(`Could not register recipients for ${file.name}: ${recipientInsert.error.message}`);
          }
        }
        form.reset();
        document.getElementById("selectedDocumentAudience").hidden = true;
        await loadDocuments();
        alert(`${created.length} document${created.length === 1 ? "" : "s"} uploaded successfully.`);
      } catch (error) {
        for (const item of created) {
          await window.supabaseClient.from("company_document_recipients").delete().eq("document_id", item.id);
          await window.supabaseClient.from("company_documents").delete().eq("id", item.id);
          await window.supabaseClient.storage.from("vsas-documents").remove([item.path]);
        }
        alert(window.VSASSecurity?.safeError(error, "Could not complete the document upload.") || error.message);
      } finally {
        if (submit) { submit.disabled = false; submit.textContent = "Upload document"; }
      }
    });

    document.addEventListener("click", async event => {
      const remove = event.target.closest("[data-delete-document]");
      if (!remove || !canManage()) return;
      const record = documents.find(item => item.id === remove.dataset.deleteDocument);
      if (!record || !confirm(`Delete "${first(record, ["title", "name"])}"?`)) return;
      await window.supabaseClient.from("company_document_recipients").delete().eq("document_id", record.id);
      const path = first(record, ["storage_path", "file_path", "path"]);
      const { error } = await window.supabaseClient.from("company_documents").delete().eq("id", record.id);
      if (error) return alert(error.message || "Could not delete the document.");
      if (path) await window.supabaseClient.storage.from("vsas-documents").remove([path]);
      await loadDocuments();
    });
  }

  async function init() {
    const auth = await window.VSASAuth.requireAuth();
    if (!auth) return;
    user = auth.user;
    profile = auth.profile;
    if (!canManage()) { window.location.href = "dashboard.html"; return; }
    bindEvents();
    try {
      await Promise.all([loadRecipients(), loadDocuments()]);
    } catch (error) {
      alert(window.VSASSecurity?.safeError(error, "Could not load document management.") || error.message);
    }
    selectTab(window.location.hash === "#documents" ? "documentManagementPanel" : "staffRecordsPanel");
    channel = window.supabaseClient.channel("admin-document-management")
      .on("postgres_changes", { event: "*", schema: "public", table: "company_documents" }, () => loadDocuments().catch(console.error))
      .on("postgres_changes", { event: "*", schema: "public", table: "company_document_recipients" }, () => loadDocuments().catch(console.error))
      .subscribe();
  }

  window.addEventListener("beforeunload", () => { if (channel) window.supabaseClient.removeChannel(channel); });
  document.addEventListener("DOMContentLoaded", init);
})();
