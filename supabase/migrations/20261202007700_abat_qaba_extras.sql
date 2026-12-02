-- (keep) Portal 077 – ABAT: group supervision + live contact (QABA extras)
--
-- Run AFTER 076. Songg's request (2026-12-02): check each ABAT month against the
-- QABA rules, like the BCBA summary:
--   * 20–140 direct hours (over 140 counts as 140; under 20 = month doesn't count)  (as before)
--   * supervision at least 5% of the counted hours, confirmed by the supervisor      (as before)
--   * NEW: group supervision at most 50% of the supervision hours
--   * NEW: at least one live contact (in person or live video) of 1 hour or more
-- Each supervision line now says Individual / Group and In person / Live video / Other.
-- Lines already saved count as Individual + In person (CARE supervises in person).
-- Nothing is deleted. Safe to run again.

begin;

-- 1. Two new choices on each supervision line ------------------------------------------
alter table public.abat_supervision
  add column if not exists format text not null default 'individual' check (format in ('individual', 'group')),
  add column if not exists mode   text not null default 'in_person'  check (mode in ('in_person', 'video', 'other'));

-- 2. Save a line: now with format + mode (the old 5-input version is replaced) -----------
drop function if exists public.abat_line_save(uuid, uuid, date, numeric, text);
create or replace function public.abat_line_save(p_id uuid, p_supervisor uuid, p_on date, p_hours numeric, p_note text,
                                                 p_format text default 'individual', p_mode text default 'in_person')
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me  uuid := private.current_therapist_id();
  v_row public.abat_supervision;
  v_id  uuid;
begin
  if not exists (select 1 from public.abat_people where therapist_id = v_me) then
    raise exception 'You are not on the ABAT track. Ask Admin.';
  end if;
  if p_on is null or p_on > private.bkk_today() then raise exception 'Pick a date up to today.'; end if;
  if p_hours is null or p_hours <= 0 or p_hours > 12 then raise exception 'Hours must be more than 0 and at most 12.'; end if;
  if coalesce(p_format, '') not in ('individual', 'group') then raise exception 'Pick Individual or Group.'; end if;
  if coalesce(p_mode, '') not in ('in_person', 'video', 'other') then raise exception 'Pick In person, Live video or Other.'; end if;
  if not exists (select 1 from public.abat_supervisors where therapist_id = p_supervisor) then
    raise exception 'That person is not a qualified ABAT supervisor.';
  end if;
  if not exists (select 1 from public.abat_contracts where candidate_id = v_me and supervisor_id = p_supervisor) then
    raise exception 'That supervisor is not one of your contracted ABAT supervisors.';
  end if;
  if exists (select 1 from public.abat_contracts where candidate_id = v_me and supervisor_id = p_supervisor and since > p_on) then
    raise exception 'Supervision counts only from the day your contract with this supervisor started.';
  end if;
  if p_id is null then
    insert into public.abat_supervision (candidate_id, supervisor_id, held_on, hours, note, format, mode)
    values (v_me, p_supervisor, p_on, round(p_hours, 2), nullif(trim(p_note), ''), p_format, p_mode)
    returning id into v_id;
    return v_id;
  end if;
  select * into v_row from public.abat_supervision where id = p_id for update;
  if not found or v_row.candidate_id <> v_me then raise exception 'You can only change your own supervision.'; end if;
  if v_row.confirmed_at is not null then raise exception 'This is already confirmed. Ask your supervisor to undo it first.'; end if;
  update public.abat_supervision
     set supervisor_id = p_supervisor, held_on = p_on, hours = round(p_hours, 2), note = nullif(trim(p_note), ''),
         format = p_format, mode = p_mode, returned_note = null, updated_at = now()
   where id = p_id;
  return p_id;
end $$;

-- 3. Lines of one person: now with format + mode ------------------------------------------
drop function if exists public.abat_lines(uuid, date);
create or replace function public.abat_lines(p_who uuid, p_month date default null)
returns table (id uuid, supervisor_id uuid, supervisor text, held_on date, hours numeric, note text,
               confirmed_at timestamptz, returned_note text, format text, mode text)
language sql stable security definer
set search_path = ''
as $$
  select l.id, l.supervisor_id, coalesce(t.nickname, t.full_name), l.held_on, l.hours, l.note, l.confirmed_at,
         l.returned_note, l.format, l.mode
  from public.abat_supervision l join public.therapists t on t.id = l.supervisor_id
  where l.candidate_id = p_who and private.abat_can_read(p_who)
    and (p_month is null or date_trunc('month', l.held_on)::date = date_trunc('month', p_month)::date)
  order by l.held_on, l.created_at
$$;

-- 4. Lines waiting for me (supervisor): now with format + mode -----------------------------
drop function if exists public.abat_to_confirm();
create or replace function public.abat_to_confirm()
returns table (id uuid, candidate_id uuid, candidate text, held_on date, hours numeric, note text, format text, mode text)
language sql stable security definer
set search_path = ''
as $$
  select l.id, l.candidate_id, coalesce(t.nickname, t.full_name), l.held_on, l.hours, l.note, l.format, l.mode
  from public.abat_supervision l join public.therapists t on t.id = l.candidate_id
  where l.supervisor_id = private.current_therapist_id()
    and l.confirmed_at is null and l.returned_note is null
  order by l.held_on, l.created_at
$$;

-- 5. Month by month: now checks group <= 50% and one live contact of 1 h+ ----------------
--    status: no_hours | under_20 | valid | waiting | short | group_over | no_contact
drop function if exists public.abat_months(uuid);
create or replace function public.abat_months(p_who uuid)
returns table (month date, direct numeric, counted numeric, needed numeric, confirmed numeric, waiting numeric,
               returned integer, group_confirmed numeric, group_waiting numeric, live_confirmed boolean,
               live_waiting boolean, status text)
language sql stable security definer
set search_path = ''
as $$
  with p as (
    select ap.since from public.abat_people ap where ap.therapist_id = p_who and private.abat_can_read(p_who)
  ), months as (
    select h.month from public.hours_months h, p
     where h.therapist_id = p_who and h.month >= date_trunc('month', p.since)::date
    union
    select date_trunc('month', l.held_on)::date from public.abat_supervision l
     where l.candidate_id = p_who and private.abat_can_read(p_who)
  ), l as (           -- open lines (sent-back lines don't count until fixed)
    select date_trunc('month', s.held_on)::date as month, s.hours, s.format, s.mode, s.confirmed_at is not null as ok
    from public.abat_supervision s
    where s.candidate_id = p_who and (s.confirmed_at is not null or s.returned_note is null)
  ), x as (
    select m.month, coalesce(h.direct, 0) as direct, h.month is not null as has_hours,
           least(coalesce(h.direct, 0), 140) as counted,
           coalesce((select sum(l.hours) from l where l.month = m.month and l.ok), 0) as confirmed,
           coalesce((select sum(l.hours) from l where l.month = m.month and not l.ok), 0) as waiting,
           coalesce((select sum(l.hours) from l where l.month = m.month and l.ok and l.format = 'group'), 0) as group_confirmed,
           coalesce((select sum(l.hours) from l where l.month = m.month and not l.ok and l.format = 'group'), 0) as group_waiting,
           exists (select 1 from l where l.month = m.month and l.ok and l.mode in ('in_person', 'video') and l.hours >= 1) as live_confirmed,
           exists (select 1 from l where l.month = m.month and l.mode in ('in_person', 'video') and l.hours >= 1) as live_any,
           (select count(*) from public.abat_supervision s where s.candidate_id = p_who
                      and date_trunc('month', s.held_on)::date = m.month and s.confirmed_at is null and s.returned_note is not null)::integer as returned
    from months m
    left join public.hours_months h on h.therapist_id = p_who and h.month = m.month
  ), y as (
    select x.*, round(x.counted * 0.05, 2) as needed from x
  )
  select y.month, y.direct, y.counted, y.needed, y.confirmed, y.waiting, y.returned,
         y.group_confirmed, y.group_waiting, y.live_confirmed, y.live_any and not y.live_confirmed,
         case when not y.has_hours then 'no_hours'
              when y.direct < 20 then 'under_20'
              when y.confirmed >= y.needed and y.group_confirmed * 2 <= y.confirmed and y.live_confirmed then 'valid'
              when y.confirmed + y.waiting < y.needed then 'short'
              when (y.group_confirmed + y.group_waiting) * 2 > y.confirmed + y.waiting then 'group_over'
              when not y.live_any then 'no_contact'
              else 'waiting' end
  from y
  order by y.month desc
$$;

revoke execute on function public.abat_line_save(uuid, uuid, date, numeric, text, text, text), public.abat_lines(uuid, date),
  public.abat_to_confirm(), public.abat_months(uuid) from public, anon;
grant  execute on function public.abat_line_save(uuid, uuid, date, numeric, text, text, text), public.abat_lines(uuid, date),
  public.abat_to_confirm(), public.abat_months(uuid) to authenticated;

commit;

-- Check: the two new columns (expect 2 rows).
select column_name as "new column", column_default as "starts as"
from information_schema.columns
where table_schema = 'public' and table_name = 'abat_supervision' and column_name in ('format', 'mode')
order by 1;
