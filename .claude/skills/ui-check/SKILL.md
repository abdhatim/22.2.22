---
name: ui-check
description: Check this app's screens after a visual change - run the layout and busy-state suites, look at the screenshots at phone and desktop widths, and fix overflow, clipping, alignment and polish. Use after any change to style.css or to markup in app.js, or when the user says something looks off.
---

# Checking the UI

The app must hold from 320 px wide up, in Chromium and WebKit, light and dark. Phones (390 px, iPhone Safari) matter most.

1. **Run** `npm run test:layout`. It fails on sideways scroll, text spilling out of its box, overlays off screen,
   overlapping buttons and serious accessibility issues. If a new screen or state isn't covered, add it to
   `tests/app/states.js` (busy content: long names, Arabic, photos, many items) before trusting the result.
2. **Look.** The numbers miss what looks wrong. Read the screenshots in `tests/out/states/` and `tests/out/<suite>/`:
   at least 320, 370 and 390 in WebKit, one dark, and one desktop width. `ALLSHOTS=1 npm test -- states` saves every width.
   For one screen at one size, write a short Playwright script using `tests/lib/world.js` rather than running a whole suite.
3. **Judge** against the app's own look first: the type, colours and spacing already in `style.css` (`:root` variables).
   Reuse them; don't add new colours, radii or font sizes for one element. Then apply the `make-interfaces-feel-better` skill's checklist.
4. **Fix** in `style.css`. Phone rules live in the `max-width` media queries near each component. No `transition: all`.
   Tap targets at least 40 px. Arabic text must read right to left (`dir="auto"` or `bdi()`).
5. **Repeat** 1 and 2, then bump `?v=` in `index.html`.

When showing the user a result, show the screenshot, not a table of numbers.
