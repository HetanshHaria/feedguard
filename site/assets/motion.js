/* FeedGuard website motion, in the BerryTwin style: soft drifting light behind the hero and page
   tops, sections that fade in as you scroll, and cards that catch a soft light under the cursor.
   Decoration only: the page works without it, and nothing moves when the device asks for less motion. */
(function () {
  var root = document.documentElement;
  var still = (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) || navigator.webdriver;
  function ready(fn) { if (document.readyState !== "loading") fn(); else document.addEventListener("DOMContentLoaded", fn); }
  ready(function () {
    document.querySelectorAll(".w-hero, .w-page").forEach(function (s) {
      if (s.querySelector(":scope > .bg-fx")) return;
      var fx = document.createElement("div"); fx.className = "bg-fx"; fx.setAttribute("aria-hidden", "true");
      fx.innerHTML = "<i></i><i></i><i></i><b></b>"; s.insertBefore(fx, s.firstChild);
    });
    if (still) return;
    document.querySelectorAll(".w-hero .w-try, .w-q").forEach(function (e) { e.classList.add("fg-float"); });

    var cards = ".w-list li, .w-tag, .w-faq details, .w-page .txt > div, .w-lights > div, .w-team li";
    document.querySelectorAll(cards).forEach(function (c) {
      c.classList.add("fg-glow");
      c.addEventListener("pointermove", function (e) {
        var r = c.getBoundingClientRect();
        c.style.setProperty("--mx", (e.clientX - r.left) + "px"); c.style.setProperty("--my", (e.clientY - r.top) + "px");
      });
    });

    if (!("IntersectionObserver" in window)) return;
    root.classList.add("js");
    var items = document.querySelectorAll(".w-sec .wrap > *, .w-chain > li, .w-steps > li, .w-list > li, .w-lights > div, .w-page .wrap > *");
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    items.forEach(function (el) {
      if (el.closest(".w-hero")) return;
      var sib = el.parentElement ? Array.prototype.indexOf.call(el.parentElement.children, el) : 0;
      el.classList.add("rv"); el.style.setProperty("--i", Math.min(sib, 6)); io.observe(el);
    });
  });
})();
