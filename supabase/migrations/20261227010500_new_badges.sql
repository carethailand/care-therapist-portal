-- (keep) Portal 105 – New badges: Growth seeker, Shining ray, Helping hand, AAC, BIP Master, Binder training
--
-- Run AFTER 104, and BEFORE publishing the app (Q100). Songg's choices (2026-12-27):
--
--   * Growth seeker, Shining ray, Helping hand, AAC experience, BIP Master: given by hand by
--     Supervisors and Admin / Portal manager (not QCD). Each badge once per person: Helping hand
--     no longer counts 1 / 10 / 30.
--   * Binder training complete: comes by itself when someone has ticked every item of their CARE
--     Binder practice checklist (all their levels). Unticking takes it away again; items added
--     to the checklist later don't. Anyone already finished gets it now.
--   * The older hand-given badges keep their rules (Supervisor, QCD, Admin).
--
-- Changes no saved data. Safe to run again. Don't run 055, 079, 086, 096 or 099 again afterwards.

begin;

-- 1. The new badge keys, each once per person -----------------------------------------------------
alter table public.badge_gifts drop constraint if exists badge_gifts_badge_key_check;
alter table public.badge_gifts add constraint badge_gifts_badge_key_check
  check (badge_key in ('school-shadow','supporter','stimuli-master','unshakable',
                       'growth-seeker','shining-ray','bip-master','helping-hand','aac-experience',
                       'scheduler','centre-manager','assistant','bcba','abat-cert'));
create unique index if not exists badge_gifts_once_each on public.badge_gifts (therapist_id, badge_key);
drop index if exists public.badge_gifts_once;

