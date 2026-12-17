-- (keep) Portal 097 – Red dots for things waiting for you
-- One small check the Portal runs when you move between tabs. It only COUNTS your own
-- waiting items (no names, no scores, nothing about anyone else):
--   qcd ........ QCD sessions you still need to Accept (same as sv_accept_count, Portal 088)
--   review ..... your yearly review is shown to you but not signed yet
--   reflection . December only: this year's year-end reflection is not submitted yet
--   sup_eval ... supervisors: your supervisor evaluation is shared but not signed yet
--   office ..... office staff: your office evaluation is shared but not signed yet
--   incidents .. supervisors: incident reports sent to you that you haven't reviewed yet
-- Red dots: Supervision tab (first five), Reports & Forms tab (incidents).
-- Safe to run again. Changes no data.

create or replace function public.my_todo()
returns jsonb language sql stable security definer set search_path = ''
as $$
  with me as (
    select t.id, t.status, t.track, t.no_yearly,
           extract(year  from (now() at time zone 'Asia/Bangkok'))::integer as yr,
           extract(month from (now() at time zone 'Asia/Bangkok'))::integer as mo
    from public.therapists t where t.id = private.current_therapist_id()
  )
  select case when not exists (select 1 from me) then '{}'::jsonb else jsonb_build_object(
    'qcd', (select count(*) from public.sv_records r, me
             where r.therapist_id = me.id and r.form_key = 'qcd' and r.accepted_at is null),
    'review', (select count(*) from public.sv_yearly y, me
             where y.therapist_id = me.id and y.release_end_at is not null and y.signed_at is null),
    'reflection', (select case when me.mo = 12 and me.status <> 'exited' and me.track = 'care_hire' and not me.no_yearly
                      and not exists (select 1 from public.sv_reflections x where x.therapist_id = me.id and x.year = me.yr and x.status = 'submitted')
                      and not exists (select 1 from public.sv_year_summaries s where s.therapist_id = me.id and s.year = me.yr)
                    then 1 else 0 end from me),
    'sup_eval', (select count(*) from public.sv_sup_evals e, me
             where e.therapist_id = me.id and e.released_at is not null and e.signed_at is null),
    'office', (select count(*) from public.office_evals e, me
             where e.therapist_id = me.id and e.shared_at is not null and e.signed_at is null),
    'incidents', (select count(*) from public.incident_reports i, me
             where i.supervisor_id = me.id and i.status = 'submitted')
  ) end
$$;

revoke execute on function public.my_todo() from public, anon;
grant execute on function public.my_todo() to authenticated;

select 'Portal 097 ready: red dots' as done;
