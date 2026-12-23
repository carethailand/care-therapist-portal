-- (keep) Portal 100 – QCD goals list + Recommendations
--
-- Run AFTER 099, then publish Q93 straight away. Songg's request (from therapist feedback):
--   * Goals are now a list. At each QCD session every open goal gets a tick:
--     "Achieved" or "Continue" (continued goals come back at the next session).
--     The scorer can add one or more new goals.
--   * Achieved goals stay on a list. Goals are kept when the year is closed
--     (closing a year deletes the QCD sessions, not the goals).
--   * A "Recommendations" box per session (kept in the session's notes). The person and the
--     QCD team see it with the session; it is taken out of the year report here.
--   * First run only: the "New goals" text of each person's latest session becomes their
--     first open goal, as one goal.
--   * Who sees goals: the person (their own), QCD, supervisors, Admin / Portal manager.
--     Who writes: QCD and supervisors, by saving a session (same rule as before).
-- The two goal tables are in the locked "private" schema: the app reads them only through
-- the functions below. No existing session is changed. Safe to run again.
-- Don't run 045, 048, 071 or 088 again afterwards.

begin;

-- 1. Goals, and the tick each goal got in each session --------------------------------------
-- set_in / record_id point to a session but are not linked, so goals outlive a closed year.
do $$
begin
  if to_regclass('private.sv_goals') is null then
    create table private.sv_goals (
      id           uuid primary key default gen_random_uuid(),
      therapist_id uuid not null references public.therapists (id) on delete cascade,
      text         text not null check (char_length(btrim(text)) between 1 and 1500),
      set_on       date not null,
      set_in       uuid,
      set_by       uuid references public.therapists (id) on delete set null,
      seq          bigint generated always as identity
    );
    create index sv_goals_person on private.sv_goals (therapist_id, set_on);
    create index sv_goals_session on private.sv_goals (set_in);

    -- the latest session of each person: its "New goals" text = their first open goal
    insert into private.sv_goals (therapist_id, text, set_on, set_in, set_by)
    select l.therapist_id, left(btrim(l.notes ->> 'new_goals'), 1500), l.held_on, l.id, l.recorded_by
    from (select distinct on (r.therapist_id) r.*
            from public.sv_records r where r.form_key = 'qcd'
           order by r.therapist_id, r.held_on desc, r.recorded_at desc) l
    where nullif(btrim(coalesce(l.notes ->> 'new_goals', '')), '') is not null;
  end if;
end $$;

create table if not exists private.sv_goal_marks (
  goal_id    uuid not null references private.sv_goals (id) on delete cascade,
  record_id  uuid not null,
  mark       text not null check (mark in ('achieved', 'continue')),
  marked_on  date not null,
  created_at timestamptz not null default now(),
  primary key (goal_id, record_id)
);
create index if not exists sv_goal_marks_session on private.sv_goal_marks (record_id);
create unique index if not exists sv_goal_marks_once on private.sv_goal_marks (goal_id) where mark = 'achieved';

alter table private.sv_goals enable row level security;
alter table private.sv_goal_marks enable row level security;
revoke all on private.sv_goals, private.sv_goal_marks from public, anon, authenticated;

-- 2. Read: one person's goals (the person themselves, or the QCD team) -----------------------
create or replace function public.sv_goals(p_who uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', g.id, 'text', g.text, 'set_on', g.set_on, 'set_in', g.set_in, 'by', private.onb_name(g.set_by),
           'continued', coalesce((select jsonb_agg(m.marked_on order by m.marked_on) from private.sv_goal_marks m
                                   where m.goal_id = g.id and m.mark = 'continue'), '[]'::jsonb),
           'achieved_on', (select m.marked_on from private.sv_goal_marks m where m.goal_id = g.id and m.mark = 'achieved'))
           order by g.set_on, g.seq), '[]'::jsonb)
  from private.sv_goals g
  where g.therapist_id = p_who
    and (p_who = private.current_therapist_id() or private.sv_team())
$$;

