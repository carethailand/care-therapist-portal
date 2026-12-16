-- (keep) Portal 094 – Hours: one "Part-time team" slot for people with no Portal record
--
-- Run AFTER 093. When Admin uploads a month, people who have no Portal record (part-timers) used to be
-- skipped, so their hours were lost. Now the upload can put all of them into ONE shared slot per month.
--   * The slot is NOT a person: no account, no name, no badges, not counted in headcount or averages.
--   * It keeps only one row per month: Therapy / Shadow / Clinic / Supervision hours added together, and
--     how many names were merged (a number, never the names).
--   * The hours count in the company totals (Hours dashboard) and show as one extra line under the
--     Hours -> Team table, for the same people who can open that table (Admin, Portal manager, supervisors).
--   * Past months are not touched. Use it from the next monthly upload on.
-- Nothing is deleted. Safe to run again.

begin;

-- 1. One row per month -----------------------------------------------------------------------
create table if not exists public.hours_months_parttime (
  month       date primary key check (extract(day from month) = 1),
  therapy     numeric(7,2) not null default 0 check (therapy     between 0 and 2000),
  shadow      numeric(7,2) not null default 0 check (shadow      between 0 and 2000),
  clinic      numeric(7,2) not null default 0 check (clinic      between 0 and 2000),
  supervision numeric(7,2) not null default 0 check (supervision between 0 and 2000),
  direct      numeric(8,2) generated always as (therapy + shadow + clinic) stored,
  people      integer      not null default 0 check (people between 0 and 100),
  saved_by    uuid references public.therapists (id) on delete set null,
  saved_at    timestamptz not null default now()
);

alter table public.hours_months_parttime enable row level security;
drop policy if exists "hours_months_parttime: team viewers read" on public.hours_months_parttime;
create policy "hours_months_parttime: team viewers read" on public.hours_months_parttime for select to authenticated
  using (private.has_any_role(array['admin','supervisor']::public.app_role[]));   -- same people as the Hours Team list
revoke all on public.hours_months_parttime from public, anon, authenticated;
grant select on public.hours_months_parttime to authenticated;   -- writes only through hours_month_save()

-- 2. Save a month: Portal people + the shared Part-time team slot (Admin only) ------------------
drop function if exists public.hours_month_save(date, jsonb);
create or replace function public.hours_month_save(p_month date, p_rows jsonb, p_parttime jsonb default null)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_n     integer;
  v_pt    boolean := p_parttime is not null and jsonb_typeof(p_parttime) = 'object';
begin
  if not private.has_any_role(array['admin']::public.app_role[]) then
    raise exception 'Only Admin can save monthly hours.';
  end if;
  if p_month is null or v_month > date_trunc('month', private.bkk_today())::date then
    raise exception 'Pick a month that has already started.';
  end if;
  if (p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0) and not v_pt then
    raise exception 'There are no hours to save.';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then p_rows := '[]'::jsonb; end if;
  if exists (select r.therapist_id from jsonb_to_recordset(p_rows) as r(therapist_id uuid)
             group by r.therapist_id having count(*) > 1 or r.therapist_id is null) then
    raise exception 'Each person can appear only once.';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_rows) as r(therapist_id uuid)
             where not exists (select 1 from public.therapists t where t.id = r.therapist_id)) then
    raise exception 'One of the people is not in the Portal.';
  end if;

  delete from public.hours_months where month = v_month;
  insert into public.hours_months (therapist_id, month, rank, therapy, shadow, clinic, supervision, qcd, saved_by)
  select x.therapist_id, v_month, x.rank,
         round(x.therapy, 2), round(x.shadow, 2),
         round(case when x.rank = 'supervisor' then 0 else x.clinic end, 2),
         round(x.supervision + case when x.rank = 'supervisor' then x.overlap + x.clinic else 0 end, 2),
         round(case when x.rank in ('qcd', 'supervisor') then x.qcd else 0 end, 2),
         private.current_therapist_id()
  from (
    select r.therapist_id, private.hours_rank(r.therapist_id) rank,
           coalesce(r.therapy, 0) therapy, coalesce(r.shadow, 0) shadow, coalesce(r.clinic, 0) clinic,
           coalesce(r.overlap, 0) overlap, coalesce(r.qcd, 0) qcd, coalesce(r.supervision, 0) supervision
    from jsonb_to_recordset(p_rows) as r(therapist_id uuid, therapy numeric, shadow numeric, clinic numeric,
                                         overlap numeric, qcd numeric, supervision numeric)
  ) x;
  get diagnostics v_n = row_count;

  -- The shared Part-time team slot: replaced every time the month is saved.
  delete from public.hours_months_parttime where month = v_month;
  if v_pt then
    insert into public.hours_months_parttime (month, therapy, shadow, clinic, supervision, people, saved_by)
    select v_month, round(coalesce(r.therapy, 0), 2), round(coalesce(r.shadow, 0), 2), round(coalesce(r.clinic, 0), 2),
           round(coalesce(r.supervision, 0), 2), least(greatest(coalesce(r.people, 0), 0), 100), private.current_therapist_id()
    from jsonb_to_record(p_parttime) as r(therapy numeric, shadow numeric, clinic numeric, supervision numeric, people integer)
    where coalesce(r.therapy, 0) + coalesce(r.shadow, 0) + coalesce(r.clinic, 0) + coalesce(r.supervision, 0) > 0;
  end if;

  insert into public.hours_uploads (month, people, saved_by, saved_at)
  values (v_month, v_n, private.current_therapist_id(), now())
  on conflict (month) do update set people = excluded.people, saved_by = excluded.saved_by, saved_at = excluded.saved_at;
  return v_n;
