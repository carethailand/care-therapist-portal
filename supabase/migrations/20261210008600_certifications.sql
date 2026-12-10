-- (keep) Portal 086 – Certifications (BCBA): a badge and one-time Learning Hub leaves
--
-- Run AFTER 085. Songg's request (2026-12-10): people who hold an extra
-- certification (BCBA now; the ABAT certificate later) get a badge and a
-- one-time gift of Learning Hub leaves. It must be fair and repeatable.
--
-- How it works:
--   * public.certifications is the list: name, leaves, active. BCBA = 100 leaves
--     (10 skill points). ABAT = 50 leaves, switched off until ABAT is added to the
--     Certifications box (a later step). Amounts are changed here, in one place.
--   * Only Admin (and the Portal manager) tick a certification, in Admin → People →
--     Edit → Certifications. Nobody can tick their own: another Admin does it.
--   * Ticking gives the badge (it joins the hand-given badges, so staff see it like
--     the others) and the leaves once. Each person can hold each certification once.
--   * Unticking (a mistake) takes the badge and its leaves back, but ONLY while the
--     leaves are not yet spent on skill points. The award is kept in the list as
--     "removed" (nothing is erased), and it can be ticked again later.
--   * Leaves are worked out here in the database only (SAFEGUARDS 14).
--   * Board news is a setting per certification (announce): BCBA is NOT announced (it is held
--     since long ago, so news now would feel like showing off); ABAT stays on the board.
-- Safe to run again.

begin;

