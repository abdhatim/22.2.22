---
name: db-change
description: Change the Supabase database or the notify edge function for this app, end to end - write the migration, teach the test mock about it, test it, apply it to the live project and deploy. Use for any new table, column, policy, trigger or function, or any change to supabase/functions/notify.
---

# Changing the database or the notify function

The live project holds the couple's real data. Additive changes go ahead; anything that drops, rewrites or deletes rows needs the user's yes first.

## A schema change

1. **Write the migration.** New file `supabase/migrations/<yyyymmddhhmmss>_<what>.sql` (UTC now; snake_case name).
   - One line of `--` comment at the top saying what it does, in plain words.
   - Safe to run twice: `create table if not exists`, `drop policy if exists` before `create policy`, `create or replace function`.
   - Row level security on every new table, with policies `to authenticated`. Shared tables: anyone signed in reads and writes.
     Personal tables: `user_id = auth.uid()`, with `user_id uuid not null default auth.uid()`.
   - Wrap `auth.uid()` as `(select auth.uid())` in policies on tables that will grow.
   - Realtime: add the table to `supabase_realtime` the way `20261211102000_live_sync.sql` does, if the other phone should see changes live.
   - `security definer` functions: `set search_path = public` and `revoke all ... from public, anon, authenticated` unless the app calls them.
   - Never edit a migration that has already run; write a new one.
2. **Teach the tests.** In `tests/lib/mock.js` add the table to `SHARED` or `OWN`, its primary key to `PK`, and any cascade.
   In `tests/db/migrations.test.mjs` add checks for what the SQL must do (policies, triggers, defaults).
3. **App code.** Reads and writes go through `state.store`. Add the table to the `state.missing` handling, so the app runs before the migration does.
4. **Test.** `npm test -- db` then `npm test`.
5. **Apply.** `mcp__supabase__apply_migration` with `name` = the file name without the timestamp and `.sql`, and `query` = the file's contents.
   In the VS Code panel that tool's confirmation can't be shown and it is declined. Then use `mcp__supabase__execute_sql` instead (the user
   approves it in Claude Code): one transaction with `begin;`, the migration's SQL, an insert of `(version, name)` into
   `supabase_migrations.schema_migrations` using the file's timestamp and name, and `commit;`.
   Then `mcp__supabase__list_migrations` to confirm, and `mcp__supabase__get_advisors` (type `security`) to catch a missing policy.

## The notify function

1. Edit `supabase/functions/notify/`. Pure logic (what a notification says, spoiler rules) belongs in `message.ts`, which has no imports;
   `index.ts` does the I/O.
2. `npm test -- notify`, and `npx -y deno@2 check supabase/functions/notify/index.ts`.
3. Deploy with `mcp__supabase__deploy_edge_function`: name `notify`, `entrypoint_path` `index.ts`, `verify_jwt` false,
   files `index.ts`, `message.ts` and `deno.json` with their current contents.
4. Check it: `mcp__supabase__get_logs` with service `edge-function` after the next real event, or ask the user to trigger one.

Secrets (`VAPID_*`, `PUSH_SECRET`) are set in the Supabase dashboard only. Never write them into a file or a migration.

## If the Supabase tools aren't there

The MCP server is in `.mcp.json`. The user runs `/mcp`, picks `supabase` and signs in once in the browser. Until then, say so;
don't fall back to asking them to paste SQL.
