# 22.2.22 — setup (about 15 minutes, all free)

Three free services, no credit card:
**TMDB** (movie data) · **Supabase** (shared database + login) · **GitHub Pages** (hosting).

## 1. TMDB key (movie search + details)
1. Make an account at themoviedb.org.
2. Settings → API → request a key (choose "Personal / non-commercial").
3. Copy the **API Key (v3 auth)** into `config.js` as `TMDB_KEY`.

## 2. Supabase (so you both see the same list)
1. supabase.com → New project (free plan). Pick any region.
2. SQL Editor → New query → paste everything from `supabase-setup.sql` → Run.
3. Authentication → Providers → Email → turn **off** "Confirm email" (easier for two people).
4. Project Settings → API → copy **Project URL** and the **anon public** key into `config.js`.
5. Open the site, create **two accounts** (one each). Then Authentication → Sign In / Providers →
   turn **off** "Allow new users to sign up" so nobody else can join.

## 3. Put it online (GitHub Pages)
1. Create a GitHub repo, upload all files from this folder.
2. Settings → Pages → Deploy from branch → `main` / root.
3. You get a link like `https://yourname.github.io/our-movies/`.
4. On each iPhone: open the link in Safari → Share → **Add to Home Screen**.

(Cloudflare Pages or Netlify drag-and-drop work the same way if you prefer.)

## Notes
- The TMDB key and Supabase anon key sit in the page. That is normal for these services:
  the anon key can only do what the database rules allow, and the rules only let logged-in
  users in.
- Without Supabase details, the site still works but saves only in that one browser.
- Movie data is a snapshot saved when you add a film, so your list keeps working even if TMDB is down.
- Free Supabase projects pause after a week of no use; opening the dashboard and clicking
  "Restore" brings it back with your data.
