-- Index matching the app's main query (WHERE user_id = ? ORDER BY is_pinned DESC, created_at DESC).
create index if not exists notes_user_sort_idx
    on public.notes (user_id, is_pinned desc, created_at desc);

-- Atomic usage counter. SECURITY INVOKER (default) so RLS still applies:
-- a user can only increment their own notes. notes.id is a uuid.
drop function if exists public.increment_note_usage(bigint);

create or replace function public.increment_note_usage(note_id uuid)
returns integer
language sql
security invoker
as $$
    update public.notes
       set usage_count = coalesce(usage_count, 0) + 1
     where id = note_id
       and user_id = auth.uid()
    returning usage_count;
$$;

revoke all on function public.increment_note_usage(uuid) from public, anon;
grant execute on function public.increment_note_usage(uuid) to authenticated;
