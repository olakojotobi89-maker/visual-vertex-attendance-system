(function () {
  "use strict";

  const STORAGE_KEY = "vsas_workforce_mock";
  let profile = null;
  let state = {
    tasks: [
      { id: 1, title:"Prepare December attendance report", description:"Review attendance exceptions and prepare the monthly summary.", assignee:"Jordan Lee", priority:"High", status:"In Progress", deadline:"2026-12-28", submission:"" },
      { id: 2, title:"Update staff onboarding checklist", description:"Add the latest policy acknowledgements to the onboarding pack.", assignee:"Jordan Lee", priority:"Medium", status:"Pending", deadline:"2027-01-05", submission:"" }
    ],
    leave: [
      { id:1, type:"Annual Leave", start:"2027-01-12", end:"2027-01-16", description:"Family event", status:"Pending", comment:"" }
    ],
    tickets: [
      { id:"VT-1001", category:"Account Access", description:"Unable to access the staff portal.", priority:"High", status:"Open", conversation:"Please verify my account." }
    ]
  };

  function load() {
    try { const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)); if (saved) state = { ...state, ...saved }; } catch (_) {}
  }
  function save() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
  function canManage() { return ["admin","hr","manager","ceo"].includes(String(profile?.role || "").toLowerCase()); }
  function escapeHtml(value) { return String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;" }[c])); }
  function slug(value) { return String(value).toLowerCase().replace(/\s+/g,"-"); }

  function renderTasks() {
    const search = document.getElementById("taskSearch")?.value.toLowerCase() || "";
    const status = document.getElementById("taskStatusFilter")?.value || "All";
    const list = document.getElementById("taskList");
    const filtered = state.tasks.filter(t => (status === "All" || t.status === status) && (`${t.title} ${t.description}`.toLowerCase().includes(search)));
    list.innerHTML = filtered.length ? filtered.map(t => `
      <article class="module-card">
        <h3>${escapeHtml(t.title)}</h3>
        <p>${escapeHtml(t.description)}</p>
        <div class="card-meta">
          <span class="badge badge--${slug(t.priority)}">${escapeHtml(t.priority)}</span>
          <span class="badge badge--${slug(t.status)}">${escapeHtml(t.status)}</span>
          <span class="badge">Due ${escapeHtml(t.deadline)}</span>
        </div>
        ${canManage() ? `<button class="btn btn-secondary" data-review-task="${t.id}">Review submission</button>` : `
          <select class="toolbar-select" data-task-status="${t.id}" aria-label="Update task status">
            ${["Pending","In Progress","Under Review","Completed"].map(s => `<option${t.status===s?" selected":""}>${s}</option>`).join("")}
          </select>`}
      </article>`).join("") : `<div class="module-card empty-state">No tasks match this view.</div>`;
  }

  function renderLeave() {
    const list = document.getElementById("leaveList");
    list.innerHTML = state.leave.length ? state.leave.map(r => `
      <article class="module-card leave-row">
        <div><h3>${escapeHtml(r.type)}</h3><p>${escapeHtml(r.start)} to ${escapeHtml(r.end)} — ${escapeHtml(r.description)}</p></div>
        <span class="badge badge--${slug(r.status)}">${escapeHtml(r.status)}</span>
        ${canManage() ? `<div><button class="btn btn-secondary" data-leave="${r.id}" data-leave-action="Approved">Approve</button> <button class="btn btn-secondary" data-leave="${r.id}" data-leave-action="Rejected">Reject</button></div>` : `<button class="btn btn-secondary" data-cancel-leave="${r.id}">Cancel</button>`}
      </article>`).join("") : `<div class="module-card empty-state">No leave requests.</div>`;
  }

  function renderTickets() {
    const list = document.getElementById("ticketList");
    list.innerHTML = state.tickets.length ? state.tickets.map(t => `
      <article class="module-card ticket-row">
        <div><h3>${escapeHtml(t.id)} — ${escapeHtml(t.category)}</h3><p>${escapeHtml(t.description)}</p><div class="conversation"><small>Latest response</small><p>${escapeHtml(t.conversation)}</p></div></div>
        <span class="badge badge--${slug(t.priority)}">${escapeHtml(t.priority)}</span>
        ${canManage() ? `<select class="toolbar-select" data-ticket-status="${t.id}" aria-label="Update ticket status">${["Open","In Progress","Resolved","Closed"].map(s=>`<option${t.status===s?" selected":""}>${s}</option>`).join("")}</select>` : `<span class="badge badge--${slug(t.status)}">${escapeHtml(t.status)}</span>`}
      </article>`).join("") : `<div class="module-card empty-state">No tickets.</div>`;
  }

  function bindEvents() {
    document.querySelectorAll(".workforce-tab").forEach(tab => tab.addEventListener("click", () => {
      document.querySelectorAll(".workforce-tab,.workforce-panel").forEach(el => el.classList.remove("is-active"));
      tab.classList.add("is-active");
      document.getElementById(tab.dataset.panel).classList.add("is-active");
    }));

    document.getElementById("taskSearch")?.addEventListener("input", renderTasks);
    document.getElementById("taskStatusFilter")?.addEventListener("change", renderTasks);
    document.getElementById("taskForm")?.addEventListener("submit", e => {
      e.preventDefault();
      state.tasks.push({ id:Date.now(), title:e.target.title.value, description:e.target.description.value, assignee:e.target.assignee.value, priority:e.target.priority.value, status:"Pending", deadline:e.target.deadline.value, submission:"" });
      save(); e.target.reset(); renderTasks();
    });
    document.getElementById("leaveForm")?.addEventListener("submit", e => {
      e.preventDefault();
      state.leave.push({ id:Date.now(), type:e.target.leaveType.value, start:e.target.startDate.value, end:e.target.endDate.value, description:e.target.leaveDescription.value, status:"Pending", comment:"" });
      save(); e.target.reset(); renderLeave();
    });
    document.getElementById("ticketForm")?.addEventListener("submit", e => {
      e.preventDefault();
      state.tickets.push({ id:"VT-"+Math.floor(1000+Math.random()*9000), category:e.target.ticketCategory.value, description:e.target.ticketDescription.value, priority:e.target.ticketPriority.value, status:"Open", conversation:"Awaiting administrator response." });
      save(); e.target.reset(); renderTickets();
    });

    document.addEventListener("change", e => {
      if (e.target.dataset.taskStatus) { const t=state.tasks.find(x=>x.id===Number(e.target.dataset.taskStatus)); if(t){t.status=e.target.value; save(); renderTasks();} }
      if (e.target.dataset.ticketStatus) { const t=state.tickets.find(x=>x.id===e.target.dataset.ticketStatus); if(t){t.status=e.target.value; save(); renderTickets();} }
    });
    document.addEventListener("click", e => {
      const leaveAction=e.target.closest("[data-leave-action]");
      if (leaveAction) { const r=state.leave.find(x=>x.id===Number(leaveAction.dataset.leave)); if(r){r.status=leaveAction.dataset.leaveAction; save(); renderLeave();} }
      const cancel=e.target.closest("[data-cancel-leave]");
      if (cancel) { const r=state.leave.find(x=>x.id===Number(cancel.dataset.cancelLeave)); if(r){r.status="Cancelled"; save(); renderLeave();} }
    });
  }

  async function init() {
    load();
    const auth = await window.VSASAuth.requireAuth();
    if (!auth) return;
    profile = auth.profile;
    const name = `${profile.first_name || ""} ${profile.last_name || ""}`.trim() || "Staff Member";
    document.getElementById("topAvatarName").textContent=name;
    document.getElementById("topAvatarCircle").textContent=name.split(" ").map(x=>x[0]).join("").slice(0,2).toUpperCase();
    document.querySelectorAll("[data-manager-only]").forEach(el => el.hidden=!canManage());
    bindEvents();
    renderTasks(); renderLeave(); renderTickets();
  }
  document.addEventListener("DOMContentLoaded", init);
})();
