(function () {
  "use strict";

  const STORAGE_KEY = "vsas_company_documents";
  let profile = null;
  let documents = [];
  let recipients = [];
  let departments = [];

  function canManage() {
    return ["admin","hr","ceo"].includes(String(profile?.role || "").toLowerCase());
  }
  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;" }[c]));
  }
  function loadDocuments() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      documents = Array.isArray(saved) ? saved : [];
    } catch (_) {
      documents = [];
    }
  }
  function saveDocuments() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(documents));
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

  function audienceLabel(document) {
    const audiences = Array.isArray(document.audience) ? document.audience :
      Array.isArray(document.audiences) ? document.audiences :
      document.audience ? [document.audience] : [];
    const labels = audiences.map(audience => {
      if (audience === "admin") return "Administrators only";
      if (audience === "all_staff") return "All staff";
      if (audience === "all_interns") return "All interns";
      if (audience === "selected") return "Selected audience";
      return audience;
    });
    return labels.join(", ") || "Not assigned";
  }

  function renderDocuments() {
    const list = document.getElementById("adminDocumentList");
    if (!list) return;
    const search = document.getElementById("adminDocumentSearch")?.value.toLowerCase() || "";
    const category = document.getElementById("adminDocumentCategory")?.value || "All";
    const filtered = documents.filter(document =>
      (category === "All" || document.category === category) &&
      `${document.title} ${document.description} ${document.category}`.toLowerCase().includes(search)
    );

    list.innerHTML = filtered.length ? filtered.map(document => `
      <article class="admin-document-row">
        <div>
          <h3>${escapeHtml(document.title)}</h3>
          <p>${escapeHtml(document.description)}</p>
          <p>${escapeHtml(document.category)} · ${escapeHtml(document.fileName || "File")} · ${escapeHtml(document.uploadedAt || "Recently uploaded")} · ${escapeHtml(audienceLabel(document))} · Approved</p>
        </div>
        <div class="admin-document-actions">
          <button type="button" class="btn btn-secondary" data-edit-document="${document.id}">Edit</button>
          <button type="button" class="btn btn-secondary" data-delete-document="${document.id}">Delete</button>
        </div>
      </article>`).join("") : `<div class="table-state" style="display:block"><h3>No documents found</h3><p>Upload a document or adjust the search filter.</p></div>`;
  }

  async function loadRecipients() {
    try {
      const { data, error } = await window.supabaseClient
        .from("profiles")
        .select("id, staff_id, first_name, last_name, department, role")
        .order("first_name");
      if (!error) recipients = Array.isArray(data) ? data : [];

      const departmentResult = await window.supabaseClient
        .from("departments")
        .select("name")
        .order("name");
      if (!departmentResult.error) departments = (departmentResult.data || []).map(row => row.name).filter(Boolean);
    } catch (_) {
      recipients = [];
      departments = [];
    }

    renderRecipientSelectors();
  }

  function checkbox(name, value, label) {
    return `<label><input type="checkbox" name="${name}" value="${escapeHtml(value)}"> ${escapeHtml(label)}</label>`;
  }

  function renderRecipientSelectors() {
    const staffContainer = document.getElementById("selectedStaffAudience");
    const internContainer = document.getElementById("selectedInternAudience");
    const departmentContainer = document.getElementById("selectedDepartmentAudience");
    const roleContainer = document.getElementById("selectedRoleAudience");
    if (!staffContainer || !internContainer || !departmentContainer || !roleContainer) return;

    staffContainer.innerHTML = recipients.filter(person => String(person.role).toLowerCase() !== "intern").map(person =>
      checkbox("selectedPeople", person.id, `${person.first_name || ""} ${person.last_name || ""}`.trim() || person.staff_id)
    ).join("");
    internContainer.innerHTML = recipients.filter(person => String(person.role).toLowerCase() === "intern").map(person =>
      checkbox("selectedPeople", person.id, `${person.first_name || ""} ${person.last_name || ""}`.trim() || person.staff_id)
    ).join("");
    departmentContainer.innerHTML = departments.map(name => checkbox("selectedDepartments", name, name)).join("");
    ["Staff","Intern","Manager","HR","Admin","CEO"].forEach(role => {
      roleContainer.insertAdjacentHTML("beforeend", checkbox("selectedRoles", role, role));
    });
  }

  function bindEvents() {
    window.addEventListener("storage", event => {
      if (event.key !== STORAGE_KEY) return;
      loadDocuments();
      renderDocuments();
    });
    document.querySelectorAll(".staff-workspace-tab").forEach(tab => {
      tab.addEventListener("click", () => {
        selectTab(tab.dataset.panel);
        history.replaceState(null, "", tab.dataset.panel === "documentManagementPanel" ? "#documents" : "#staff");
      });
    });

    document.querySelectorAll('input[name="audience"]').forEach(input => {
      input.addEventListener("change", () => {
        document.getElementById("selectedDocumentAudience").hidden = !(input.value === "selected" && input.checked);
      });
    });

    document.getElementById("adminDocumentSearch")?.addEventListener("input", renderDocuments);
    document.getElementById("adminDocumentCategory")?.addEventListener("change", renderDocuments);

    document.getElementById("adminDocumentUploadForm")?.addEventListener("submit", event => {
      event.preventDefault();
      if (!canManage()) return;
      const form = event.target;
      const file = form.file.files[0];
      if (!file) return;
      const selected = {
        people:[...form.querySelectorAll('[name="selectedPeople"]:checked')].map(input => input.value),
        departments:[...form.querySelectorAll('[name="selectedDepartments"]:checked')].map(input => input.value),
        roles:[...form.querySelectorAll('[name="selectedRoles"]:checked')].map(input => input.value)
      };
      const reader = new FileReader();
      reader.onload = () => {
        const audiences = [...form.querySelectorAll('[name="audience"]:checked')].map(input => input.value);
        documents.unshift({
          id:Date.now(),
          title:form.title.value.trim(),
          description:form.description.value.trim(),
          category:form.category.value,
          audience:audiences.length ? audiences : ["admin"],
          approved:true,
          status:"approved",
          selected,
          fileName:file.name,
          mimeType:file.type || "application/octet-stream",
          uploadedBy:`${profile.first_name || ""} ${profile.last_name || ""}`.trim() || "Administrator",
          uploadedAt:new Date().toISOString().slice(0,10),
          contentUrl:reader.result
        });
        saveDocuments();
        form.reset();
        document.getElementById("selectedDocumentAudience").hidden = true;
        renderDocuments();
      };
      reader.readAsDataURL(file);
    });

    document.addEventListener("click", event => {
      const edit = event.target.closest("[data-edit-document]");
      if (edit) {
        if (!canManage()) return;
        const document = documents.find(item => item.id === Number(edit.dataset.editDocument));
        if (!document) return;
        const title = prompt("Document title", document.title);
        if (title === null) return;
        const description = prompt("Document description", document.description);
        if (description === null) return;
        const category = prompt("Document category", document.category);
        if (category === null) return;
        const currentAudience = Array.isArray(document.audience) ? document.audience.join(", ") :
          Array.isArray(document.audiences) ? document.audiences.join(", ") : (document.audience || "");
        const audienceInput = prompt("Audience values (comma-separated): admin, all_staff, all_interns, selected", currentAudience);
        if (audienceInput === null) return;
        const audiences = audienceInput.split(",").map(value => value.trim()).filter(value =>
          ["admin","all_staff","all_interns","selected"].includes(value)
        );
        if (!audiences.length) return;
        document.title = title.trim() || document.title;
        document.description = description.trim() || document.description;
        document.category = category.trim() || document.category;
        document.audience = audiences;
        document.approved = true;
        document.status = "approved";
        saveDocuments();
        renderDocuments();
      }

      const remove = event.target.closest("[data-delete-document]");
      if (remove) {
        if (!canManage()) return;
        const document = documents.find(item => item.id === Number(remove.dataset.deleteDocument));
        if (document && confirm(`Delete "${document.title}"? This cannot be undone.`)) {
          documents = documents.filter(item => item.id !== document.id);
          saveDocuments();
          renderDocuments();
        }
      }
    });
  }

  async function init() {
    const auth = await window.VSASAuth.requireAuth();
    if (!auth) return;
    profile = auth.profile;
    if (!canManage()) {
      window.location.href = "dashboard.html";
      return;
    }
    loadDocuments();
    bindEvents();
    await loadRecipients();
    renderDocuments();
    selectTab(window.location.hash === "#documents" ? "documentManagementPanel" : "staffRecordsPanel");
  }

  document.addEventListener("DOMContentLoaded", init);
})();
