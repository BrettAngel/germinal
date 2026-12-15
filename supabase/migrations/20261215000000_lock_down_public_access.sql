-- Germinal: lock down public access (applied to production 2026-12-15 as migration
-- "lock_down_public_access", approved by Brett). The site's Cloudflare Pages Functions
-- use the server-only service key, which bypasses RLS; the browser never talks to
-- Supabase. So the anon/authenticated roles need no access at all.
drop policy if exists "Public insert" on public.canvas_states;
drop policy if exists "Public read" on public.canvas_states;
drop policy if exists "Public upsert mother" on public.mother_display;
drop policy if exists "Public read mother" on public.mother_display;
alter table public.canvas_states enable row level security;
alter table public.mother_display enable row level security;
revoke all on table public.canvas_states, public.mother_display from anon, authenticated;
-- Only exists on projects that have Supabase's RLS auto-enable helper.
do $$ begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;
