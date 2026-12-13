-- Reactions and replies on reviews, notes for each other (the greeting when the app opens),
-- memories (how you watched, with a photo), and each person's own place in a show. Only adds.

-- ---------- reactions: one per person per review (tap another to change it) ----------
create table if not exists review_reactions (
  kind        text not null check (kind in ('film','show','book')),
  item_id     text not null,
  review_user uuid not null,
  user_id     uuid not null default auth.uid(),
  emoji       text not null check (char_length(emoji) between 1 and 16),
  created_at  timestamptz not null default now(),
  primary key (kind, item_id, review_user, user_id)
);

-- ---------- replies under a review ----------
create table if not exists review_replies (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('film','show','book')),
  item_id     text not null,
  review_user uuid not null,
  user_id     uuid not null default auth.uid(),
  user_name   text,
  body        text not null check (char_length(body) between 1 and 2000),
  created_at  timestamptz not null default now()
);

-- ---------- notes for each other: one greets the other each time they open the app ----------
-- Only the one who wrote them can see the list. The other gets one at a time, through pick_greeting().
create table if not exists greetings (
  id         uuid primary key default gen_random_uuid(),
  author     uuid not null default auth.uid(),
  body       text not null check (char_length(body) between 1 and 500),
  shown_at   timestamptz,
  created_at timestamptz not null default now()
);

-- ---------- ticket stubs: where and how you watched it, a line, a photo ----------
create table if not exists memories (
  kind       text not null check (kind in ('film','show','book')),
  item_id    text not null,
  place      text check (char_length(place) <= 120),
  how        text check (char_length(how) <= 40),
  note       text check (char_length(note) <= 1000),
  photo      text,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (kind, item_id)
);

-- ---------- shows: each of you keeps your own place, so neither watches ahead ----------
create table if not exists show_progress (
  user_id    uuid not null default auth.uid(),
  tmdb_id    bigint not null references shows(tmdb_id) on delete cascade,
  season     int check (season >= 0),
  episode    int check (episode >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, tmdb_id)
);
-- where the writer was when they wrote a show review, so it can wait until the other catches up
alter table show_reviews add column if not exists season int;
alter table show_reviews add column if not exists episode int;

alter table review_reactions enable row level security;
alter table review_replies   enable row level security;
alter table greetings        enable row level security;
alter table memories         enable row level security;
alter table show_progress    enable row level security;

-- Personal things: everyone logged in can read them, but you only change your own.
do $$
declare t text;
begin
  foreach t in array array['review_reactions','review_replies','show_progress'] loop
    execute format('drop policy if exists "%s: members read" on %I', t, t);
    execute format('drop policy if exists "%s: own insert" on %I', t, t);
    execute format('drop policy if exists "%s: own update" on %I', t, t);
    execute format('drop policy if exists "%s: own delete" on %I', t, t);
    execute format('create policy "%s: members read" on %I for select to authenticated using (true)', t, t);
    execute format('create policy "%s: own insert" on %I for insert to authenticated with check (user_id = auth.uid())', t, t);
    execute format('create policy "%s: own update" on %I for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t, t);
    execute format('create policy "%s: own delete" on %I for delete to authenticated using (user_id = auth.uid())', t, t);
  end loop;
end $$;

-- Ticket stubs are shared: either of you can write or change them.
drop policy if exists "memories: members all" on memories;
create policy "memories: members all" on memories for all to authenticated using (true) with check (true);

-- Notes for each other: only the writer sees and changes their own list.
drop policy if exists "greetings: own all" on greetings;
create policy "greetings: own all" on greetings for all to authenticated using (author = auth.uid()) with check (author = auth.uid());

-- The other one's next note: the one shown longest ago (or never), and it is marked as shown now.
create or replace function pick_greeting() returns table (body text, author uuid)
language plpgsql security definer set search_path = public as $$
declare g greetings;
begin
  if auth.uid() is null then return; end if;
  select * into g from greetings where greetings.author <> auth.uid() order by shown_at nulls first, random() limit 1;
  if not found then return; end if;
  update greetings set shown_at = now() where id = g.id;
  return query select g.body, g.author;
end $$;
revoke all on function pick_greeting() from public, anon;
grant execute on function pick_greeting() to authenticated;

-- ---------- tidying up: when a review goes, its reactions and replies go with it; when a film goes, its stub too ----------
create or replace function forget_review_extras() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_item text := to_jsonb(old) ->> tg_argv[1];
begin
  delete from review_reactions r where r.kind = tg_argv[0] and r.item_id = v_item and r.review_user = old.user_id;
  delete from review_replies   r where r.kind = tg_argv[0] and r.item_id = v_item and r.review_user = old.user_id;
  return old;
end $$;
create or replace function forget_item_extras() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_item text := to_jsonb(old) ->> tg_argv[1];
begin
  delete from memories         m where m.kind = tg_argv[0] and m.item_id = v_item;
  delete from review_reactions r where r.kind = tg_argv[0] and r.item_id = v_item;
  delete from review_replies   r where r.kind = tg_argv[0] and r.item_id = v_item;
  return old;
end $$;
drop trigger if exists reviews_forget on reviews;
drop trigger if exists show_reviews_forget on show_reviews;
drop trigger if exists book_reviews_forget on book_reviews;
create trigger reviews_forget      after delete on reviews      for each row execute function forget_review_extras('film', 'tmdb_id');
create trigger show_reviews_forget after delete on show_reviews for each row execute function forget_review_extras('show', 'tmdb_id');
create trigger book_reviews_forget after delete on book_reviews for each row execute function forget_review_extras('book', 'book_id');
drop trigger if exists movies_forget on movies;
drop trigger if exists shows_forget on shows;
drop trigger if exists books_forget on books;
create trigger movies_forget after delete on movies for each row execute function forget_item_extras('film', 'tmdb_id');
create trigger shows_forget  after delete on shows  for each row execute function forget_item_extras('show', 'tmdb_id');
create trigger books_forget  after delete on books  for each row execute function forget_item_extras('book', 'book_id');

-- ---------- photos for the ticket stubs: a private folder only the two of you can open ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('stubs', 'stubs', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
drop policy if exists "stubs: members read"   on storage.objects;
drop policy if exists "stubs: members add"    on storage.objects;
drop policy if exists "stubs: members change" on storage.objects;
drop policy if exists "stubs: members remove" on storage.objects;
create policy "stubs: members read"   on storage.objects for select to authenticated using (bucket_id = 'stubs');
create policy "stubs: members add"    on storage.objects for insert to authenticated with check (bucket_id = 'stubs');
create policy "stubs: members change" on storage.objects for update to authenticated using (bucket_id = 'stubs') with check (bucket_id = 'stubs');
create policy "stubs: members remove" on storage.objects for delete to authenticated using (bucket_id = 'stubs');

-- ---------- live sync for the new tables (as the live sync migration does for the others) ----------
do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach t in array array['review_reactions','review_replies','memories','show_progress'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
