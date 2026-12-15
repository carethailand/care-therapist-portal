-- (keep) Portal 092 – Hours dashboard (company totals)
--
-- Run AFTER 091. Adds ONE function, hours_dashboard(), that gives company-level
-- totals only (no names, no one's own hours):
--   * hours per year (2017 onward: monthly uploads + past-year totals added together),
--   * people with hours per year, split into "still at CARE" and "have since left"
--     (Songg's rule: someone with hours in earlier years but none in the latest year has left;
--      anyone marked "exited" in the Portal has left too),
--   * month-by-month hours (Therapy / Shadow / Clinic) from the monthly uploads,
--   * a few headline counts.
-- Only Admin and the Portal manager can call it (checked here in the database).
-- No new table, nothing is changed or deleted. Safe to run again.

begin;

-- Helper (not callable from the app): one row per person per year =
-- monthly uploads + the past-year total (if any).
create or replace function private.hours_person_years()
returns table (therapist_id uuid, yr integer, d numeric, s numeric)
language sql stable security definer
set search_path = ''
as $$
  select x.therapist_id, x.yr, sum(x.d), sum(x.s)
  from (
    select h.therapist_id, extract(year from h.month)::integer yr, h.direct d, h.supervision s from public.hours_months h
    union all
    select y.therapist_id, y.year, y.direct, y.supervision from public.hours_year_summaries y
  ) x
  group by x.therapist_id, x.yr
$$;
revoke execute on function private.hours_person_years() from public, anon, authenticated;

create or replace function public.hours_dashboard()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_years  jsonb;
  v_months jsonb;
  v_people jsonb;
  v_last   integer;
  v_cur    uuid[];
begin
  if not private.has_any_role(array['admin']::public.app_role[]) then
    raise exception 'Only Admin and the Portal manager can open the hours dashboard.';
  end if;

  -- Who is "still here": has hours in the latest year (this year) and is not marked exited.
  select max(p.yr) into v_last from private.hours_person_years() p where p.d + p.s > 0;
  select coalesce(array_agg(p.therapist_id), '{}'::uuid[]) into v_cur
  from private.hours_person_years() p
  join public.therapists t on t.id = p.therapist_id
  where p.yr = v_last and p.d + p.s > 0 and t.status <> 'exited';

  select coalesce(jsonb_agg(r order by (r->>'year')::integer), '[]'::jsonb) into v_years
  from (
    select jsonb_build_object(
      'year', p.yr,
      'direct', round(sum(p.d), 1),
      'supervision', round(sum(p.s), 1),
      'people', count(*) filter (where p.d + p.s > 0),
      'people_now', count(*) filter (where p.d + p.s > 0 and p.therapist_id = any (v_cur)),
      'people_left', count(*) filter (where p.d + p.s > 0 and p.therapist_id <> all (v_cur)),
      'direct_left', round(coalesce(sum(p.d) filter (where p.therapist_id <> all (v_cur)), 0), 1),
      'months_saved', (select count(*) from public.hours_uploads u where extract(year from u.month) = p.yr)
    ) r
    from private.hours_person_years() p
    join public.therapists t on t.id = p.therapist_id
    group by p.yr
  ) q;

  select coalesce(jsonb_agg(jsonb_build_object(
           'month', m.month,
           'therapy', round(m.therapy, 1), 'shadow', round(m.shadow, 1), 'clinic', round(m.clinic, 1),
           'direct', round(m.direct, 1), 'supervision', round(m.supervision, 1), 'people', m.people)
         order by m.month), '[]'::jsonb) into v_months
  from (
    select h.month, sum(h.therapy) therapy, sum(h.shadow) shadow, sum(h.clinic) clinic,
           sum(h.direct) direct, sum(h.supervision) supervision,
           count(*) filter (where h.direct + h.supervision > 0) people
    from public.hours_months h
    group by h.month
  ) m;

  select jsonb_build_object(
    'ever', (select count(distinct p.therapist_id) from private.hours_person_years() p where p.d + p.s > 0),
    'left', (select count(distinct p.therapist_id) from private.hours_person_years() p
              where p.d + p.s > 0 and p.therapist_id <> all (v_cur)),
    'now',  (select count(distinct h.therapist_id) from public.hours_months h
              join public.therapists t on t.id = h.therapist_id
              where h.month = (select max(month) from public.hours_months)
                and h.direct + h.supervision > 0 and h.therapist_id = any (v_cur)),
    'latest_month', (select max(month) from public.hours_months)
  ) into v_people;

  return jsonb_build_object('years', v_years, 'months', v_months, 'people', v_people);
end $$;

revoke execute on function public.hours_dashboard() from public, anon;
grant  execute on function public.hours_dashboard() to authenticated;

commit;

-- Check: expect 1 row, "anon can run it" = false.
select 'hours_dashboard' as "function",
       has_function_privilege('anon', 'public.hours_dashboard()', 'execute') as "anon can run it";
