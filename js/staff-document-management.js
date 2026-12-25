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

  function resolveSelectedUserIds(selectedPeople, selectedDepartments, selectedRoles) {
    const selectedSet = new Set();
    for (const id of selectedPeople) {
      if (recipients.some(person => person.id === id && person.is_active !== false)) selectedSet.add(id);
    }
    for (const departmentId of selectedDepartments) {
      for (const person of recipients) {
        if (person.is_active !== false && String(person.department_id) === String(departmentId)) selectedSet.add(person.id);
      }
    }
    for (const role of selectedRoles) {
      for (const person of recipients) {
        if (person.is_active !== false && String(person.role || "").toLowerCase() === String(role).toLowerCase()) selectedSet.add(person.id);
      }
    }
    return [...selectedSet].filter(Boolean);
  }

  function renderRecipientManager(document) {
    const existing = assignments.filter(row => row.document_id === document.id);
    const people = recipients.map(person => {
      const checked = existing.some(row => row.user_id === person.id);
      return `<label><input type="checkbox" name="managePeople" value="${escapeHtml(person.id)}" ${checked ? "checked" : ""}> ${escapeHtml(`${person.first_name || ""} ${person.last_name || ""}`.trim() || person.staff_id || "Staff member")}</label>`;
    }).join("");
    const dept = departments.map(item => {
      const checked = existing.some(row => String(row.department_id) === String(item.id));
      return `<label><input type="checkbox" name="manageDepartments" value="${escapeHtml(item.id)}" ${checked ? "checked" : ""}> ${escapeHtml(item.name)}</label>`;
    }).join("");
    const role = ["admin", "hr", "manager", "ceo", "staff", "intern"].map(value => {
      const checked = existing.some(row => String(row.role || "").toLowerCase() === value);
      return `<label><input type="checkbox" name="manageRoles" value="${escapeHtml(value)}" ${checked ? "checked" : ""}> ${escapeHtml(value === "ceo" ? "CEO" : value.charAt(0).toUpperCase() + value.slice(1))}</label>`;
    }).join("");
    return `<div class="selected-document-audience" data-recipient-manager>
      <div><strong>People</strong><div class="document-audience-checks">${people}</div></div>
      <div><strong>Departments</strong><div class="document-audience-checks">${dept}</div></div>
      <div><strong>Roles</strong><div class="document-audience-checks">${role}</div></div>
      <button type="button" class="btn btn-primary" data-save-recipients="${escapeHtml(document.id)}">Save audience</button>
      <button type="button" class="btn btn-secondary" data-cancel-recipients>Cancel</button>
    </div>`;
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
      const fileInput = form.elements.namedItem("file");
      const files = [...(fileInput?.files || [])];
      if (!files.length) return alert("Select at least one file.");
      if (files.some(file => !(typeof file.name === "string" && file.name.trim()) || file.size > 25 * 1024 * 1024)) {
        return alert("One or more selected files have a missing filename or exceed the 25 MB limit.");
      }

      const submit = form.querySelector('[type="submit"]');
      const audiences = [...form.querySelectorAll('[name="audience"]:checked')].map(input => input.value);
      if (!audiences.length) return alert("Select at least one document audience.");
      const allowedPublicAudiences = ["admin_only", "all_staff", "all_interns"];
      if (audiences.length !== 1) return alert("Choose one public audience or use Selected audience.");
      if (!["admin_only", "all_staff", "all_interns", "selected"].includes(audiences[0])) return alert("Invalid document audience.");
      const selectedPeople = [...form.querySelectorAll('[name="selectedPeople"]:checked')].map(input => input.value);
      const selectedDepartments = [...form.querySelectorAll('[name="selectedDepartments"]:checked')].map(input => input.value);
      const selectedRoles = [...form.querySelectorAll('[name="selectedRoles"]:checked')].map(input => input.value);
      let documentAudience = audiences[0];
      let recipientUserIds = [];
      if (documentAudience === "selected") {
        recipientUserIds = resolveSelectedUserIds(selectedPeople, selectedDepartments, selectedRoles);
        if (!recipientUserIds.length) return alert("Select at least one active staff member, department or role.");
      } else if (!allowedPublicAudiences.includes(documentAudience)) {
        return alert("Invalid public document audience.");
      }
      const approvalSelect = form.elements.approval_status;
      const finalStatus = approvalSelect ? approvalSelect.value : "draft";
      const isApproved = ["approved", "published"].includes(finalStatus);
      const isPublished = finalStatus === "published";

      if (submit) { submit.disabled = true; submit.textContent = `Uploading ${files.length} file${files.length === 1 ? "" : "s"}…`; }
      const created = [];
      try {
        for (const file of files) {
          const originalFilename = file.name;
          if (typeof originalFilename !== "string" || !originalFilename.trim()) {
            throw new Error("The selected file does not have a valid original filename.");
          }
          const safeName = originalFilename.replace(/[^a-zA-Z0-9_.-]/g, "_");
          const uniqueId = window.crypto?.randomUUID ? window.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
          const path = `${user.id}/${uniqueId}-${safeName}`;
          const upload = await window.supabaseClient.storage.from("vsas-documents").upload(path, file, {
            cacheControl: "300",
            upsert: false,
            contentType: file.type || "application/octet-stream"
          });
          if (upload.error) throw new Error(`Could not upload ${originalFilename}: ${upload.error.message}`);
          const uploadedPath = upload.data?.path || path;

          const metadata = {
            title: files.length === 1 ? form.title.value.trim() : `${form.title.value.trim()} - ${originalFilename}`,
            description: form.description.value.trim(),
            category: form.category.value,
            audience: documentAudience,
            status: finalStatus,
            is_approved: isApproved,
            is_published: isPublished,
            approval_status: finalStatus,
            original_filename: originalFilename,
            file_name: originalFilename,
            mime_type: file.type || "application/octet-stream",
            storage_path: uploadedPath,
            uploaded_by: user.id,
            created_by: user.id,
            created_at: new Date().toISOString()
          };

          if (typeof metadata.original_filename !== "string" || !metadata.original_filename.trim()) {
            await window.supabaseClient.storage.from("vsas-documents").remove([uploadedPath]);
            throw new Error("Could not verify original_filename before saving document metadata.");
          }
          if (metadata.file_name !== metadata.original_filename) {
            await window.supabaseClient.storage.from("vsas-documents").remove([uploadedPath]);
            throw new Error("Document filename fields do not match.");
          }

          const { data: document, error } = await window.supabaseClient
            .from("company_documents")
            .insert(metadata)
            .select("id")
            .single();

          if (error || !document) {
            await window.supabaseClient.storage.from("vsas-documents").remove([uploadedPath]);
            throw new Error(error?.message || `Could not save metadata for ${file.name}.`);
          }
          created.push({ id: document.id, path: uploadedPath });

          if (documentAudience === "selected") {
            const uniqueRows = [...new Set(recipientUserIds)].map(id => ({ document_id: document.id, user_id: id }));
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
      const cancelRecipients = event.target.closest("[data-cancel-recipients]");
      if (cancelRecipients) {
        managedDocumentId = null;
        renderDocuments();
        return;
      }

      const manageRecipients = event.target.closest("[data-manage-recipients]");
      if (manageRecipients) {
        managedDocumentId = manageRecipients.dataset.manageRecipients;
        renderDocuments();
        return;
      }

      const saveRecipients = event.target.closest("[data-save-recipients]");
      if (saveRecipients) {
        const documentId = saveRecipients.dataset.saveRecipients;
        const manager = saveRecipients.closest("[data-recipient-manager]");
        const personIds = [...manager.querySelectorAll('[name="managePeople"]:checked')].map(input => input.value);
        const departmentIds = [...manager.querySelectorAll('[name="manageDepartments"]:checked')].map(input => input.value);
        const roleNames = [...manager.querySelectorAll('[name="manageRoles"]:checked')].map(input => input.value);
        const userIds = resolveSelectedUserIds(personIds, departmentIds, roleNames);
        if (!userIds.length) return alert("Select at least one active staff member, department or role.");
        saveRecipients.disabled = true;
        try {
          const removeResult = await window.supabaseClient.from("company_document_recipients").delete().eq("document_id", documentId);
          if (removeResult.error) throw removeResult.error;
          const rows = [...new Set(userIds)].map(userId => ({ document_id: documentId, user_id: userId }));
          const insertResult = await window.supabaseClient.from("company_document_recipients").insert(rows);
          if (insertResult.error) throw insertResult.error;
          const record = documents.find(item => item.id === documentId);
          if (record) {
            await window.supabaseClient.from("company_documents").update({ audience: "selected" }).eq("id", documentId);
          }
          managedDocumentId = null;
          await Promise.all([loadRecipients(), loadDocuments()]);
          alert("Document audience updated.");
        } catch (error) {
          alert(window.VSASSecurity?.safeError(error, "Could not update the document audience.") || error.message);
        } finally {
          saveRecipients.disabled = false;
        }
        return;
      }

      const statusButton = event.target.closest("[data-status-document]");
      if (statusButton) {
        const documentId = statusButton.dataset.statusDocument;
        const target = statusButton.dataset.status;
        const record = documents.find(item => item.id === documentId);
        if (!record) return alert("Document record is missing.");
        let patch;
        if (target === "approved") patch = { status: "approved", approval_status: "approved", is_approved: true, is_published: false };
        else if (target === "published") patch = { status: "published", approval_status: "published", is_approved: true, is_published: true };
        else if (target === "rejected") patch = { status: "rejected", approval_status: "rejected", is_approved: false, is_published: false };
        else return;
        statusButton.disabled = true;
        const { error } = await window.supabaseClient.from("company_documents").update(patch).eq("id", documentId);
        statusButton.disabled = false;
        if (error) return alert(window.VSASSecurity?.safeError(error, "Could not update document status.") || error.message);
        await loadDocuments();
        return;
      }

      const preview = event.target.closest("[data-preview-document]");
      if (preview) {
        const record = documents.find(item => item.id === preview.dataset.previewDocument);
        if (!record) return alert("Document record is missing.");
        const path = first(record, ["storage_path", "file_path", "path"]);
        if (!path) return alert("This document has no accessible file.");
        const { data, error } = await window.supabaseClient.storage.from("vsas-documents").createSignedUrl(path, 600);
        if (error || !data?.signedUrl) return alert(window.VSASSecurity?.safeError(error || new Error("Could not create preview URL."), "Could not preview this document.") || "Could not preview this document.");
        window.open(data.signedUrl, "_blank", "noopener,noreferrer");
        return;
      }

      const download = event.target.closest("[data-download-document]");
      if (download) {
        const record = documents.find(item => item.id === download.dataset.downloadDocument);
        if (!record) return alert("Document record is missing.");
        const path = first(record, ["storage_path", "file_path", "path"]);
        const name = first(record, ["original_filename", "file_name", "filename", "name"], "document");
        if (!path) return alert("This document has no accessible file.");
        const { data, error } = await window.supabaseClient.storage.from("vsas-documents").createSignedUrl(path, 600);
        if (error || !data?.signedUrl) return alert(window.VSASSecurity?.safeError(error || new Error("Could not create download URL."), "Could not download this document.") || "Could not download this document.");
        try {
          const response = await fetch(data.signedUrl, { credentials: "omit" });
          if (!response.ok) throw new Error("The file could not be downloaded.");
          const blob = await response.blob();
          const objectUrl = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = objectUrl;
          link.download = name;
          document.body.appendChild(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
        } catch (downloadError) {
          alert(window.VSASSecurity?.safeError(downloadError, "Could not download this document.") || downloadError.message);
        }
        return;
      }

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
    if (initialized) return;
    initialized = true;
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
      .on("postgres_changes", { event: "*", schema: "public", table: "company_document_recipients" }, () => Promise.all([loadRecipients(), loadDocuments()]).catch(console.error))
      .subscribe();
  }

  window.addEventListener("beforeunload", () => { if (channel) window.supabaseClient.removeChannel(channel); });
  document.addEventListener("DOMContentLoaded", init);
})();
