/* A feed sack with a FeedGuard probe in it. The light on the probe shows the state (0–3, null = no probe). */
export function sackArt(state = 1, size = 120) {
  // Flat line drawing in the KhetLabs style: neutral sack outline, the probe in ink, the light in the state colour.
  const on = state != null, spots = state === 3 ? '<g fill="currentColor" opacity=".35"><circle cx="82" cy="150" r="6"/><circle cx="96" cy="160" r="4"/><circle cx="124" cy="140" r="4"/></g>' : "";
  return `<svg class="art st${state ?? "n"}" width="${size}" height="${Math.round(size * 1.2)}" viewBox="0 0 200 240" aria-hidden="true" style="--sk:var(--line-3);--pr:var(--ink)">
<path d="M52 84c-14 22-30 62-28 104 1 26 16 38 76 38s75-12 76-38c2-42-14-82-28-104z" fill="var(--surface)" stroke="var(--sk)" stroke-width="3" stroke-linejoin="round"/>
<path d="M44 62c18 10 36-4 56-4s38 14 56 4l-10 26H54z" fill="var(--line-2)" stroke="var(--sk)" stroke-width="3" stroke-linejoin="round"/>
<path d="M40 128c38 8 82 8 120 0M32 166c44 9 92 9 136 0" fill="none" stroke="var(--line)" stroke-width="2"/>${spots}
${on ? `<path d="M100 88v84" stroke="var(--pr)" stroke-width="6" stroke-linecap="round" opacity=".5"/><path d="M96 168h8l-4 14z" fill="var(--pr)" opacity=".5"/>
<rect x="80" y="24" width="40" height="54" rx="10" fill="var(--pr)"/><path d="M100 76v12" stroke="var(--pr)" stroke-width="10"/>
<circle class="glow" cx="100" cy="46" r="22"/><circle class="lamp" cx="100" cy="46" r="10"/>` : ""}</svg>`;
}
