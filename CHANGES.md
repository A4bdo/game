# ME4OO — round 11 (مكان الاستلام: اسم المحل + صفحة المحل على جوجل)

Files changed in this zip (unzip over the repo folder, Overwrite all):

- `index.html` — the pickup block now opens with **ME4OO PS STORE** above the address; the pickup map button is «المحل على خرائط جوجل» and opens the shop's own Google listing; its fine print says what the button does; the hero link is «شوف المحل على الخريطة»; the footer map link opens the same listing; LocalBusiness JSON-LD gets `hasMap`
- `assets/app.js` — `STORE.mapsUrl` holds the listing link; the old maps/dir link built from the address text is gone, and both `#mapsLink` and `#heroDir` use `STORE.mapsUrl`
- `assets/app.css` — one rule, `.addr .shop-name`, for the name line
- `CHANGES.md` — this note

Everything else is unchanged: the address text, the health-office landmark line, prices, games, photos, phones, hours.

Listing link used: https://maps.app.goo.gl/AUdUrjcwwFSHx2zW9?g_st=ic (resolves to the ME4OO PS Store place card).

---

# ME4OO — round 3 fixes (QA pass)

Files in this zip (unzip over the repo folder, Overwrite all):

- `index.html` — copy fixes, trust block, Facebook link, reviews lightbox markup, LocalBusiness + FAQPage JSON-LD, labels/aria
- `assets/app.css` — readability on inner routes, mobile chrome, 320/360 fixes, tap targets, warranty row, badge, reviews cards + lightbox
- `assets/app.js` — Arabic search (aliases + normalisation), plural counts, package name, lightbox/section-strip/FAB behaviour
- `assets/site.webmanifest` — app name and short name
- `README.md` — the title line
- `assets/games.js` — two size corrections (GTA Vice City, Call of Duty: Modern Warfare)
- `assets/shop/shop-front.webp` (850x1280, 143 KB — the approved storefront with the espresso machine turned inward), `shop-front-b.webp` (850x1280, 172 KB), `shop-counter.png` (960x830), `shop-inside.png` (960x478), `shop-tv.png` (960x740) — the real shop photos (new folder)
- `sitemap.xml`, `robots.txt` — new

Nothing else in the repo changed: the fifteen review images, their names and order, the game titles, the prices, the warranty length, the phone numbers and the hours are untouched.

## Copy
- «15 آراء» → «15 رأيًا»; «4 لعبة» → «4 ألعاب» (counts now use Arabic plurals); «استجرام» → «إنستجرام» in body text and alt text.
- One address everywhere: «127 مساكن مكي، ساقية مكي، الجيزة، أمام مكتب صحة الجيزة رابع، متفرع من شارع البحر الأعظم، الجيزة» (pickup page, footer, WhatsApp message).
- One name per package: the 400ج / 500 جيجا package is «الباقة الشاملة» everywhere; the 700ج one stays «باقة 1 تيرا».
- «بدل 500ج» removed (no reference price is stated anywhere, so no discount is claimed).
- «50ج للعبة · 35ج من لعبتين» → «50ج للعبة واحدة · 35ج للعبة من لعبتين أو أكتر».
- «أجهزة» dropped from the logo tagline and the footer; nothing claims consoles or accessories are sold.
- Warranty: the list now says «التعديل اتحذف لوحده أو بسبب تحديث», and the page states the owner's rule — the console is tested before handover and given back working, anything caused by the modification is repaired free, anything else (like a customer-caused software problem) is not covered.

## Owner's confirmed facts (new «قبل ما تكلّمنا» block)
On الرئيسية (under the offer strip) and on الباقات (above the package cards):
firmware from soft 9.00 up to soft 14.04 (anything newer is still under review, no mod released for it yet), online play stops after the modification, no fixed turnaround (time depends on the package and the number of games, appointment agreed in the shop at drop-off), warranty covers what the modification caused, and what is not covered.
Same facts in the FAQ (three new entries) and in the FAQPage JSON-LD.
Facebook page link in the footer and in the reviews intro. No Instagram, TikTok or map link.
الصيانة now says controller work is grip/cover and button membrane only — no soldering, no analog sticks — and console software only, no console parts.

## Catalog and fitter
- GTA Vice City 223.1 → 10.8 GB (Definitive Edition PS4 download 10.768 GB).
- Call of Duty: Modern Warfare 9.4 → 145.5 GB (PS4 install size, outsidergaming list).
- Arabic search: alias map (فيفا، بيس، كورة، باتمان، جاتا/gta، كول أوف ديوتي/كولف ديوتي، اساسن/اساسين، ريزدنت، موردور، سبايدر، نيد فور سبيد/نید), Arabic diacritic and alef/hamza/ta-marbuta normalisation, Arabic-Indic digit normalisation, Latin terms matched on word boundaries. «فيفا» returns the 12 FIFA titles, «بيس» the 17 PES titles, «كورة» the football titles, «gta» the GTA titles. Genuine misses keep the empty state.

