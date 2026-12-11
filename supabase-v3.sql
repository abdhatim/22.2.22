-- 22.2.22 · live sync
-- Lets each phone hear about the other's changes the moment they happen,
-- instead of on the next minute-by-minute check.
-- Safe to run more than once. It only switches on change notifications:
-- no tables, rows or permissions are touched, and row level security still decides who sees what.

do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach t in array array['movies','reviews','shows','show_reviews','books','book_reviews','notes','profiles'] loop
    if exists (select 1 from pg_tables where schemaname = 'public' and tablename = t)
       and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
