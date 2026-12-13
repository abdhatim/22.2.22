-- Notifications: when one of you replies, reacts, reviews, adds something or keeps a memory,
-- the database calls the "notify" edge function, which sends a push to the other one's phone.
-- The function's address and secret live in push_config, set once outside migrations (README.md, "Notifications").

create extension if not exists pg_net with schema extensions;

-- ---------- each phone that turned notifications on ----------
create table if not exists push_subscriptions (
  endpoint   text primary key,
  user_id    uuid not null default auth.uid(),
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);
alter table push_subscriptions enable row level security;
drop policy if exists "push: own read" on push_subscriptions;
drop policy if exists "push: own insert" on push_subscriptions;
drop policy if exists "push: own update" on push_subscriptions;
drop policy if exists "push: own delete" on push_subscriptions;
create policy "push: own read"   on push_subscriptions for select to authenticated using (user_id = auth.uid());
create policy "push: own insert" on push_subscriptions for insert to authenticated with check (user_id = auth.uid());
create policy "push: own update" on push_subscriptions for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "push: own delete" on push_subscriptions for delete to authenticated using (user_id = auth.uid());

-- ---------- where the function lives, and the secret it checks. Nobody can read this from the app ----------
create table if not exists push_config (
  id     int primary key default 1 check (id = 1),
  url    text not null,
  secret text not null
);
alter table push_config enable row level security;   -- no policies: only the database itself reads it

-- ---------- the database tells the function what happened ----------
create or replace function push_notify() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare cfg push_config;
begin
  select * into cfg from push_config where id = 1;
  if cfg.url is null or cfg.url like '%YOUR-PROJECT%' then return null; end if;
  perform net.http_post(
    url := cfg.url,
    body := jsonb_build_object('table', tg_table_name, 'op', tg_op, 'record', to_jsonb(new),
                               'old', case when tg_op = 'UPDATE' then to_jsonb(old) end),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', cfg.secret)
  );
  return null;
exception when others then
  return null;   -- a notification is never worth losing a save over
end $$;
revoke all on function push_notify() from public, anon, authenticated;

-- replies and reactions
drop trigger if exists push_replies on review_replies;
create trigger push_replies after insert on review_replies for each row execute function push_notify();
drop trigger if exists push_reacts on review_reactions;
drop trigger if exists push_reacts_change on review_reactions;
create trigger push_reacts after insert on review_reactions for each row execute function push_notify();
create trigger push_reacts_change after update of emoji on review_reactions for each row when (old.emoji is distinct from new.emoji) execute function push_notify();

-- reviews: new words or new stars, not bookmark moves
drop trigger if exists push_reviews on reviews;
drop trigger if exists push_show_reviews on show_reviews;
drop trigger if exists push_book_reviews on book_reviews;
drop trigger if exists push_reviews_change on reviews;
drop trigger if exists push_show_reviews_change on show_reviews;
drop trigger if exists push_book_reviews_change on book_reviews;
create trigger push_reviews      after insert on reviews      for each row when (new.review is not null or new.stars is not null) execute function push_notify();
create trigger push_show_reviews after insert on show_reviews for each row when (new.review is not null or new.stars is not null) execute function push_notify();
create trigger push_book_reviews after insert on book_reviews for each row when (new.review is not null or new.stars is not null) execute function push_notify();
create trigger push_reviews_change      after update on reviews      for each row
  when ((new.review is not null and new.review is distinct from old.review) or (new.stars is not null and new.stars is distinct from old.stars)) execute function push_notify();
create trigger push_show_reviews_change after update on show_reviews for each row
  when ((new.review is not null and new.review is distinct from old.review) or (new.stars is not null and new.stars is distinct from old.stars)) execute function push_notify();
create trigger push_book_reviews_change after update on book_reviews for each row
  when ((new.review is not null and new.review is distinct from old.review) or (new.stars is not null and new.stars is distinct from old.stars)) execute function push_notify();

-- something new on our list
drop trigger if exists push_movies on movies;
drop trigger if exists push_shows on shows;
drop trigger if exists push_books on books;
create trigger push_movies after insert on movies for each row execute function push_notify();
create trigger push_shows  after insert on shows  for each row execute function push_notify();
create trigger push_books  after insert on books  for each row execute function push_notify();

-- memories
drop trigger if exists push_memories on memories;
drop trigger if exists push_memories_change on memories;
create trigger push_memories after insert on memories for each row execute function push_notify();
create trigger push_memories_change after update on memories for each row
  when (row(new.how, new.note, new.photo) is distinct from row(old.how, old.note, old.photo)) execute function push_notify();
