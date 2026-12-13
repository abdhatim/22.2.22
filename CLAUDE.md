# CLAUDE.md

22.2.22: a diary for two people (films, shows, books, a shared notebook, and an "Us" page). A static PWA on GitHub Pages
(https://abdhatim.github.io/22.2.22/, deployed by pushing `main`) with Supabase for login, data, storage, realtime and push.

## Layout

- `index.html`, `style.css`, `app.js`, `config.js`, `sw.js`: the whole app. No build step, no framework, no bundler. Keep it that way.
- `supabase/migrations/`: the database, one dated file per change. `supabase/functions/notify/`: the push edge function (Deno).
- `tests/`: Playwright suites against a stand-in Supabase (`tests/lib/mock.js`) and Google Maps (`tests/lib/fake-google-maps.js`),
  PGlite tests for the SQL, Node tests for the function.
- `art/`: her drawings; `art/source/` holds the originals and the Python scripts that cut them. See README.md.

## app.js

One IIFE, about 2,700 lines, split into sections headed `/* ---------- name ---------- */`. Don't read the whole file:
`grep -n "^/\* ---------- " app.js` lists the sections; read only the one you need. In order: shelves (film/show/book config),
appearance, outside data (TMDB, Open Library), rows in/out, storage (local fallback, outbox, held deletes, Supabase), helpers,
routing, list, add/search, item page, reactions and replies, notebook, profile, greetings, new since you looked, Us, show
progress (spoilers), memories, our year, map (places), notifications, faces, bulk import, sign in, boot.

Rules the code already follows; keep to them:
- Every write goes through `state.store` (`upsert`/`remove`), so it queues offline in the outbox and shows at once via `overlay()`.
  Deletes with Undo go through `hold()`; nothing reaches the server until the Undo window ends.
- A feature whose table is missing switches itself off (`state.missing`, `blocked()`), never breaks the page.
- All user text goes through `esc()` (or `bdi()` for names and titles of unknown direction) before it touches `innerHTML`.
- Overlays lock page scroll with `holdStill(true/false)`, never by setting `overflow` directly.
- Google Maps loads only on the Map tab (`loadMaps()`); fresh data redraws pins and the list (`paintMap()`), never the map itself.

## Words in the app

- Propose any change to text the user sees before making it.
- Older parts: English for navigation and errors, Franco-Egyptian for small moments (empty shelves, confirmations).
- New features: short, plain, literal English. No cute lines.
- In tests, the second user is "Lina": test data only.

## Checks before saying something is done

- `npm test` (about 6 min), plus `npm run test:layout` for anything visual. Every page must hold from 320 px wide up,
  in Chromium and WebKit, light and dark. Look at the screenshots in `tests/out/` rather than trusting the numbers alone.
- New behaviour gets a test in the suite it belongs to (`tests/app/*.js`); a new table also goes into `tests/lib/mock.js`.
- After changing `app.js`, `style.css` or `config.js`, bump `?v=` on all three in `index.html`. Phones keep a versioned file and
  never ask for it again (`sw.js`), so without a new `?v=` they never get the change.

## Supabase

- `.mcp.json` connects the Supabase MCP server to this project. Use it to apply migrations, deploy `notify`, read logs and run
  advisors, rather than asking the user to paste anything into the dashboard.
- Schema changes: a new file in `supabase/migrations/` (`yyyymmddhhmmss_what.sql`), applied with `apply_migration` under the
  same name (in the VS Code panel it is auto-declined; the `db-change` skill has the `execute_sql` route). Never edit a migration that has run. Write them to be safe to run twice where you can (`if not exists`, `drop ... if exists`).
- Deploy `notify` with both `index.ts` and `message.ts`, `verify_jwt: false`.
- This is the couple's real data. Ask before anything that deletes or rewrites rows, and never run ad hoc writes to try something.

## Never

- Push to GitHub or commit without the user saying so. A push is a deploy.
- Put a secret in a file: the service role key, VAPID private key and `PUSH_SECRET` live only in Supabase.
  `config.js` holds only public keys (TMDB, Supabase anon, VAPID public); the repo is public.
