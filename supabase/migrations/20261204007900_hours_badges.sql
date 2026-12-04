-- (keep) Portal 079 – Hours badges (rosettes, then wings every 1,000 field hours)
--
-- Run AFTER 078. Safe to run again.
--   * Field hours = Therapy + Shadow + Clinic from the monthly uploads and the year
--     summaries (supervisors also count Supervision), the same as the Hours tab.
--   * Badges: rosettes at 100, 250, 500, 750 hours; wings at 1,000, 2,000 … 10,000.
--   * team_badges() gets one new column, hours: the highest hours badge reached
--     (0, 100, 250 … 10,000). It never sends anyone's actual hours.
--   * The CARE board announces the first rosette (100) and every new pair of wings.
--     Hours badges people already have today are saved quietly (no flood of news).
--   * Hours badges can go on your team card (the card always shows your highest one).

begin;

-- 1. A person's field hours (the same sum as the Hours tab) ------------------------------
create or replace function private.hours_lifetime(p_who uuid)
returns numeric
language sql stable security definer
set search_path = ''
as $$
  with sup as (
    select exists (select 1 from public.hours_months m where m.therapist_id = p_who and m.rank = 'supervisor') as is_sup
  )
  select coalesce((select sum(m.therapy + m.shadow + m.clinic
                              + case when m.rank = 'supervisor' then m.supervision else 0 end)
                   from public.hours_months m where m.therapist_id = p_who), 0)
       + coalesce((select sum(y.direct + case when sup.is_sup then y.supervision else 0 end)
                   from public.hours_year_summaries y, sup where y.therapist_id = p_who), 0)
$$;

-- The highest hours badge for a number of hours (0 = none yet)
create or replace function private.hours_badge(p_hours numeric)
returns integer
language sql immutable
set search_path = ''
as $$
  select coalesce(max(n), 0)
  from unnest(array[100, 250, 500, 750, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000]) n
  where n <= coalesce(p_hours, 0)
$$;

revoke execute on function private.hours_lifetime(uuid), private.hours_badge(numeric) from public, anon, authenticated;

-- 2. team_badges(): add hours -------------------------------------------------------------
drop function if exists public.team_badges();
create function public.team_badges()
returns table (id uuid, showcase text[], legacy_training text[],
               abat boolean, safmeds boolean, resources integer, logs integer, kudos integer, newest boolean,
               thanked integer, gifts jsonb, explorer boolean, all_set boolean, hours integer)
language sql stable security definer
set search_path = ''
as $$
  with pool as (
    select t.id, t.start_date
    from public.therapists t
    where t.status <> 'exited' and t.track = 'care_hire' and t.start_date is not null
      and exists (select 1 from public.staff_roles r
                  where r.therapist_id = t.id and r.role in ('therapist','senior','qcd','supervisor'))
  ),
  lvl as (
    select t.id, t.showcase, coalesce(t.legacy_training, '{}') as legacy,
      exists (select 1 from public.training_enrollments e
              where e.therapist_id = t.id and e.program_key = 'abat' and e.status = 'passed') as abat,
      exists (select 1 from public.learning_leaves l
              where l.therapist_id = t.id and l.source = 'safmeds' and l.amount = 5 and l.ref_id is not null) as safmeds,
      (select count(*) from public.learning_resource_done d where d.therapist_id = t.id) as n_res,
      (select count(*) from public.learning_reflections r where r.therapist_id = t.id and r.status = 'reviewed') as n_logs,
      (select count(*) from public.connect_messages m
        where m.sender_id = t.id and m.kind = 'thanks' and not m.anonymous) as n_kudos,
      (select count(*) from public.connect_messages m
        where m.recipient_id = t.id and m.kind = 'thanks' and not m.anonymous) as n_thanked,
      exists (select 1 from pool p where p.id = t.id
              and p.start_date = (select max(start_date) from pool)) as newest,
      coalesce((select jsonb_object_agg(g.badge_key, g.n) from
                 (select badge_key, count(*) as n from public.badge_gifts where therapist_id = t.id group by badge_key) g), '{}'::jsonb) as gifts,
      exists (select 1 from public.portal_explorer x where x.therapist_id = t.id) as explorer,
      (t.photo_path is not null and btrim(coalesce(t.about, '')) <> '' and coalesce(cardinality(t.showcase), 0) > 0) as all_set,
      private.hours_badge(private.hours_lifetime(t.id)) as hours
    from public.therapists t
    where private.is_care_staff()
      and t.status <> 'exited' and t.track = 'care_hire'
      and exists (select 1 from public.staff_roles r where r.therapist_id = t.id and r.role <> 'applicant')
  )
  select id, showcase, legacy, abat, safmeds,
         private.badge_level(n_res), private.badge_level(n_logs), private.badge_level(n_kudos), newest,
         private.badge_level(n_thanked), gifts, explorer, all_set, hours
  from lvl
$$;