end $$;

-- 3. Removing a month also removes its Part-time team row ------------------------------------
create or replace function public.hours_month_clear(p_month date)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.has_any_role(array['admin']::public.app_role[]) then
    raise exception 'Only Admin can remove monthly hours.';
  end if;
  delete from public.hours_months          where month = date_trunc('month', p_month)::date;
  delete from public.hours_months_parttime where month = date_trunc('month', p_month)::date;
  delete from public.hours_uploads         where month = date_trunc('month', p_month)::date;
end $$;

-- 4. The one extra line under Hours -> Team (same viewers as the team table) -------------------
create or replace function public.hours_parttime(p_year integer)
returns table (year_direct numeric, year_supervision numeric, all_direct numeric, all_supervision numeric,
               months integer, last_month date, people_last integer)
language sql stable security definer
set search_path = ''
as $$
  select coalesce(sum(h.direct) filter (where extract(year from h.month) = p_year), 0),
         coalesce(sum(h.supervision) filter (where extract(year from h.month) = p_year), 0),
         coalesce(sum(h.direct), 0), coalesce(sum(h.supervision), 0),
         (count(*) filter (where extract(year from h.month) = p_year))::integer,
         max(h.month),
         (select x.people from public.hours_months_parttime x order by x.month desc limit 1)
  from public.hours_months_parttime h
  where private.hours_team()
  having count(*) > 0
$$;

-- 5. Hours dashboard: add the slot's hours to the totals (never to the people counts) ---------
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

  select max(p.yr) into v_last from private.hours_person_years() p where p.d + p.s > 0;
  select coalesce(array_agg(p.who), '{}'::text[]) into v_cur
  from private.hours_person_years() p
  left join public.therapists t on t.id::text = p.who
  where p.yr = v_last and p.d + p.s > 0 and (p.other or t.status <> 'exited');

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

-- 6. Who can call what -------------------------------------------------------------------------
revoke execute on function public.hours_month_save(date, jsonb, jsonb), public.hours_month_clear(date),
  public.hours_parttime(integer), public.hours_dashboard() from public, anon;
grant  execute on function public.hours_month_save(date, jsonb, jsonb), public.hours_month_clear(date),
  public.hours_parttime(integer), public.hours_dashboard() to authenticated;

commit;

-- Check: expect 1 row: table is there, RLS on, 0 rows until the first upload with part-timers,
-- anon cannot save or read.
select 'hours_months_parttime' as "table",
       (select relrowsecurity from pg_class where oid = 'public.hours_months_parttime'::regclass) as "RLS on",
       (select count(*) from public.hours_months_parttime) as "rows (0 until the first upload)",
       has_function_privilege('anon', 'public.hours_month_save(date, jsonb, jsonb)', 'execute') as "anon can save",
       has_function_privilege('anon', 'public.hours_parttime(integer)', 'execute') as "anon can read";
