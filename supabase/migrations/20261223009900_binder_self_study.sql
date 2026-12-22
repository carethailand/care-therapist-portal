-- (keep) Portal 099 – CARE Binder self-study (Learning tab)
--
-- Run AFTER 098. Songg's plan (2026-12-23):
--
--   * Learning tab: a "CARE Binder" card with the lessons for the person's level, a button
--     that opens the practice binder, and a short practice checklist.
--   * Who gets which level: Junior / Senior / QCD = therapist; Supervisor = supervisor;
--     Admin / Portal manager = admin. Someone with two (e.g. Admin + Supervisor) gets both.
--     Applicants, and HR with no other role, don't see the card.
--   * Each person ticks their own items. Supervisors, QCD, Admin and the Portal manager see
--     how many each person has ticked. Office-only people show to Admin / Portal manager only.
--   * The practice binder (one HTML file, invented children and staff only) lives in the
--     private store "binder-practice", never in GitHub. Only the people above can open it;
--     only Admin / Portal manager can upload a new copy.
--
-- No child data, no scores. Safe to run again.

begin;

-- 1. Levels and checklist items ---------------------------------------------------------------
create or replace function private.binder_tracks(p_who uuid)
returns text[]
language sql stable security definer
set search_path = ''
as $$
  select array_remove(array[
    case when bool_or(r.role in ('therapist','senior','qcd')) and not bool_or(r.role = 'supervisor') then 'therapist' end,
    case when bool_or(r.role = 'supervisor') then 'supervisor' end,
    case when bool_or(r.role in ('admin','manager')) then 'admin' end
  ], null)
  from public.staff_roles r
  join public.therapists t on t.id = r.therapist_id and t.status <> 'exited'
  where r.therapist_id = p_who
$$;
revoke execute on function private.binder_tracks(uuid) from public, anon;
grant  execute on function private.binder_tracks(uuid) to authenticated;

-- The same keys are in web/js/binder-lessons.js (with their words).
create or replace function private.binder_items(p_track text)
returns text[]
language sql immutable
set search_path = ''
as $$
  select case p_track
    when 'therapist'  then array['session','data_ways','shadow','bip','toilet','comm_board']
    when 'supervisor' then array['visit','edit_target','toilet_on','day_report']
    when 'admin'      then array['staff_access','cover','full_export']
    else array[]::text[] end
$$;
revoke execute on function private.binder_items(text) from public, anon;
grant  execute on function private.binder_items(text) to authenticated;

create or replace function private.binder_can_use()
returns boolean
language sql stable security definer
set search_path = ''
as $$ select coalesce(cardinality(private.binder_tracks(private.current_therapist_id())), 0) > 0 $$;
revoke execute on function private.binder_can_use() from public, anon;
grant  execute on function private.binder_can_use() to authenticated;

-- 2. Ticks --------------------------------------------------------------------------------------
create table if not exists public.binder_practice_ticks (
  therapist_id uuid not null references public.therapists (id) on delete restrict,
  track        text not null check (track in ('therapist','supervisor','admin')),
  item         text not null check (char_length(item) between 1 and 40),
  done_at      timestamptz not null default now(),
  primary key (therapist_id, track, item)
);
alter table public.binder_practice_ticks enable row level security;

-- Each person reads their own; every change goes through binder_tick().
drop policy if exists "binder ticks: own read" on public.binder_practice_ticks;
create policy "binder ticks: own read" on public.binder_practice_ticks for select to authenticated
  using (therapist_id = (select private.current_therapist_id()));
revoke all on public.binder_practice_ticks from anon, authenticated;
grant select on public.binder_practice_ticks to authenticated;

create or replace function public.binder_mine()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'tracks', to_jsonb(coalesce(private.binder_tracks(private.current_therapist_id()), array[]::text[])),
    'ticks',  coalesce((select jsonb_agg(jsonb_build_object('track', k.track, 'item', k.item, 'done_at', k.done_at))
                          from public.binder_practice_ticks k
                         where k.therapist_id = private.current_therapist_id()), '[]'::jsonb))
$$;

create or replace function public.binder_tick(p_track text, p_item text, p_on boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_me uuid := private.current_therapist_id();
begin
  if v_me is null or not (p_track = any (private.binder_tracks(v_me))) then
    raise exception 'This checklist is not for your role.';
  end if;
  if not (p_item = any (private.binder_items(p_track))) then
    raise exception 'That item is not on the checklist. Reload the page.';
  end if;
  if p_on then
    insert into public.binder_practice_ticks (therapist_id, track, item)
    values (v_me, p_track, p_item) on conflict do nothing;
  else
    delete from public.binder_practice_ticks
     where therapist_id = v_me and track = p_track and item = p_item;
  end if;
end $$;

-- Who has finished: one row per person per level.
create or replace function public.binder_team()
returns table (id uuid, full_name text, nickname text, track text, done integer, total integer, last_done date)
language sql stable security definer
set search_path = ''
as $$
  select t.id, t.full_name, t.nickname, k.track,
         (select count(*)::integer from public.binder_practice_ticks b
           where b.therapist_id = t.id and b.track = k.track and b.item = any (private.binder_items(k.track))),
         cardinality(private.binder_items(k.track)),
         (select (max(b.done_at) at time zone 'Asia/Bangkok')::date from public.binder_practice_ticks b
           where b.therapist_id = t.id and b.track = k.track)
  from public.therapists t
  cross join lateral unnest(private.binder_tracks(t.id)) as k(track)
  where private.has_any_role(array['admin','supervisor','qcd']::public.app_role[])
    and t.status <> 'exited' and t.track = 'care_hire'
    and (not private.is_office_only(t.id) or private.has_any_role(array['admin']::public.app_role[]))
  order by lower(coalesce(t.nickname, t.full_name)), k.track
$$;

revoke execute on function public.binder_mine(), public.binder_tick(text, text, boolean), public.binder_team() from public, anon;
grant  execute on function public.binder_mine(), public.binder_tick(text, text, boolean), public.binder_team() to authenticated;

-- 3. Private store for the practice binder ---------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('binder-practice', 'binder-practice', false, 10485760, array['text/html'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "binder-practice: read" on storage.objects;
create policy "binder-practice: read" on storage.objects for select to authenticated
  using (bucket_id = 'binder-practice' and (select private.binder_can_use()));

drop policy if exists "binder-practice: admin add" on storage.objects;
create policy "binder-practice: admin add" on storage.objects for insert to authenticated
  with check (bucket_id = 'binder-practice' and (select private.has_any_role(array['admin']::public.app_role[])));

-- The app removes the older copy after a new one is safely uploaded.
drop policy if exists "binder-practice: admin remove" on storage.objects;
create policy "binder-practice: admin remove" on storage.objects for delete to authenticated
  using (bucket_id = 'binder-practice' and (select private.has_any_role(array['admin']::public.app_role[])));

commit;

-- Check: must say "private"
select 'Portal 099 ready: CARE Binder self-study' as done,
       case when public then 'PUBLIC (wrong!)' else 'private' end as practice_file_store
  from storage.buckets where id = 'binder-practice';
