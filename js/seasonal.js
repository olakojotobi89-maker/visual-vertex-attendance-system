(function () {
  "use strict";

  function initSeasonalEffects(root) {
    if (!root || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    var count = window.innerWidth < 640 ? 18 : 32;
    for (var i = 0; i < count; i += 1) {
      var flake = document.createElement("span");
      flake.className = "snowflake";
      flake.style.left = (Math.random() * 100).toFixed(2) + "%";
      flake.style.setProperty("--snow-size", (2 + Math.random() * 4).toFixed(1) + "px");
      flake.style.setProperty("--snow-opacity", (0.24 + Math.random() * 0.58).toFixed(2));
      flake.style.setProperty("--snow-duration", (9 + Math.random() * 10).toFixed(1) + "s");
      flake.style.setProperty("--snow-delay", (-Math.random() * 18).toFixed(1) + "s");
      flake.style.setProperty("--snow-drift", (-70 + Math.random() * 140).toFixed(0) + "px");
      root.appendChild(flake);
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    initSeasonalEffects(document.querySelector("[data-seasonal-snow]"));
  });
})();