## Layout and mobile
- Inner routes: the backdrop is dimmed and the panels are opaque enough that the ME4OO letters, the crown and the English strip no longer read behind text.
- Mobile chrome: the hamburger is gone. The eight sections are a single row of chips under the header, always visible, scrolling sideways, with the current section filled gold and the rest outlined. The header is sticky with a solid background; the hours bar scrolls away first, so what stays pinned is the logo row plus the chips (107px at 390). The row never sits over the hero because it is part of the header, in normal flow.
- The name is written ME4OO (letter O), not ME400, everywhere it appears as text: page title, meta and Open Graph/Twitter tags, JSON-LD, header logo, footer, photo captions and alt text, WhatsApp order message, manifest, README and this file. File names, the repo and the lettering inside the photos are untouched.
- 320/360: no horizontal scroll, cart button and badge fully visible, hours bar wraps instead of clipping.
- WhatsApp button moved to the free corner and it hides while scrolling, while the search field is focused and while the cart or the lightbox is open; the add-to-cart button moved to the opposite corner.
- الضمان: the two cards now fill the row.
- الأوفر is a pill badge on the card instead of a full-width bar.
- Reviews: every image opens in a lightbox that fits the screen — at most 92vw by 80vh, aspect ratio kept, centred and letterboxed on a dark backdrop, never cropped and never wider than the window. Tap anywhere (or the close button, or Esc) closes it; the page behind does not scroll. The cards are full-bleed on phones.
- Reviews header: the intro paragraph is gone. The heading, the Facebook line and the «15 رأيًا» count now sit on one row so the panel does not leave a hole.
- Tap targets: add-to-cart 40×40, nav items and the hours-bar link ≥40px.

## Shop photos
- مكان الاستلام: the storefront photo above the address, with a caption; the address and the hours are unchanged.
- الرئيسية: one big photo of the storefront before the reviews section — full width of the column, caption underneath, linked to مكان الاستلام. It reads as a single deliberate photo, not a one-item grid. On phones it shows in its own portrait shape; from 700px it is cropped to a 16:10 band that keeps the lit sign and the entrance. The other four shop photos are still in `assets/shop/` but no longer shown.
- The exterior photos ship as WebP (143 KB and 172 KB, down from 1.5 MB PNGs), same 850x1280 ratio; width/height set on every img from its own file. Alt text describes each photo. No map and no map placeholder.

## Technical and SEO
- Duplicate meta description removed.
- `sitemap.xml` and `robots.txt` added.
- LocalBusiness JSON-LD (name, address, phone, 12:00–23:59 daily, sameAs Facebook) and FAQPage JSON-LD for the seven FAQ entries. No rating aggregate, no geo (the address cannot be geocoded reliably without a map link).
- `#custName`, `#unknownOk`, `#fitPop` carry aria-labels.
- Reviews page: all fifteen images keep `loading="lazy"` with `width`/`height`; the PNGs are untouched.

## Round 3 — the QA defects and the conversion polish

Defects
1. Every section now sits on an opaque dark base, so the owner's banner never reads through content: the catalog line, the pager, the cards and the shop photo all sit on solid ground.
2. Phone toast moved up to 110px from the bottom, so it never covers the WhatsApp send button in the cart.
3. Packages page order is heading → price cards → «قبل ما تكلّمنا», and the first price is on screen at 390 without scrolling.
4. The catalog explainer now describes what the cards actually show: «واللي مكتوب جنبه «تقديري» بنأكده قبل التجهيز».
5. «اختار الباقة دي» is purple like every other primary action; the only green button in the packages is the WhatsApp one.

Conversion
6. The shop photo and the three-review strip moved to just under the opening screen on الرئيسية, reused as they were.
7. Catalog cards carry one short price line («50ج للعبة»); the full 50/35 explainer stays in the strip above the catalog.
8. The fifteen review images are served as WebP (624 KB total instead of 2.7 MB); the PNGs stay on disk and the full-size view still opens the original PNG. All fifteen cards stay, no collapse.
9. Numbered pagination is one even row of equal 44px buttons.

Polish
10. No text under 12px anywhere.
11. The «مفتوح دلوقتي» bar sticks with the header; in-page jumps clear the whole sticky stack.
12. The floating WhatsApp button never covers the last line: the clearance lives inside the footer.
13. Footer links, the cart close button and the cart type buttons are 44px tall.
14. The header logo is letter-spaced so ME4OO cannot read as ME400.
15. Phones get a 400px storefront image (46 KB) instead of the 143 KB one.
16. The stale «Private review build, not published» note is gone.

## Reviews section, last two owner edits
- The `rev-fine` paragraph («الصور من محادثات العملاء…») is gone, element and CSS rule.
- The reviews CTA label is now «تواصل مع ME4OO PS STORE» (same element, same id, same wa.me link, same green styling, «شوف الباقات» still beside it).

## الرئيسية, one page shorter
- The games catalog has its own page now («الألعاب»). الرئيسية keeps the hero, the shop photo with the three-review strip, the packages and «قبل ما تكلّمنا», and ends there.
- Nothing was deleted: the catalog, its search box, its genre chips, the «الأكثر طلباً» and «وصل حديثاً» rails and its pager all live on the الألعاب page.
- On desktop the «تعديل الجهاز لوحده» card runs the full width under the two packages instead of leaving a hole beside it.
- The package buttons were being relabelled on the WhatsApp button of «تعديل الجهاز لوحده»; only the two package cards take the package label now.

## Language pass
- Every visible string was read and 32 were rewritten in the shop-owner register: the meta/OG/JSON-LD text, the FAQ answers (page and JSON-LD kept identical), the hero, the packages, ظبّطلي الهارد, الصيانة, الضمان, السلة and three strings app.js writes at runtime.
- The full before/after list is in me400-copy-changes.md.

## Second wording pass (his rule, applied site-wide)
- 26 strings rewritten: no «بس» at the end of a sentence (it becomes «فقط» where it means "only"), no clipped imperatives, no street filler, no فصحى left.
- The full before/after list, page by page, is in me400-copy-changes-round6.md, with the four judgment calls listed at the end.
