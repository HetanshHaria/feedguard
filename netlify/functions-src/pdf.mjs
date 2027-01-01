/* A very small PDF writer for the feed-safety log: text and lines in Helvetica, no libraries.
   The built-in PDF fonts only hold Latin letters, so other scripts print as "?"-free placeholders
   ("[name in the app]"); the web version of the log shows them properly and can be printed. */
const MAP = { "–": "-", "—": "-", "₂": "2", "°": "\xB0", "’": "'", "·": "\xB7", "→": "->", "₹": "Rs " };
const latin = s => { const t = String(s ?? "").replace(/[–—₂°’·→₹]/g, c => MAP[c]); return /[^\x20-\xFF]/.test(t) ? t.replace(/[^\x20-\xFF]+/g, "").trim() || "[see web log]" : t; };
const q = s => latin(s).replace(/[\\()]/g, c => "\\" + c);
export function makePdf({ title, lines }) {
  const pages = [[]]; let y = 800;
  const put = (x, yy, size, text, bold, rgb = "0.14 0.11 0.06") => pages.at(-1).push(`${rgb} rg BT /F${bold ? 2 : 1} ${size} Tf ${x} ${yy} Td (${q(text)}) Tj ET`);
  const need = h => { if (y - h < 50) { pages.push([]); y = 800; } };
  put(40, y, 18, title, true, "0.75 0.38 0.02"); y -= 26;
  for (const l of lines) {
    if (l.h) { need(40); y -= 10; put(40, y, 13, l.h, true); y -= 17; continue; }
    if (l.cells) { need(14); let x = 40; l.cells.forEach((c, i) => { put(x, y, 8.5, String(c ?? "").slice(0, 70), l.bold); x += l.w[i]; }); y -= 13; continue; }
    for (let s = latin(l.t), cut; s.length; s = s.slice(cut).trim()) {
      cut = s.length <= 98 ? s.length : Math.max(40, s.lastIndexOf(" ", 98)); need(14); put(40, y, 10, s.slice(0, cut)); y -= 14;
    }
  }
  pages.forEach((p, i) => { pages[i] = p.concat(`0.4 g BT /F1 8 Tf 40 28 Td (FeedGuard by KhetLabs \xB7 page ${i + 1} of ${pages.length} \xB7 early warning, not a lab aflatoxin test) Tj ET`); });
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => 5 + 2 * i + " 0 R").join(" ")}] >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"];
  pages.forEach((p, i) => { const s = p.join("\n"); objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + 2 * i} 0 R >>`, `<< /Length ${s.length} >>\nstream\n${s}\nendstream`); });
  let out = "%PDF-1.4\n"; const off = [];
  objs.forEach((o, i) => { off.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xr = out.length; out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + off.map(o => String(o).padStart(10, "0") + " 00000 n \n").join("") + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xr}\n%%EOF`;
  return Uint8Array.from(out, c => c.charCodeAt(0) & 255);
}
