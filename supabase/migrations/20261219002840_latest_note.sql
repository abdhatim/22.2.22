-- The newest note the other one wrote for you, for the Home Screen widget: it only reads, so the app still shows each note once.
create or replace function latest_note() returns table (body text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select g.body, g.created_at from greetings g
  where (select auth.uid()) is not null and g.author <> (select auth.uid())
  order by g.created_at desc, g.id desc limit 1
$$;
revoke all on function latest_note() from public, anon;
grant execute on function latest_note() to authenticated;