-- 1. The list of certifications ------------------------------------------------------------------
create table if not exists public.certifications (
  key        text primary key check (key ~ '^[a-z][a-z0-9-]{1,30}$'),
  name       text not null,
  leaves     integer not null check (leaves between 0 and 1000),
  active     boolean not null default true,    -- false = not yet on the Certifications box
  sort_order integer not null default 0
);
-- Is this badge announced on the CARE board? BCBA no (held for a long time, so it isn't news now),
-- ABAT yes. A new certification starts as "no"; change it with SQL if it should be news.
alter table public.certifications add column if not exists announce boolean not null default false;
alter table public.certifications enable row level security;
revoke all on public.certifications from public, anon, authenticated;
grant select on public.certifications to authenticated;
drop policy if exists "certifications: staff read" on public.certifications;
create policy "certifications: staff read" on public.certifications
  for select to authenticated using ((select private.is_care_staff()));

insert into public.certifications (key, name, leaves, active, sort_order) values
  ('bcba', 'BCBA', 100, true, 1),
  ('abat', 'ABAT certificate', 50, false, 2)
on conflict (key) do nothing;     -- keeps amounts if they were changed later
update public.certifications set announce = true where key = 'abat';   -- ABAT stays on the board news

-- 2. Who has been given what ---------------------------------------------------------------------
create table if not exists public.certification_awards (
  id           uuid primary key default gen_random_uuid(),
  therapist_id uuid not null references public.therapists (id) on delete cascade,
  cert_key     text not null references public.certifications (key),
  leaves       integer not null,                       -- the amount given at the time
  given_by     uuid references public.therapists (id) on delete set null,
  given_at     timestamptz not null default now(),
  removed_at   timestamptz,                            -- set when ticked off again (a mistake)
  removed_by   uuid references public.therapists (id) on delete set null
);
-- One live award per person per certification (a removed one doesn't count)
create unique index if not exists certification_awards_once
  on public.certification_awards (therapist_id, cert_key) where removed_at is null;
alter table public.certification_awards enable row level security;
revoke all on public.certification_awards from public, anon, authenticated;
grant select on public.certification_awards to authenticated;   -- changes only through cert_set()
drop policy if exists "certification_awards: admin read" on public.certification_awards;
create policy "certification_awards: admin read" on public.certification_awards
  for select to authenticated using ((select private.has_any_role(array['admin']::public.app_role[])));

-- 3. New kinds: the BCBA badge and "credential" leaves --------------------------------------------
alter table public.badge_gifts drop constraint if exists badge_gifts_badge_key_check;
alter table public.badge_gifts add constraint badge_gifts_badge_key_check
  check (badge_key in ('school-shadow','supporter','stimuli-master','unshakable',
                       'growth-seeker','shining-ray','bip-master','helping-hand',
                       'scheduler','centre-manager','assistant','bcba'));

alter table public.learning_leaves drop constraint if exists learning_leaves_source_check;
alter table public.learning_leaves add constraint learning_leaves_source_check
  check (source in ('reflection','review','material','bonus','import','safmeds','helping','experience','years','credential'));

-- 4. The BCBA badge can go on the team card ---------------------------------------------------------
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
             where k !~ '^(probation|longest|newest|year-(1|2|3|4|5|7|10)|senior-training|qcd-training|supervisor|abat|safmeds|(resources|logs|kudos|thanked)-(1|5|8|10|15|18|20|25|30)|school-shadow|supporter|stimuli-master|unshakable|growth-seeker|shining-ray|bip-master|helping-hand-(1|10|30)|scheduler|centre-manager|assistant|explorer|all-set|hours-(100|250|500|750|1000|2000|3000|4000|5000|6000|7000|8000|9000|10000)|bcba)$') then
    raise exception 'Unknown badge.';
  end if;
  if cardinality(v_keys) <> (select count(distinct k) from unnest(v_keys) k) then raise exception 'Pick each badge once.'; end if;
  update public.therapists set showcase = v_keys where id = v_me;
end $$;

-- 5. Supervisors can't hand out a certification badge through "Give a badge" ----------------------------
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

-- "Take back" also can't be used on a certification (untick it in the Certifications box instead)
create or replace function public.badge_take_back(p_who uuid, p_key text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.has_any_role(array['admin']::public.app_role[]) then raise exception 'Only admin can take a badge back.'; end if;
  if exists (select 1 from public.certifications c where c.key = p_key) then
    raise exception 'Untick certification badges in Admin → People → Edit → Certifications.';
  end if;
  delete from public.badge_gifts
   where id = (select id from public.badge_gifts where therapist_id = p_who and badge_key = p_key order by given_at desc limit 1);
  if not found then raise exception 'They don''t have this badge.'; end if;
end $$;

-- 6. Read: one person's certifications (Admin only) ----------------------------------------------------
create or replace function public.cert_list(p_who uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not private.has_any_role(array['admin']::public.app_role[]) then raise exception 'Only admin can see this.'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'key', c.key, 'name', c.name, 'leaves', c.leaves, 'active', c.active,
             'given', a.id is not null,
             'given_on', (a.given_at at time zone 'Asia/Bangkok')::date,
             'leaves_given', a.leaves)
           order by c.sort_order, c.name)
      from public.certifications c
      left join public.certification_awards a
        on a.cert_key = c.key and a.therapist_id = p_who and a.removed_at is null), '[]'::jsonb);
end $$;

