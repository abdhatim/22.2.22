-- Fix: deleting a review, or removing a film, show or book, failed with
-- "column reference id is ambiguous". Replaces the two tidy-up functions.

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
