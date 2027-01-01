/* A feed sack with a FeedGuard probe in it. The light on the probe shows the state (0–3, null = no probe). */
export function sackArt(state = 1, size = 120) {
  const on = state != null, spots = state === 3 ? '<g fill="#6f8f6a" opacity=".85"><circle cx="82" cy="150" r="7"/><circle cx="96" cy="160" r="5"/><circle cx="74" cy="165" r="4"/><circle cx="124" cy="140" r="5"/></g>' : "";
  return `<svg class="art st${state ?? "n"}" width="${size}" height="${Math.round(size * 1.2)}" viewBox="0 0 200 240" aria-hidden="true">
<path d="M52 84c-14 22-30 62-28 104 1 26 16 38 76 38s75-12 76-38c2-42-14-82-28-104z" fill="#e6c88f" stroke="#a87f3c" stroke-width="4" stroke-linejoin="round"/>
<path d="M44 62c18 10 36-4 56-4s38 14 56 4l-10 26H54z" fill="#f0dab0" stroke="#a87f3c" stroke-width="4" stroke-linejoin="round"/>
<path d="M52 88h96" stroke="#7a5621" stroke-width="7" stroke-linecap="round"/>
<path d="M40 128c38 8 82 8 120 0M32 166c44 9 92 9 136 0M34 200c42 8 90 8 132 0" fill="none" stroke="#a87f3c" stroke-width="2" stroke-dasharray="7 7" opacity=".7"/>${spots}
${on ? `<path d="M100 88v84" stroke="#241c0e" stroke-width="9" stroke-linecap="round" stroke-dasharray="1 0" opacity=".55"/><path d="M95 168h10l-5 18z" fill="#241c0e" opacity=".55"/>
<rect x="78" y="22" width="44" height="58" rx="12" fill="#241c0e"/><path d="M100 78v12" stroke="#241c0e" stroke-width="12"/>
<circle class="glow" cx="100" cy="44" r="26"/><circle class="lamp" cx="100" cy="44" r="12"/>` : ""}</svg>`;
}
