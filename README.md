# 22.2.22 — setup (about 15 minutes, all free)

Free services, no credit card:
**TMDB** (films and TV shows) · **Open Library** (books, no key needed) · **Supabase** (shared database + login) · **GitHub Pages** (hosting).

The app has four sections: **Aflam** (films), **Mosalsalat** (TV shows, with the season and episode you stopped at),
**Kotob** (books, each of you keeps your own bookmark) and **Kashkool** (shared notes).

## 1. TMDB key (film and show search + details)
1. Make an account at themoviedb.org.
2. Settings → API → request a key (choose "Personal / non-commercial").
3. Copy the **API Key (v3 auth)** into `config.js` as `TMDB_KEY`.

## 2. Supabase (so you both see the same list)
1. supabase.com → New project (free plan). Pick any region.
2. Create the tables: run each file in `supabase/migrations/`, oldest first (SQL Editor → New query → paste → Run),
   or let the Supabase CLI do it (`supabase link`, then `supabase db push`). Leave `*_lock_down.sql` for step 6.
3. Authentication → Providers → Email → turn **off** "Confirm email" (easier for two people).
4. Project Settings → API → copy **Project URL** and the **anon public** key into `config.js`.
5. Authentication → URL Configuration → set **Site URL** to your site's address
   (`https://abdhatim.github.io/22.2.22/`). The "Forgot password?" email links back there.
6. Make **two accounts** (one each) in Authentication → Users → Add user; the app has no sign-up screen.
   Then run `*_lock_down.sql`: from then on the database refuses any new account. For good measure, also turn
   **off** "Allow new users to sign up" in Authentication → Sign In / Providers.

## 3. Put it online (GitHub Pages)
1. Create a GitHub repo, upload all files from this folder.
2. Settings → Pages → Deploy from branch → `main` / root.
3. You get a link like `https://abdhatim.github.io/22.2.22/`.
4. On each iPhone: open the link in Safari → Share → **Add to Home Screen**.

(Cloudflare Pages or Netlify drag-and-drop work the same way if you prefer.)

## Notes
- The TMDB key and Supabase anon key sit in the page. That is normal for these services:
  the anon key can only do what the database rules allow, and the rules only let logged-in
  users in.
- Without Supabase details, the site still works but saves only in that one browser.
- Details are a snapshot saved when you add something, so your lists keep working even if TMDB or Open Library is down.
  Shows you are watching refresh their seasons every few days, so new episodes appear.
- Free Supabase projects pause after a week of no use; opening the dashboard and clicking
  "Restore" brings it back with your data.

## Notifications (optional)
A notification on the other one's phone when you reply, react, review, add something or keep a memory.
Notes for each other and notebook edits never send one. Do this once, in order:
1. On your Mac: `npx web-push generate-vapid-keys`. It prints a **public** and a **private** key.
2. Deploy the `notify` function in `supabase/functions/notify/` (`supabase functions deploy notify`,
   or ask Claude to deploy it). It runs with "Verify JWT" off; `supabase/config.toml` says so.
