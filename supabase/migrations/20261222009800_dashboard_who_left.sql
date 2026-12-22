-- (keep) Portal 098 – Hours dashboard: who has really left
--
-- Run AFTER 094 (do not run 092, 093 or 094 again afterwards: they bring the old rule back).
-- Before: "left" = no hours in the latest year, so people who still work here could be counted as left.
-- Now:
--   * Portal record ........ left only when Admin -> People -> Edit person says "Left CARE".
--   * No Portal record ..... left, unless their one-way code is on the small still-here list below.
--                            (Codes only, never a name. The app cannot read the list.)
--   * Year they left ....... the last year they have hours. New number per year: left_that_year.
-- Totals only, Admin + Portal manager only, as before. No hours are changed. Safe to run again.

begin;

-- 1. People with no Portal record who still work at CARE (one-way codes, no names) -------------
create table if not exists private.hours_others_here (
  person_key text primary key check (char_length(person_key) between 8 and 32)
);
alter table private.hours_others_here enable row level security;   -- no policies: functions only
revoke all on private.hours_others_here from public, anon, authenticated;

-- 2. The dashboard ----------------------------------------------------------------------------
create or replace function public.hours_dashboard()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_years  jsonb;
  v_months jsonb;
  v_people jsonb;
  v_cur    text[];
begin
  if not private.has_any_role(array['admin']::public.app_role[]) then
    raise exception 'Only Admin and the Portal manager can open the hours dashboard.';
  end if;

  -- Still at CARE: a Portal record not marked "Left CARE" (hours or no hours), or a person with
  -- no Portal record who is on the private still-here list. Everyone else has left.
  select coalesce(array_agg(distinct p.who), '{}'::text[]) into v_cur
  from private.hours_person_years() p
  left join public.therapists t on t.id::text = p.who
  where (not p.other and t.status <> 'exited')
     or (p.other and exists (select 1 from private.hours_others_here k where k.person_key = p.who));

  select coalesce(jsonb_agg(r order by (r->>'year')::integer), '[]'::jsonb) into v_years
  from (
    select jsonb_build_object(
      'year', p.yr,
      'direct', round(sum(p.d) + coalesce((select sum(x.direct) from public.hours_months_parttime x
                                           where extract(year from x.month) = p.yr), 0), 1),
      'supervision', round(sum(p.s) + coalesce((select sum(x.supervision) from public.hours_months_parttime x
                                                where extract(year from x.month) = p.yr), 0), 1),
      'parttime_direct', round(coalesce((select sum(x.direct) from public.hours_months_parttime x
                                         where extract(year from x.month) = p.yr), 0), 1),
      'people', count(*) filter (where p.d + p.s > 0),
      'people_now', count(*) filter (where p.d + p.s > 0 and p.who = any (v_cur)),
      'people_left', count(*) filter (where p.d + p.s > 0 and p.who <> all (v_cur)),
      'left_that_year', (select count(*) from (
                           select q1.who from private.hours_person_years() q1
                           where q1.d + q1.s > 0 and q1.who <> all (v_cur)
                           group by q1.who having max(q1.yr) = p.yr) gone),
      'direct_left', round(coalesce(sum(p.d) filter (where p.who <> all (v_cur)), 0), 1),
      'people_other', count(*) filter (where p.d + p.s > 0 and p.other),
      'months_saved', (select count(*) from public.hours_uploads u where extract(year from u.month) = p.yr)
    ) r
    from private.hours_person_years() p
    group by p.yr
  ) q;

  select coalesce(jsonb_agg(jsonb_build_object(
           'month', m.month,
           'therapy', round(m.therapy, 1), 'shadow', round(m.shadow, 1), 'clinic', round(m.clinic, 1),
           'direct', round(m.direct, 1), 'supervision', round(m.supervision, 1), 'people', m.people,
           'parttime', round(m.parttime, 1))
         order by m.month), '[]'::jsonb) into v_months
  from (
    select h.month, sum(h.therapy) therapy, sum(h.shadow) shadow, sum(h.clinic) clinic,
           sum(h.direct) direct, sum(h.supervision) supervision,
           coalesce(sum(h.direct + h.supervision) filter (where not h.is_person), 0) parttime,
           count(*) filter (where h.is_person and h.direct + h.supervision > 0) people
    from (
      select m1.month, m1.therapy, m1.shadow, m1.clinic, m1.direct, m1.supervision, true is_person
        from public.hours_months m1
      union all
      select m2.month, m2.therapy, m2.shadow, m2.clinic, m2.direct, m2.supervision, false
        from public.hours_months_parttime m2
    ) h
    group by h.month
  ) m;

  select jsonb_build_object(
    'ever', (select count(distinct p.who) from private.hours_person_years() p where p.d + p.s > 0),
    'left', (select count(distinct p.who) from private.hours_person_years() p
              where p.d + p.s > 0 and p.who <> all (v_cur)),
    'other', (select count(distinct p.who) from private.hours_person_years() p where p.d + p.s > 0 and p.other),
    'now',  (select count(distinct h.therapist_id) from public.hours_months h
              where h.month = (select max(month) from public.hours_months)
                and h.direct + h.supervision > 0 and h.therapist_id::text = any (v_cur)),
    'latest_month', (select max(month) from public.hours_months),
    'parttime_months', (select count(*) from public.hours_months_parttime)
  ) into v_people;

  return jsonb_build_object('years', v_years, 'months', v_months, 'people', v_people);
end $$;

revoke execute on function public.hours_dashboard() from public, anon;
grant  execute on function public.hours_dashboard() to authenticated;

commit;

-- Check (names show only here, to you): people in the Portal who have hours, but none in the latest
-- year, and are NOT marked "Left CARE". They now count as still here. If someone on the list has left,
-- open Admin -> People -> Edit person and pick "Left CARE". Only the first row = nothing to fix.
select 'Portal 098 ready' as "check", null::text as "person", null::integer as "last year with hours"
union all
(select 'Still here?', coalesce(t.nickname, t.full_name), max(p.yr)
 from private.hours_person_years() p join public.therapists t on t.id::text = p.who
 where not p.other and p.d + p.s > 0 and t.status <> 'exited'
 group by t.id, t.nickname, t.full_name
 having max(p.yr) < (select max(z.yr) from private.hours_person_years() z where z.d + z.s > 0)
 order by 2);
