-- Run ONLY after confirming no rows have a NULL user_id.
alter table public.notes      alter column user_id set default auth.uid();
alter table public.signatures alter column user_id set default auth.uid();
alter table public.notes      alter column user_id set not null;
alter table public.signatures alter column user_id set not null;
