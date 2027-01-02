/* Shared by the public pages: header, footer, and every <form data-support>. */
import { icon } from "/assets/icons.js";
const $ = s => document.querySelector(s);
$("#top").innerHTML = `<div class="wrap"><a class="brand" href="/"><img class="wide" src="/assets/logo-wide.png" alt="FeedGuard" width="159" height="44"></a>
  <nav id="menu"><a href="/#how">How it works</a><a href="/#coops">For co-operatives</a><a href="/#price">Price</a><a href="/download/">Get the app</a><a href="/support/">Help</a><a class="btn" href="/app/sim/">Try the simulator</a></nav>
  <button class="theme-btn" data-theme-toggle type="button"></button><button data-lang-picker type="button"></button><button class="menu-btn" type="button" aria-label="Menu" aria-expanded="false" aria-controls="menu">${icon("menu", 26)}</button></div>`;
const mb = $(".menu-btn"); mb.onclick = () => mb.setAttribute("aria-expanded", $("#menu").classList.toggle("open"));
$("#menu").onclick = () => $("#menu").classList.remove("open");
$("#foot").innerHTML = `<div class="wrap"><ul><li><a href="/app/sim/">Simulator</a></li><li><a href="/download/">Download the apps</a></li><li><a href="/iphone/">iPhone app</a></li><li><a href="/support/">Help</a></li><li><a href="/legal/privacy.html">Privacy</a></li><li><a href="/legal/terms.html">Terms</a></li></ul>
  <p>FeedGuard is made by KhetLabs, Anand Niketan Satellite, Ahmedabad: <span data-no-tr>Rishabh Khara, Nevaan Mehta, Hetansh Haria, Hriday Shyamdasani, Indra Agarwal</span>. An early warning for mould in stored cattle feed.</p></div>`;
document.querySelectorAll("form[data-support]").forEach(f => {
  f.innerHTML = `<div class="field"><label for="sn">Your name</label><input id="sn" name="name" autocomplete="name" maxlength="100"></div>
    <div class="field"><label for="se">Email</label><input id="se" name="email" type="email" required autocomplete="email"></div>
    <div class="field"><label for="st">What is it about?</label><select id="st" name="topic"><option value="Kit order">I want a probe kit</option><option value="Co-operative">I work for a dairy or co-operative</option><option value="Help">I need help</option><option value="Privacy">My data and privacy</option><option value="Other">Something else</option></select></div>
    <div class="field"><label for="sm">Message</label><textarea id="sm" name="message" rows="5" required minlength="5" maxlength="4000"></textarea></div>
    <button class="btn">Send message</button><div class="notice hide" role="status" style="margin-top:14px"></div>`;
  const t = f.dataset.support; if (t) f.topic.value = t;
  f.onsubmit = async e => {
    e.preventDefault(); const b = f.querySelector("button"), n = f.querySelector(".notice"); b.disabled = true;
    const say = (c, h) => { n.className = "notice " + c; n.innerHTML = h; };
    try {
      const r = await fetch("/api/support", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.fromEntries(new FormData(f))) }), j = await r.json().catch(() => ({}));
      if (r.ok) { f.reset(); say("ok", `<span>Message sent. Your ticket number is</span> <b data-no-tr>${String(j.ticket).replace(/\W/g, "")}</b>`); } else { say("", "<span></span>"); n.firstChild.textContent = j.error || "The message could not be sent. Try again in a minute."; }
    } catch { say("", "No internet. Your message is still here. Try again when you are connected."); }
    b.disabled = false;
  };
});
