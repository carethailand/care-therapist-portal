-- (keep) Portal 093 – Hours dashboard: people with no Portal record
--
-- Run AFTER 092. The old-year imports only saved people who have a record in the Portal.
-- Former therapists (and part-timers) with no Portal record were skipped, so the dashboard
-- under-counted people and hours. This adds a small table for them, with NO names:
--   one row per person per year, with a short anonymous code (a one-way hash, not the name) so the
--   same person counts once across years, plus the hours. Only the dashboard reads it.
-- The dashboard then counts these people too. By Songg's rule, anyone with hours in an earlier year
-- and none in the latest year has left.
-- Nothing is deleted. Safe to run again. Do NOT run 092 again after this (093 replaces its functions).

begin;

create table if not exists public.hours_year_others (
  person_key  text    not null check (char_length(person_key) between 8 and 32),
  year        integer not null check (year between 2000 and 2100),
  direct      numeric(8,1) not null default 0 check (direct >= 0),
  supervision numeric(8,1) not null default 0 check (supervision >= 0),
  qcd         numeric(8,1) not null default 0 check (qcd >= 0),
  saved_at    timestamptz not null default now(),
  primary key (person_key, year)
);

alter table public.hours_year_others enable row level security;
drop policy if exists "hours_year_others: admin reads" on public.hours_year_others;
create policy "hours_year_others: admin reads" on public.hours_year_others for select to authenticated
  using (private.has_any_role(array['admin']::public.app_role[]));
revoke all on public.hours_year_others from public, anon, authenticated;
grant select on public.hours_year_others to authenticated;   -- rows only for Admin / Portal manager (policy above)

-- One row per person per year: people in the Portal + people with no Portal record.
drop function if exists private.hours_person_years();
create or replace function private.hours_person_years()
returns table (who text, yr integer, d numeric, s numeric, other boolean)
language sql stable security definer
set search_path = ''
as $$
  select x.therapist_id::text, x.yr, sum(x.d), sum(x.s), false
  from (
    select h.therapist_id, extract(year from h.month)::integer yr, h.direct d, h.supervision s from public.hours_months h
    union all
    select y.therapist_id, y.year, y.direct, y.supervision from public.hours_year_summaries y
  ) x
  group by x.therapist_id, x.yr
  union all
  select o.person_key, o.year, o.direct, o.supervision, true
  from public.hours_year_others o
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
  v_cur    text[];
begin
  if not private.has_any_role(array['admin']::public.app_role[]) then
    raise exception 'Only Admin and the Portal manager can open the hours dashboard.';
  end if;

  -- Who is "still here": has hours in the latest year and is not marked exited.
  select max(p.yr) into v_last from private.hours_person_years() p where p.d + p.s > 0;
  select coalesce(array_agg(p.who), '{}'::text[]) into v_cur
  from private.hours_person_years() p
  left join public.therapists t on t.id::text = p.who
  where p.yr = v_last and p.d + p.s > 0 and (p.other or t.status <> 'exited');

  select coalesce(jsonb_agg(r order by (r->>'year')::integer), '[]'::jsonb) into v_years
  from (
    select jsonb_build_object(
      'year', p.yr,
      'direct', round(sum(p.d), 1),
      'supervision', round(sum(p.s), 1),
      'people', count(*) filter (where p.d + p.s > 0),
      'people_now', count(*) filter (where p.d + p.s > 0 and p.who = any (v_cur)),
      'people_left', count(*) filter (where p.d + p.s > 0 and p.who <> all (v_cur)),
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
    'ever', (select count(distinct p.who) from private.hours_person_years() p where p.d + p.s > 0),
    'left', (select count(distinct p.who) from private.hours_person_years() p
              where p.d + p.s > 0 and p.who <> all (v_cur)),
    'other', (select count(distinct p.who) from private.hours_person_years() p where p.d + p.s > 0 and p.other),
    'now',  (select count(distinct h.therapist_id) from public.hours_months h
              where h.month = (select max(month) from public.hours_months)
                and h.direct + h.supervision > 0 and h.therapist_id::text = any (v_cur)),
    'latest_month', (select max(month) from public.hours_months)
  ) into v_people;

  return jsonb_build_object('years', v_years, 'months', v_months, 'people', v_people);
end $$;

revoke execute on function public.hours_dashboard() from public, anon;
grant  execute on function public.hours_dashboard() to authenticated;

commit;

-- Check: expect 1 row: table is there, locked rows (RLS on), anon cannot run the dashboard.
select 'hours_year_others' as "table",
       (select relrowsecurity from pg_class where oid = 'public.hours_year_others'::regclass) as "RLS on",
       (select count(*) from public.hours_year_others) as "rows (0 until the import is run)",
       has_function_privilege('anon', 'public.hours_dashboard()', 'execute') as "anon can run it";
