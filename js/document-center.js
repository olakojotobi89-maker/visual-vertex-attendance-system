(function () {
  "use strict";

  const STORAGE_KEY = "vsas_company_documents";
  let profile = null;
  let documents = [];

  const sampleRecipients = [
    { id:"sample-employee", name:"Jordan Lee", role:"staff", department:"Operations" },
    { id:"sample-intern", name:"Morgan Smith", role:"intern", department:"Technology" },
    { id:"sample-manager", name:"Alex Rivera", role:"manager", department:"Operations" }
  ];

  function normalizedRole(value) {
    const role = String(value || "").trim().toLowerCase().replace(/\s+/g," ");
    if (["employee","staff member","member of staff"].includes(role)) return "staff";
    return role;
  }
  function normalizedText(value) { return String(value || "").trim().toLowerCase().replace(/\s+/g," "); }
  function escapeHtml(value) { return String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;" }[c])); }

  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      documents = Array.isArray(saved) ? saved : [
        { id:1,title:"Staff Handbook",description:"Core policies and workplace guidelines.",category:"Company Policies",audience:["all_staff"],approved:true,status:"approved",selected:{people:[],departments:[],roles:[]},fileName:"staff-handbook.pdf",mimeType:"application/pdf",uploadedBy:"HR",uploadedAt:"2026-11-12",contentUrl:"" },
        { id:2,title:"Internship Orientation",description:"Orientation guide for all internship programmes.",category:"Internship Documents",audience:["all_interns"],approved:true,status:"approved",selected:{people:[],departments:[],roles:[]},fileName:"internship-orientation.pdf",mimeType:"application/pdf",uploadedBy:"HR",uploadedAt:"2026-10-08",contentUrl:"" }
      ];
    } catch (_) { documents = []; }
  }
  function save() { localStorage.setItem(STORAGE_KEY, JSON.stringify(documents)); }

  function getAudiences(document) {
    if (Array.isArray(document.audience)) return document.audience.map(normalizedText).filter(Boolean);
    if (Array.isArray(document.audiences)) return document.audiences.map(normalizedText).filter(Boolean);
    if (document.audience) return [normalizedText(document.audience)];
    return [];
  }

  function isApproved(document) {
    return document.approved !== false &&
           document.is_approved !== false &&
           document.status !== "rejected" &&
           document.status !== "pending";
  }

  function canView(document) {
    if (!isApproved(document)) return false;
    const role = normalizedRole(profile?.role);
    const audiences = getAudiences(document);
    if (audiences.length === 1 && audiences[0] === "admin") {
      return ["admin","ceo"].includes(role);
    }

    if (audiences.includes("all_staff") && !["admin","ceo"].includes(role)) return true;
    if (audiences.includes("all_interns") && role === "intern") return true;

    if (audiences.includes("selected")) {
      const department = normalizedText(profile?.department);
      const profileId = normalizedText(profile?.id);
      const staffId = normalizedText(profile?.staff_id);
      const selected = document.selected || {};
      const people = (selected.people || []).map(normalizedText);
      if (people.includes(profileId) || people.includes(staffId)) return true;
      if ((selected.departments || []).some(value => normalizedText(value) === department)) return true;
      if ((selected.roles || []).some(value => normalizedRole(value) === role)) return true;
    }
    return false;
  }

  function audienceLabel(document) {
    const labels = getAudiences(document).map(audience => {
      if (audience === "admin") return "Administrators only";
      if (audience === "all_staff") return "All staff";
      if (audience === "all_interns") return "All interns";
      if (audience === "selected") return "Selected audience";
      return audience;
    });
    return labels.join(", ") || "Not assigned";
  }

  function render() {
    const search = document.getElementById("documentSearch")?.value.toLowerCase() || "";
    const category = document.getElementById("documentCategoryFilter")?.value || "All";
    const list = document.getElementById("documentList");
    const visible = documents.filter(d => canView(d) &&
      (category === "All" || d.category === category) &&
      `${d.title} ${d.description} ${d.category}`.toLowerCase().includes(search));

    list.innerHTML = visible.length ? visible.map(d => `
      <article class="module-card document-centre-card">
        <div>
          <h3>${escapeHtml(d.title)}</h3>
          <p>${escapeHtml(d.description)}</p>
          <div class="card-meta">
            <span class="badge">${escapeHtml(d.category)}</span>
            <span class="badge${d.audience === "admin" ? " confidential-label" : ""}">${escapeHtml(audienceLabel(d))}</span>
            <span class="badge">${escapeHtml(d.fileName || "File")} · ${escapeHtml(d.mimeType || "Document")}</span>
            <span class="badge">Uploaded ${escapeHtml(d.uploadedAt)} by ${escapeHtml(d.uploadedBy || "Administrator")}</span>
          </div>
        </div>
        <div class="document-actions">
          <button class="btn btn-secondary" data-preview="${d.id}">Preview</button>
          <button class="btn btn-primary" data-download="${d.id}">Download</button>
        </div>
      </article>`).join("") : `<div class="module-card empty-state"><strong>No documents available</strong><p>No documents have been made available to you yet.</p></div>`;
  }

  function bind() {
    window.addEventListener("storage", event => {
      if (event.key !== STORAGE_KEY) return;
      load();
      render();
    });
    document.getElementById("documentSearch")?.addEventListener("input", render);
    document.getElementById("documentCategoryFilter")?.addEventListener("change", render);
    document.addEventListener("click", event => {
      const download = event.target.closest("[data-download]");
      const preview = event.target.closest("[data-preview]");
      if (download || preview) {
        const id = Number((download || preview).dataset.download || (download || preview).dataset.preview);
        const document = documents.find(d => d.id === id);
        if (!document || !canView(document)) return alert("You do not have permission to access this document.");
        if (!document.contentUrl) return alert("This preview/download is unavailable until Supabase Storage is connected.");
        if (preview) window.open(document.contentUrl, "_blank", "noopener");
        else {
          const link = document.createElement("a");
          link.href = document.contentUrl; link.download = document.fileName; link.click();
        }
      }
    });
  }

  async function init() {
    load();
    const auth = await window.VSASAuth.requireAuth();
    if (!auth) return;
    profile = auth.profile;
    const name = `${profile.first_name || ""} ${profile.last_name || ""}`.trim() || "Staff Member";
    document.getElementById("topAvatarName").textContent = name;
    document.getElementById("topAvatarCircle").textContent = name.split(" ").map(x=>x[0]).join("").slice(0,2).toUpperCase();
    const logout = document.getElementById("logoutLink");
    logout?.addEventListener("click", event => { event.preventDefault(); window.VSASAuth.logout(); });
    bind(); render();
  }
  document.addEventListener("DOMContentLoaded", init);
})();
