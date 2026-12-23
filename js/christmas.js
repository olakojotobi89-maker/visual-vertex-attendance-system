/* SEASONAL login decoration. Self-contained; does not touch authentication. */
(function () {
  "use strict";
  function el(tag, cls) { var n = document.createElement(tag); n.className = cls; n.setAttribute("aria-hidden", "true"); return n; }
  function init() {
    var card = document.querySelector(".auth-card");
    if (!card) return;

    var greeting = document.createElement("p");
    greeting.className = "xmas-greeting";
    var title = document.createElement("strong");
    title.textContent = "Merry Christmas from Visual Vertex Technology Company.";
    greeting.appendChild(title);
    greeting.appendChild(document.createTextNode("Wishing you and your family joy and rest this season."));
    var heading = card.querySelector(".auth-heading");
    card.insertBefore(greeting, heading || card.firstChild);

    var lights = el("div", "xmas-lights");
    var count = Math.min(26, Math.max(8, Math.floor(window.innerWidth / 52)));
    for (var i = 0; i < count; i++) lights.appendChild(document.createElement("i"));
    document.body.appendChild(el("div", "xmas-glow"));
    document.body.appendChild(lights);

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var canvas = el("canvas", "xmas-sky"), ctx = canvas.getContext("2d");
    if (!ctx) return;
    document.body.appendChild(canvas);
    var w, h, flakes, last = 0;
    function size() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      flakes = [];
      for (var i = 0, n = Math.min(90, Math.round(w / 14)); i < n; i++) {
        flakes.push({ x: Math.random() * w, y: Math.random() * h, r: 0.7 + Math.random() * 2, v: 14 + Math.random() * 28, p: Math.random() * 6.28 });
      }
    }
    function tick(t) {
      var dt = Math.min((t - last) / 1000, 0.05); last = t;
      ctx.clearRect(0, 0, w, h);
      flakes.forEach(function (f) {
        f.y += f.v * dt; f.x += Math.sin(t / 1400 + f.p) * 9 * dt;
        if (f.y > h + 4) { f.y = -4; f.x = Math.random() * w; }
        ctx.globalAlpha = 0.25 + f.r / 4;
        ctx.fillStyle = "#fff";
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.2832); ctx.fill();
      });
      requestAnimationFrame(tick);
    }
    size();
    window.addEventListener("resize", size);
    requestAnimationFrame(tick);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
