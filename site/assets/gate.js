/* FeedGuard: the website shows only the simulation. Real use (signing in, probes, sacks,
   alerts) happens in the apps:
     - Android: the FeedGuard and FeedGuard Dairy apps (their WebView / native screens);
     - Windows and Mac: the FeedGuard desktop app (Electron);
     - iPhone and iPad: the Home Screen web apps, added from Safari at /iphone/ and /iphone/dairy/.
   This script runs first on /app/ and /dairy/. Inside an app it does nothing. In an ordinary
   browser it sets window.__fgGated, the page then skips loading the app, and this script shows
   where to get the app instead. It is a signpost, not security: the API still checks sign-in. */
(function () {
  "use strict";
  var ua = navigator.userAgent || "", q = location.search || "";
  var dairy = location.pathname.indexOf("/dairy/") === 0;
  var host = location.hostname;
  var local = host === "localhost" || host === "127.0.0.1" || host === "[::1]";   // development and the test suite
  var ios = /iP(hone|ad|od)/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  var android = /Android/i.test(ua);
  var standalone = navigator.standalone === true || (window.matchMedia && matchMedia("(display-mode: standalone)").matches);
  var native = /\bFeedGuard(Dairy)?\//.test(ua) || !!window.__fgNativeInfo;   // Android / iPhone app WebView
  var desktop = /\bElectron\//.test(ua) || !!window.fgDesktop;               // Windows / Mac app
  var iphoneApp = ios && standalone;                                           // added to the Home Screen from Safari
  var force = /[?&]gate=1(&|$)/.test(q);                                      // tests: show the signpost even on a developer computer
  var where = force ? "" : native ? "native" : desktop ? "desktop" : iphoneApp ? "iphone" : local ? "local" : "";
  window.__fgWhere = where;
  if (where) { document.documentElement.setAttribute("data-fg-app", where); return; }

  window.__fgGated = true;
  // Safari on iPhone, not Chrome, Firefox, Edge or an app's own browser (WhatsApp, Instagram, Google…)
  var safari = ios && /Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|YaBrowser|DuckDuckGo|FBAN|FBAV|Instagram|Line\/|Snapchat|Twitter|WhatsApp/.test(ua);
  var code = ""; try { code = (new URLSearchParams(q).get("code") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12); } catch (e) {}
  var name = dairy ? "FeedGuard Dairy" : "FeedGuard";
  var btn = function (href, text, ghost) { return '<a class="btn' + (ghost ? " ghost" : "") + '" href="' + href + '">' + text + "</a>"; };
  var steps;
  if (ios) steps = btn(dairy ? "/iphone/dairy/" : "/iphone/", dairy ? "Add FeedGuard Dairy to your iPhone" : "Add FeedGuard to your iPhone") +
      (safari ? "" : '<p class="muted" style="margin:14px 0 0">The iPhone app can only be added from Safari. Open this page in Safari first.</p>');
  else if (android) steps = btn("/download/#" + (dairy ? "dairy_android" : "android"), dairy ? "Download FeedGuard Dairy for Android" : "Download FeedGuard for Android");
  else steps = dairy ? btn("/download/", "Get FeedGuard Dairy on a phone") : btn("/download/#desktop", "Download FeedGuard for Windows or Mac");

  function paint() {
    var css = document.createElement("link"); css.rel = "stylesheet"; css.href = "/assets/web.css"; document.head.appendChild(css);
    var kl = document.createElement("link"); kl.rel = "stylesheet"; kl.href = "/assets/khetlabs.css"; document.head.appendChild(kl);
    document.documentElement.classList.add("fgw");
    var root = document.getElementById("root") || document.body;
    document.title = name;
    root.innerHTML =
      '<main class="fg-gate" style="max-width:560px;margin:0 auto;padding:40px 22px 60px;font-size:18px;line-height:1.55">' +
      '<a href="/"><img src="/assets/logo-wide.png" alt="FeedGuard" width="159" height="44"></a>' +
      '<h1 style="font-size:30px;line-height:1.2;margin:28px 0 12px">' + (dairy ? "FeedGuard Dairy works in the app" : "FeedGuard works in the app") + "</h1>" +
      '<p style="margin:0 0 20px">The website only shows a simulation. To use FeedGuard with real probes and sacks, open it in the FeedGuard app.</p>' +
      (code ? '<div class="card" style="padding:18px 20px;margin:0 0 20px"><p style="margin:0 0 6px">Your farm code</p><p data-no-tr style="margin:0;font-size:32px;font-weight:700;letter-spacing:.12em">' + code + '</p><p class="muted" style="margin:8px 0 0">Enter this code in FeedGuard Dairy to see the farm.</p></div>' : "") +
      '<div class="row" style="display:flex;flex-direction:column;gap:12px;align-items:flex-start">' + steps + btn("/app/sim/", "Try the simulator", true) + btn("/download/", "All apps", true) + "</div>" +
      "</main>";
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", paint); else paint();
})();
