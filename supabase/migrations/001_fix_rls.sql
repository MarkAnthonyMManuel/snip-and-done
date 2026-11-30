-- Fixes open-access policies found in the audit.
-- "Public Access" / "Public Access Sig" (USING true, role public) let ANYONE with the
-- anon key read, modify and delete every row. Permissive policies are OR'd, so the
-- owner-only policies next to them had no effect.
--
-- Before running: back up your data, and check for rows with no owner:
--   select count(*) from public.notes where user_id is null;
--   select count(*) from public.signatures where user_id is null;
-- Orphaned rows become invisible after this migration.

begin;

alter table public.notes       enable row level security;
alter table public.signatures  enable row level security;

drop policy if exists "Public Access"      on public.notes;
drop policy if exists "Public Access Sig"  on public.signatures;
drop policy if exists "Owner Access"       on public.notes;  -- duplicate of "Owner Only Access"

alter policy "Owner Only Access"      on public.notes      to authenticated;
alter policy "Owner Only Signatures"  on public.signatures to authenticated;

-- Defense in depth: the anonymous role gets no table privileges.
revoke all on public.notes, public.signatures from anon;

commit;
