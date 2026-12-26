-- (keep) Portal 104 – CARE Binder checklist: new items
--
-- Run AFTER 103, and BEFORE publishing the app (Q99). Songg's choice (2026-12-26):
--
--   * Therapist: + read a graph, record the focus step, NET numbers from a raw data sheet.
--   * Supervisor: + choose the focus step, phase line, Progress Report, implement a plan.
--   * Admin: no change.
--
-- Old items stay, so nobody loses a tick. Anyone who had finished shows as not finished
-- until they tick the new ones. Changes no saved data. Safe to run again.
-- Don't run 099 again afterwards (it would put the shorter list back).

begin;

-- The same keys are in web/js/binder-lessons.js (with their words).
create or replace function private.binder_items(p_track text)
returns text[]
language sql immutable
set search_path = ''
as $$
  select case p_track
    when 'therapist'  then array['session','data_ways','shadow','bip','toilet','comm_board',
                                 'graph','focus_step','net_data']
    when 'supervisor' then array['visit','edit_target','toilet_on','day_report',
                                 'focus_choose','phase_line','progress_report','implement']
    when 'admin'      then array['staff_access','cover','full_export']
    else array[]::text[] end
$$;
revoke execute on function private.binder_items(text) from public, anon;
grant  execute on function private.binder_items(text) to authenticated;

commit;

-- Check: must say 9, 8 and 3
select 'Portal 104 ready: CARE Binder checklist' as result,
       cardinality(private.binder_items('therapist'))  as therapist_items,
       cardinality(private.binder_items('supervisor')) as supervisor_items,
       cardinality(private.binder_items('admin'))      as admin_items,
       (select count(*) from public.binder_practice_ticks) as ticks_kept;
