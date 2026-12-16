-- (keep) Portal 095 – Incident reports: body marks on arms, hands, legs, knees and feet were not saved
--
-- Run AFTER 094. Safe to run again. Nothing is deleted.
-- The problem: when a report was saved, the database only kept body marks written in small letters. The
-- arm, hand, thigh, knee, lower-leg and foot marks have a capital letter (e.g. front:R_thigh), so they were
-- thrown away. Head, neck, chest, belly and face marks were kept. The writer saw their marks while editing,
-- but the supervisor and Admin/HR saw none.
-- The fix: the same function (incident_save), now accepting the capital R_ / L_ in the mark name.
-- Reports already saved: the lost marks cannot be recovered. See the note in docs/SUPABASE_SETUP.md, step 95.
-- Nothing else in the function changes.

begin;

create or replace function public.incident_save(p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := private.current_therapist_id();
  r public.incident_reports;
  v_id uuid;
  v_sup uuid := nullif(p ->> 'supervisor_id', '')::uuid;
  v_case text := nullif(upper(btrim(coalesce(p ->> 'case_code', ''))), '');
begin
  if v_me is null or not private.is_care_staff() then raise exception 'Only CARE staff can write incident reports.'; end if;
  if p_id is not null then
    select * into r from public.incident_reports where id = p_id for update;
    if r.id is null or r.reporter_id <> v_me then raise exception 'This isn''t your report.'; end if;
    if r.status not in ('draft','submitted') then raise exception 'Your supervisor has already reviewed this report.'; end if;
  end if;
  if v_case is not null and v_case !~ '^[A-Z]{3}$' then raise exception 'Use the 3-letter case code (e.g. ABC), never a name.'; end if;
  if v_sup is not null and not exists (select 1 from public.staff_roles where therapist_id = v_sup and role = 'supervisor') then
    raise exception 'Choose a supervisor from the list.';
  end if;
  if v_sup = v_me then raise exception 'Choose the supervisor of that case (not yourself).'; end if;

  if p_id is null then
    insert into public.incident_reports (reporter_id) values (v_me) returning id into v_id;
  else
    v_id := p_id;
  end if;
  update public.incident_reports set
    for_whom       = case when p ->> 'for_whom' = 'client' then 'client' else 'tx' end,
    case_code      = v_case,
    schedule_time  = nullif(btrim(coalesce(p ->> 'schedule_time', '')), ''),
    occurred_on    = nullif(p ->> 'occurred_on', '')::date,
    occurred_time  = nullif(btrim(coalesce(p ->> 'occurred_time', '')), ''),
    location       = nullif(btrim(coalesce(p ->> 'location', '')), ''),
    before_session = coalesce((p ->> 'before_session')::boolean, false),
    body_areas     = coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p -> 'body_areas', '[]')) x where x ~ '^(front|back|face):([a-z_]{2,20}|[RL]_[a-z_]{2,20})$'), '{}'),
    symptoms       = coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p -> 'symptoms', '[]')) x where x ~ '^[a-z_]{2,20}$'), '{}'),
    symptom_other  = nullif(btrim(coalesce(p ->> 'symptom_other', '')), ''),
    description    = nullif(btrim(coalesce(p ->> 'description', '')), ''),
    reported_to    = coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p -> 'reported_to', '[]')) x
                                where x in ('supervisor','parent','om','nanny','other')), '{}'),
    reported_other = nullif(btrim(coalesce(p ->> 'reported_other', '')), ''),
    reported_on    = nullif(p ->> 'reported_on', '')::date,
    reported_time  = nullif(btrim(coalesce(p ->> 'reported_time', '')), ''),
    left_work_time = nullif(btrim(coalesce(p ->> 'left_work_time', '')), ''),
    returned       = (p ->> 'returned')::boolean,
    returned_time  = nullif(btrim(coalesce(p ->> 'returned_time', '')), ''),
    no_medical     = coalesce((p ->> 'no_medical')::boolean, false),
    measures       = nullif(btrim(coalesce(p ->> 'measures', '')), ''),
    prevention     = nullif(btrim(coalesce(p ->> 'prevention', '')), ''),
    comments       = nullif(btrim(coalesce(p ->> 'comments', '')), ''),
    supervisor_id  = v_sup,
    updated_at     = now()
  where id = v_id;
  return v_id;
end $$;

-- Closed to the public as before.
revoke execute on function public.incident_save(uuid, jsonb) from public, anon;
grant execute on function public.incident_save(uuid, jsonb) to authenticated;

commit;

-- Check: the function now accepts a capital-letter mark. Result must say fixed = true.
select position('[RL]_' in pg_get_functiondef('public.incident_save(uuid, jsonb)'::regprocedure)) > 0 as fixed;
