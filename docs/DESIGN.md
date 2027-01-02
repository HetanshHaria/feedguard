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
- Inter, 15 px text, headings weight 600 to 650; 8 px corners on buttons and fields, 12 px on cards.
- The website moves gently, like the BerryTwin site (`site/assets/motion.js`): drifting light behind the hero, a moving ticker, the live sack demo playing by itself, lights that breathe, scroll reveals and a background of slowly drifting feed-store icons. The app screens stay still. Nothing moves when the device asks for reduced motion.
- Light and dark everywhere. By default the colours follow the device (the phone apps follow the phone); the theme button on the website and web apps, and Settings in the apps, can fix light or dark.

Change the colours in `fg-theme.css` and `brand.ts` together, and keep the two `brand.ts` copies identical.
