-- (keep) Portal 084 – ABAT exam lock
--
-- Run AFTER 083. Songg's request (2026-12-10): Admin proctors the ABAT exam on
-- a video call (full-screen share), so the exam must not open by itself when a
-- learner finishes the lessons.
--
-- How it works:
--   * The ABAT exam step gets the setting require_open (other programmes'
--     exams are unchanged). Admin can switch it in Admin → Training content.
--   * The exam stays locked until an Admin (or the Portal manager) clicks
--     "Open exam" for that learner (Training → My trainees → the learner).
--   * One opening = one start. Once started, the exam runs until it is handed
--     in or its own time limit ends (reloading the page carries on). A re-sit
--     needs Admin to open it again. No clock: an opening stays until it is used
--     or Admin clicks "Close exam".
--   * The check is inside exam_start() (the database), not just a hidden button.
--   * Every opening is kept (who opened / closed it, when), never deleted.
-- Safe to run again.

begin;

-- 1. Openings ---------------------------------------------------------------------
create table if not exists public.exam_openings (
  id            uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.training_enrollments (id),
  step_id       uuid not null references public.training_steps (id),
  opened_at     timestamptz not null default now(),
  opened_by     uuid references public.therapists (id),
  closed_at     timestamptz,                 -- used by a start, or closed by Admin
  closed_by     uuid references public.therapists (id),   -- empty when used by a start
  attempt_id    uuid references public.exam_attempts (id)  -- the attempt it was used for
);
create unique index if not exists exam_openings_one_open
  on public.exam_openings (enrollment_id, step_id) where closed_at is null;
create index if not exists exam_openings_enrollment_idx on public.exam_openings (enrollment_id);

alter table public.exam_openings enable row level security;
revoke all on public.exam_openings from anon, authenticated;
grant select on public.exam_openings to authenticated;   -- changes only through exam_set_open()

drop policy if exists "exam_openings: read own or team" on public.exam_openings;
create policy "exam_openings: read own or team" on public.exam_openings
  for select to authenticated using (
    (select private.is_training_team())
    or exists (select 1 from public.training_enrollments e
               where e.id = enrollment_id and e.therapist_id = (select private.current_therapist_id()))
  );

-- 2. The ABAT exam needs Admin to open it (kept as is if Admin already changed it).
update public.training_steps
   set config = coalesce(config, '{}'::jsonb) || '{"require_open": true}'::jsonb
 where program_key = 'abat' and kind = 'exam'
   and not (coalesce(config, '{}'::jsonb) ? 'require_open');

