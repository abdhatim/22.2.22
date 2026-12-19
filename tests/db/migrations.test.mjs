import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
const R = new URL('../../supabase/migrations/', import.meta.url).pathname;
const M = fs.readdirSync(R).filter(f => f.endsWith('.sql')).sort();   // in the order Supabase applies them
const db = new PGlite();
let fails = 0; const ok = (c, t, got) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c ? '' : '  got: ' + JSON.stringify(got))); if (!c) fails++; };
const A = '0a0a0a0a-0000-4000-8000-00000000000a', B = '0b0b0b0b-0000-4000-8000-00000000000b';
// what Supabase already has, stood in for
await db.exec(`
  create role authenticated; create role anon;
  create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb, created_at timestamptz default now());
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text, owner uuid);
  alter table storage.objects enable row level security;
  create schema extensions;
  create schema net;
  create table net.calls (id serial, url text, body jsonb, headers jsonb);
  create function net.http_post(url text, body jsonb, headers jsonb) returns bigint language sql as $$ insert into net.calls (url, body, headers) values (url, body, headers) returning id $$;
`);
const noNet = s => s.replace(/create extension if not exists pg_net[^;]*;/, '');   // PGlite stands in for pg_net with net.http_post above
const run = async (file, fix = s => s) => {
  let sql = fix(fs.readFileSync(R + file, 'utf8'));
  try { await db.exec(sql); ok(true, file + ' runs'); } catch (e) { ok(false, file + ' runs', e.message); }
};
// every migration, in order, on an empty database; then again for the ones written to be safe to repeat
for (const f of M) await run(f, f.includes('push_notifications') ? noNet : undefined);
for (const f of M.filter(f => /reactions_replies|fix_tidy_up|push_notifications|lock_down|want_to_go|greetings_once|place_photos|latest_note/.test(f))) await run(f, f.includes('push_notifications') ? noNet : undefined);
// push_config is set once outside migrations, as in README.md
await db.exec(`insert into push_config (id, url, secret) values (1, 'https://x.supabase.co/functions/v1/notify', 's3cret')`);
const calls = async () => (await db.query('select body, headers, url from net.calls order by id')).rows;
const as = uid => db.exec(`select set_config('test.uid', '${uid}', false)`);
let n = 0; const fresh = async () => { const c = await calls(); const out = c.slice(n); n = c.length; return out; };

