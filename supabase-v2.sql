-- 22.2.22 v2: TV shows, books, the shared notebook and names for each other.
-- Run once in Supabase: SQL Editor -> New query -> paste all of this -> Run.
-- It only adds new tables. Your films and their reviews are not touched.

-- ---------- TV shows (where you stopped is shared, you watch together) ----------
create table if not exists shows (
  tmdb_id     bigint primary key,
  status      text not null check (status in ('watching','watched','watchlist')),
  details     jsonb not null,
  season      int check (season >= 0),
  episode     int check (episode >= 0),
  finished_on date,
  added_by    uuid default auth.uid(),
  created_at  timestamptz not null default now()
);

create table if not exists show_reviews (
  tmdb_id    bigint not null references shows(tmdb_id) on delete cascade,
  user_id    uuid   not null default auth.uid(),
  user_name  text,
  stars      numeric(2,1) check (stars >= 0.5 and stars <= 5),
  review     text,
  updated_at timestamptz not null default now(),
  primary key (tmdb_id, user_id)
);

-- ---------- books (each of you keeps your own bookmark) ----------
create table if not exists books (
  book_id     text primary key,
  status      text not null check (status in ('reading','read','toread')),
  details     jsonb not null,
  finished_on date,
  added_by    uuid default auth.uid(),
  created_at  timestamptz not null default now()
);

create table if not exists book_reviews (
  book_id    text not null references books(book_id) on delete cascade,
  user_id    uuid not null default auth.uid(),
  user_name  text,
  stars      numeric(2,1) check (stars >= 0.5 and stars <= 5),
  review     text,
  page       int check (page >= 0),
  finished   boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (book_id, user_id)
);

-- ---------- the notebook: shared notes ----------
create table if not exists notes (
  id              uuid primary key default gen_random_uuid(),
  title           text not null default '',
  body            text not null default '',
  updated_by      uuid default auth.uid(),
  updated_by_name text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- ---------- profiles: your name, so the other phone can show it (pronoun is unused) ----------
create table if not exists profiles (
  user_id    uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  name       text,
  pronoun    text check (pronoun in ('he','she')),
  updated_at timestamptz not null default now()
);

alter table shows        enable row level security;
alter table show_reviews enable row level security;
alter table books        enable row level security;
alter table book_reviews enable row level security;
alter table notes        enable row level security;
alter table profiles     enable row level security;

-- Shared things: any logged-in member (you two) can read and change them.
drop policy if exists "shows: members all" on shows;
create policy "shows: members all" on shows for all to authenticated using (true) with check (true);
drop policy if exists "books: members all" on books;
create policy "books: members all" on books for all to authenticated using (true) with check (true);
drop policy if exists "notes: members all" on notes;
create policy "notes: members all" on notes for all to authenticated using (true) with check (true);

-- Personal things: everyone logged in can read them, but you only change your own.
drop policy if exists "show_reviews: members read" on show_reviews;
drop policy if exists "show_reviews: own insert"   on show_reviews;
drop policy if exists "show_reviews: own update"   on show_reviews;
drop policy if exists "show_reviews: own delete"   on show_reviews;
create policy "show_reviews: members read" on show_reviews for select to authenticated using (true);
create policy "show_reviews: own insert"   on show_reviews for insert to authenticated with check (user_id = auth.uid());
create policy "show_reviews: own update"   on show_reviews for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "show_reviews: own delete"   on show_reviews for delete to authenticated using (user_id = auth.uid());

drop policy if exists "book_reviews: members read" on book_reviews;
drop policy if exists "book_reviews: own insert"   on book_reviews;
drop policy if exists "book_reviews: own update"   on book_reviews;
drop policy if exists "book_reviews: own delete"   on book_reviews;
create policy "book_reviews: members read" on book_reviews for select to authenticated using (true);
create policy "book_reviews: own insert"   on book_reviews for insert to authenticated with check (user_id = auth.uid());
create policy "book_reviews: own update"   on book_reviews for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "book_reviews: own delete"   on book_reviews for delete to authenticated using (user_id = auth.uid());

drop policy if exists "profiles: members read" on profiles;
drop policy if exists "profiles: own insert"   on profiles;
drop policy if exists "profiles: own update"   on profiles;
create policy "profiles: members read" on profiles for select to authenticated using (true);
create policy "profiles: own insert"   on profiles for insert to authenticated with check (user_id = auth.uid());
create policy "profiles: own update"   on profiles for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
