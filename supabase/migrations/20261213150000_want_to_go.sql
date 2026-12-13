-- Places we want to go, beside the ones we've been: want = true has no date until we go.
alter table places add column if not exists want boolean not null default false;
alter table places alter column visited_on drop not null;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'places_been_has_date') then
    alter table places add constraint places_been_has_date check (want or visited_on is not null);
  end if;
end $$;
