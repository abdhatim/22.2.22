-- Films and their reviews: the shared list, one review per person per film.

create table if not exists movies (
  tmdb_id    bigint primary key,
  status     text not null check (status in ('watched','watchlist')),
  details    jsonb not null,
  watched_on date,
  added_by   uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create table if not exists reviews (
  tmdb_id    bigint not null references movies(tmdb_id) on delete cascade,
  user_id    uuid   not null default auth.uid(),
  user_name  text,
  stars      numeric(2,1) check (stars >= 0.5 and stars <= 5),
  review     text,
  updated_at timestamptz not null default now(),
  primary key (tmdb_id, user_id)
);

alter table movies  enable row level security;
alter table reviews enable row level security;

-- Any logged-in user (you two) can see and edit the shared movie list.
create policy "movies: members read"   on movies for select to authenticated using (true);
create policy "movies: members insert" on movies for insert to authenticated with check (true);
create policy "movies: members update" on movies for update to authenticated using (true) with check (true);
create policy "movies: members delete" on movies for delete to authenticated using (true);

-- Everyone logged in can read reviews, but you only change your own.
create policy "reviews: members read" on reviews for select to authenticated using (true);
create policy "reviews: own insert"   on reviews for insert to authenticated with check (user_id = auth.uid());
create policy "reviews: own update"   on reviews for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "reviews: own delete"   on reviews for delete to authenticated using (user_id = auth.uid());
