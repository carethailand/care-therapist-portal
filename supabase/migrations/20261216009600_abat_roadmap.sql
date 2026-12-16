-- (keep) Portal 096 – ABAT roadmap, 15 h supervised fieldwork, ABAT certification badge
--
-- Run AFTER 095. Songg's plan (2026-12-16, from the "Task Analysis to become ABAT" sheet):
--
--   * ABAT roadmap: the steps from the course to QABA certification, then what keeps
--     the certification going (monthly log, CEUs, renewal every 2 years).
--     Each step can carry a link to its QABA form (pasted in the Portal, never in code).
--   * Who sees a roadmap: the person (ABAT learners with an active or passed ABAT course,
--     and everyone on the ABAT track), their contracted ABAT supervisors, all
--     supervisors and Admin / Portal manager (same rule as the ABAT hours, Portal 073/074).
--   * Who ticks: the person ticks a step. A step marked "needs supervisor" is then
--     confirmed by one of their contracted ABAT supervisors (or sent back).
--   * Who edits the steps and form links: Admin, Portal manager and supervisors.
--   * 15 h supervised fieldwork (before the exam): the person logs date, activity
--     (QABA's list) and hours; their contracted supervisor confirms each line.
--     Case codes only in notes. Never a child's name.
--   * Certification date: the person types it themself. The "after" steps open, and
--     the renewal date (2 years later) shows, with a reminder 2 months before.
--     After renewing they type the new date: the "after" ticks start fresh.
--   * Badge + 50 Learning Hub leaves: Admin ticks "ABAT (QABA certified)" in
--     Admin → People → Edit → Certifications (Portal 086), when QABA certifies someone.
--     It gets its own badge key 'abat-cert' (the key 'abat' is already the
--     "ABAT passed" course badge). Catch-up: Admin ticks people already certified.
--
-- Nothing is deleted (a removed step is only switched off). Safe to run again.

begin;

-- 0. Who is on a roadmap ----------------------------------------------------------------------
create or replace function private.abat_on_roadmap(p_who uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.abat_people p where p.therapist_id = p_who)
      or exists (select 1 from public.training_enrollments e
                  where e.therapist_id = p_who and e.program_key = 'abat' and e.status in ('active', 'passed'))
$$;
revoke execute on function private.abat_on_roadmap(uuid) from public, anon;
grant  execute on function private.abat_on_roadmap(uuid) to authenticated;

-- Admin, Portal manager or supervisor: may edit the steps.
create or replace function private.abat_step_editor()
returns boolean
language sql stable security definer
set search_path = ''
as $$ select private.has_any_role(array['admin','supervisor']::public.app_role[]) $$;
revoke execute on function private.abat_step_editor() from public, anon;
grant  execute on function private.abat_step_editor() to authenticated;

-- Is the signed-in person one of this learner's contracted (qualified) ABAT supervisors?
create or replace function private.abat_is_my_learner(p_who uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.abat_contracts c
                   join public.abat_supervisors q on q.therapist_id = c.supervisor_id
                  where c.candidate_id = p_who and c.supervisor_id = private.current_therapist_id())
$$;
revoke execute on function private.abat_is_my_learner(uuid) from public, anon;
grant  execute on function private.abat_is_my_learner(uuid) to authenticated;

-- 1. Tables -----------------------------------------------------------------------------------
create table if not exists public.abat_steps (
  id               uuid primary key default gen_random_uuid(),
  stage            text not null check (stage in ('before', 'after')),
  sort_order       integer not null default 0,
  kind             text not null default 'tick' check (kind in ('course', 'fieldwork', 'tick', 'info', 'hours')),
  title            text not null check (char_length(title) between 1 and 120),
  detail           text check (detail is null or char_length(detail) <= 300),
  needs_supervisor boolean not null default false,
  url              text check (url is null or url ~* '^https?://'),
  active           boolean not null default true,
  updated_by       uuid references public.therapists (id) on delete set null,
  updated_at       timestamptz not null default now()
);

-- One tick per person per step per certification cycle (before-exam steps use 2000-01-01).
create table if not exists public.abat_step_ticks (
  therapist_id  uuid not null references public.therapists (id) on delete restrict,
  step_id       uuid not null references public.abat_steps (id) on delete restrict,
  cycle         date not null default '2000-01-01',
  ticked_at     timestamptz,
  confirmed_at  timestamptz,
  confirmed_by  uuid references public.therapists (id) on delete set null,
  returned_note text check (returned_note is null or char_length(returned_note) <= 300),
  primary key (therapist_id, step_id, cycle)
);

create table if not exists public.abat_fieldwork (
  id            uuid primary key default gen_random_uuid(),
  candidate_id  uuid not null references public.therapists (id) on delete restrict,
  supervisor_id uuid not null references public.therapists (id) on delete restrict,
  held_on       date not null,
  activity      text not null check (activity in ('direct', 'data', 'bip', 'observe', 'roleplay', 'feedback', 'planning')),
  hours         numeric(4,2) not null check (hours > 0 and hours <= 8),
  note          text check (note is null or char_length(note) <= 300),
  confirmed_at  timestamptz,
  returned_note text check (returned_note is null or char_length(returned_note) <= 300),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists abat_fieldwork_cand_idx on public.abat_fieldwork (candidate_id, held_on);
create index if not exists abat_fieldwork_sup_idx  on public.abat_fieldwork (supervisor_id) where confirmed_at is null;

create table if not exists public.abat_certified (
  therapist_id uuid primary key references public.therapists (id) on delete restrict,
  certified_on date not null,
  saved_at     timestamptz not null default now()
);

-- 2. Row Level Security: read only; every change goes through the functions below -----------
alter table public.abat_steps      enable row level security;
alter table public.abat_step_ticks enable row level security;
alter table public.abat_fieldwork  enable row level security;
alter table public.abat_certified  enable row level security;

drop policy if exists "abat_steps: roadmap read" on public.abat_steps;
create policy "abat_steps: roadmap read" on public.abat_steps for select to authenticated
  using ((select private.hours_team()) or (select private.abat_on_roadmap(private.current_therapist_id())));

drop policy if exists "abat_step_ticks: own or team" on public.abat_step_ticks;
create policy "abat_step_ticks: own or team" on public.abat_step_ticks for select to authenticated
  using ((select private.abat_can_read(therapist_id)));

drop policy if exists "abat_fieldwork: own or team" on public.abat_fieldwork;
create policy "abat_fieldwork: own or team" on public.abat_fieldwork for select to authenticated
  using (candidate_id = (select private.current_therapist_id()) or supervisor_id = (select private.current_therapist_id())
         or (select private.hours_team()));

drop policy if exists "abat_certified: own or team" on public.abat_certified;
create policy "abat_certified: own or team" on public.abat_certified for select to authenticated
  using ((select private.abat_can_read(therapist_id)));

revoke all on public.abat_steps, public.abat_step_ticks, public.abat_fieldwork, public.abat_certified from anon, authenticated;
grant select on public.abat_steps, public.abat_step_ticks, public.abat_fieldwork, public.abat_certified to authenticated;

-- 3. First steps, from Songg's sheet (only when the list is empty). Form links are added in the Portal.
do $$
begin
  if exists (select 1 from public.abat_steps) then return; end if;
  insert into public.abat_steps (stage, sort_order, kind, title, detail, needs_supervisor) values
    ('before', 10, 'course',    'Complete the 40-hour ABAT course', 'Ticked by itself when you pass CARE''s ABAT course.', false),
    ('before', 20, 'fieldwork', '15 hours of supervised fieldwork', 'Log each session below. Your ABAT supervisor confirms it.', true),
    ('before', 30, 'tick',      'Competency Assessment', 'Done with your ABAT supervisor.', true),
    ('before', 40, 'tick',      'Fieldwork Verification form', 'Your ABAT supervisor signs it.', true),
    ('before', 50, 'tick',      'Sign the Agreement to Certification Terms', null, false),
    ('before', 60, 'tick',      'Check you''re eligible for ABAT', 'Use the checklist before you book the QABA exam.', false),
    ('after',  10, 'hours',     'Monthly Supervision Log', 'Every month. Use QABA''s form: My ABAT hours adds up your hours and prints them for the log.', true),
    ('after',  20, 'info',      'Group supervision agenda', 'Use it when you have group supervision.', true),
    ('after',  30, 'tick',      '12 CEUs (at least 1 in ethics)', 'Within each 2-year cycle. Keep your CEU certificates.', false),
    ('after',  40, 'tick',      'Renewal checklist', 'Go through it before you renew.', false),
    ('after',  50, 'tick',      'Renewal form (every 2 years)', 'Your ABAT supervisor signs it.', true);
end $$;

-- 4. Read one person's roadmap ----------------------------------------------------------------
-- null when the caller may not see it, or the person isn't on a roadmap.
create or replace function public.abat_roadmap(p_who uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_cert date;
  v_cycle date;
begin
  if p_who is null or not private.abat_can_read(p_who) or not private.abat_on_roadmap(p_who) then return null; end if;
  select certified_on into v_cert from public.abat_certified where therapist_id = p_who;
  v_cycle := coalesce(v_cert, '2000-01-01'::date);
  return jsonb_build_object(
    'id', p_who,
    'name', (select coalesce(t.nickname, t.full_name) from public.therapists t where t.id = p_who),
    'own', p_who = private.current_therapist_id(),
    'can_confirm', private.abat_is_my_learner(p_who),
    'can_edit', private.abat_step_editor(),
    'certified_on', v_cert,
    'renew_by', (v_cert + interval '2 years')::date,
    'course_done', exists (select 1 from public.training_enrollments e
                            where e.therapist_id = p_who and e.program_key = 'abat' and e.status = 'passed'),
    'fw_confirmed', coalesce((select sum(f.hours) from public.abat_fieldwork f where f.candidate_id = p_who and f.confirmed_at is not null), 0),
    'fw_waiting',   coalesce((select sum(f.hours) from public.abat_fieldwork f where f.candidate_id = p_who and f.confirmed_at is null and f.returned_note is null), 0),
    'supervisors', coalesce((select jsonb_agg(jsonb_build_object('id', st.id, 'full_name', st.full_name, 'nickname', st.nickname))
                              from public.abat_contracts c
                              join public.abat_supervisors q on q.therapist_id = c.supervisor_id
                              join public.therapists st on st.id = c.supervisor_id
                             where c.candidate_id = p_who), '[]'::jsonb),
    'steps', coalesce((select jsonb_agg(jsonb_build_object(
                 'id', s.id, 'stage', s.stage, 'sort_order', s.sort_order, 'kind', s.kind, 'title', s.title,
                 'detail', s.detail, 'needs_supervisor', s.needs_supervisor, 'url', s.url,
                 'ticked_at', k.ticked_at, 'confirmed_at', k.confirmed_at, 'returned_note', k.returned_note,
                 'confirmed_by', (select coalesce(t.nickname, t.full_name) from public.therapists t where t.id = k.confirmed_by))
               order by s.stage desc, s.sort_order, s.title)
               from public.abat_steps s
               left join public.abat_step_ticks k
                 on k.step_id = s.id and k.therapist_id = p_who
                and k.cycle = case when s.stage = 'after' then v_cycle else '2000-01-01'::date end
              where s.active), '[]'::jsonb));
end $$;

-- 5. The person ticks a step (or unticks one that isn't confirmed yet) ------------------------
create or replace function public.abat_step_tick(p_step uuid, p_on boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := private.current_therapist_id();
  v_s public.abat_steps;
  v_cycle date := '2000-01-01';
  v_k public.abat_step_ticks;
begin
  if not private.abat_on_roadmap(v_me) then raise exception 'You are not on the ABAT roadmap.'; end if;
  select * into v_s from public.abat_steps where id = p_step and active;
  if not found or v_s.kind <> 'tick' then raise exception 'This step can''t be ticked by hand.'; end if;
  if v_s.stage = 'after' then
    select certified_on into v_cycle from public.abat_certified where therapist_id = v_me;
    if v_cycle is null then raise exception 'These steps open after you add your QABA certification date.'; end if;
  end if;
  select * into v_k from public.abat_step_ticks where therapist_id = v_me and step_id = p_step and cycle = v_cycle for update;
  if coalesce(p_on, false) then
    insert into public.abat_step_ticks (therapist_id, step_id, cycle, ticked_at)
    values (v_me, p_step, v_cycle, now())
    on conflict (therapist_id, step_id, cycle) do update
      set ticked_at = now(), returned_note = null
      where public.abat_step_ticks.confirmed_at is null;
  else
    if v_k.confirmed_at is not null then raise exception 'Your supervisor already confirmed this. Ask them to undo it first.'; end if;
    update public.abat_step_ticks set ticked_at = null, returned_note = null
     where therapist_id = v_me and step_id = p_step and cycle = v_cycle;
  end if;
end $$;

-- 6. A contracted supervisor confirms a step, sends it back, or undoes a confirm -------------
create or replace function public.abat_step_confirm(p_who uuid, p_step uuid, p_ok boolean, p_note text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_s public.abat_steps;
  v_cycle date := '2000-01-01';
begin
  if not private.abat_is_my_learner(p_who) then raise exception 'Only their contracted ABAT supervisor can confirm this.'; end if;
  select * into v_s from public.abat_steps where id = p_step;
  if not found or v_s.kind <> 'tick' or not v_s.needs_supervisor then raise exception 'This step doesn''t need a supervisor.'; end if;
  if v_s.stage = 'after' then
    select certified_on into v_cycle from public.abat_certified where therapist_id = p_who;
    if v_cycle is null then raise exception 'They haven''t added their QABA certification date yet.'; end if;
  end if;
  if coalesce(p_ok, false) then
    update public.abat_step_ticks set confirmed_at = now(), confirmed_by = private.current_therapist_id(), returned_note = null
     where therapist_id = p_who and step_id = p_step and cycle = v_cycle and ticked_at is not null;
    if not found then raise exception 'They haven''t ticked this step yet.'; end if;
  else
    update public.abat_step_ticks set confirmed_at = null, confirmed_by = null, ticked_at = null,
           returned_note = coalesce(nullif(trim(p_note), ''), 'Sent back by your supervisor.')
     where therapist_id = p_who and step_id = p_step and cycle = v_cycle;
  end if;
end $$;

-- 7. Certification date (the person themself) --------------------------------------------------
create or replace function public.abat_set_certified(p_on date)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_me uuid := private.current_therapist_id();
begin
  if not private.abat_on_roadmap(v_me) then raise exception 'You are not on the ABAT roadmap.'; end if;
  if p_on is null then
    delete from public.abat_certified where therapist_id = v_me;   -- a date typed by mistake; ticks stay with their cycle
    return;
  end if;
  if p_on > private.bkk_today() then raise exception 'Pick a date up to today.'; end if;
  if p_on < date '2015-01-01' then raise exception 'That date looks too early.'; end if;
  insert into public.abat_certified (therapist_id, certified_on) values (v_me, p_on)
  on conflict (therapist_id) do update set certified_on = excluded.certified_on, saved_at = now();
end $$;

-- 8. Supervised fieldwork lines -----------------------------------------------------------------
create or replace function public.abat_fw_save(p_id uuid, p_supervisor uuid, p_on date, p_activity text, p_hours numeric, p_note text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me  uuid := private.current_therapist_id();
  v_row public.abat_fieldwork;
  v_id  uuid;
begin
  if not private.abat_on_roadmap(v_me) then raise exception 'You are not on the ABAT roadmap.'; end if;
  if p_on is null or p_on > private.bkk_today() then raise exception 'Pick a date up to today.'; end if;
  if p_hours is null or p_hours <= 0 or p_hours > 8 then raise exception 'Hours must be more than 0 and at most 8.'; end if;
  if p_activity is null or p_activity not in ('direct', 'data', 'bip', 'observe', 'roleplay', 'feedback', 'planning') then
    raise exception 'Pick what you did.';
  end if;
  if not exists (select 1 from public.abat_contracts c join public.abat_supervisors q on q.therapist_id = c.supervisor_id
                  where c.candidate_id = v_me and c.supervisor_id = p_supervisor) then
    raise exception 'That supervisor is not one of your contracted ABAT supervisors. Ask Admin.';
  end if;
  if exists (select 1 from public.abat_contracts where candidate_id = v_me and supervisor_id = p_supervisor and since > p_on) then
    raise exception 'Fieldwork counts only from the day your contract with this supervisor started.';
  end if;
  if p_id is null then
    insert into public.abat_fieldwork (candidate_id, supervisor_id, held_on, activity, hours, note)
    values (v_me, p_supervisor, p_on, p_activity, round(p_hours, 2), nullif(trim(p_note), ''))
    returning id into v_id;
    return v_id;
  end if;
  select * into v_row from public.abat_fieldwork where id = p_id for update;
  if not found or v_row.candidate_id <> v_me then raise exception 'You can only change your own fieldwork.'; end if;
  if v_row.confirmed_at is not null then raise exception 'This is already confirmed. Ask your supervisor to undo it first.'; end if;
  update public.abat_fieldwork
     set supervisor_id = p_supervisor, held_on = p_on, activity = p_activity, hours = round(p_hours, 2),
         note = nullif(trim(p_note), ''), returned_note = null, updated_at = now()
   where id = p_id;
  return p_id;
end $$;

create or replace function public.abat_fw_delete(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_row public.abat_fieldwork;
begin
  select * into v_row from public.abat_fieldwork where id = p_id;
  if not found then return; end if;
  if v_row.candidate_id <> private.current_therapist_id() then raise exception 'You can only remove your own fieldwork.'; end if;
  if v_row.confirmed_at is not null then raise exception 'This is already confirmed. Ask your supervisor to undo it first.'; end if;
  delete from public.abat_fieldwork where id = p_id;
end $$;

-- p_ok true = confirm; false = undo / send back (p_note = why). Only the supervisor named on the line.
create or replace function public.abat_fw_confirm(p_id uuid, p_ok boolean, p_note text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_row public.abat_fieldwork;
begin
  select * into v_row from public.abat_fieldwork where id = p_id for update;
  if not found or v_row.supervisor_id <> private.current_therapist_id() then
    raise exception 'Only the supervisor named on this line can confirm it.';
  end if;
  if coalesce(p_ok, false) then
    update public.abat_fieldwork set confirmed_at = now(), returned_note = null, updated_at = now() where id = p_id;
  else
    update public.abat_fieldwork set confirmed_at = null,
           returned_note = coalesce(nullif(trim(p_note), ''), 'Sent back by your supervisor.'), updated_at = now()
     where id = p_id;
  end if;
end $$;

create or replace function public.abat_fw_lines(p_who uuid)
returns table (id uuid, supervisor_id uuid, supervisor text, held_on date, activity text, hours numeric, note text,
               confirmed_at timestamptz, returned_note text)
language sql stable security definer
set search_path = ''
as $$
  select f.id, f.supervisor_id, coalesce(t.nickname, t.full_name), f.held_on, f.activity, f.hours, f.note, f.confirmed_at, f.returned_note
  from public.abat_fieldwork f join public.therapists t on t.id = f.supervisor_id
  where f.candidate_id = p_who and private.abat_can_read(p_who)
  order by f.held_on, f.created_at
$$;

-- 9. Waiting for me (contracted supervisor): fieldwork lines + roadmap steps ------------------
create or replace function public.abat_roadmap_to_confirm()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'fieldwork', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'candidate_id', f.candidate_id,
                     'candidate', coalesce(t.nickname, t.full_name), 'held_on', f.held_on, 'activity', f.activity,
                     'hours', f.hours, 'note', f.note) order by coalesce(t.nickname, t.full_name), f.held_on)
                   from public.abat_fieldwork f join public.therapists t on t.id = f.candidate_id
                  where f.supervisor_id = private.current_therapist_id()
                    and f.confirmed_at is null and f.returned_note is null), '[]'::jsonb),
    'steps', coalesce((select jsonb_agg(jsonb_build_object('therapist_id', k.therapist_id, 'step_id', k.step_id,
                     'candidate', coalesce(t.nickname, t.full_name), 'title', s.title, 'ticked_at', k.ticked_at)
                     order by coalesce(t.nickname, t.full_name), s.stage desc, s.sort_order)
                   from public.abat_step_ticks k
                   join public.abat_steps s on s.id = k.step_id and s.active and s.kind = 'tick' and s.needs_supervisor
                   join public.therapists t on t.id = k.therapist_id
                   left join public.abat_certified c on c.therapist_id = k.therapist_id
                  where k.ticked_at is not null and k.confirmed_at is null
                    and k.cycle = case when s.stage = 'after' then coalesce(c.certified_on, '2000-01-01'::date) else '2000-01-01'::date end
                    and private.abat_is_my_learner(k.therapist_id)), '[]'::jsonb))
$$;

-- 10. Team list: everyone on a roadmap with progress (Admin, Portal manager, supervisors) ----
create or replace function public.abat_roadmap_people()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  with ppl as (
    select t.id, t.full_name, t.nickname, c.certified_on,
           (select p.kind from public.abat_people p where p.therapist_id = t.id) as kind
      from public.therapists t
      left join public.abat_certified c on c.therapist_id = t.id
     where t.status <> 'exited' and private.abat_on_roadmap(t.id)
  )
  select case when private.hours_team() then coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'full_name', p.full_name, 'nickname', p.nickname, 'kind', p.kind,
           'certified_on', p.certified_on, 'renew_by', (p.certified_on + interval '2 years')::date,
           'fw_confirmed', coalesce((select sum(f.hours) from public.abat_fieldwork f where f.candidate_id = p.id and f.confirmed_at is not null), 0),
           'before_done', (select count(*) from public.abat_steps s
                            left join public.abat_step_ticks k on k.step_id = s.id and k.therapist_id = p.id and k.cycle = '2000-01-01'
                           where s.active and s.stage = 'before' and s.kind = 'tick'
                             and k.ticked_at is not null and (k.confirmed_at is not null or not s.needs_supervisor))
                          + (case when exists (select 1 from public.abat_steps s where s.active and s.kind = 'course')
                                   and exists (select 1 from public.training_enrollments e where e.therapist_id = p.id and e.program_key = 'abat' and e.status = 'passed')
                                  then 1 else 0 end)
                          + (case when exists (select 1 from public.abat_steps s where s.active and s.kind = 'fieldwork')
                                   and coalesce((select sum(f.hours) from public.abat_fieldwork f where f.candidate_id = p.id and f.confirmed_at is not null), 0) >= 15
                                  then 1 else 0 end),
           'before_total', (select count(*) from public.abat_steps s where s.active and s.stage = 'before' and s.kind in ('tick', 'course', 'fieldwork')))), '[]'::jsonb)
         else null end
  from ppl p
$$;

-- 11. Edit the steps (Admin, Portal manager, supervisors) -------------------------------------
create or replace function public.abat_step_save(p_id uuid, p_stage text, p_kind text, p_title text, p_detail text,
                                                 p_needs_supervisor boolean, p_url text, p_sort integer)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  if not private.abat_step_editor() then raise exception 'Only Admin, the Portal manager and supervisors can edit the roadmap.'; end if;
  if p_stage not in ('before', 'after') then raise exception 'Pick before or after the exam.'; end if;
  if p_kind not in ('course', 'fieldwork', 'tick', 'info', 'hours') then raise exception 'Unknown step type.'; end if;
  if nullif(trim(p_title), '') is null then raise exception 'Give the step a title.'; end if;
  if nullif(trim(p_url), '') is not null and trim(p_url) !~* '^https?://' then raise exception 'The link must start with https://'; end if;
  if p_id is null then
    insert into public.abat_steps (stage, sort_order, kind, title, detail, needs_supervisor, url, updated_by)
    values (p_stage, coalesce(p_sort, 100), p_kind, trim(p_title), nullif(trim(p_detail), ''), coalesce(p_needs_supervisor, false),
            nullif(trim(p_url), ''), private.current_therapist_id())
    returning id into v_id;
    return v_id;
  end if;
  update public.abat_steps
     set stage = p_stage, kind = p_kind, title = trim(p_title), detail = nullif(trim(p_detail), ''),
         needs_supervisor = coalesce(p_needs_supervisor, false), url = nullif(trim(p_url), ''),
         sort_order = coalesce(p_sort, sort_order), updated_by = private.current_therapist_id(), updated_at = now()
   where id = p_id and active;
  if not found then raise exception 'That step is gone. Reload the page.'; end if;
  return p_id;
end $$;

-- Remove = switch off (ticks are kept).
create or replace function public.abat_step_remove(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.abat_step_editor() then raise exception 'Only Admin, the Portal manager and supervisors can edit the roadmap.'; end if;
  update public.abat_steps set active = false, updated_by = private.current_therapist_id(), updated_at = now() where id = p_id;
end $$;

-- 12. ABAT certification badge: its own key, switched on ------------------------------------------
-- The old switched-off row 'abat' was never used (cert_set refuses inactive rows), so it is replaced.
delete from public.certifications c
 where c.key = 'abat' and not exists (select 1 from public.certification_awards a where a.cert_key = c.key);
insert into public.certifications (key, name, leaves, active, sort_order, announce)
values ('abat-cert', 'ABAT (QABA certified)', 50, true, 2, true)
on conflict (key) do update set active = true;

alter table public.badge_gifts drop constraint if exists badge_gifts_badge_key_check;
alter table public.badge_gifts add constraint badge_gifts_badge_key_check
  check (badge_key in ('school-shadow','supporter','stimuli-master','unshakable',
                       'growth-seeker','shining-ray','bip-master','helping-hand',
                       'scheduler','centre-manager','assistant','bcba','abat-cert'));

-- The badge can go on the team card (same as Portal 086, plus abat-cert)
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
             where k !~ '^(probation|longest|newest|year-(1|2|3|4|5|7|10)|senior-training|qcd-training|supervisor|abat|safmeds|(resources|logs|kudos|thanked)-(1|5|8|10|15|18|20|25|30)|school-shadow|supporter|stimuli-master|unshakable|growth-seeker|shining-ray|bip-master|helping-hand-(1|10|30)|scheduler|centre-manager|assistant|explorer|all-set|hours-(100|250|500|750|1000|2000|3000|4000|5000|6000|7000|8000|9000|10000)|bcba|abat-cert)$') then
    raise exception 'Unknown badge.';
  end if;
  if cardinality(v_keys) <> (select count(distinct k) from unnest(v_keys) k) then raise exception 'Pick each badge once.'; end if;
  update public.therapists set showcase = v_keys where id = v_me;
end $$;

-- 13. Who can call what ------------------------------------------------------------------------
revoke execute on function public.abat_roadmap(uuid), public.abat_step_tick(uuid, boolean),
  public.abat_step_confirm(uuid, uuid, boolean, text), public.abat_set_certified(date),
  public.abat_fw_save(uuid, uuid, date, text, numeric, text), public.abat_fw_delete(uuid),
  public.abat_fw_confirm(uuid, boolean, text), public.abat_fw_lines(uuid), public.abat_roadmap_to_confirm(),
  public.abat_roadmap_people(), public.abat_step_save(uuid, text, text, text, text, boolean, text, integer),
  public.abat_step_remove(uuid), public.team_set_showcase(text[])
  from public, anon;
grant execute on function public.abat_roadmap(uuid), public.abat_step_tick(uuid, boolean),
  public.abat_step_confirm(uuid, uuid, boolean, text), public.abat_set_certified(date),
  public.abat_fw_save(uuid, uuid, date, text, numeric, text), public.abat_fw_delete(uuid),
  public.abat_fw_confirm(uuid, boolean, text), public.abat_fw_lines(uuid), public.abat_roadmap_to_confirm(),
  public.abat_roadmap_people(), public.abat_step_save(uuid, text, text, text, text, boolean, text, integer),
  public.abat_step_remove(uuid), public.team_set_showcase(text[])
  to authenticated;

commit;

-- Check: 11 roadmap steps, and the ABAT certification switched on (BCBA + ABAT (QABA certified)).
select (select count(*) from public.abat_steps where active) as roadmap_steps,
       (select string_agg(name || ' ' || leaves || ' leaves' || case when active then '' else ' (off)' end, ', ' order by sort_order)
          from public.certifications) as certifications;
