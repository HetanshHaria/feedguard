# FeedGuard design

FeedGuard has one consistent **green and white** look on every screen: the website, the web apps, the admin portal, the Android and iPhone apps, the Windows and Mac apps, the emails and the documents.

| Part | File |
|---|---|
| Website, web apps, admin portal, desktop app screens | `site/assets/fg-theme.css` (copy in `desktop/ui/fg-theme.css`), loaded last on every page |
| Phone apps | `mobile/src/brand.ts` and `dairy/src/brand.ts` (identical copies), read by each app's `theme.ts` |
| Emails | `mailShell()`, `mailButton()`, `mailQuote()` in `netlify/functions-src/core.mjs` |
| Documents (PDF) | made with the BerryTwin repo's `tools/make-doc.mjs --brand feedguard` (green and white) |

## The look

- White screens. FeedGuard green `#166534` is the only brand colour: primary buttons, links, the open page in the menu, the selected tab, focus rings, charts, badges and document headings.
- Text and lines are green-tinted greys (`#122019` text, `#e2ece5` lines). No navy, black or other coloured panels.
- Status colours (green fine, amber use first or warning, red problem, blue learning) appear only as a small marker with an icon and a word.
- Inter, 15 px text, headings weight 600 to 650; 8 px corners on buttons and fields, 12 px on cards; no decorative motion.
- Light is the default everywhere. The web pages keep a dark option in the theme button; the phone apps always use the light look.

Change the colours in `fg-theme.css` and `brand.ts` together, and keep the two `brand.ts` copies identical.
