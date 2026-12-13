-- Places we've been: a pin on the map with the date and a note. One row per visit; both of you see and edit all of them.
-- A new place sends the other one a notification, like any other add.

create table if not exists places (
  id         uuid primary key default gen_random_uuid(),
  place_id   text,                      -- Google's id for the place; null for a pin dropped on an unnamed spot
  name       text not null check (length(name) between 1 and 200),
  address    text,
  lat        double precision not null check (lat between -90 and 90),
  lng        double precision not null check (lng between -180 and 180),
  visited_on date not null default current_date,
  note       text check (length(note) <= 4000),
  added_by   uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists places_visited_on on places (visited_on desc);

alter table places enable row level security;
drop policy if exists "places: members read" on places;
drop policy if exists "places: members insert" on places;
drop policy if exists "places: members update" on places;
drop policy if exists "places: members delete" on places;
create policy "places: members read"   on places for select to authenticated using (true);
create policy "places: members insert" on places for insert to authenticated with check (true);
create policy "places: members update" on places for update to authenticated using (true) with check (true);
create policy "places: members delete" on places for delete to authenticated using (true);

-- live sync, as the live sync migration does for the others
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'places') then
    alter publication supabase_realtime add table public.places;
  end if;
end $$;

-- a notification for the other one (push_notify comes from the push_notifications migration)
drop trigger if exists push_places on places;
create trigger push_places after insert on places for each row execute function push_notify();