await as(B);
await db.exec(`insert into movies (tmdb_id, status, details) values (843, 'watched', '{"title":"In the Mood for Love"}')`);
let c = await fresh();
ok(c.length === 1 && c[0].body.table === 'movies' && c[0].body.op === 'INSERT' && c[0].body.record.added_by === B && c[0].headers['x-push-secret'] === 's3cret' && c[0].url.endsWith('/notify'), 'a new film calls the function, with the secret', c);
await db.exec(`insert into reviews (tmdb_id, user_id, user_name, stars, review) values (843, '${B}', 'Noor', 3, 'Pretty, but slow.')`);
c = await fresh(); ok(c.length === 1 && c[0].body.table === 'reviews', 'a review calls it', c);
await db.exec(`update reviews set updated_at = now() where tmdb_id = 843`);
c = await fresh(); ok(c.length === 0, 'touching a review without changing it: no call', c);
await db.exec(`update reviews set stars = 3.5 where tmdb_id = 843`);
c = await fresh(); ok(c.length === 1 && c[0].body.op === 'UPDATE' && Number(c[0].body.old.stars) === 3, 'new stars: a call, with the old row', c);
await db.exec(`insert into books (book_id, status, details) values ('OL1W', 'reading', '{"title":"Normal People"}')`); await fresh();
await db.exec(`insert into book_reviews (book_id, user_id, user_name, page) values ('OL1W', '${B}', 'Noor', 40)`);
await db.exec(`update book_reviews set page = 80 where book_id = 'OL1W'`);
c = await fresh(); ok(c.length === 0, 'bookmark moves: no calls', c);
await db.exec(`insert into review_replies (kind, item_id, review_user, user_name, body) values ('film', '843', '${A}', 'Noor', 'Hi')`);
await db.exec(`insert into review_reactions (kind, item_id, review_user, emoji) values ('film', '843', '${A}', '❤️')`);
await db.exec(`update review_reactions set emoji = '❤️'`);
c = await fresh(); ok(c.length === 2 && c[0].body.table === 'review_replies' && c[1].body.table === 'review_reactions', 'a reply and a reaction; the same emoji again is quiet', c.map(x => x.body.table));
await db.exec(`update review_reactions set emoji = '😂'`);
c = await fresh(); ok(c.length === 1, 'a different emoji calls again', c);
await db.exec(`insert into memories (kind, item_id, how) values ('film', '843', 'home')`);
await db.exec(`update memories set updated_at = now()`);
await db.exec(`update memories set note = 'rain'`);
c = await fresh(); ok(c.length === 2 && c[0].body.op === 'INSERT' && c[1].body.op === 'UPDATE', 'memories: new and changed, not just touched', c.map(x => x.body.op));
await db.exec(`insert into greetings (body) values ('secret note')`);
await db.exec(`insert into notes (id, title, body) values (gen_random_uuid(), 'x', 'y')`).catch(() => {});
c = await fresh(); ok(c.length === 0, 'notes for each other and the notebook stay quiet', c);
// v4 tidying still works with the push triggers on
await db.exec(`delete from movies where tmdb_id = 843`);
const left = (await db.query(`select (select count(*) from memories) m, (select count(*) from review_reactions) r, (select count(*) from review_replies) p`)).rows[0];
ok(Number(left.m) === 0 && Number(left.r) === 0 && Number(left.p) === 0, 'removing a film still clears its memory, reactions and replies', left);
// the function call failing never blocks a save
await db.exec(`create or replace function net.http_post(url text, body jsonb, headers jsonb) returns bigint language plpgsql as $$ begin raise exception 'network down'; end $$`);
try { await db.exec(`insert into movies (tmdb_id, status, details) values (1, 'watchlist', '{"title":"X"}')`); ok(true, 'a broken notification never blocks a save'); } catch (e) { ok(false, 'a broken notification never blocks a save', e.message); }
// not set up yet: quiet
await db.exec(`delete from push_config`);
await db.exec(`create or replace function net.http_post(url text, body jsonb, headers jsonb) returns bigint language sql as $$ insert into net.calls (url, body, headers) values (url, body, headers) returning id $$`);
await fresh(); await db.exec(`insert into movies (tmdb_id, status, details) values (2, 'watchlist', '{"title":"Y"}')`);
c = await fresh(); ok(c.length === 0, 'with push_config not set, nothing is sent', c);
const sub = (await db.query(`select relrowsecurity from pg_class where relname in ('push_subscriptions','push_config')`)).rows;
ok(sub.length === 2 && sub.every(x => x.relrowsecurity), 'both new tables have row security on');
const pol = (await db.query(`select count(*) from pg_policies where tablename = 'push_config'`)).rows[0];
ok(Number(pol.count) === 0, 'push_config has no policies: the app cannot read the secret');
// places: a new one notifies, edits stay quiet, and the numbers have to be a real spot on earth
await as(B);
await db.exec(`insert into push_config (id, url, secret) values (1, 'https://x.supabase.co/functions/v1/notify', 's3cret')`);
await fresh();
await db.exec(`insert into places (name, lat, lng, note) values ('Café Riche', 30.0503, 31.2422, 'tea')`);
c = await fresh();
ok(c.length === 1 && c[0].body.table === 'places' && c[0].body.record.added_by === B && !!c[0].body.record.visited_on, 'a new place calls the function, with who and when', c);
await db.exec(`update places set note = 'mint tea'`);
c = await fresh(); ok(c.length === 0, 'editing a place is quiet', c);
let refused = false; try { await db.exec(`insert into places (name, lat, lng) values ('Nowhere', 91, 0)`); } catch (e) { refused = true; }
ok(refused, 'a place off the map is refused');
refused = false; try { await db.exec(`insert into places (name, lat, lng) values ('', 30, 31)`); } catch (e) { refused = true; }
ok(refused, 'a place with no name is refused');
const pr = (await db.query(`select relrowsecurity r, (select count(*) from pg_policies where tablename = 'places') n from pg_class where relname = 'places'`)).rows[0];
ok(pr && pr.r && Number(pr.n) === 4, 'places has row security on, with read, add, edit and delete for members', pr);
// want to go: no date needed; a place we've been still needs one
await as(B); await fresh();
try { await db.exec(`insert into places (name, lat, lng, want, visited_on) values ('El Fishawy', 30.0477, 31.2622, true, null)`); ok(true, 'a place we want to go needs no date'); } catch (e) { ok(false, 'a place we want to go needs no date', e.message); }
c = await fresh(); ok(c.length === 1 && c[0].body.record.want === true, 'it notifies, saying it is a want to go', c);
refused = false; try { await db.exec(`insert into places (name, lat, lng, visited_on) values ('Somewhere', 30, 31, null)`); } catch (e) { refused = true; }
ok(refused, 'a place we have been still needs a date');
const old = (await db.query(`select count(*) n from places where want`)).rows[0];
ok(Number(old.n) === 1, 'places from before are all places we have been', old);
const ph = (await db.query(`select column_name, is_nullable from information_schema.columns where table_name = 'places' and column_name = 'photo'`)).rows[0];
ok(ph && ph.is_nullable === 'YES', 'a place can have a photo, and does not need one', ph);
// lock down: no new accounts, and the trigger-only functions are off the API
await db.exec(`reset role`);
refused = false; try { await db.exec(`insert into auth.users (id, email) values (gen_random_uuid(), 'third@example.com')`); } catch (e) { refused = /New accounts are closed/.test(e.message); }
ok(refused, 'a new account is refused');
const ex = (await db.query(`select has_function_privilege('anon', 'public.forget_item_extras()', 'execute') a, has_function_privilege('authenticated', 'public.forget_review_extras()', 'execute') b, has_function_privilege('authenticated', 'public.no_new_accounts()', 'execute') c, has_function_privilege('authenticated', 'public.pick_greeting()', 'execute') g`)).rows[0];
ok(!ex.a && !ex.b && !ex.c && ex.g, 'trigger-only functions cannot be called from the app; pick_greeting still can', ex);
// notes for each other: each one is shown once, oldest first, and never your own
await db.exec(`delete from greetings`);
await db.exec(`insert into greetings (id, author, body, created_at, shown_at) values
  (gen_random_uuid(), '${A}', 'first', now() - interval '3 days', null),
  (gen_random_uuid(), '${A}', 'second', now() - interval '1 day', null),
  (gen_random_uuid(), '${A}', 'seen long ago', now() - interval '9 days', now() - interval '8 days'),
  (gen_random_uuid(), '${B}', 'hers to him', now(), null)`);
