-- Only the two of us: no new accounts, and the trigger-only functions can't be called through the API.

-- Supabase Auth adds a row to auth.users for every new account (sign-up, magic link, invite); refuse them all.
-- To let someone in later: drop trigger no_new_accounts on auth.users;
create or replace function public.no_new_accounts() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'New accounts are closed' using errcode = 'P0001';
end $$;
revoke execute on function public.no_new_accounts() from public, anon, authenticated;
create or replace trigger no_new_accounts before insert on auth.users
  for each row execute function public.no_new_accounts();

-- these run only as triggers (EXECUTE is checked when a trigger is made, not when it fires)
revoke execute on function public.forget_item_extras() from public, anon, authenticated;
revoke execute on function public.forget_review_extras() from public, anon, authenticated;
do $$ begin
  -- made by Supabase's "enable RLS on new tables" option, so it may not exist everywhere
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;
