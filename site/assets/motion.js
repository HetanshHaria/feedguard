/* FeedGuard website motion, the same kind as the BerryTwin site: drifting background light, a moving
   ticker, scroll reveals, cursor glow on cards, floating demo screens and a whole-page background of
   slowly drifting feed-store icons. Everything is decoration: the page works without it, and nothing
   moves for people who ask their device to reduce motion (or for automated tests). */
(function () {
  var root = document.documentElement;
  var still = (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) || navigator.webdriver;
  root.classList.add("js");

  function ready(fn) { if (document.readyState !== "loading") fn(); else document.addEventListener("DOMContentLoaded", fn); }
  ready(function () {
    // background light + dot grid behind the hero and the top of inner pages
    document.querySelectorAll(".hero, .page-top, .w-hero, .w-page").forEach(function (s) {
      if (s.querySelector(".bg-fx")) return;
      var fx = document.createElement("div"); fx.className = "bg-fx"; fx.setAttribute("aria-hidden", "true");
      fx.innerHTML = "<i></i><i></i><i></i><b></b>"; s.insertBefore(fx, s.firstChild);
    });

    // floating pieces
    document.querySelectorAll(".hero .device-mock, .fg-queue").forEach(function (e) { e.classList.add("float-slow"); });
    var pilot = document.getElementById("pilotcard"); if (pilot) pilot.classList.add("shine");

    // cards: cursor-following light and a small lift
    document.querySelectorAll("section .card, .w-page .card").forEach(function (c) {
      if (c.closest(".device-mock") || c.id === "pilotcard") return;
      c.classList.add("glow");
      c.addEventListener("pointermove", function (e) {
        var r = c.getBoundingClientRect();
        c.style.setProperty("--mx", (e.clientX - r.left) + "px"); c.style.setProperty("--my", (e.clientY - r.top) + "px");
      });
    });

    // reveal on scroll, staggered within each group
    var sel = ".hero .chip, .hero h1, .hero .lead, .hero .row, .hero .checks, .hero .device-mock, section.s .eyebrow, section.s h2, .sec-h p, section.s .card, section.s figure, section.s .fg-chain li, section.s .fg-ticks li, .steps .step, .fg-queue, .ticker, .w-page .wrap > *";
    var els = [].slice.call(document.querySelectorAll(sel)).filter(function (e) {
      var p = e.parentElement && e.parentElement.closest(".rv"); return !p;
    });
    els.forEach(function (e) {
      e.classList.add("rv");
      var sib = e.parentElement ? [].slice.call(e.parentElement.children).filter(function (x) { return x.matches(sel); }) : [];
      e.style.setProperty("--i", Math.min(sib.indexOf(e), 6));
    });
    document.querySelectorAll(".steps .step").forEach(function (s, i, all) { s.style.setProperty("--i", [].indexOf.call(s.parentElement.children, s)); });
    var watch = els.concat([].slice.call(document.querySelectorAll(".steps")));
    if (still || !("IntersectionObserver" in window)) { watch.forEach(function (e) { e.classList.add("in"); }); }
    else {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (x) { if (x.isIntersecting) { var t = x.target; t.classList.add("in"); io.unobserve(t); setTimeout(function () { t.style.transitionDelay = "0s"; }, 1400); } });
      }, { rootMargin: "0px 0px -8% 0px", threshold: 0.12 });
      watch.forEach(function (e) { io.observe(e); });
    }

    // count up numbers marked data-count="123" (keeps any suffix in data-suffix)
    document.querySelectorAll("[data-count]").forEach(function (e) {
      var to = parseFloat(e.getAttribute("data-count")), suf = e.getAttribute("data-suffix") || "", dec = (String(to).split(".")[1] || "").length;
      function run() {
        if (still) { e.textContent = to.toFixed(dec) + suf; return; }
        var t0 = performance.now();
        (function step(t) { var k = Math.min(1, (t - t0) / 1400), v = to * (1 - Math.pow(1 - k, 3)); e.textContent = v.toFixed(dec) + suf; if (k < 1) requestAnimationFrame(step); })(t0);
      }
      if ("IntersectionObserver" in window) { var o = new IntersectionObserver(function (x) { if (x[0].isIntersecting) { run(); o.disconnect(); } }); o.observe(e); } else run();
    });

    if (!still) pageFx();
  });

  /* ---------- whole-page moving background ----------
     Slowly drifting line icons from FeedGuard's world, drawn on one fixed canvas behind the page:
     feed sacks, probes, leaves, water drops, CO₂ bubbles, thermometers, milk cans, bells and
     Bluetooth, plus a probe's light that pulses now and then. They drift with a little depth as you
     scroll and ease away from the mouse. Paused when the tab is hidden. */
  function pageFx() {
    if (document.getElementById("page-fx") || !window.Path2D) return;
    var cv = document.createElement("canvas"); cv.id = "page-fx"; cv.setAttribute("aria-hidden", "true");
    document.body.insertBefore(cv, document.body.firstChild); document.body.classList.add("has-fx");
    var ctx = cv.getContext("2d"), W = 0, H = 0, dpr = 1, items = [], routes = [], mouse = { x: -9999, y: -9999 }, last = 0, run = true;
    var P = {
      sack: ["M7 7c-2 3-3 7-3 11 0 2 2 3 8 3s8-1 8-3c0-4-1-8-3-11z", "M6 4c2 1 4 0 6 0s4 1 6 0l-1 3H7z"],
      probe: ["M11 2h2v4h-2z", "M12 6v14", "M10 20l2 3 2-3"],
      leaf: ["M5 19C5 10 11 5 20 4c-1 9-6 15-15 15z", "M5 19l8-8"],
      drop: ["M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z"],
      bubble: ["M8 14a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", "M16 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z", "M17 8a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z"],
      temp: ["M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0z", "M12 14v-4"],
      milk: ["M8 3h8v3l2 3v12H6V9l2-3z", "M6 12h12"],
      bell: ["M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9", "M10.3 21a1.94 1.94 0 0 0 3.4 0"],
      bt: ["M7 7l10 10-5 5V2l5 5L7 17"]
    };
    var paths = {}; Object.keys(P).forEach(function (k) { paths[k] = P[k].map(function (d) { return new Path2D(d); }); });
    var KINDS = ["sack", "sack", "sack", "leaf", "leaf", "probe", "drop", "drop", "bubble", "bubble", "temp", "milk", "bell", "bt"];
    var css = function (v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim() || "#888"; };
    var col = {};
    function colours() {
      var dark = document.documentElement.getAttribute("data-theme") === "dark";
      col = { acc: css("--acc"), ok: css("--ok"), info: css("--info"), warn: css("--s2"), vio: css("--vio"), muted: css("--faint"), a: dark ? 0.3 : 0.24, fill: dark ? 0.1 : 0.08 };
    }
    var rnd = function (a, b) { return a + Math.random() * (b - a); };
    function colourFor(k) { return k === "sack" || k === "probe" ? "acc" : k === "leaf" ? "ok" : k === "drop" || k === "bt" ? "info" : k === "bubble" ? "vio" : "muted"; }
    function make(anywhere) {
      var k = KINDS[(Math.random() * KINDS.length) | 0], z = rnd(0.35, 1);
      return { k: k, c: colourFor(k), z: z, s: rnd(22, 46) * (0.6 + z * 0.6), x: rnd(0, W), y: anywhere ? rnd(0, H) : H + 60,
               vx: rnd(-6, 6), vy: -rnd(4, 12) * z, r: rnd(0, 6.28), vr: rnd(-0.15, 0.15), ph: rnd(0, 6.28), ox: 0, oy: 0 };
    }
    function makeRoute() { return { x: rnd(0.05, 0.95) * W, y: rnd(0.05, 0.95) * H, t: -rnd(0, 1.5), len: rnd(2.5, 4), c: ["ok", "ok", "warn", "info"][(Math.random() * 4) | 0] }; }
    function size() {
      dpr = Math.min(window.devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight;
      cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var n = Math.max(10, Math.min(34, Math.round(W * H / 42000)));
      while (items.length < n) items.push(make(true)); items.length = n;
      routes = [makeRoute(), makeRoute(), makeRoute()];
    }
    function drawIcon(o, x, y) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(o.k === "probe" ? Math.sin(o.r) * 0.2 : o.r); var sc = o.s / 24; ctx.scale(sc, sc); ctx.translate(-12, -12);
      var c = col[o.c]; ctx.globalAlpha = col.a * (0.45 + o.z * 0.55); ctx.strokeStyle = c; ctx.lineWidth = 1.6 / Math.max(sc, 0.6); ctx.lineCap = "round"; ctx.lineJoin = "round";
      var ps = paths[o.k];
      if (o.k === "sack") { ctx.globalAlpha = col.fill * (0.5 + o.z); ctx.fillStyle = c; ctx.fill(ps[0]); ctx.globalAlpha = col.a * (0.45 + o.z * 0.55); for (var j = 0; j < ps.length; j++) ctx.stroke(ps[j]); }
      else for (var i = 0; i < ps.length; i++) ctx.stroke(ps[i]);
      ctx.restore();
    }
    function frame(ts) {
      if (!run) return;
      var dt = Math.min(0.05, (ts - (last || ts)) / 1000); last = ts;
      ctx.clearRect(0, 0, W, H);
      var sy = window.scrollY || 0;
      // now and then a probe light pulses somewhere on the page, in one of the four state colours
      for (var r = 0; r < routes.length; r++) {
        var R = routes[r]; R.t += dt / R.len; if (R.t < 0) continue;
        if (R.t > 1) { routes[r] = makeRoute(); continue; }
        var e = Math.sin(Math.PI * R.t);
        ctx.save(); ctx.globalAlpha = col.a * 1.6 * e; ctx.fillStyle = col[R.c]; ctx.beginPath(); ctx.arc(R.x, R.y, 4, 0, 6.283); ctx.fill();
        ctx.globalAlpha = col.a * e * (1 - R.t); ctx.strokeStyle = col[R.c]; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(R.x, R.y, 6 + R.t * 40, 0, 6.283); ctx.stroke(); ctx.restore();
      }
      // drifting icons, a little depth with scroll, easing away from the mouse
      for (var i = 0; i < items.length; i++) {
        var o = items[i]; o.ph += dt;
        o.x += (o.vx + Math.sin(o.ph * 0.6) * 4) * dt; o.y += o.vy * dt; o.r += o.vr * dt;
        var px = o.x + o.ox, py = ((o.y - sy * o.z * 0.15) % (H + 120) + H + 120) % (H + 120) - 60;
        var dx = px - mouse.x, dy = py - mouse.y, d2 = dx * dx + dy * dy;
        if (d2 < 14000) { var f = (14000 - d2) / 14000 * 60 * dt; o.ox += dx / Math.sqrt(d2 + 1) * f; o.oy += dy / Math.sqrt(d2 + 1) * f; }
        o.ox *= 0.985; o.oy *= 0.985;
        if (o.x < -60) o.x = W + 60; if (o.x > W + 60) o.x = -60;
        drawIcon(o, px, py + o.oy);
      }
      requestAnimationFrame(frame);
    }
    size(); colours();
    addEventListener("resize", function () { clearTimeout(size.t); size.t = setTimeout(size, 150); });
    addEventListener("pointermove", function (e) { mouse.x = e.clientX; mouse.y = e.clientY; }, { passive: true });
    addEventListener("pointerleave", function () { mouse.x = mouse.y = -9999; });
    addEventListener("fg-theme", colours);
    document.addEventListener("visibilitychange", function () { run = !document.hidden; if (run) { last = 0; requestAnimationFrame(frame); } });
    requestAnimationFrame(frame);
  }
})();