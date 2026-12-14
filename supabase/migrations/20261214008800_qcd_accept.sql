-- (keep) Portal 088 – QCD scores: the person presses "Accept" (red dot until then)
--
-- Run AFTER 087. Songg's request (2026-12-14):
--   * When someone is given a QCD score, a red dot shows on their Supervision tab.
--   * They open the session (scores + notes) and press Accept. Until then the dot stays.
--   * Everyone who gets QCD sessions (Junior, Senior, QCD) must accept their own.
--   * QCD, supervisors and Admin see "Accepted on <date>" or "Waiting" on each session
--     and a "to accept" count in the team list (same people who already see the sessions).
--   * Scores already recorded when this is run are marked "before Accept existed":
--     no dots on day one, only new scores need Accept.
--   * If a QCD or supervisor edits a session afterwards, the acceptance is cleared and the
--     person must accept the changed score again.
--   * Only the scored person can accept their own session (checked here, in the database).
-- Nothing is deleted. Safe to run again (the old scores are marked only the first time).

begin;

-- 1. Two new columns; the old sessions are marked once --------------------------------
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'sv_records' and column_name = 'accepted_at') then
    alter table public.sv_records add column accepted_at timestamptz;
    alter table public.sv_records add column accepted_legacy boolean not null default false;
    update public.sv_records set accepted_at = now(), accepted_legacy = true where form_key = 'qcd';
  end if;
end $$;

-- 2. One session as JSON (used by sv_records and sv_records_waiting) --------------------
create or replace function private.sv_rec_json(r public.sv_records)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
           'id', r.id, 'form_key', r.form_key, 'form_version', r.form_version, 'level', r.level,
           'held_on', r.held_on, 'case_code', r.case_code, 'scores', r.scores, 'sections', r.sections,
           'total', r.total, 'notes', r.notes, 'tallies', r.tallies, 'recorded_by', r.recorded_by,
           'recorder', private.onb_name(r.recorded_by), 'recorded_at', r.recorded_at,
           'therapist_id', r.therapist_id, 'accepted_at', r.accepted_at, 'accepted_legacy', r.accepted_legacy)
$$;

-- One person's QCD sessions in a year (the person themselves, or the team).
create or replace function public.sv_records(p_who uuid, p_year integer)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(private.sv_rec_json(r) order by r.held_on desc, r.recorded_at desc), '[]'::jsonb)
  from public.sv_records r
  where r.therapist_id = p_who and r.form_key = 'qcd'
    and extract(year from r.held_on) = p_year
    and (p_who = private.current_therapist_id() or private.sv_team())
$$;

-- 3. My sessions waiting for Accept (any year), and how many (the red dot) -------------
create or replace function public.sv_records_waiting()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(private.sv_rec_json(r) order by r.held_on desc, r.recorded_at desc), '[]'::jsonb)
  from public.sv_records r
  where r.therapist_id = private.current_therapist_id() and r.form_key = 'qcd' and r.accepted_at is null
$$;

create or replace function public.sv_accept_count()
returns integer language sql stable security definer set search_path = ''
as $$
  select count(*)::integer from public.sv_records r
  where r.therapist_id = private.current_therapist_id() and r.form_key = 'qcd' and r.accepted_at is null
$$;

-- 4. Accept: only the scored person, only their own session -------------------------------
create or replace function public.sv_record_accept(p_id uuid)
returns timestamptz language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := private.current_therapist_id();
  v_at timestamptz;
begin
  if v_me is null then raise exception 'Please sign in again.'; end if;
  update public.sv_records
     set accepted_at = coalesce(accepted_at, now()),
         accepted_legacy = case when accepted_at is null then false else accepted_legacy end
   where id = p_id and form_key = 'qcd' and therapist_id = v_me
  returning accepted_at into v_at;
  if v_at is null then raise exception 'This session isn''t yours to accept.'; end if;
  return v_at;
end $$;

-- 5. Saving or editing a session clears the acceptance (same rules as before) --------------
create or replace function public.sv_record_save(p_id uuid, p_who uuid, p_held_on date, p_case text,
                                                 p_level text, p_scores jsonb, p_notes jsonb, p_tallies jsonb default null)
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
  return v_id;
end $$;

-- 6. Team list: how many sessions each person still has to accept ---------------------------
drop function if exists public.sv_people(integer);
create function public.sv_people(p_year integer)
returns table (id uuid, full_name text, nickname text, rank text, level text, sessions integer, last_on date,
               last_total numeric, prev_total numeric, flag boolean, waiting integer)
language sql stable security definer set search_path = ''
as $$
  with ppl as (
    select t.id, t.full_name, t.nickname,
           case when exists (select 1 from public.staff_roles r where r.therapist_id = t.id and r.role = 'qcd') then 'qcd'
                when exists (select 1 from public.staff_roles r where r.therapist_id = t.id and r.role = 'senior') then 'senior'
                when exists (select 1 from public.staff_roles r where r.therapist_id = t.id and r.role = 'therapist') then 'therapist'
           end as rank
    from public.therapists t
    where private.sv_team() and t.status <> 'exited' and t.track = 'care_hire'
      and not exists (select 1 from public.staff_roles r where r.therapist_id = t.id and r.role = 'supervisor')
  ), recs as (
    select r.therapist_id, r.held_on, r.total,
           row_number() over (partition by r.therapist_id order by r.held_on desc, r.recorded_at desc) as rn
    from public.sv_records r
    where r.form_key = 'qcd'
  )
  select p.id, p.full_name, p.nickname, p.rank,
         case when p.rank = 'therapist' then 'junior' else 'senior' end,
         (select count(*)::integer from public.sv_records r
           where r.therapist_id = p.id and r.form_key = 'qcd' and extract(year from r.held_on) = p_year),
         (select held_on from recs where recs.therapist_id = p.id and rn = 1),
         (select total from recs where recs.therapist_id = p.id and rn = 1),
         (select total from recs where recs.therapist_id = p.id and rn = 2),
         coalesce((select bool_and(total < 2.5) and count(*) = 2 from recs where recs.therapist_id = p.id and rn <= 2), false),
         (select count(*)::integer from public.sv_records r
           where r.therapist_id = p.id and r.form_key = 'qcd' and r.accepted_at is null)
  from ppl p
  where p.rank is not null
  order by case p.rank when 'qcd' then 1 when 'senior' then 2 else 3 end, lower(coalesce(p.nickname, p.full_name))
$$;

-- 7. Who may call what ---------------------------------------------------------------------
revoke execute on function public.sv_records(uuid, integer), public.sv_records_waiting(), public.sv_accept_count(),
                           public.sv_record_accept(uuid), public.sv_people(integer),
                           public.sv_record_save(uuid, uuid, date, text, text, jsonb, jsonb, jsonb) from public, anon;
grant  execute on function public.sv_records(uuid, integer), public.sv_records_waiting(), public.sv_accept_count(),
                           public.sv_record_accept(uuid), public.sv_people(integer),
                           public.sv_record_save(uuid, uuid, date, text, text, jsonb, jsonb, jsonb) to authenticated;
revoke execute on function private.sv_rec_json(public.sv_records) from public, anon, authenticated;

commit;

-- Check: how many sessions are marked "before Accept existed" and how many wait (a first run: all old = marked, 0 waiting)
select count(*) filter (where accepted_legacy) as before_accept_existed,
       count(*) filter (where accepted_at is null) as waiting_now,
       count(*) as all_sessions
from public.sv_records where form_key = 'qcd';
