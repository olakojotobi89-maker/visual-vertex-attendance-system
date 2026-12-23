/* Presentation-only enhancements. No data access, no auth logic. */
(function () {
  "use strict";
  function init() {
    // Staggered card entrance
    document.querySelectorAll(".dashboard-main").forEach(function (main) {
      main.querySelectorAll(".stat-card,.quick-action-card,.profile-card,.attendance-card,.profile-edit-card,.activity-section,.table-card")
        .forEach(function (c, i) { c.style.setProperty("--d", Math.min(i, 9) * 55 + "ms"); });
    });

    // Phone layout: label each table cell with its column heading, including rows added later
    document.querySelectorAll("table.activity-table, table.staff-table").forEach(function (table) {
      var heads = Array.prototype.map.call(table.querySelectorAll("thead th"), function (th) { return th.textContent.trim(); });
      var body = table.tBodies[0];
      if (!body) return;
      function label() {
        Array.prototype.forEach.call(body.rows, function (row) {
          Array.prototype.forEach.call(row.cells, function (cell, i) { cell.setAttribute("data-label", heads[i] || ""); });
        });
      }
      table.classList.add("v-cards");
      label();
      new MutationObserver(label).observe(body, { childList: true });
    });

    // Escape closes dialogs through their own close button, so page scripts stay in control
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      var open = document.querySelector(".modal-overlay.is-open .modal-close");
      if (open) open.click();
    });

    // Connection status, useful on unstable mobile networks
    var note;
    function show(text, ok) {
      if (note) note.remove();
      note = document.createElement("div");
      note.className = "v-net" + (ok ? " is-ok" : "");
      note.setAttribute("role", "status");
      note.textContent = text;
      document.body.appendChild(note);
      if (ok) { var n = note; setTimeout(function () { n.remove(); }, 3500); }
    }
    window.addEventListener("offline", function () { show("No internet connection. Changes will not be saved until you reconnect."); });
    window.addEventListener("online", function () { show("Back online. Refresh to load the latest data.", true); });
    if (navigator.onLine === false) show("No internet connection.");
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
