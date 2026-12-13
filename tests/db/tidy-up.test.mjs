// Deleting a review, or removing a film, clears its reactions, replies and memory (and nothing else).
import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
const R = new URL('../../supabase/migrations/', import.meta.url).pathname;
const M = fs.readdirSync(R).filter(f => f.endsWith('.sql')).sort();   // in the order Supabase applies them
const db = new PGlite();
await db.exec(`create role authenticated; create role anon;
  create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb, created_at timestamptz default now());
  create schema storage; create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text, owner uuid); alter table storage.objects enable row level security;
  create schema extensions; create schema net;
  create function net.http_post(url text, body jsonb, headers jsonb) returns bigint language sql as $$ select 1::bigint $$;`);
// every migration (PGlite has no pg_net; net.http_post above stands in for it)
for (const f of M) await db.exec(fs.readFileSync(R + f, 'utf8').replace(/create extension if not exists pg_net[^;]*;/, ''));
const A = '0a0a0a0a-0000-4000-8000-00000000000a', B = '0b0b0b0b-0000-4000-8000-00000000000b';
let fails = 0; const ok = (c, t, g) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c ? '' : '  ' + g)); if (!c) fails++; };
await db.exec(`insert into movies (tmdb_id, status, details) values (843, 'watched', '{}'), (1, 'watched', '{}');
  insert into reviews (tmdb_id, user_id, user_name, stars) values (843, '${A}', 'Sakr', 5), (843, '${B}', 'Noor', 3);
  insert into review_reactions (kind, item_id, review_user, user_id, emoji) values ('film','843','${A}','${B}','❤️'), ('film','843','${B}','${A}','😂');
  insert into review_replies (kind, item_id, review_user, user_id, body) values ('film','843','${A}','${B}','hi'), ('film','843','${B}','${A}','yo');
  insert into memories (kind, item_id, how) values ('film','843','home'), ('film','1','home');`);
try { await db.exec(`delete from reviews where tmdb_id = 843 and user_id = '${A}'`); ok(true, 'deleting a review works'); } catch (e) { ok(false, 'deleting a review works', e.message); }
const q = async s => Number((await db.query(s)).rows[0].n);
ok(await q(`select count(*) n from review_reactions where review_user = '${A}'`) === 0 && await q(`select count(*) n from review_replies where review_user = '${A}'`) === 0, 'its reactions and replies go');
ok(await q(`select count(*) n from review_reactions where review_user = '${B}'`) === 1 && await q(`select count(*) n from review_replies where review_user = '${B}'`) === 1, 'the other review keeps its own');
try { await db.exec(`delete from movies where tmdb_id = 843`); ok(true, 'removing a film works'); } catch (e) { ok(false, 'removing a film works', e.message); }
ok(await q(`select count(*) n from memories where item_id = '843'`) === 0 && await q(`select count(*) n from review_replies`) === 0 && await q(`select count(*) n from review_reactions`) === 0, 'its memory, reactions and replies go');
ok(await q(`select count(*) n from memories where item_id = '1'`) === 1, 'other films keep theirs');
console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