-- 3. Admin opens / closes the exam for one learner ----------------------------------
create or replace function public.exam_set_open(p_enrollment uuid, p_step uuid, p_open boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me   uuid := private.current_therapist_id();
  v_enr  public.training_enrollments;
  v_step public.training_steps;
begin
  if not private.has_any_role(array['admin']::public.app_role[]) then
    raise exception 'Only an admin can open or close the exam.';
  end if;
  select * into v_step from public.training_steps where id = p_step and kind = 'exam';
  if not found then raise exception 'Exam not found.'; end if;
  select * into v_enr from public.training_enrollments where id = p_enrollment;
  if not found or v_enr.program_key <> v_step.program_key then raise exception 'This person is not on this course.'; end if;

  if p_open then
    if v_enr.status <> 'active' then raise exception 'This person''s course is not running.'; end if;
    if exists (select 1 from public.exam_attempts
               where enrollment_id = p_enrollment and step_id = p_step and passed) then
      raise exception 'This person has already passed the exam.';
    end if;
    insert into public.exam_openings (enrollment_id, step_id, opened_by)
    values (p_enrollment, p_step, v_me)
    on conflict (enrollment_id, step_id) where closed_at is null do nothing;
  else
    update public.exam_openings set closed_at = now(), closed_by = v_me
     where enrollment_id = p_enrollment and step_id = p_step and closed_at is null;
  end if;
end $$;

revoke execute on function public.exam_set_open(uuid, uuid, boolean) from public, anon;
grant  execute on function public.exam_set_open(uuid, uuid, boolean) to authenticated;

-- 4. exam_start: the same as before, plus the lock ------------------------------------
create or replace function public.exam_start(p_step uuid)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me    uuid := private.current_therapist_id();
  v_step  public.training_steps;
  v_enr   public.training_enrollments;
  v_att   public.exam_attempts;
  v_used  integer;
  v_max   integer;
  v_wait  integer;
  v_last  timestamptz;
  v_paper jsonb;
  v_data  private.exam_attempt_data;
  v_open  public.exam_openings;
begin
  if v_me is null then raise exception 'Please sign in again.'; end if;

  select * into v_step from public.training_steps where id = p_step and kind = 'exam';
  if not found then raise exception 'Exam not found.'; end if;

  select * into v_enr from public.training_enrollments
   where therapist_id = v_me and program_key = v_step.program_key and status = 'active'
   order by created_at desc limit 1;
  if not found then raise exception 'You are not enrolled in this programme.'; end if;

  select * into v_att from public.exam_attempts
   where enrollment_id = v_enr.id and step_id = p_step and status = 'in_progress'
   order by started_at desc limit 1;

  if found then
    if now() > v_att.deadline + interval '2 minutes' then
      return private.exam_grade(v_att.id) || jsonb_build_object('expired', true);
    end if;
  else
    -- Course policies agreed?
    if exists (select 1 from public.training_steps s
               where s.program_key = v_step.program_key and s.kind = 'agree'
                 and not exists (select 1 from public.training_step_done d
                                 where d.enrollment_id = v_enr.id and d.step_id = s.id)) then
      raise exception 'Please read and agree to the course policies first.';
    end if;

    -- All modules finished?
    if coalesce((v_step.config ->> 'require_modules')::boolean, false)
       and exists (select 1 from public.training_items i
                   join public.training_steps s on s.id = i.step_id
                   where s.program_key = v_step.program_key and s.kind = 'learn'
                     and not exists (select 1 from public.training_item_done d
                                     where d.enrollment_id = v_enr.id and d.item_id = i.id)) then
      raise exception 'Please finish all the course modules first.';
    end if;

    -- Still inside the finish-by date? (Bangkok calendar day)
    if v_enr.due_on is not null and (now() at time zone 'Asia/Bangkok')::date > v_enr.due_on then
      raise exception 'The finish date (%) has passed. Please ask your supervisor or an admin for an extension.',
        to_char(v_enr.due_on, 'DD Mon YYYY');
    end if;

    -- Attempts left?
    select count(*), max(submitted_at) into v_used, v_last from public.exam_attempts
     where enrollment_id = v_enr.id and step_id = p_step;
    v_max := coalesce((v_step.config ->> 'max_attempts')::int, 1);
    if v_used >= v_max + v_enr.extra_attempts then
      raise exception 'You have used all your attempts for this exam.';
    end if;

    -- Waiting time between attempts
    v_wait := coalesce((v_step.config ->> 'retake_wait_days')::int, 0);
    if v_last is not null and v_wait > 0 and now() < v_last + make_interval(days => v_wait) then
      raise exception 'You can re-sit the exam from %.',
        to_char((v_last + make_interval(days => v_wait)) at time zone 'Asia/Bangkok', 'DD Mon YYYY, HH24:MI');
    end if;

    -- Locked until an admin opens it (Portal 084: ABAT exam, proctored on a video call).
    -- Each opening is good for one start.
    if coalesce((v_step.config ->> 'require_open')::boolean, false) then
      select * into v_open from public.exam_openings
       where enrollment_id = v_enr.id and step_id = p_step and closed_at is null
       order by opened_at desc limit 1
       for update;
      if not found then
        raise exception 'The exam is locked. An admin opens it for you at the start of your exam video call.';
      end if;
    end if;

    if not exists (select 1 from private.exam_questions where step_id = p_step and active) then
      raise exception 'This exam has no questions yet.';
    end if;

    insert into public.exam_attempts (enrollment_id, step_id, deadline)
    values (v_enr.id, p_step,
            now() + make_interval(mins => coalesce((v_step.config ->> 'time_limit_min')::int, 120)))
    returning * into v_att;

    -- Use up the opening (a re-sit needs a new one).
    if v_open.id is not null then
      update public.exam_openings set closed_at = now(), attempt_id = v_att.id where id = v_open.id;
    end if;

    select jsonb_agg(jsonb_build_object(
             'q', q.id,
             'o', (select jsonb_agg(i order by random())
                   from generate_series(0, jsonb_array_length(q.options) - 1) as i))
           order by random())
      into v_paper
    from private.exam_questions q
    where q.step_id = p_step and q.active;

    insert into private.exam_attempt_data (attempt_id, paper) values (v_att.id, v_paper);
  end if;

  select * into v_data from private.exam_attempt_data where attempt_id = v_att.id;

  return jsonb_build_object(
    'attempt_id', v_att.id,
    'deadline',   v_att.deadline,
    'server_now', now(),
    'answers',    v_data.answers,
    'questions', (
      select jsonb_agg(jsonb_build_object(
               'id', q.id, 'type', q.type, 'prompt', q.prompt, 'points', q.points,
               'options', (select jsonb_agg(jsonb_build_object('i', o.v::int, 'text', q.options ->> (o.v::int))
                                            order by o.n)
                           from jsonb_array_elements_text(p.e -> 'o') with ordinality as o(v, n)))
             order by p.n)
      from jsonb_array_elements(v_data.paper) with ordinality as p(e, n)
      join private.exam_questions q on q.id = (p.e ->> 'q')::uuid
    )
  );
end $$;

revoke execute on function public.exam_start(uuid) from public, anon;
grant  execute on function public.exam_start(uuid) to authenticated;

commit;

-- Check: the ABAT exam should say require_open = true; other exams unchanged.
select program_key, title, config ->> 'require_open' as admin_opens_exam
  from public.training_steps
 where kind = 'exam'
 order by program_key;