await as(B);
const pick = async () => ((await db.query(`select * from pick_greeting()`)).rows[0] || {}).body || null;
const got = [await pick(), await pick(), await pick()];
ok(got[0] === 'first' && got[1] === 'second' && got[2] === null, 'each note shows once, oldest first; then nothing, not an old one again', got);
await as(A);
ok(await pick() === 'hers to him' && await pick() === null, 'and never your own', null);
// the Home Screen widget: the other one's newest note, read only, so the app still shows each note once
await db.exec(`delete from greetings`);
await db.exec(`insert into greetings (id, author, body, created_at, shown_at) values
  (gen_random_uuid(), '${A}', 'older', now() - interval '2 days', now() - interval '1 day'),
  (gen_random_uuid(), '${A}', 'newest', now() - interval '1 hour', null),
  (gen_random_uuid(), '${B}', 'her own', now(), null)`);
await as(B);
const latest = async () => ((await db.query(`select * from latest_note()`)).rows[0] || {}).body || null;
ok(await latest() === 'newest' && await latest() === 'newest', 'the widget gets the newest note from the other one, never your own', null);
const unseen = (await db.query(`select count(*) n from greetings where shown_at is null`)).rows[0];
ok(Number(unseen.n) === 2, 'reading it marks nothing as seen', unseen);
ok(await pick() === 'newest', 'so the app still shows it once', null);
await as('');
ok(await latest() === null, 'nobody signed in gets nothing', null);
const ln = (await db.query(`select has_function_privilege('anon', 'public.latest_note()', 'execute') a, has_function_privilege('authenticated', 'public.latest_note()', 'execute') b`)).rows[0];
ok(!ln.a && ln.b, 'only someone signed in can call latest_note', ln);
await db.exec(`reset role`);
console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
