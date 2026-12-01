-- (keep) Portal 074 – Hours: who sees whose hours
--
-- Run AFTER 073. Songg's rule (2026-12-01):
--   * Admin (and the Portal manager) see everyone's hours.
--   * Supervisors see their own hours and the therapists' hours,
--     but NOT other supervisors' hours.
--   * Everyone else sees only their own.
--   * HR no longer sees the hours list.
-- Same rule for ABAT hours (plus: a supervisor always sees the people they are
-- contracted to supervise).
--
-- Nothing is deleted. Safe to run again.

begin;

-- Who can open the team list at all (Admin, Portal manager, supervisors).
create or replace function private.hours_team()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.has_any_role(array['admin','supervisor']::public.app_role[])
$$;

-- Can I see this person's hours?
create or replace function private.hours_can_see(p_who uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select p_who = private.current_therapist_id()
      or private.has_any_role(array['admin']::public.app_role[])            -- Admin + Portal manager
      or (private.has_exact_role(array['supervisor']::public.app_role[])
          and not exists (select 1 from public.staff_roles r
                          where r.therapist_id = p_who and r.role = 'supervisor'))
$$;
revoke execute on function private.hours_can_see(uuid) from public, anon;
grant  execute on function private.hours_can_see(uuid) to authenticated;

-- Row rules ------------------------------------------------------------------------------
drop policy if exists "hours_months: own or team" on public.hours_months;
drop policy if exists "hours_months: who can see" on public.hours_months;
create policy "hours_months: who can see" on public.hours_months for select to authenticated
  using (private.hours_can_see(therapist_id));

drop policy if exists "hours_year_summaries: own or team" on public.hours_year_summaries;
drop policy if exists "hours_year_summaries: who can see" on public.hours_year_summaries;
create policy "hours_year_summaries: who can see" on public.hours_year_summaries for select to authenticated
  using (private.hours_can_see(therapist_id));

drop policy if exists "abat_people: own or team" on public.abat_people;
drop policy if exists "abat_people: who can see" on public.abat_people;
create policy "abat_people: who can see" on public.abat_people for select to authenticated
  using (private.hours_can_see(therapist_id)
         or exists (select 1 from public.abat_contracts c
                    where c.candidate_id = abat_people.therapist_id and c.supervisor_id = (select private.current_therapist_id())));

drop policy if exists "abat_contracts: own or team" on public.abat_contracts;
drop policy if exists "abat_contracts: who can see" on public.abat_contracts;
create policy "abat_contracts: who can see" on public.abat_contracts for select to authenticated
  using (supervisor_id = (select private.current_therapist_id()) or private.hours_can_see(candidate_id));

drop policy if exists "abat_supervision: own or team" on public.abat_supervision;
drop policy if exists "abat_supervision: who can see" on public.abat_supervision;
create policy "abat_supervision: who can see" on public.abat_supervision for select to authenticated
  using (supervisor_id = (select private.current_therapist_id()) or private.hours_can_see(candidate_id));

-- ABAT pages use this.
create or replace function private.abat_can_read(p_who uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.hours_can_see(p_who)
      or exists (select 1 from public.abat_contracts c
                 where c.candidate_id = p_who and c.supervisor_id = private.current_therapist_id())
$$;

-- Team list: only the people I may see.
create or replace function public.hours_team(p_year integer)
returns table (id uuid, full_name text, nickname text, lifetime numeric, year_direct numeric,
               year_supervision numeric, lifetime_supervision numeric, months integer, last_month date)
language sql stable security definer
set search_path = ''
as $$
  select t.id, t.full_name, t.nickname,
         coalesce(m.all_direct, 0) + coalesce(s.all_direct, 0),
         coalesce(m.yr_direct, 0) + coalesce(sy.direct, 0),
         coalesce(m.yr_sup, 0) + coalesce(sy.supervision, 0),
         coalesce(m.all_sup, 0) + coalesce(s.all_sup, 0),
         coalesce(m.n, 0)::integer, m.last_month
  from public.therapists t
  left join lateral (
    select sum(h.direct) all_direct, sum(h.supervision) all_sup,
           sum(h.direct) filter (where extract(year from h.month) = p_year) yr_direct,
           sum(h.supervision) filter (where extract(year from h.month) = p_year) yr_sup,
           count(*) filter (where extract(year from h.month) = p_year) n, max(h.month) last_month
    from public.hours_months h where h.therapist_id = t.id) m on true
  left join lateral (
    select sum(y.direct) all_direct, sum(y.supervision) all_sup
    from public.hours_year_summaries y where y.therapist_id = t.id) s on true
  left join public.hours_year_summaries sy on sy.therapist_id = t.id and sy.year = p_year
  where private.hours_team()
    and private.hours_can_see(t.id)
    and t.status <> 'exited'
    and (m.all_direct is not null or s.all_direct is not null
         or exists (select 1 from public.staff_roles r where r.therapist_id = t.id
                    and r.role in ('therapist', 'senior', 'qcd', 'supervisor')))
$$;

-- ABAT set-up overview: only the people I may see.
create or replace function public.abat_overview()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select case when private.hours_team() then jsonb_build_object(
    'supervisors', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'full_name', t.full_name, 'nickname', t.nickname))
                    from public.abat_supervisors s join public.therapists t on t.id = s.therapist_id), '[]'::jsonb),
    'people', coalesce((select jsonb_agg(jsonb_build_object(
                    'id', t.id, 'full_name', t.full_name, 'nickname', t.nickname, 'kind', p.kind, 'since', p.since,
                    'supervisors', coalesce((select jsonb_agg(jsonb_build_object('id', st.id, 'full_name', st.full_name, 'nickname', st.nickname, 'since', c.since))
                                    from public.abat_contracts c join public.therapists st on st.id = c.supervisor_id
                                    where c.candidate_id = p.therapist_id), '[]'::jsonb)))
                    from public.abat_people p join public.therapists t on t.id = p.therapist_id
                    where private.abat_can_read(p.therapist_id)), '[]'::jsonb))
  else null end
$$;

commit;

-- Check: the new rules are in place (expect 5 rows).
select tablename as "table", policyname as "rule"
from pg_policies
where schemaname = 'public' and policyname like '%: who can see'
order by 1;
