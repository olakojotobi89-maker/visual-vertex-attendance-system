/* =========================================================
   VSAS — announcements.js
   Logic for the company announcements page.

   Fetches and displays published announcements from the 'announcements'
   table. RLS policies ensure that staff can only read published items.

   Depends on (must be loaded first, in this order):
     1. Supabase CDN            -> window.supabase
     2. js/supabase.js          -> window.supabaseClient
     3. js/auth.js              -> window.VSASAuth (requireAuth, etc.)
     4. js/main.js              -> Shared UI (sidebar, notifications)
   ========================================================= */

(function () {
  "use strict";

  const els = {};
  let currentUser = null;
  let currentProfile = null;

  function getInitials(name) {
    return (name || "").split(" ").filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join("");
  }

  function escapeHtml(value) {
    if (value === null || value === undefined) return "";
    return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
  }

  function formatRelativeTime(date) {
    const now = new Date();
    const seconds = Math.round((now - date) / 1000);
    const minutes = Math.round(seconds / 60);
    const hours = Math.round(minutes / 60);
    const days = Math.round(hours / 24);

    if (seconds < 60) return `${seconds}s ago`;
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    if (days < 7) return `${days}d ago`;

    return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }

  function renderProfile() {
    if (!currentProfile) return;
    const fullName = `${currentProfile.first_name || ""} ${currentProfile.last_name || ""}`.trim() || "Staff Member";
    const initials = getInitials(fullName);
    if (els.topAvatarCircle) els.topAvatarCircle.textContent = initials;
    if (els.topAvatarName) els.topAvatarName.textContent = fullName;
  }

  async function loadAnnouncements() {
    if (!els.announcementsList) return;

    try {
      const { data, error } = await window.supabaseClient
        .from("vsas_company_posts")
        .select("*")
        .eq("is_published", true)
        .order("published_at", { ascending: false });

      if (error) throw error;

      const visible = (data || []).filter(post => {
        const audiences = post.audience || post.audiences || post.target_audience;
        if (!audiences || audiences === "all" || audiences === "all_staff") return true;
        if (Array.isArray(audiences)) {
          if (audiences.includes("all") || audiences.includes("all_staff")) return true;
          if (audiences.includes("all_interns") && currentProfile.role === "intern") return true;
          return audiences.includes(currentProfile.department) || audiences.includes(currentUser.id);
        }
        return audiences === "all_interns" ? currentProfile.role === "intern" : audiences === currentProfile.department;
      });

      if (visible.length === 0) {
        els.announcementsList.innerHTML = `<div class="announcement-card"><p style="text-align: center; color: var(--muted);">No announcements at this time.</p></div>`;
        return;
      }

      els.announcementsList.innerHTML = visible.map(announcement => `
        <article class="announcement-card">
          <header class="announcement-header">
            <h2 class="announcement-title">${announcement.is_pinned || announcement.pinned ? "📌 " : ""}${escapeHtml(announcement.title)}</h2>
            <p class="announcement-meta">${escapeHtml(announcement.category || "")}${announcement.published_at ? " · " + formatRelativeTime(new Date(announcement.published_at)) : ""}</p>
          </header>
          <div class="announcement-content">
            <p>${escapeHtml(announcement.content || announcement.body || announcement.message)}</p>
          </div>
        </article>
      `).join("");

    } catch (err) {
      console.error("[VSAS] Failed to load announcements:", err);
      els.announcementsList.innerHTML = `<div class="announcement-card"><p style="text-align: center; color: var(--muted);">Could not load announcements. Please try again later.</p></div>`;
    }
  }

  function cacheEls() {
    els.announcementsList = document.getElementById("announcementsList");
    els.topAvatarCircle = document.getElementById("topAvatarCircle");
    els.topAvatarName = document.getElementById("topAvatarName");
    els.logoutLink = document.getElementById("logoutLink");
  }

  document.addEventListener("DOMContentLoaded", async () => {
    cacheEls();
    const auth = await window.VSASAuth.requireAuth();
    if (!auth) return;
    currentUser = auth.user;
    currentProfile = auth.profile;
    const canManage = ["admin", "hr", "manager", "ceo"].includes(String(currentProfile.role).toLowerCase());
    const form = document.getElementById("announcementForm");
    if (form && canManage) {
      form.hidden = false;
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const submit = form.querySelector('[type="submit"]');
        if (submit) submit.disabled = true;
        const { error } = await window.supabaseClient.from("vsas_company_posts").insert({
          title: document.getElementById("announcementTitle").value.trim(),
          category: document.getElementById("announcementCategory").value.trim() || null,
          content: document.getElementById("announcementContent").value.trim(),
          is_published: document.getElementById("announcementPublish").checked,
          published_at: document.getElementById("announcementPublish").checked ? new Date().toISOString() : null,
          created_by: currentUser.id,
          audience: "all_staff"
        });
        if (submit) submit.disabled = false;
        if (error) { alert(error.message || "Could not save announcement."); return; }
        form.reset();
        loadAnnouncements();
      });
    }
    renderProfile();
    if (els.logoutLink) {
      els.logoutLink.addEventListener("click", (e) => { e.preventDefault(); window.VSASAuth.logout(); });
    }
    await loadAnnouncements();
    const channel = window.supabaseClient.channel("company-announcements").on("postgres_changes", {
      event: "*", schema: "public", table: "vsas_company_posts"
    }, () => loadAnnouncements()).subscribe();
    window.addEventListener("beforeunload", () => window.supabaseClient.removeChannel(channel));
  });
})();