3. Supabase → Edge Functions → **Secrets**, add four:
   `VAPID_PUBLIC_KEY` (the public key), `VAPID_PRIVATE_KEY` (the private key),
   `VAPID_SUBJECT` (the site's address), `PUSH_SECRET` (any long random text you make up).
4. Tell the database where the function is, once (SQL Editor; this stays out of the repo because it holds the secret):
   `insert into push_config (id, url, secret) values (1, 'https://<project>.supabase.co/functions/v1/notify', '<PUSH_SECRET>');`
5. Put the **public** key in `config.js` as `PUSH_KEY`, and put the site online again.
6. On each iPhone (iOS 16.4 or later), open the app **from the Home Screen** → Profile →
   Notifications → Turn on. Safari tabs can't get notifications; the Home Screen app can.

The private key and `PUSH_SECRET` only ever go in Supabase's Secrets and the SQL Editor, never in a file here.


## Map

The Map tab keeps the places you've been: a pin, the date and a note, shared between you. It uses Google Maps, so search
and places are the same as in the Google Maps app. Do this once:

1. console.cloud.google.com → create a project (any name).
2. **Billing** → link a billing account. Google asks for a card, but gives a free allowance every month for each service
   (thousands of map loads and searches); two people won't come near it.
3. **APIs & Services → Library** → enable **Maps JavaScript API** and **Places API (New)**.
4. **APIs & Services → Credentials → Create credentials → API key**. Edit it:
   - Application restrictions → **Websites** → add `https://abdhatim.github.io/*` (and `http://localhost:8080/*` to try it locally).
   - API restrictions → **Restrict key** → Maps JavaScript API and Places API (New).
5. **Google Maps Platform → Map management → Create map ID** (type JavaScript, vector).
6. Put the key in `config.js` as `MAPS_KEY` and the map ID as `MAP_ID`, then put the site online again.
7. To be sure it never costs anything: **APIs & Services → Places API (New) → Quotas** → set a daily limit (for example 500 requests).

The key sits in the page like the others; the website restriction is what stops anyone else using it.

## Project layout

```
index.html, style.css, app.js, config.js, sw.js   the whole app: static files, no build step
art/                                              her drawings (sources and cutting script in art/source/)
supabase/migrations/                              the database, one dated file per change, applied in order
supabase/functions/notify/                        the edge function that sends notifications
tests/                                            the test suites (below)
CLAUDE.md, .claude/, .mcp.json                    how Claude works on this repo
```

## Tests

Needs Node 22.18 or later. Once: `npm install`, then `npx playwright install chromium webkit`.

- `npm test`: every suite except the slow layout ones, against a stand-in Supabase, in Chrome and Safari's engines.
- `npm run test:layout`: every page and the busy states at widths from 320 to 1440 px, light and dark, plus an accessibility scan.
- `npm run test:all`: both. `npm test -- qa social` runs only the suites named.
- `npm run serve`: the app at http://localhost:8080/ to try by hand. `npm run shots`: screenshots of each feature in `tests/out/tour/`.

Screenshots and logs go to `tests/out/` (not committed).

## Changing the database

Add a new file to `supabase/migrations/` named `<yyyymmddhhmmss>_<what>.sql`; never edit one that has already run.
Apply it with `supabase db push` (or Claude applies it through the Supabase connection in `.mcp.json`),
and add what it does to `tests/lib/mock.js` and `tests/db/` so the tests know.

## Her drawings

The lime and the clementine live in `art/`. Her originals are in `art/source/`.

Each section shows its own pair: berets for Films, a remote and snacks for Shows, glasses for Books, a notepad and pencil for the Notebook, binoculars and a camera for the Map, and a fluffy white sofa with lemons for Elkanaba. The berets are drawn over her plain drawing by `art/source/beret.py` (maroon for her, mustard for him), and the binoculars and camera by `art/source/gear.py`; run one, then `cut.py` and `frame.py` as below, to change them. Both use the crayon strokes in `art/source/wax.py`, so the props look drawn by the same hand as the pair. To swap in a fresh cut without moving the frame (the measured points in `app.js` depend on it), save it as `art/source/couple-<name>-fresh.webp` (and `-fresh-night.webp`) and run `frame.py --onto <name>`; it fits the fruit onto the framed drawing and writes `art/couple-<name>.webp`. The sofa is drawn by `art/source/sofa.py` round the framed plain pair, after `frame.py`, with the same crayon strokes; it is the one picture that reaches past the frame, and it keeps their hands black at night because the sofa stays white.

On each section, a tap or a hold on the drawing brings a big copy forward over the page, where both of them use what they hold
(one scene per section; a tap and a hold play the same thing). Then the copy goes back into place. The scenes are `SCENES` in
`app.js`. Each scene moves a thing by saying which point of it goes where, turned and scaled (`inHand`, `free`); the outer arm
turns at the shoulder and stretches to the hand, which holds the thing at a grip point. Points are in the drawing's own frame
(871 x 454) and the ones measured on her drawings are listed above `SCENES`.

What a scene brings out (the clapperboard, the TV, the book, the map and pin, the note, the polaroid, the sparkles, and the hearts that float up) is drawn by
`art/source/scene.py` into `art/scene/`, with the same crayon strokes (`art/source/wax.py`): back-and-forth strokes, frayed edges, no outlines. It prints
where each one goes, in the scene's units, for `pic(...)` in `app.js`.

`art/source/parts.py` makes the pieces, in `art/parts/`:
- Each prop, cut out of its drawing by comparing it with the plain pair (`PROPS`). A prop that sat in a hand is mended (`HELD`):
  the fingers that crossed it are taken out and its own colour painted in.
- Him and her apart (`body-*`, `beret-body-*`, split at `SPLIT`, through their joined hands), so each can move alone. Both turn
  about their joined hands, so the hands stay together.
- Their outer arms and hands (`arm-*`, `hand-*`, from `ARMS`), so they can reach. Films keeps its arms in the body.
- The sofa in two, around them.

Run it after `frame.py` and `sofa.py` whenever a drawing changes. It prints each prop's box, for the transform-origins in
`style.css`. A new prop needs a line in its `PROPS`, in `PARTS` in `app.js`, and its rules in `style.css` next to the others.

The app icon is her drawing of two cats in a heart, `art/source/icon-cats.jpg`, put on the page's cream by `art/source/icon.py` (it writes `icon.png`). After changing it, bump `icon.png?v=` in `index.html`, `manifest.webmanifest` and `sw.js`. A phone that already has the app on its home screen keeps the old icon until the app is removed and added again.

To add a new outfit, for example a scarf for Films:

1. Save her drawing as `art/source/couple-scarf.jpg`. Use a plain light background, with both of them side by side, as in the others.
2. Run `python3 art/source/cut.py art/source/couple-scarf.jpg scarf`. This needs Pillow and numpy. It makes `art/couple-scarf.webp`, plus a night copy with light arms for the Evening show theme. Things they hold keep their own colours at night; only thin arm strokes turn light.
   Then run `python3 art/source/frame.py`. It puts every drawing on one frame, so the two of them are the same size and in the same place on every page; if the frame changes size, it prints the new `aspect-ratio` for `.couple` in `style.css`.
3. In `app.js`, set the section to it in `STAGE`, for example `film: 'scarf'`. Then add one line to `style.css` next to the glasses one:
   `[data-art="scarf"] .couple{--day:url(art/couple-scarf.webp);--night:url(art/couple-scarf-night.webp);}`
