-- Each note is shown once: the other one gets the oldest note they have not seen yet, and nothing once they have seen them all.
create or replace function pick_greeting() returns table (body text, author uuid)
language plpgsql security definer set search_path = public as $$
declare g greetings;
begin
  if auth.uid() is null then return; end if;
  select * into g from greetings where greetings.author <> auth.uid() and greetings.shown_at is null
    order by greetings.created_at, greetings.id limit 1 for update skip locked;
  if not found then return; end if;
  update greetings set shown_at = now() where id = g.id;
  return query select g.body, g.author;
end $$;
revoke all on function pick_greeting() from public, anon;
grant execute on function pick_greeting() to authenticated;
