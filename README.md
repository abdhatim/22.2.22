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
2. SQL Editor → New query → paste everything from `supabase-setup.sql` → Run.
   Then do the same with `supabase-v2.sql` (shows, books, notes). It only adds tables, so it is
   safe to run on a project that already has films in it.
   Then `supabase-v3.sql` (live sync: the other phone's changes show up at once). Without it the
   app still catches up every minute.
3. Authentication → Providers → Email → turn **off** "Confirm email" (easier for two people).
4. Project Settings → API → copy **Project URL** and the **anon public** key into `config.js`.
5. Authentication → URL Configuration → set **Site URL** to your site's address
   (`https://abdhatim.github.io/22.2.22/`). The "Forgot password?" email links back there.
6. Open the site, create **two accounts** (one each). Then Authentication → Sign In / Providers →
   turn **off** "Allow new users to sign up" so nobody else can join.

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

## Her drawings

The lime and the clementine live in `art/`. Her originals are in `art/source/`.

Each section shows its own pair: berets for Films, a remote and snacks for Shows, glasses for Books, a notepad and pencil for the Notebook. The berets are drawn over her plain drawing by `art/source/beret.py` (maroon for her, mustard for him); run it, then `cut.py` as below, to change them.

To add a new outfit, for example a scarf for Films:

1. Save her drawing as `art/source/couple-scarf.jpg`. Use a plain light background, with both of them side by side, as in the others.
2. Run `python3 art/source/cut.py art/source/couple-scarf.jpg scarf`. This needs Pillow and numpy. It makes `art/couple-scarf.webp`, plus a night copy with light arms for the Evening show theme. Things they hold keep their own colours at night; only thin arm strokes turn light.
3. In `app.js`, set the section to it in `STAGE`, for example `film: 'scarf'`. Then add one line to `style.css` next to the glasses one:
   `[data-art="scarf"] .couple{--day:url(art/couple-scarf.webp);--night:url(art/couple-scarf-night.webp);}`