create or replace function public.badge_give(p_who uuid, p_key text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_me uuid := private.current_therapist_id();
begin
  if not private.has_any_role(array['admin','supervisor','qcd']::public.app_role[]) then
    raise exception 'Only Supervisors, QCD and admin can give badges.';
  end if;
  if p_key in ('scheduler','centre-manager','assistant') and not private.has_any_role(array['admin']::public.app_role[]) then
    raise exception 'Only admin can give the office badges.';
  end if;
  if p_key in ('growth-seeker','shining-ray','helping-hand','aac-experience','bip-master')
     and not private.has_any_role(array['admin','supervisor']::public.app_role[]) then
    raise exception 'Only Supervisors and admin can give this badge.';
  end if;
  if exists (select 1 from public.certifications c where c.key = p_key) then
    raise exception 'Certification badges are given in Admin → People → Edit → Certifications.';
  end if;
  if p_who = v_me then raise exception 'You can''t give a badge to yourself.'; end if;
  if not exists (select 1 from public.therapists t where t.id = p_who and t.status <> 'exited' and t.track = 'care_hire'
                   and exists (select 1 from public.staff_roles r where r.therapist_id = t.id and r.role <> 'applicant')) then
    raise exception 'Badges can only be given to CARE staff.';
  end if;
  begin
    insert into public.badge_gifts (therapist_id, badge_key, given_by) values (p_who, p_key, v_me);
  exception
    when unique_violation then raise exception 'They already have this badge.';
    when check_violation then raise exception 'Unknown badge.';
  end;
end $$;

-- 2. Who has finished the CARE Binder training ------------------------------------------------------
create table if not exists private.binder_finished (
  therapist_id uuid primary key references public.therapists (id) on delete cascade,
  finished_at  timestamptz not null default now()
);
alter table private.binder_finished enable row level security;
revoke all on private.binder_finished from public, anon, authenticated;   -- only the functions below use it

create or replace function private.binder_all_ticked(p_who uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(cardinality(private.binder_tracks(p_who)), 0) > 0
     and not exists (
       select 1 from unnest(private.binder_tracks(p_who)) k(track)
       cross join lateral unnest(private.binder_items(k.track)) i(item)
       where not exists (select 1 from public.binder_practice_ticks b
                          where b.therapist_id = p_who and b.track = k.track and b.item = i.item))
$$;
revoke execute on function private.binder_all_ticked(uuid) from public, anon, authenticated;

create or replace function public.binder_tick(p_track text, p_item text, p_on boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_me uuid := private.current_therapist_id();
begin
  if v_me is null or not (p_track = any (private.binder_tracks(v_me))) then
    raise exception 'This checklist is not for your role.';
  end if;
  if not (p_item = any (private.binder_items(p_track))) then
    raise exception 'That item is not on the checklist. Reload the page.';
  end if;
  if p_on then
    insert into public.binder_practice_ticks (therapist_id, track, item)
    values (v_me, p_track, p_item) on conflict do nothing;
    if private.binder_all_ticked(v_me) then
      insert into private.binder_finished (therapist_id) values (v_me) on conflict do nothing;
    end if;
  else
    delete from public.binder_practice_ticks
     where therapist_id = v_me and track = p_track and item = p_item;
    delete from private.binder_finished where therapist_id = v_me;
  end if;
end $$;

-- Already finished before today
insert into private.binder_finished (therapist_id)
select t.id from public.therapists t
 where t.status <> 'exited' and private.binder_all_ticked(t.id)
on conflict do nothing;

-- 3. Our Team, My Journey and the CARE board -----------------------------------------------------------
drop function if exists public.team_badges();
create function public.team_badges()
returns table (id uuid, showcase text[], legacy_training text[],
               abat boolean, safmeds boolean, resources integer, logs integer, kudos integer, newest boolean,
               thanked integer, gifts jsonb, explorer boolean, all_set boolean, hours integer, binder boolean)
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
      private.hours_badge(private.hours_lifetime(t.id)) as hours,
      -- true = finished, false = not yet, null = no CARE Binder lessons for this person
      case when exists (select 1 from private.binder_finished b where b.therapist_id = t.id) then true
           when cardinality(private.binder_tracks(t.id)) > 0 then false end as binder
    from public.therapists t
    where private.is_care_staff()
      and t.status <> 'exited' and t.track = 'care_hire'
      and exists (select 1 from public.staff_roles r where r.therapist_id = t.id and r.role <> 'applicant')
  )
  select id, showcase, legacy, abat, safmeds,
         private.badge_level(n_res), private.badge_level(n_logs), private.badge_level(n_kudos), newest,
         private.badge_level(n_thanked), gifts, explorer, all_set, hours, binder
  from lvl
$$;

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
  -- CARE Binder training complete (Portal 105)
  union all
  select s.id, 'binder-training' from s where exists (select 1 from private.binder_finished b where b.therapist_id = s.id)
  -- Count badges, only at a new colour (1, 10, 20)
  union all
  select c.id, f.key || '-' || n
  from counts c
  cross join lateral (values ('resources', c.resources), ('logs', c.logs), ('kudos', c.kudos), ('thanked', c.thanked)) f(key, cnt)
  cross join unnest(array[1, 10, 20]) n
  where f.cnt >= n
$$;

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
             where k !~ '^(probation|longest|newest|year-(1|2|3|4|5|7|10)|senior-training|qcd-training|supervisor|abat|safmeds|(resources|logs|kudos|thanked)-(1|5|8|10|15|18|20|25|30)|school-shadow|supporter|stimuli-master|unshakable|growth-seeker|shining-ray|bip-master|helping-hand|aac-experience|binder-training|scheduler|centre-manager|assistant|explorer|all-set|hours-(100|250|500|750|1000|2000|3000|4000|5000|6000|7000|8000|9000|10000)|bcba|abat-cert)$') then
    raise exception 'Unknown badge.';
  end if;
  if cardinality(v_keys) <> (select count(distinct k) from unnest(v_keys) k) then raise exception 'Pick each badge once.'; end if;
  update public.therapists set showcase = v_keys where id = v_me;
end $$;

revoke execute on function private.badge_keys() from public, anon, authenticated;
revoke execute on function public.team_badges(), public.team_set_showcase(text[]),
                           public.badge_give(uuid, text), public.binder_tick(text, text, boolean) from public, anon;
grant  execute on function public.team_badges(), public.team_set_showcase(text[]),
                           public.badge_give(uuid, text), public.binder_tick(text, text, boolean) to authenticated;

commit;

-- Check
select 'Portal 105 ready: new badges' as result,
       (select count(*) from private.binder_finished) as binder_training_complete;