-- 7. Tick / untick (Admin and Portal manager only) ---------------------------------------------------------
create or replace function public.cert_set(p_who uuid, p_key text, p_on boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := private.current_therapist_id();
  v_c public.certifications;
  v_a public.certification_awards;
  v_award uuid;
begin
  if not private.has_any_role(array['admin']::public.app_role[]) then raise exception 'Only admin can do this.'; end if;
  if p_who = v_me then raise exception 'You can''t change your own certifications. Ask another Admin or the Portal manager.'; end if;
  select * into v_c from public.certifications where key = p_key and active;
  if not found then raise exception 'Unknown certification.'; end if;
  if not exists (select 1 from public.therapists t where t.id = p_who and t.status <> 'exited' and t.track = 'care_hire'
                   and exists (select 1 from public.staff_roles r where r.therapist_id = t.id and r.role <> 'applicant')) then
    raise exception 'Certifications can only be given to CARE staff.';
  end if;

  if coalesce(p_on, false) then
    begin
      insert into public.certification_awards (therapist_id, cert_key, leaves, given_by)
      values (p_who, p_key, v_c.leaves, v_me) returning id into v_award;
    exception when unique_violation then
      raise exception 'They already have this certification.';
    end;
    if v_c.leaves > 0 then
      insert into public.learning_leaves (therapist_id, amount, source, reason, ref_id, given_by)
      values (p_who, v_c.leaves, 'credential', v_c.name || ' certification', v_award, v_me);
    end if;
    insert into public.badge_gifts (therapist_id, badge_key, given_by) values (p_who, p_key, v_me)
    on conflict do nothing;
  else
    select * into v_a from public.certification_awards
     where therapist_id = p_who and cert_key = p_key and removed_at is null for update;
    if not found then raise exception 'They don''t have this certification.'; end if;
    -- lock their hub so nobody spends leaves while we check
    perform 1 from public.learning_profiles where therapist_id = p_who for update;
    if v_a.leaves > 0 and (private.learning_totals(p_who) ->> 'balance')::integer - v_a.leaves < 0 then
      raise exception 'They have already spent these leaves on skill points, so this can''t be undone here.';
    end if;
    delete from public.learning_leaves where therapist_id = p_who and source = 'credential' and ref_id = v_a.id;
    delete from public.badge_gifts where therapist_id = p_who and badge_key = p_key;
    update public.therapists set showcase = array_remove(showcase, p_key) where id = p_who;
    update public.certification_awards set removed_at = now(), removed_by = v_me where id = v_a.id;
  end if;
end $$;

revoke execute on function public.badge_give(uuid, text), public.badge_take_back(uuid, text),
                           public.team_set_showcase(text[]), public.cert_list(uuid), public.cert_set(uuid, text, boolean)
  from public, anon;
grant  execute on function public.badge_give(uuid, text), public.badge_take_back(uuid, text),
                           public.team_set_showcase(text[]), public.cert_list(uuid), public.cert_set(uuid, text, boolean)
  to authenticated;

-- 8. Board news per certification (Songg, 2026-12-10) ------------------------------------------------------
-- A certification with announce = false (BCBA) is still saved (so a badge taken back leaves cleanly)
-- but marked quiet, like old badges: no news, no reactions. ABAT (announce = true) is unchanged.
create or replace function private.badge_sync()
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.badge_awards (therapist_id, badge_key, quiet)
  select k.therapist_id, k.badge_key,
         not exists (select 1 from public.board_people p where p.therapist_id = k.therapist_id)
         or exists (select 1 from public.certifications c where c.key = k.badge_key and not c.announce)
  from private.badge_keys() k
  on conflict (therapist_id, badge_key) do nothing;

  -- A badge that's gone (e.g. taken back) leaves the board, with its reactions
  delete from public.badge_awards
   where id in (select a.id from public.badge_awards a
                  join public.therapists t on t.id = a.therapist_id and t.status <> 'exited' and t.track = 'care_hire'
                  left join private.badge_keys() k on k.therapist_id = a.therapist_id and k.badge_key = a.badge_key
                 where k.therapist_id is null);

  -- Everyone on the staff list is now known to the board
  insert into public.board_people (therapist_id)
  select t.id from public.therapists t
   where t.status <> 'exited' and t.track = 'care_hire'
     and exists (select 1 from public.staff_roles r where r.therapist_id = t.id and r.role <> 'applicant')
  on conflict do nothing;
end $$;
revoke execute on function private.badge_sync() from public, anon;

-- Anything already on the board for a certification that is not announced goes quiet now
update public.badge_awards set quiet = true
 where not quiet and badge_key in (select c.key from public.certifications c where not c.announce);

commit;

-- Check: two certifications (BCBA on, ABAT off for now)
select key, name, leaves, active, announce from public.certifications order by sort_order;
