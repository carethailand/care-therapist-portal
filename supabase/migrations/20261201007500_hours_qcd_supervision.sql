-- (keep) Portal 075 – Hours: QCD hours + supervisors' overlap / clinic
--
-- Run AFTER 074. Songg's rules (2026-12-01), worked out by the person's rank
-- when Admin saves a month:
--   * Therapists (Junior / Senior): direct = Therapy + Shadow + Clinic.
--     QCD and Overlap are NOT counted (they are therapy with an extra person
--     watching, already counted as therapy).
--   * QCD: direct = Therapy + Shadow + Clinic, PLUS a separate "QCD hours" line
--     (QCD (Charge Care) = quality checks they did for therapists).
--   * Supervisors: direct = Therapy + Shadow. Their Overlap and Clinic are
--     supervision work, so Supervision = Supervision + Overlap + Clinic.
--     They also get the separate "QCD hours" line.
--   * Observe and Office hours are not counted for anyone.
-- Each month keeps the rank it was saved with. Upload a month again to work
-- it out again (for example, after this file is run).
--
-- Nothing is deleted. Safe to run again.

begin;

alter table public.hours_months
  add column if not exists qcd  numeric(6,2) not null default 0 check (qcd between 0 and 400),
  add column if not exists rank text check (rank in ('therapist', 'qcd', 'supervisor'));

alter table public.hours_year_summaries
  add column if not exists qcd numeric(7,1) not null default 0 check (qcd between 0 and 5000);

-- The person's rank for hours: supervisor > qcd > therapist.
create or replace function private.hours_rank(p_who uuid)
returns text
language sql stable security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.staff_roles r where r.therapist_id = p_who and r.role = 'supervisor') then 'supervisor'
    when exists (select 1 from public.staff_roles r where r.therapist_id = p_who and r.role = 'qcd') then 'qcd'
    else 'therapist' end
$$;
revoke execute on function private.hours_rank(uuid) from public, anon;
grant  execute on function private.hours_rank(uuid) to authenticated;

-- Monthly upload. p_rows: [{ therapist_id, therapy, shadow, clinic, overlap, qcd, supervision }]
-- (the sheet's own numbers; the rank rules above are applied here).
create or replace function public.hours_month_save(p_month date, p_rows jsonb)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_n     integer;
begin
  if not private.has_any_role(array['admin']::public.app_role[]) then
    raise exception 'Only Admin can save monthly hours.';
  end if;
  if p_month is null or v_month > date_trunc('month', private.bkk_today())::date then
    raise exception 'Pick a month that has already started.';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'There are no hours to save.';
  end if;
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

  insert into public.hours_uploads (month, people, saved_by, saved_at)
  values (v_month, v_n, private.current_therapist_id(), now())
  on conflict (month) do update set people = excluded.people, saved_by = excluded.saved_by, saved_at = excluded.saved_at;
  return v_n;
end $$;

-- Past years: now with QCD hours too.
drop function if exists public.hours_year_save(uuid, integer, numeric, numeric, text);
create or replace function public.hours_year_save(p_who uuid, p_year integer, p_direct numeric, p_supervision numeric, p_qcd numeric, p_note text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.has_any_role(array['admin']::public.app_role[]) then
    raise exception 'Only Admin can add past years.';
  end if;
  if p_year is null or p_year > extract(year from private.bkk_today()) then
    raise exception 'Pick a year up to this year.';
  end if;
  if p_direct is null then
    delete from public.hours_year_summaries where therapist_id = p_who and year = p_year;
    return;
  end if;
  insert into public.hours_year_summaries (therapist_id, year, direct, supervision, qcd, note, saved_by)
  values (p_who, p_year, round(p_direct, 1), round(coalesce(p_supervision, 0), 1), round(coalesce(p_qcd, 0), 1),
          nullif(trim(p_note), ''), private.current_therapist_id())
  on conflict (therapist_id, year) do update
    set direct = excluded.direct, supervision = excluded.supervision, qcd = excluded.qcd, note = excluded.note,
        saved_by = excluded.saved_by, saved_at = now();
end $$;

-- Team list: now with QCD hours (same who-can-see rule as 074).
drop function if exists public.hours_team(integer);
create or replace function public.hours_team(p_year integer)
returns table (id uuid, full_name text, nickname text, lifetime numeric, year_direct numeric,
               year_supervision numeric, lifetime_supervision numeric, year_qcd numeric, lifetime_qcd numeric,
               months integer, last_month date)
language sql stable security definer
set search_path = ''
as $$
  select t.id, t.full_name, t.nickname,
         coalesce(m.all_direct, 0) + coalesce(s.all_direct, 0),
         coalesce(m.yr_direct, 0) + coalesce(sy.direct, 0),
         coalesce(m.yr_sup, 0) + coalesce(sy.supervision, 0),
         coalesce(m.all_sup, 0) + coalesce(s.all_sup, 0),
         coalesce(m.yr_qcd, 0) + coalesce(sy.qcd, 0),
         coalesce(m.all_qcd, 0) + coalesce(s.all_qcd, 0),
         coalesce(m.n, 0)::integer, m.last_month
  from public.therapists t
  left join lateral (
    select sum(h.direct) all_direct, sum(h.supervision) all_sup, sum(h.qcd) all_qcd,
           sum(h.direct) filter (where extract(year from h.month) = p_year) yr_direct,
           sum(h.supervision) filter (where extract(year from h.month) = p_year) yr_sup,
           sum(h.qcd) filter (where extract(year from h.month) = p_year) yr_qcd,
           count(*) filter (where extract(year from h.month) = p_year) n, max(h.month) last_month
    from public.hours_months h where h.therapist_id = t.id) m on true
  left join lateral (
    select sum(y.direct) all_direct, sum(y.supervision) all_sup, sum(y.qcd) all_qcd
    from public.hours_year_summaries y where y.therapist_id = t.id) s on true
  left join public.hours_year_summaries sy on sy.therapist_id = t.id and sy.year = p_year
  where private.hours_team()
    and private.hours_can_see(t.id)
    and t.status <> 'exited'
    and (m.all_direct is not null or s.all_direct is not null
         or exists (select 1 from public.staff_roles r where r.therapist_id = t.id
                    and r.role in ('therapist', 'senior', 'qcd', 'supervisor')))
$$;

revoke execute on function public.hours_year_save(uuid, integer, numeric, numeric, numeric, text), public.hours_team(integer) from public, anon;
grant  execute on function public.hours_year_save(uuid, integer, numeric, numeric, numeric, text), public.hours_team(integer) to authenticated;

commit;

-- Check: the new columns (expect 3 rows).
select table_name as "table", column_name as "new column"
from information_schema.columns
where table_schema = 'public'
  and ((table_name = 'hours_months' and column_name in ('qcd', 'rank'))
    or (table_name = 'hours_year_summaries' and column_name = 'qcd'))
order by 1, 2;
