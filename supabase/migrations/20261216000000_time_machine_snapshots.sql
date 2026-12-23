-- Time Machine snapshots (Dec 2026). NO SCHEMA CHANGE IS REQUIRED.
-- Snapshots are rows in the existing mother_display table, named
--   snap:<theme>:<YYYYMMDDHHMM in minutes, 12 digits>:<w|m|c>
-- plus one marker row snapmeta:<theme>. The same lock-down applies to them.
-- This file only re-asserts that lock-down (safe to run again).
alter table public.canvas_states enable row level security;
alter table public.mother_display enable row level security;
revoke all on table public.canvas_states, public.mother_display from anon, authenticated;
