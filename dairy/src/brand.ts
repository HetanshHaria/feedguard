/* FeedGuard theme v1.0 for the phone apps — the same colours as site/assets/fg-theme.css.
   One green and white look: white screens, FeedGuard green (#166534) for buttons, links and the selected tab,
   green-tinted greys for text and lines. The apps follow the phone's light or dark setting; Settings can fix one.
   mobile/src and dairy/src keep identical copies of this file; change both together. */

export const NEUTRAL = {
  light: { ink: "#122019", text: "#38473f", muted: "#56675d", faint: "#8fa397", line: "#e2ece5", line2: "#f4f9f5", line3: "#c8d9ce", bg: "#ffffff", card: "#ffffff" },
  dark: { ink: "#f0fdf4", text: "#cfe3d6", muted: "#93ad9d", faint: "#6f8a7a", line: "#1f3528", line2: "#13231a", line3: "#2f4a3a", bg: "#0b1610", card: "#102019" }
};

export const STATUS = {
  light: {
    ok: "#15803d", okBg: "#f0fdf4", okLine: "#bbf7d0",
    warn: "#b45309", warnBg: "#fffbeb", warnLine: "#fde68a",
    bad: "#b91c1c", badBg: "#fef2f2", badLine: "#fecaca",
    info: "#1d4ed8", infoBg: "#eff6ff", infoLine: "#bfdbfe",
    lost: "#6d28d9", lostBg: "#f5f3ff", lostLine: "#ddd6fe"
  },
  dark: {
    ok: "#4ade80", okBg: "#0f2a1a", okLine: "#14532d",
    warn: "#fbbf24", warnBg: "#2a1f0b", warnLine: "#78350f",
    bad: "#f87171", badBg: "#2a1214", badLine: "#7f1d1d",
    info: "#60a5fa", infoBg: "#0f1d33", infoLine: "#1e3a8a",
    lost: "#a78bfa", lostBg: "#1d1533", lostLine: "#4c1d95"
  }
};

/** The brand colour: `acc` for primary buttons and links, `accDown` when pressed, `accSoft` for the selected row. */
export const BRAND = { acc: "#166534", accDown: "#14532d", accSoft: "#f0fdf4", accLine: "#bbf7d0", onAcc: "#ffffff" };
export const BRAND_DARK = { acc: "#4ade80", accDown: "#86efac", accSoft: "#0f2a1a", accLine: "#14532d", onAcc: "#052e16" };

/** Type scale (px). Body text is 15, headings 600-650 weight. */
export const TYPE = { xs: 12, sm: 13, body: 15, lg: 17, title: 20, h1: 24 };
/** Corners: cards 12, buttons and fields 8. */
export const RADIUS = { card: 12, control: 8, chip: 999 };
/** Smallest comfortable touch target. */
export const TOUCH = 44;
