(function () {
  "use strict";

  let profile = null;
  let user = null;
  let profiles = [];
  let channels = [];
  let state = { tasks: [], leave: [], performance: [], tickets: [], ticketMessages: [] };

  function first(record, names, fallback = "") {
    for (const name of names) if (record && record[name] !== undefined && record[name] !== null) return record[name];
    return fallback;
  }
  function escapeHtml(value) { return String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;" }[c])); }
  function slug(value) { return String(value || "").toLowerCase().replace(/\s+/g,"-"); }
  function canManage() { return ["admin","hr","manager","ceo"].includes(String(profile?.role || "").toLowerCase()); }
  function notify(message, isError = false) { console[isError ? "error" : "log"]("[VSAS Workforce]", message); }
  function setSubmitting(form, submitting) {
    const button = form.querySelector('[type="submit"]');
    if (button) { button.disabled = submitting; button.dataset.loading = String(submitting); }
  }
  async function safeQuery(build) {
    try { return await build(); }
    catch (error) { notify(window.VSASSecurity?.safeError(error) || error.message, true); return { data: null, error }; }
  }

  async function loadProfiles() {
    if (!canManage()) return;
    const { data, error } = await safeQuery(() => window.supabaseClient.from("profiles").select("id, staff_id, first_name, last_name, department, role").eq("is_active", true).order("first_name"));
    if (!error) {
      profiles = data || [];
      const select = document.getElementById("taskAssignee");
      if (select) select.innerHTML = `<option value="">Select staff member</option>` + profiles.map(person => {
        const name = `${person.first_name || ""} ${person.last_name || ""}`.trim() || person.staff_id || "Staff member";
        return `<option value="${escapeHtml(person.id)}">${escapeHtml(name)}</option>`;
      }).join("");
      const employeeSelect = document.getElementById("performanceEmployee");
      if (employeeSelect) employeeSelect.innerHTML = `<option value="">Select employee</option>` + profiles.map(person => {
        const name = `${person.first_name || ""} ${person.last_name || ""}`.trim() || person.staff_id || "Staff member";
        return `<option value="${escapeHtml(person.id)}">${escapeHtml(name)}</option>`;
      }).join("");
    }
  }
  async function loadTasks() {
    let query = window.supabaseClient.from("vsas_tasks").select("*").order("deadline", { ascending: true });
    if (!canManage()) query = query.eq("assigned_to", user.id);
    const { data, error } = await safeQuery(() => query);
    if (!error) state.tasks = data || [];
  }
  async function loadLeave() {
    let query = window.supabaseClient.from("vsas_leave_requests").select("*").order("created_at", { ascending: false });
    if (!canManage()) query = query.eq("requester_id", user.id);
    const { data, error } = await safeQuery(() => query);
    if (!error) state.leave = data || [];
  }
  async function loadPerformance() {
    let query = window.supabaseClient.from("vsas_performance_reviews").select("*").order("created_at", { ascending: false });
    if (!canManage()) query = query.eq("employee_id", user.id).eq("is_published", true);
    const { data, error } = await safeQuery(() => query);
    if (!error) state.performance = data || [];
  }
  async function loadTickets() {
    let query = window.supabaseClient.from("vsas_helpdesk_tickets").select("*").order("created_at", { ascending: false });
    if (!canManage()) query = query.eq("requester_id", user.id);
    const { data, error } = await safeQuery(() => query);
    if (!error) state.tickets = data || [];
  }
  async function loadAll() {
    await Promise.all([loadProfiles(), loadTasks(), loadLeave(), loadPerformance(), loadTickets()]);
    renderTasks(); renderLeave(); renderPerformance(); renderTickets();
  }

  function renderTasks() {
    const search = document.getElementById("taskSearch")?.value.toLowerCase() || "";
    const status = document.getElementById("taskStatusFilter")?.value || "All";
    const list = document.getElementById("taskList");
    const filtered = state.tasks.filter(t => (status === "All" || first(t, ["status"]) === status) && `${first(t, ["title"])} ${first(t, ["description"])} ${first(t, ["name"])}`.toLowerCase().includes(search));
    list.innerHTML = filtered.length ? filtered.map(t => {
      const id = t.id;
      const title = first(t, ["title","name"]);
      const description = first(t, ["description","details"]);
      const priority = first(t, ["priority"], "Medium");
      const taskStatus = first(t, ["status"], "Pending");
      const deadline = first(t, ["deadline","due_date"]);
      return `<article class="module-card">
        <h3>${escapeHtml(title)}</h3><p>${escapeHtml(description)}</p>
        <div class="card-meta"><span class="badge badge--${slug(priority)}">${escapeHtml(priority)}</span><span class="badge badge--${slug(taskStatus)}">${escapeHtml(taskStatus)}</span>${deadline ? `<span class="badge">Due ${escapeHtml(deadline)}</span>` : ""}</div>
        ${canManage() ? `<button class="btn btn-secondary" data-review-task="${escapeHtml(id)}">Review submission</button>` : `<select class="toolbar-select" data-task-status="${escapeHtml(id)}" aria-label="Update task status">${["Pending","In Progress","Under Review","Completed"].map(s => `<option${taskStatus===s?" selected":""}>${s}</option>`).join("")}</select>`}
      </article>`;
    }).join("") : `<div class="module-card empty-state"><strong>No tasks</strong><p>No assigned tasks match this view.</p></div>`;
  }

  function renderLeave() {
    const list = document.getElementById("leaveList");
    list.innerHTML = state.leave.length ? state.leave.map(r => {
      const id = r.id;
      const type = first(r, ["leave_type","type","request_type"], "Leave");
      const start = first(r, ["start_date","start"]);
      const end = first(r, ["end_date","end"]);
      const reason = first(r, ["reason","description","notes"]);
      const status = first(r, ["status"], "Pending");
      return `<article class="module-card leave-row"><div><h3>${escapeHtml(type)}</h3><p>${escapeHtml(start)} to ${escapeHtml(end)} — ${escapeHtml(reason)}</p></div><span class="badge badge--${slug(status)}">${escapeHtml(status)}</span>${canManage() ? `<div><button class="btn btn-secondary" data-leave="${escapeHtml(id)}" data-leave-action="Approved">Approve</button> <button class="btn btn-secondary" data-leave="${escapeHtml(id)}" data-leave-action="Rejected">Reject</button></div>` : status === "Pending" ? `<button class="btn btn-secondary" data-cancel-leave="${escapeHtml(id)}">Cancel</button>` : ""}</article>`;
    }).join("") : `<div class="module-card empty-state"><strong>No leave requests</strong><p>Your request history is empty.</p></div>`;
  }

  function renderPerformance() {
    const list = document.querySelector(".performance-bars");
    if (!list) return;
    if (!state.performance.length) {
      list.closest(".module-card").innerHTML = `<h3>Monthly performance</h3><div class="empty-state">No published performance reviews.</div>`;
      return;
    }
    const review = state.performance[0];
    const score = first(review, ["overall_score","score","productivity_score"], 0);
    const feedback = first(review, ["feedback","manager_feedback","comments"]);
    const period = first(review, ["review_period","period","title"]);
    const percentage = Math.max(0, Math.min(100, Number(score) || 0));
    list.closest(".module-card").innerHTML = `<h3>${escapeHtml(period || "Performance review")}</h3><div class="performance-row"><span>Overall score</span><div class="performance-track"><div class="performance-fill" style="width:${percentage}%"></div></div><strong>${escapeHtml(score)}</strong></div>${feedback ? `<p>${escapeHtml(feedback)}</p>` : ""}`;
  }

  function renderTickets() {
    const list = document.getElementById("ticketList");
    list.innerHTML = state.tickets.length ? state.tickets.map(t => {
      const id = t.id;
      const ticketNumber = first(t, ["ticket_number","reference","id"]);
      const category = first(t, ["category"], "General");
      const description = first(t, ["description","subject"]);
      const priority = first(t, ["priority"], "Medium");
      const status = first(t, ["status"], "Open");
      return `<article class="module-card ticket-row"><div><h3>${escapeHtml(ticketNumber)} — ${escapeHtml(category)}</h3><p>${escapeHtml(description)}</p></div><span class="badge badge--${slug(priority)}">${escapeHtml(priority)}</span>${canManage() ? `<select class="toolbar-select" data-ticket-status="${escapeHtml(id)}" aria-label="Update ticket status">${["Open","In Progress","Resolved","Closed"].map(s=>`<option${status===s?" selected":""}>${s}</option>`).join("")}</select>` : `<span class="badge badge--${slug(status)}">${escapeHtml(status)}</span>`}</article>`;
    }).join("") : `<div class="module-card empty-state"><strong>No tickets</strong><p>No support tickets match this view.</p></div>`;
  }

  function bindEvents() {
    document.querySelectorAll(".workforce-tab").forEach(tab => tab.addEventListener("click", () => {
      document.querySelectorAll(".workforce-tab,.workforce-panel").forEach(el => el.classList.remove("is-active"));
      tab.classList.add("is-active");
      document.getElementById(tab.dataset.panel).classList.add("is-active");
    }));
    document.getElementById("taskSearch")?.addEventListener("input", renderTasks);
    document.getElementById("taskStatusFilter")?.addEventListener("change", renderTasks);

    document.getElementById("taskForm")?.addEventListener("submit", async event => {
      event.preventDefault(); if (!canManage()) return;
      const form = event.target; setSubmitting(form, true);
      const assignee = form.assignee.value;
      const { error } = await safeQuery(() => window.supabaseClient.from("vsas_tasks").insert({
        title: form.title.value.trim(), description: form.description.value.trim(),
        assigned_to: assignee, priority: form.priority.value, status: "Pending",
        deadline: form.deadline.value, created_by: user.id
      }));
      setSubmitting(form, false);
      if (!error) { form.reset(); await loadTasks(); renderTasks(); }
    });

    document.getElementById("leaveForm")?.addEventListener("submit", async event => {
      event.preventDefault();
      const form = event.target; setSubmitting(form, true);
      const start = form.startDate.value, end = form.endDate.value;
      if (end < start) { setSubmitting(form, false); notify("End date cannot be before start date.", true); return; }
      const { error } = await safeQuery(() => window.supabaseClient.from("vsas_leave_requests").insert({
        requester_id: user.id, leave_type: form.leaveType.value, start_date: start, end_date: end,
        reason: form.leaveDescription.value.trim(), status: "Pending"
      }));
      setSubmitting(form, false);
      if (!error) { form.reset(); await loadLeave(); renderLeave(); }
    });

    document.getElementById("ticketForm")?.addEventListener("submit", async event => {
      event.preventDefault();
      const form = event.target; setSubmitting(form, true);
      const { error } = await safeQuery(() => window.supabaseClient.from("vsas_helpdesk_tickets").insert({
        requester_id: user.id, category: form.ticketCategory.value, description: form.ticketDescription.value.trim(),
        priority: form.ticketPriority.value, status: "Open"
      }));
      setSubmitting(form, false);
      if (!error) { form.reset(); await loadTickets(); renderTickets(); }
    });

    document.getElementById("performanceForm")?.addEventListener("submit", async event => {
      event.preventDefault(); if (!canManage()) return;
      const form = event.target; setSubmitting(form, true);
      const { error } = await safeQuery(() => window.supabaseClient.from("vsas_performance_reviews").insert({
        employee_id: document.getElementById("performanceEmployee").value,
        review_period: document.getElementById("performancePeriod").value,
        overall_score: Number(document.getElementById("performanceScore").value),
        manager_feedback: document.getElementById("performanceFeedback").value.trim(),
        is_published: true,
        reviewer_id: user.id
      }));
      setSubmitting(form, false);
      if (!error) { await loadPerformance(); renderPerformance(); }
    });

    document.addEventListener("change", async event => {
      if (event.target.dataset.taskStatus) {
        await safeQuery(() => window.supabaseClient.from("vsas_tasks").update({ status: event.target.value }).eq("id", event.target.dataset.taskStatus));
        await loadTasks(); renderTasks();
      }
      if (event.target.dataset.ticketStatus) {
        await safeQuery(() => window.supabaseClient.from("vsas_helpdesk_tickets").update({ status: event.target.value }).eq("id", event.target.dataset.ticketStatus));
        await loadTickets(); renderTickets();
      }
    });

    document.addEventListener("click", async event => {
      const leaveAction = event.target.closest("[data-leave-action]");
      if (leaveAction) {
        if (!canManage()) return;
        const status = leaveAction.dataset.leaveAction;
        await safeQuery(() => window.supabaseClient.from("vsas_leave_requests").update({
          status, reviewer_id: user.id, reviewed_at: new Date().toISOString()
        }).eq("id", leaveAction.dataset.leave));
        await loadLeave(); renderLeave();
      }
      const cancel = event.target.closest("[data-cancel-leave]");
      if (cancel) {
        await safeQuery(() => window.supabaseClient.from("vsas_leave_requests").update({ status: "Cancelled" }).eq("id", cancel.dataset.cancelLeave).eq("requester_id", user.id));
        await loadLeave(); renderLeave();
      }
    });
  }

  async function init() {
    const auth = await window.VSASAuth.requireAuth();
    if (!auth) return;
    user = auth.user; profile = auth.profile;
    const name = `${profile.first_name || ""} ${profile.last_name || ""}`.trim() || "Staff Member";
    document.getElementById("topAvatarName").textContent = name;
    document.getElementById("topAvatarCircle").textContent = name.split(" ").map(x => x[0]).join("").slice(0,2).toUpperCase();
    document.querySelectorAll("[data-manager-only]").forEach(el => el.hidden = !canManage());
    bindEvents();
    await loadAll();
    subscribeRealtime();
  }

  function subscribeRealtime() {
    channels = ["vsas_tasks","vsas_task_submissions","vsas_leave_requests","vsas_performance_reviews","vsas_helpdesk_tickets","vsas_helpdesk_messages"].map(table =>
      window.supabaseClient.channel(`workforce-${table}`).on("postgres_changes",{event:"*",schema:"public",table},() => {
        if (table === "vsas_tasks" || table === "vsas_task_submissions") loadTasks();
        if (table === "vsas_leave_requests") loadLeave();
        if (table === "vsas_performance_reviews") loadPerformance();
        if (table === "vsas_helpdesk_tickets" || table === "vsas_helpdesk_messages") loadTickets();
      }).subscribe()
    );
  }

  window.addEventListener("beforeunload", () => channels.forEach(channel => window.supabaseClient.removeChannel(channel)));
  document.addEventListener("DOMContentLoaded", init);
})();
