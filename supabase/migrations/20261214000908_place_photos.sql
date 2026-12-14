-- A photo for each visit to a place, kept in the same private folder as the old ticket-stub photos. Only adds.
alter table places add column if not exists photo text check (photo is null or length(photo) <= 300);