-- 3. The CARE board: hours badges -----------------------------------------------------------
create or replace function private.badge_keys()
returns table (therapist_id uuid, badge_key text)
language sql stable security definer
set search_path = ''
as $$
  with staff as (
    select t.id, t.stage, t.start_date, coalesce(t.legacy_training, '{}') as legacy,
      t.photo_path, t.about, t.showcase,
      (select r.role::text from public.staff_roles r where r.therapist_id = t.id
         and r.role::text in ('therapist','senior','qcd','supervisor','applicant')
       order by array_position(array['applicant','therapist','senior','qcd','supervisor'], r.role::text) desc limit 1) as rnk
    from public.therapists t
    where t.status <> 'exited' and t.track = 'care_hire'
      and exists (select 1 from public.staff_roles r where r.therapist_id = t.id and r.role <> 'applicant')
  ),
  s as (
    select staff.*, rnk in ('therapist','senior','qcd','supervisor') as clinical,
      array_position(array['therapist','senior','qcd','supervisor'], rnk) as lvl
    from staff
  ),
  counts as (
    select s.id,
      (select count(*) from public.learning_resource_done d where d.therapist_id = s.id) as resources,
      (select count(*) from public.learning_reflections r where r.therapist_id = s.id and r.status = 'reviewed') as logs,
      (select count(*) from public.connect_messages m where m.sender_id = s.id and m.kind = 'thanks' and not m.anonymous) as kudos,
      (select count(*) from public.connect_messages m where m.recipient_id = s.id and m.kind = 'thanks' and not m.anonymous) as thanked
    from s
  )
  -- Passed probation
  select id, 'probation' from s where stage = 'active'
  -- Years at CARE
  union all
  select s.id, 'year-' || n from s, unnest(array[1, 2, 3, 4, 5, 7, 10]) n
   where s.start_date is not null and (s.start_date + make_interval(years => n))::date <= (now() at time zone 'Asia/Bangkok')::date
  -- Training (with the rank)
  union all select id, 'senior-training' from s where clinical and lvl >= 2
  union all select id, 'qcd-training' from s where clinical and lvl >= 2 and (rnk = 'qcd' or 'qcd' = any (legacy))
  union all select id, 'supervisor' from s where clinical and lvl >= 4
  -- ABAT, SAFMEDS (therapist ranks)
  union all
  select s.id, 'abat' from s where clinical and exists (select 1 from public.training_enrollments e
    where e.therapist_id = s.id and e.program_key = 'abat' and e.status = 'passed')
  union all
  select s.id, 'safmeds' from s where clinical and exists (select 1 from public.learning_leaves l
    where l.therapist_id = s.id and l.source = 'safmeds' and l.amount = 5 and l.ref_id is not null)
  -- Explorer + All set (Portal 060)
  union all
  select s.id, 'explorer' from s where exists (select 1 from public.portal_explorer x where x.therapist_id = s.id)
  union all
  select s.id, 'all-set' from s
   where s.photo_path is not null and btrim(coalesce(s.about, '')) <> '' and coalesce(cardinality(s.showcase), 0) > 0
  -- Hours badges (Portal 079): only the first rosette (100) and every pair of wings make news
  union all
  select s.id, 'hours-' || n
  from s cross join lateral (select private.hours_lifetime(s.id) as h) x
  cross join unnest(array[100, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000]) n
  where x.h >= n
  -- Hand-given badges
  union all
  select distinct g.therapist_id, g.badge_key from public.badge_gifts g join s on s.id = g.therapist_id
   where g.badge_key <> 'helping-hand'
  -- Count badges, only at a new colour (1, 10, 20)
  union all
  select c.id, f.key || '-' || n
  from counts c
  cross join lateral (values ('resources', c.resources), ('logs', c.logs), ('kudos', c.kudos), ('thanked', c.thanked)) f(key, cnt)
  cross join unnest(array[1, 10, 20]) n
  where f.cnt >= n
$$;
revoke execute on function private.badge_keys() from public, anon, authenticated;

-- Hours badges people already have: saved quietly (no board news for old hours).
insert into public.badge_awards (therapist_id, badge_key, quiet)
select k.therapist_id, k.badge_key, true from private.badge_keys() k
where k.badge_key like 'hours-%'
on conflict (therapist_id, badge_key) do nothing;

-- 4. Hours badges can be chosen for the team card -----------------------------------------
create or replace function public.team_set_showcase(p_keys text[])
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := private.current_therapist_id();
  v_keys text[] := coalesce(p_keys, '{}');
begin
  if v_me is null or not private.is_care_staff() then raise exception 'Only CARE staff can edit a team card.'; end if;
  if cardinality(v_keys) > 5 then raise exception 'Pick up to 5 badges.'; end if;
  if exists (select 1 from unnest(v_keys) k
             where k !~ '^(probation|longest|newest|year-(1|2|3|4|5|7|10)|senior-training|qcd-training|supervisor|abat|safmeds|(resources|logs|kudos|thanked)-(1|5|8|10|15|18|20|25|30)|school-shadow|supporter|stimuli-master|unshakable|growth-seeker|shining-ray|bip-master|helping-hand-(1|10|30)|scheduler|centre-manager|assistant|explorer|all-set|hours-(100|250|500|750|1000|2000|3000|4000|5000|6000|7000|8000|9000|10000))$') then
    raise exception 'Unknown badge.';
  end if;
  if cardinality(v_keys) <> (select count(distinct k) from unnest(v_keys) k) then raise exception 'Pick each badge once.'; end if;
  update public.therapists set showcase = v_keys where id = v_me;
end $$;

revoke execute on function public.team_badges(), public.team_set_showcase(text[]) from public, anon;
grant  execute on function public.team_badges(), public.team_set_showcase(text[]) to authenticated;

commit;

-- Check: each person with hours, their field hours and highest hours badge
select coalesce(t.nickname, t.full_name) as name,
       round(private.hours_lifetime(t.id), 1) as field_hours,
       private.hours_badge(private.hours_lifetime(t.id)) as hours_badge
from public.therapists t
where t.status <> 'exited'
  and (exists (select 1 from public.hours_months m where m.therapist_id = t.id)
       or exists (select 1 from public.hours_year_summaries y where y.therapist_id = t.id))
order by lower(coalesce(t.nickname, t.full_name));
