(function () {
  "use strict";

  let profile = null;
  let user = null;
  let documents = [];
  let channel = null;

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c]));
  }
  function first(record, names, fallback = "") {
    for (const name of names) if (record?.[name] !== undefined && record[name] !== null) return record[name];
    return fallback;
  }
  function isApproved(document) {
    const status = String(document.status || "").trim().toLowerCase();
    const legacyStatus = String(document.apapproval_status || document.approval_status || "").trim().toLowerCase();
    const effectiveStatus = status || legacyStatus;
    const approved = ["approved", "published"].includes(effectiveStatus) ||
      (status === "" && document.is_approved === true) ||
      document.approved === true;
    const published = effectiveStatus === "published" ||
      (effectiveStatus === "approved" &&
        (document.is_published === undefined || document.is_published === null
          ? true
          : document.is_published === true)) ||
      (effectiveStatus === "" &&
        document.is_published === true);
    return approved && published;
  }

  async function fetchAll(table, select) {
    const rows = [];
    const pageSize = 1000;
    for (let from = 0; ; from += pageSize) {
      const result = await window.supabaseClient.from(table).select(select).range(from, from + pageSize - 1);
      if (result.error) throw result.error;
      if (!result.data?.length) break;
      rows.push(...result.data);
      if (result.data.length < pageSize) break;
    }
    return rows;
  }

  async function loadDocuments() {
    const list = document.getElementById("documentList");
    if (!list) return;
    list.innerHTML = `<div class="module-card empty-state">Loading documents…</div>`;
    try {
      const data = await fetchAll("company_documents", "*");
      const recipientRows = await fetchAll("company_document_recipients", "document_id,user_id,department_id,role");
      const role = String(profile.role || "").toLowerCase();
      const departmentId = profile.department_id ? String(profile.department_id) : "";

      documents = data.filter(document => {
        if (!isApproved(document)) return false;
        const audiences = first(document, ["audience", "audiences", "target_audience"], "");
        const audienceList = Array.isArray(audiences) ? audiences : String(audiences || "").split(",");
        const normalized = audienceList.map(value => String(value).trim().toLowerCase()).filter(Boolean);
        if (normalized.includes("all") || normalized.includes("all_staff")) return true;
        if (normalized.includes("all_interns") && role === "intern") return true;
        if (normalized.includes("admin") && ["admin", "hr", "manager", "ceo"].includes(role)) return true;
        return recipientRows.some(row => row.document_id === document.id && (
          (row.user_id && row.user_id === user.id) ||
          (row.department_id && departmentId && String(row.department_id) === departmentId) ||
          (row.role && String(row.role).toLowerCase() === role)
        ));
      });
      render();
    } catch (error) {
      console.error("[VSAS] Could not load documents:", error);
      list.innerHTML = `<div class="module-card empty-state"><strong>Could not load documents</strong><p>${escapeHtml(window.VSASSecurity?.safeError(error, "Please try again later.") || "Please try again later.")}</p></div>`;
    }
  }

  function render() {
    const search = document.getElementById("documentSearch")?.value.toLowerCase() || "";
    const category = document.getElementById("documentCategoryFilter")?.value || "All";
    const list = document.getElementById("documentList");
    const visible = documents.filter(document => (category === "All" || first(document, ["category"]) === category) &&
      `${first(document, ["title", "name"])} ${first(document, ["description"])} ${first(document, ["category"])}`.toLowerCase().includes(search));
    list.innerHTML = visible.length ? visible.map(document => `
      <article class="module-card document-centre-card">
        <div><h3>${escapeHtml(first(document, ["title", "name"]))}</h3><p>${escapeHtml(first(document, ["description"]))}</p>
        <div class="card-meta"><span class="badge">${escapeHtml(first(document, ["category"], "Document"))}</span><span class="badge">${escapeHtml(first(document, ["file_name", "filename", "name"], "Document"))}</span></div></div>
        <div class="document-actions">
          <button class="btn btn-secondary" data-preview-document="${escapeHtml(document.id)}">Preview</button>
          <button class="btn btn-primary" data-download-document="${escapeHtml(document.id)}">Download</button>
        </div>
      </article>`).join("") : `<div class="module-card empty-state"><strong>No documents available</strong><p>No approved documents are available to you yet.</p></div>`;
  }

  async function getSignedUrl(record) {
    const path = first(record, ["storage_path", "file_path", "path", "object_path"]);
    if (!path) throw new Error("This document has no accessible file.");
    const { data, error } = await window.supabaseClient.storage.from("vsas-documents").createSignedUrl(path, 600);
    if (error || !data?.signedUrl) throw error || new Error("Could not create a secure download link.");
    return data.signedUrl;
  }

  async function previewDocument(id) {
    const record = documents.find(item => item.id === id);
    if (!record) return alert("You do not have permission to access this document.");
    const button = document.querySelector(`[data-preview-document="${CSS.escape(id)}"]`);
    if (button) { button.disabled = true; button.textContent = "Loading…"; }
    try {
      const url = await getSignedUrl(record);
      const mime = String(first(record, ["mime_type"], "")).toLowerCase();
      const name = String(first(record, ["file_name", "filename", "name"], "Document"));
      if (mime === "application/pdf" || name.toLowerCase().endsWith(".pdf")) {
        window.open(url, "_blank", "noopener,noreferrer");
      } else {
        await downloadDocument(id);
      }
    } catch (error) {
      alert(window.VSASSecurity?.safeError(error, "Could not open this document securely.") || error.message);
    } finally {
      if (button) { button.disabled = false; button.textContent = "Preview"; }
    }
  }

  async function downloadDocument(id) {
    const record = documents.find(item => item.id === id);
    if (!record) return alert("You do not have permission to access this document.");
    const button = document.querySelector(`[data-download-document="${CSS.escape(id)}"]`);
    if (button) { button.disabled = true; button.textContent = "Preparing…"; }
    try {
      const url = await getSignedUrl(record);
      const response = await fetch(url, { credentials: "omit" });
      if (!response.ok) throw new Error("The file could not be downloaded.");
      const blob = await response.blob();
      const name = String(first(record, ["file_name", "filename", "name"], "document"));
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (error) {
      alert(window.VSASSecurity?.safeError(error, "Could not download this document securely.") || error.message);
    } finally {
      if (button) { button.disabled = false; button.textContent = "Download"; }
    }
  }

  async function init() {
    const auth = await window.VSASAuth.requireAuth();
    if (!auth) return;
    user = auth.user;
    profile = auth.profile;
    const name = `${profile.first_name || ""} ${profile.last_name || ""}`.trim() || "Staff Member";
    document.getElementById("topAvatarName").textContent = name;
    document.getElementById("topAvatarCircle").textContent = name.split(" ").map(x => x[0]).join("").slice(0, 2).toUpperCase();
    document.getElementById("logoutLink")?.addEventListener("click", event => { event.preventDefault(); window.VSASAuth.logout(); });
    document.getElementById("documentSearch")?.addEventListener("input", render);
    document.getElementById("documentCategoryFilter")?.addEventListener("change", render);
    document.addEventListener("click", event => {
      const preview = event.target.closest("[data-preview-document]");
      if (preview) previewDocument(preview.dataset.previewDocument);
      const download = event.target.closest("[data-download-document]");
      if (download) downloadDocument(download.dataset.downloadDocument);
    });
    await loadDocuments();
    channel = window.supabaseClient.channel("staff-document-centre")
      .on("postgres_changes", { event: "*", schema: "public", table: "company_documents" }, () => loadDocuments())
      .on("postgres_changes", { event: "*", schema: "public", table: "company_document_recipients" }, () => loadDocuments())
      .subscribe();
  }

  window.addEventListener("beforeunload", () => { if (channel) window.supabaseClient.removeChannel(channel); });
  document.addEventListener("DOMContentLoaded", init);
})();