-- One session as JSON: now also its goal ticks and the goals set in it.
create or replace function private.sv_rec_json(r public.sv_records)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
           'id', r.id, 'form_key', r.form_key, 'form_version', r.form_version, 'level', r.level,
           'held_on', r.held_on, 'case_code', r.case_code, 'scores', r.scores, 'sections', r.sections,
           'total', r.total, 'notes', r.notes, 'tallies', r.tallies, 'recorded_by', r.recorded_by,
           'recorder', private.onb_name(r.recorded_by), 'recorded_at', r.recorded_at,
           'therapist_id', r.therapist_id, 'accepted_at', r.accepted_at, 'accepted_legacy', r.accepted_legacy,
           'goal_marks', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'text', g.text, 'set_on', g.set_on, 'mark', m.mark)
                                                    order by g.set_on, g.seq)
                                     from private.sv_goal_marks m join private.sv_goals g on g.id = m.goal_id
                                    where m.record_id = r.id), '[]'::jsonb),
           'goals_new', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'text', g.text) order by g.seq)
                                    from private.sv_goals g where g.set_in = r.id), '[]'::jsonb))
$$;

-- 3. Save the goals of one session (called only by sv_record_save) ----------------------------
--    p_goals = { marks: [{id, mark}], new: [{id?, text}] }
create or replace function private.sv_goals_apply(p_rec uuid, p_who uuid, p_on date, p_me uuid, p_is_new boolean, p_goals jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_need uuid[]; v_got uuid[]; v_keep uuid[] := '{}'; x jsonb; v_text text; v_gid uuid; v_was text;
begin
  if jsonb_typeof(p_goals) <> 'object' or jsonb_typeof(coalesce(p_goals -> 'marks', '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_goals -> 'new', '[]'::jsonb)) <> 'array'
     or jsonb_array_length(coalesce(p_goals -> 'new', '[]'::jsonb)) > 20 then
    raise exception 'The goals look wrong. Refresh and try again.';
  end if;

  -- lock this person's goals, so two people saving at once can't tick the same goal twice
  perform 1 from private.sv_goals g where g.therapist_id = p_who order by g.id for update;

  -- which goals must be ticked: a new session = every goal still open on that date;
  -- an edited session = the goals that were ticked in it
  if p_is_new then
    select coalesce(array_agg(g.id), '{}') into v_need from private.sv_goals g
     where g.therapist_id = p_who and g.set_on <= p_on
       and not exists (select 1 from private.sv_goal_marks m where m.goal_id = g.id and m.mark = 'achieved');
  else
    select coalesce(array_agg(m.goal_id), '{}') into v_need from private.sv_goal_marks m where m.record_id = p_rec;
  end if;
  select coalesce(array_agg((e ->> 'id')::uuid), '{}') into v_got
    from jsonb_array_elements(coalesce(p_goals -> 'marks', '[]'::jsonb)) e;
  if not (v_need <@ v_got) then raise exception 'Tick "Achieved" or "Continue" for every previous goal. If you don''t see one, go back and open the session again.'; end if;
  if not (v_got <@ v_need) then raise exception 'The goals have changed since you opened this. Go back and open the session again.'; end if;

  for x in select * from jsonb_array_elements(coalesce(p_goals -> 'marks', '[]'::jsonb)) loop
    v_gid := (x ->> 'id')::uuid;
    if coalesce(x ->> 'mark', '') not in ('achieved', 'continue') then raise exception 'Tick "Achieved" or "Continue" for every previous goal.'; end if;
    select m.mark into v_was from private.sv_goal_marks m where m.goal_id = v_gid and m.record_id = p_rec;
    if v_was = 'continue' and x ->> 'mark' = 'achieved' and exists (
         select 1 from private.sv_goal_marks o join private.sv_goal_marks me on me.goal_id = o.goal_id and me.record_id = p_rec
          where o.goal_id = v_gid and o.record_id <> p_rec and o.created_at > me.created_at) then
      raise exception 'A later session already ticked this goal, so it stays "Continue" here.';
    end if;
    insert into private.sv_goal_marks (goal_id, record_id, mark, marked_on)
    values (v_gid, p_rec, x ->> 'mark', p_on)
    on conflict (goal_id, record_id) do update set mark = excluded.mark, marked_on = excluded.marked_on;
  end loop;

  -- new goals: add, reword, or take out the ones set in this session
  for x in select * from jsonb_array_elements(coalesce(p_goals -> 'new', '[]'::jsonb)) loop
    v_text := btrim(coalesce(x ->> 'text', ''));
    continue when v_text = '';
    if char_length(v_text) > 1500 then raise exception 'A goal is too long.'; end if;
    if nullif(x ->> 'id', '') is not null then
      update private.sv_goals set text = v_text, set_on = p_on
       where id = (x ->> 'id')::uuid and set_in = p_rec returning id into v_gid;
      if v_gid is null then raise exception 'The goals have changed since you opened this. Go back and open the session again.'; end if;
    else
      insert into private.sv_goals (therapist_id, text, set_on, set_in, set_by)
      values (p_who, v_text, p_on, p_rec, p_me) returning id into v_gid;
    end if;
    v_keep := v_keep || v_gid;
  end loop;
  if exists (select 1 from private.sv_goals g join private.sv_goal_marks m on m.goal_id = g.id
              where g.set_in = p_rec and not (g.id = any (v_keep))) then
    raise exception 'A goal from this session was already ticked in a later session, so it can''t be removed.';
  end if;
  delete from private.sv_goals g where g.set_in = p_rec and not (g.id = any (v_keep));
end $$;

-- 4. Save a session (same rules as Portal 088, plus p_goals) ------------------------------------
drop function if exists public.sv_record_save(uuid, uuid, date, text, text, jsonb, jsonb, jsonb);
drop function if exists public.sv_record_save(uuid, uuid, date, text, text, jsonb, jsonb, jsonb, jsonb);
create function public.sv_record_save(p_id uuid, p_who uuid, p_held_on date, p_case text,
                                                 p_level text, p_scores jsonb, p_notes jsonb, p_tallies jsonb default null,
                                      p_goals jsonb default null)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := private.current_therapist_id();
  v_ver integer; v_body jsonb; v_calc jsonb; v_id uuid;
  v_case text := nullif(upper(btrim(coalesce(p_case, ''))), '');
  v_old public.sv_records;
  k text; v jsonb; v_max integer; v_keys text[];
begin
  if not private.has_exact_role(array['qcd','supervisor']::public.app_role[]) then
    raise exception 'Only QCD and supervisors can record a QCD session.';
  end if;
  if p_who = v_me then raise exception 'Ask another QCD or supervisor to score your own session.'; end if;
  if p_level not in ('junior','senior','supervisor') then raise exception 'Choose the level.'; end if;
  if p_held_on is null or p_held_on > (now() at time zone 'Asia/Bangkok')::date then raise exception 'Choose the session date (not in the future).'; end if;
  if v_case is not null and v_case !~ '^[A-Z]{3}$' then raise exception 'Case code: 3 letters (e.g. ABC), never a name.'; end if;
  if not exists (select 1 from public.therapists t where t.id = p_who and t.status <> 'exited' and t.track = 'care_hire') then
    raise exception 'Person not found.';
  end if;

  if p_id is not null then
    select * into v_old from public.sv_records where id = p_id;
    if not found then raise exception 'Session not found.'; end if;
    if v_old.recorded_by <> v_me and not private.has_exact_role(array['supervisor']::public.app_role[]) then
      raise exception 'Only the person who recorded it (or a supervisor) can change it.';
    end if;
    v_ver := v_old.form_version;           -- keep the checklist it was scored with
  else
    select version into v_ver from public.sv_forms where key = 'qcd';
  end if;
  select body into v_body from public.sv_form_versions where form_key = 'qcd' and version = v_ver;

  -- every score must be an item for this level, 0..max or "na"
  v_max := coalesce((v_body #>> '{scale,max}')::integer, 3);
  select array_agg(i ->> 'key') into v_keys
  from jsonb_array_elements(v_body -> 'sections') s, jsonb_array_elements(s -> 'items') i
  where (i -> 'levels') ? p_level;
  if v_keys is null then raise exception 'This checklist has no items for this level yet.'; end if;
  for k, v in select * from jsonb_each(coalesce(p_scores, '{}'::jsonb)) loop
    if not (k = any (v_keys)) then raise exception 'A score doesn''t match the checklist. Refresh and try again.'; end if;
    if not ((jsonb_typeof(v) = 'number' and (v #>> '{}')::numeric in (0,1,2,3,4) and (v #>> '{}')::numeric <= v_max)
            or (jsonb_typeof(v) = 'string' and v #>> '{}' = 'na')) then
      raise exception 'Scores are 0 to % or N/A.', v_max;
    end if;
  end loop;
  if (select count(*) from jsonb_object_keys(coalesce(p_scores, '{}'::jsonb))) = 0 then raise exception 'Score at least one item.'; end if;
  -- raw tallies: { item: { c: correct, n: chances } }, 0..200, c <= n
  for k, v in select * from jsonb_each(coalesce(p_tallies, '{}'::jsonb)) loop
    if not (k = any (v_keys)) then raise exception 'A tally doesn''t match the checklist. Refresh and try again.'; end if;
    if jsonb_typeof(v) <> 'object' or coalesce(jsonb_typeof(v -> 'c'), '') <> 'number' or coalesce(jsonb_typeof(v -> 'n'), '') <> 'number'
       or (v ->> 'c')::numeric < 0 or (v ->> 'n')::numeric > 200 or (v ->> 'c')::numeric > (v ->> 'n')::numeric
       or (v ->> 'c')::numeric <> floor((v ->> 'c')::numeric) or (v ->> 'n')::numeric <> floor((v ->> 'n')::numeric) then
      raise exception 'Tallies look wrong. Refresh and try again.';
    end if;
  end loop;

  v_calc := private.sv_score(v_body, p_level, p_scores);
  if p_id is null then
    insert into public.sv_records (form_key, form_version, therapist_id, level, held_on, case_code, scores, tallies, sections, total, notes, recorded_by)
    values ('qcd', v_ver, p_who, p_level, p_held_on, v_case, p_scores, coalesce(p_tallies, '{}'::jsonb), v_calc -> 'sections', (v_calc ->> 'total')::numeric,
            coalesce(p_notes, '{}'::jsonb), v_me)
    returning id into v_id;
  else
    update public.sv_records
       set level = p_level, held_on = p_held_on, case_code = v_case, scores = p_scores, tallies = coalesce(p_tallies, '{}'::jsonb),
           sections = v_calc -> 'sections', total = (v_calc ->> 'total')::numeric,
           notes = coalesce(p_notes, '{}'::jsonb), updated_at = now(),
           accepted_at = null, accepted_legacy = false          -- changed score: the person accepts again
     where id = p_id
    returning id into v_id;
  end if;

  -- goals: tick the previous ones, add the new ones (Portal 100)
  if p_goals is not null then
    perform private.sv_goals_apply(v_id, coalesce(v_old.therapist_id, p_who), p_held_on, v_me, p_id is null, p_goals);
  elsif p_id is null and nullif(btrim(coalesce(p_notes ->> 'new_goals', '')), '') is not null then
    -- a page opened before this update still sends its new goals as text: keep them as one goal
    insert into private.sv_goals (therapist_id, text, set_on, set_in, set_by)
    values (p_who, left(btrim(p_notes ->> 'new_goals'), 1500), p_held_on, v_id, v_me);
  end if;
  return v_id;
end $$;

-- 5. Remove a session: its ticks go too (an achieved goal opens again), and the goals set in it,
--    unless a later session already ticked them.
create or replace function public.sv_record_delete(p_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.sv_records r
   where r.id = p_id
     and (r.recorded_by = private.current_therapist_id() or private.has_any_role(array['admin','supervisor']::public.app_role[]));
  if not found then raise exception 'Only the person who recorded it, a supervisor or an admin can remove it.'; end if;
  delete from private.sv_goal_marks m where m.record_id = p_id;
  delete from private.sv_goals g where g.set_in = p_id
     and not exists (select 1 from private.sv_goal_marks m where m.goal_id = g.id);
end $$;

-- 6. Year report: the same as Portal 071, without the recommendations ----------------------------
create or replace function public.sv_year_report(p_who uuid, p_year integer)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := private.current_therapist_id();
  y public.sv_yearly; t public.therapists; f public.sv_clinical; s public.sv_year_summaries;
begin
  select * into t from public.therapists where id = p_who;
  if t.id is null then return null; end if;
  select * into y from public.sv_yearly where therapist_id = p_who and year = p_year;
  if not (private.sv_yearly_team() or (p_who = v_me and y.release_end_at is not null)) then
    select * into s from public.sv_year_summaries where therapist_id = p_who and year = p_year;
    if p_who = v_me and s.therapist_id is not null then
      return jsonb_build_object('closed', true, 'summary', to_jsonb(s) - 'closed_by' - 'ioa');
    end if;
    raise exception 'This report isn''t available to you.';
  end if;
  select * into s from public.sv_year_summaries where therapist_id = p_who and year = p_year;
  select * into f from public.sv_clinical where therapist_id = p_who and year = p_year and role = 'final';
  return jsonb_build_object(
    'id', t.id, 'name', coalesce(t.nickname, t.full_name), 'full_name', t.full_name,
    'level', coalesce(f.level, private.sv_level(t.id)),
    'lead', private.onb_name(y.lead_id), 'second', private.onb_name(y.second_id),
    'mid_review_at', y.mid_review_at, 'end_review_at', y.end_review_at,
    'release_mid_at', y.release_mid_at, 'release_end_at', y.release_end_at,
    'signed_at', y.signed_at, 'sign_comment', y.sign_comment,
    'closed', s.therapist_id is not null,
    'summary', case when s.therapist_id is not null then to_jsonb(s) - 'closed_by'
                     - (case when private.sv_yearly_team() then '' else 'ioa' end) end,
    'clinical', case when f.therapist_id is not null then jsonb_build_object('form_version', f.form_version, 'level', f.level,
                  'scores', f.scores, 'sections', f.sections, 'total', f.total, 'notes', f.notes,
                  'ioa', case when private.sv_yearly_team() then f.ioa end) end,
    'admin', coalesce((select jsonb_agg(jsonb_build_object('half', e.half, 'section', e.section, 'form_version', e.form_version,
                  'scores', e.scores, 'average', e.average, 'note', e.note, 'scorer', private.onb_name(e.scored_by))
                  order by e.half, e.section)
                from public.sv_admin_evals e where e.therapist_id = p_who and e.year = p_year), '[]'::jsonb),
    'qcd', coalesce((select jsonb_agg(jsonb_build_object(
                  'id', r.id, 'form_version', r.form_version, 'level', r.level, 'held_on', r.held_on, 'case_code', r.case_code,
                  'scores', r.scores, 'sections', r.sections, 'total', r.total, 'notes', r.notes - 'recommendations', 'tallies', r.tallies,
                  'recorder', private.onb_name(r.recorded_by))
                  order by r.held_on desc, r.recorded_at desc)
                from public.sv_records r where r.therapist_id = p_who and r.form_key = 'qcd'
                  and extract(year from r.held_on) = p_year), '[]'::jsonb));
end $$;

-- 7. Who may call what ------------------------------------------------------------------------------
revoke execute on function public.sv_goals(uuid),
                           public.sv_record_save(uuid, uuid, date, text, text, jsonb, jsonb, jsonb, jsonb) from public, anon;
grant  execute on function public.sv_goals(uuid),
                           public.sv_record_save(uuid, uuid, date, text, text, jsonb, jsonb, jsonb, jsonb) to authenticated;
revoke execute on function private.sv_goals_apply(uuid, uuid, date, uuid, boolean, jsonb),
                           private.sv_rec_json(public.sv_records) from public, anon, authenticated;

commit;

notify pgrst, 'reload schema';

-- Check: how many people have goals now (a first run: one goal per person with a "New goals" text)
select 'Portal 100 ready: QCD goals' as result,
       count(*) as goals, count(distinct therapist_id) as people
from private.sv_goals;
