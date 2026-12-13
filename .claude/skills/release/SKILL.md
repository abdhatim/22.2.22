---
name: release
description: Get this app ready to commit and go live - review the diff, run every test, bump the asset version, check the backend is deployed, and write the commit. Use when the user asks to commit, ship, release, push or "make sure everything is ready".
---

# Getting a change ready to go live

Pushing `main` deploys the site to GitHub Pages within a minute. Never commit or push without the user saying so in this conversation.

1. **Diff.** `git status` and `git diff`. Look for debugging leftovers, commented-out code, text the user hasn't approved,
   and anything that looks like a secret (only public keys may be in `config.js`).
2. **Version.** If `app.js`, `style.css` or `config.js` changed, bump `?v=` on all three in `index.html` (same number).
   If the list of app files changed, update the `SHELL` list in `sw.js`.
3. **Backend first.** New migrations applied (`mcp__supabase__list_migrations` matches `supabase/migrations/`)
   and `notify` deployed if it changed (see the `db-change` skill). The site must never go live ahead of the tables it needs.
4. **Tests.** `npm run test:all`. All must pass. A failure under load can be rerun alone (`npm test -- <name>`) once;
   if it fails again, it's real.
5. **Review.** For anything bigger than a small fix, run `/code-review` on the diff and fix what it finds.
6. **Commit.** Ask the user, naming what will be committed. Message: one plain line saying what changed for them, like the
   recent `git log`, not a list of files.
7. **Push** only when the user asks, then check https://abdhatim.github.io/22.2.22/ loads the new version.
