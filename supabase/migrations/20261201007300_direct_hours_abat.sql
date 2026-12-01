-- (keep) Portal 073 – Direct hours + ABAT supervision hours
--
-- Run AFTER 072.
--
--   * Direct hours: once a month Admin uploads Admin's FINAL monthly hours sheet
--     (one summary sheet for everyone). The sheet is read inside Admin's browser;
--     only each person's totals are saved here: Therapy, Shadow, Clinic (= direct
--     hours) and Supervision (supervisors' own work). No children's names, no
--     sessions, no rates. Uploading the same month again replaces that month.
--   * Past years can be added later as one summary row per person per year.
--   * Everyone sees their own hours (My Journey). Admin, HR and supervisors see
--     everyone's.
--   * ABAT track (candidates + certified ABATs, chosen by Admin): each month needs
--     20–140 direct hours (over 140 counts as 140) and supervision of at least 5%
--     of them by a contracted, qualified (BCBA) supervisor. Admin picks the
--     qualified supervisors and each person's contracted supervisors. The person
--     types their supervision; each supervisor confirms their own lines.
--
-- Nothing is deleted. Safe to run again.

begin;

-- 0. Who is on the hours team (sees everyone's hours) ------------------------------------
create or replace function private.hours_team()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.has_any_role(array['admin','hr','supervisor']::public.app_role[])
$$;
revoke execute on function private.hours_team() from public, anon;
grant  execute on function private.hours_team() to authenticated;

create or replace function private.bkk_today()
returns date
language sql stable
set search_path = ''
as $$ select (now() at time zone 'Asia/Bangkok')::date $$;
revoke execute on function private.bkk_today() from public, anon;
grant  execute on function private.bkk_today() to authenticated;

-- 1. Tables ---------------------------------------------------------------------------------
create table if not exists public.hours_months (
  therapist_id uuid not null references public.therapists (id) on delete restrict,
  month        date not null check (extract(day from month) = 1),
  therapy      numeric(6,2) not null default 0 check (therapy     between 0 and 400),
  shadow       numeric(6,2) not null default 0 check (shadow      between 0 and 400),
  clinic       numeric(6,2) not null default 0 check (clinic      between 0 and 400),
  supervision  numeric(6,2) not null default 0 check (supervision between 0 and 400),
  direct       numeric(7,2) generated always as (therapy + shadow + clinic) stored,
  saved_by     uuid references public.therapists (id) on delete set null,
  saved_at     timestamptz not null default now(),
  primary key (therapist_id, month)
);
create index if not exists hours_months_month_idx on public.hours_months (month);

create table if not exists public.hours_uploads (
  month    date primary key check (extract(day from month) = 1),
  people   integer not null default 0,
  saved_by uuid references public.therapists (id) on delete set null,
  saved_at timestamptz not null default now()
);

create table if not exists public.hours_year_summaries (
  therapist_id uuid not null references public.therapists (id) on delete restrict,
  year         integer not null check (year between 2000 and 2100),
  direct       numeric(7,1) not null default 0 check (direct      between 0 and 5000),
  supervision  numeric(7,1) not null default 0 check (supervision between 0 and 5000),
  note         text check (char_length(note) <= 200),
  saved_by     uuid references public.therapists (id) on delete set null,
  saved_at     timestamptz not null default now(),
  primary key (therapist_id, year)
);

create table if not exists public.abat_supervisors (
  therapist_id uuid primary key references public.therapists (id) on delete restrict,
  added_by     uuid references public.therapists (id) on delete set null,
  added_at     timestamptz not null default now()
);

create table if not exists public.abat_people (
  therapist_id uuid primary key references public.therapists (id) on delete restrict,
  kind         text not null check (kind in ('candidate', 'certified')),
  since        date not null,
  added_by     uuid references public.therapists (id) on delete set null,
  added_at     timestamptz not null default now()
);

create table if not exists public.abat_contracts (
  candidate_id  uuid not null references public.therapists (id) on delete restrict,
  supervisor_id uuid not null references public.therapists (id) on delete restrict,
  since         date not null,
  added_at      timestamptz not null default now(),
  primary key (candidate_id, supervisor_id),
  check (candidate_id <> supervisor_id)
);

create table if not exists public.abat_supervision (
  id            uuid primary key default gen_random_uuid(),
  candidate_id  uuid not null references public.therapists (id) on delete restrict,
  supervisor_id uuid not null references public.therapists (id) on delete restrict,
  held_on       date not null,
  hours         numeric(4,2) not null check (hours > 0 and hours <= 12),
  note          text check (char_length(note) <= 300),
  confirmed_at  timestamptz,
  returned_note text check (char_length(returned_note) <= 300),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists abat_supervision_cand_idx on public.abat_supervision (candidate_id, held_on);
create index if not exists abat_supervision_sup_idx  on public.abat_supervision (supervisor_id) where confirmed_at is null;

-- 2. Row Level Security: read only; every change goes through the functions below -----
alter table public.hours_months         enable row level security;
alter table public.hours_uploads        enable row level security;
alter table public.hours_year_summaries enable row level security;
alter table public.abat_supervisors     enable row level security;
alter table public.abat_people          enable row level security;
alter table public.abat_contracts       enable row level security;
alter table public.abat_supervision     enable row level security;

drop policy if exists "hours_months: own or team"  on public.hours_months;
create policy "hours_months: own or team" on public.hours_months for select to authenticated
  using (therapist_id = (select private.current_therapist_id()) or (select private.hours_team()));

drop policy if exists "hours_uploads: team" on public.hours_uploads;
create policy "hours_uploads: team" on public.hours_uploads for select to authenticated
  using ((select private.hours_team()));

drop policy if exists "hours_year_summaries: own or team" on public.hours_year_summaries;
create policy "hours_year_summaries: own or team" on public.hours_year_summaries for select to authenticated
  using (therapist_id = (select private.current_therapist_id()) or (select private.hours_team()));

drop policy if exists "abat_supervisors: staff read" on public.abat_supervisors;
create policy "abat_supervisors: staff read" on public.abat_supervisors for select to authenticated
  using ((select private.is_care_staff()));

drop policy if exists "abat_people: own or team" on public.abat_people;
create policy "abat_people: own or team" on public.abat_people for select to authenticated
  using (therapist_id = (select private.current_therapist_id()) or (select private.hours_team()));

drop policy if exists "abat_contracts: own or team" on public.abat_contracts;
create policy "abat_contracts: own or team" on public.abat_contracts for select to authenticated
  using (candidate_id = (select private.current_therapist_id()) or supervisor_id = (select private.current_therapist_id())
         or (select private.hours_team()));

drop policy if exists "abat_supervision: own or team" on public.abat_supervision;
create policy "abat_supervision: own or team" on public.abat_supervision for select to authenticated
  using (candidate_id = (select private.current_therapist_id()) or supervisor_id = (select private.current_therapist_id())
         or (select private.hours_team()));

revoke all on public.hours_months, public.hours_uploads, public.hours_year_summaries,
  public.abat_supervisors, public.abat_people, public.abat_contracts, public.abat_supervision from anon, authenticated;
grant select on public.hours_months, public.hours_uploads, public.hours_year_summaries,
  public.abat_supervisors, public.abat_people, public.abat_contracts, public.abat_supervision to authenticated;

-- 3. Monthly upload (Admin) ---------------------------------------------------------------
-- p_rows: [{ "therapist_id": uuid, "therapy": n, "shadow": n, "clinic": n, "supervision": n }]
-- Replaces the whole month, so the Portal always matches Admin's final sheet.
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
  insert into public.hours_months (therapist_id, month, therapy, shadow, clinic, supervision, saved_by)
  select r.therapist_id, v_month,
         round(coalesce(r.therapy, 0), 2), round(coalesce(r.shadow, 0), 2),
         round(coalesce(r.clinic, 0), 2),  round(coalesce(r.supervision, 0), 2),
         private.current_therapist_id()
  from jsonb_to_recordset(p_rows) as r(therapist_id uuid, therapy numeric, shadow numeric, clinic numeric, supervision numeric);
  get diagnostics v_n = row_count;

  insert into public.hours_uploads (month, people, saved_by, saved_at)
  values (v_month, v_n, private.current_therapist_id(), now())
  on conflict (month) do update set people = excluded.people, saved_by = excluded.saved_by, saved_at = excluded.saved_at;
  return v_n;
end $$;

-- Remove a month saved by mistake.
create or replace function public.hours_month_clear(p_month date)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.has_any_role(array['admin']::public.app_role[]) then
    raise exception 'Only Admin can remove monthly hours.';
  end if;
  delete from public.hours_months  where month = date_trunc('month', p_month)::date;
  delete from public.hours_uploads where month = date_trunc('month', p_month)::date;
end $$;

-- Past years: one summary per person per year (Admin). p_direct null = remove it.
create or replace function public.hours_year_save(p_who uuid, p_year integer, p_direct numeric, p_supervision numeric, p_note text)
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
  insert into public.hours_year_summaries (therapist_id, year, direct, supervision, note, saved_by)
  values (p_who, p_year, round(p_direct, 1), round(coalesce(p_supervision, 0), 1), nullif(trim(p_note), ''), private.current_therapist_id())
  on conflict (therapist_id, year) do update
    set direct = excluded.direct, supervision = excluded.supervision, note = excluded.note,
        saved_by = excluded.saved_by, saved_at = now();
end $$;

-- Everyone's hours (Admin, HR, supervisors). Lifetime = monthly + past-year summaries.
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
    and t.status <> 'exited'
    and (m.all_direct is not null or s.all_direct is not null
         or exists (select 1 from public.staff_roles r where r.therapist_id = t.id
                    and r.role in ('therapist', 'senior', 'qcd', 'supervisor')))
$$;

-- 4. ABAT track set-up (Admin) ------------------------------------------------------------
create or replace function public.abat_set_supervisor(p_who uuid, p_on boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.has_any_role(array['admin']::public.app_role[]) then
    raise exception 'Only Admin can choose ABAT supervisors.';
  end if;
  if p_on then
    if not exists (select 1 from public.staff_roles r where r.therapist_id = p_who and r.role = 'supervisor') then
      raise exception 'Only supervisors can be ABAT supervisors.';
    end if;
    insert into public.abat_supervisors (therapist_id, added_by) values (p_who, private.current_therapist_id())
    on conflict (therapist_id) do nothing;
  else
    delete from public.abat_supervisors where therapist_id = p_who;
  end if;
end $$;

-- p_kind 'candidate' | 'certified', or null to take the person off the track (their records stay).
create or replace function public.abat_set_person(p_who uuid, p_kind text, p_since date)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.has_any_role(array['admin']::public.app_role[]) then
    raise exception 'Only Admin can choose who is on the ABAT track.';
  end if;
  if p_kind is null then
    delete from public.abat_people where therapist_id = p_who;
    return;
  end if;
  if p_kind not in ('candidate', 'certified') then raise exception 'Pick Candidate or Certified ABAT.'; end if;
  if p_since is null then raise exception 'Give the start date (hours count from this day).'; end if;
  if not exists (select 1 from public.therapists t where t.id = p_who and t.status <> 'exited') then
    raise exception 'That person is not a current staff member.';
  end if;
  insert into public.abat_people (therapist_id, kind, since, added_by) values (p_who, p_kind, p_since, private.current_therapist_id())
  on conflict (therapist_id) do update set kind = excluded.kind, since = excluded.since;
end $$;

create or replace function public.abat_set_contract(p_candidate uuid, p_supervisor uuid, p_on boolean, p_since date)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.has_any_role(array['admin']::public.app_role[]) then
    raise exception 'Only Admin can link ABAT supervisors.';
  end if;
  if not p_on then
    delete from public.abat_contracts where candidate_id = p_candidate and supervisor_id = p_supervisor;
    return;
  end if;
  if not exists (select 1 from public.abat_people where therapist_id = p_candidate) then
    raise exception 'Add the person to the ABAT track first.';
  end if;
  if not exists (select 1 from public.abat_supervisors where therapist_id = p_supervisor) then
    raise exception 'Mark that supervisor as a qualified ABAT supervisor first.';
  end if;
  if p_since is null then raise exception 'Give the contract start date.'; end if;
  insert into public.abat_contracts (candidate_id, supervisor_id, since) values (p_candidate, p_supervisor, p_since)
  on conflict (candidate_id, supervisor_id) do update set since = excluded.since;
end $$;

-- Whole set-up with names (Admin, HR, supervisors).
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
                    from public.abat_people p join public.therapists t on t.id = p.therapist_id), '[]'::jsonb))
  else null end
$$;

-- My ABAT set-up (null when I'm not on the track).
create or replace function public.abat_me()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('kind', p.kind, 'since', p.since,
    'supervisors', coalesce((select jsonb_agg(jsonb_build_object('id', st.id, 'full_name', st.full_name, 'nickname', st.nickname, 'since', c.since,
                                  'qualified', exists (select 1 from public.abat_supervisors q where q.therapist_id = st.id)))
                    from public.abat_contracts c join public.therapists st on st.id = c.supervisor_id
                    where c.candidate_id = p.therapist_id), '[]'::jsonb))
  from public.abat_people p
  where p.therapist_id = private.current_therapist_id()
$$;

-- 5. Supervision lines (the person types them; their supervisor confirms) --------------------
create or replace function private.abat_can_read(p_who uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select p_who = private.current_therapist_id()
      or private.hours_team()
      or exists (select 1 from public.abat_contracts c
                 where c.candidate_id = p_who and c.supervisor_id = private.current_therapist_id())
$$;
revoke execute on function private.abat_can_read(uuid) from public, anon;
grant  execute on function private.abat_can_read(uuid) to authenticated;

create or replace function public.abat_line_save(p_id uuid, p_supervisor uuid, p_on date, p_hours numeric, p_note text)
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
    insert into public.abat_supervision (candidate_id, supervisor_id, held_on, hours, note)
    values (v_me, p_supervisor, p_on, round(p_hours, 2), nullif(trim(p_note), ''))
    returning id into v_id;
    return v_id;
  end if;
  select * into v_row from public.abat_supervision where id = p_id for update;
  if not found or v_row.candidate_id <> v_me then raise exception 'You can only change your own supervision.'; end if;
  if v_row.confirmed_at is not null then raise exception 'This is already confirmed. Ask your supervisor to undo it first.'; end if;
  update public.abat_supervision
     set supervisor_id = p_supervisor, held_on = p_on, hours = round(p_hours, 2), note = nullif(trim(p_note), ''),
         returned_note = null, updated_at = now()
   where id = p_id;
  return p_id;
end $$;

create or replace function public.abat_line_delete(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_row public.abat_supervision;
begin
  select * into v_row from public.abat_supervision where id = p_id;
  if not found then return; end if;
  if private.has_any_role(array['admin']::public.app_role[]) then
    delete from public.abat_supervision where id = p_id;
    return;
  end if;
  if v_row.candidate_id <> private.current_therapist_id() then raise exception 'You can only remove your own supervision.'; end if;
  if v_row.confirmed_at is not null then raise exception 'This is already confirmed. Ask your supervisor to undo it first.'; end if;
  delete from public.abat_supervision where id = p_id;
end $$;

-- p_ok true = confirm; false = undo / send back (p_note = why). Only the line's supervisor.
create or replace function public.abat_line_confirm(p_id uuid, p_ok boolean, p_note text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_row public.abat_supervision;
begin
  select * into v_row from public.abat_supervision where id = p_id for update;
  if not found or v_row.supervisor_id <> private.current_therapist_id() then
    raise exception 'Only the supervisor named on this line can confirm it.';
  end if;
  if p_ok then
    update public.abat_supervision set confirmed_at = now(), returned_note = null, updated_at = now() where id = p_id;
  else
    update public.abat_supervision set confirmed_at = null, returned_note = nullif(trim(p_note), ''), updated_at = now() where id = p_id;
  end if;
end $$;

-- Lines for one person (optionally one month), with the supervisor's name.
create or replace function public.abat_lines(p_who uuid, p_month date default null)
returns table (id uuid, supervisor_id uuid, supervisor text, held_on date, hours numeric, note text,
               confirmed_at timestamptz, returned_note text)
language sql stable security definer
set search_path = ''
as $$
  select l.id, l.supervisor_id, coalesce(t.nickname, t.full_name), l.held_on, l.hours, l.note, l.confirmed_at, l.returned_note
  from public.abat_supervision l join public.therapists t on t.id = l.supervisor_id
  where l.candidate_id = p_who and private.abat_can_read(p_who)
    and (p_month is null or date_trunc('month', l.held_on)::date = date_trunc('month', p_month)::date)
  order by l.held_on, l.created_at
$$;

-- Month by month: direct hours (from Admin's upload), what counts, supervision needed / done.
-- status: no_hours (waiting for Admin's upload) | under_20 | valid | waiting | short
create or replace function public.abat_months(p_who uuid)
returns table (month date, direct numeric, counted numeric, needed numeric, confirmed numeric, waiting numeric,
               returned integer, status text)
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
  ), x as (
    select m.month, coalesce(h.direct, 0) direct, h.month is not null has_hours,
           least(coalesce(h.direct, 0), 140) counted,
           coalesce((select sum(l.hours) from public.abat_supervision l where l.candidate_id = p_who
                      and date_trunc('month', l.held_on)::date = m.month and l.confirmed_at is not null), 0) confirmed,
           coalesce((select sum(l.hours) from public.abat_supervision l where l.candidate_id = p_who
                      and date_trunc('month', l.held_on)::date = m.month and l.confirmed_at is null and l.returned_note is null), 0) waiting,
           (select count(*) from public.abat_supervision l where l.candidate_id = p_who
                      and date_trunc('month', l.held_on)::date = m.month and l.confirmed_at is null and l.returned_note is not null)::integer returned
    from months m
    left join public.hours_months h on h.therapist_id = p_who and h.month = m.month
  )
  select x.month, x.direct, x.counted, round(x.counted * 0.05, 2), x.confirmed, x.waiting, x.returned,
         case when not x.has_hours then 'no_hours'
              when x.direct < 20 then 'under_20'
              when x.confirmed >= round(x.counted * 0.05, 2) then 'valid'
              when x.confirmed + x.waiting >= round(x.counted * 0.05, 2) then 'waiting'
              else 'short' end
  from x
  order by x.month desc
$$;

-- Lines waiting for me to confirm (supervisors).
create or replace function public.abat_to_confirm()
returns table (id uuid, candidate_id uuid, candidate text, held_on date, hours numeric, note text)
language sql stable security definer
set search_path = ''
as $$
  select l.id, l.candidate_id, coalesce(t.nickname, t.full_name), l.held_on, l.hours, l.note
  from public.abat_supervision l join public.therapists t on t.id = l.candidate_id
  where l.supervisor_id = private.current_therapist_id()
    and l.confirmed_at is null and l.returned_note is null
  order by l.held_on, l.created_at
$$;

-- Full name of a person on the track, for the printed QABA log (the person themself or the team).
create or replace function public.abat_print_info(p_who uuid)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('full_name', t.full_name, 'nickname', t.nickname, 'kind', p.kind, 'since', p.since)
  from public.therapists t join public.abat_people p on p.therapist_id = t.id
  where t.id = p_who and private.abat_can_read(p_who)
$$;

-- 6. Who can call what ---------------------------------------------------------------------
revoke execute on function public.hours_month_save(date, jsonb), public.hours_month_clear(date),
  public.hours_year_save(uuid, integer, numeric, numeric, text), public.hours_team(integer),
  public.abat_set_supervisor(uuid, boolean), public.abat_set_person(uuid, text, date),
  public.abat_set_contract(uuid, uuid, boolean, date), public.abat_overview(), public.abat_me(),
  public.abat_line_save(uuid, uuid, date, numeric, text), public.abat_line_delete(uuid),
  public.abat_line_confirm(uuid, boolean, text), public.abat_lines(uuid, date), public.abat_months(uuid),
  public.abat_to_confirm(), public.abat_print_info(uuid) from public, anon;
grant execute on function public.hours_month_save(date, jsonb), public.hours_month_clear(date),
  public.hours_year_save(uuid, integer, numeric, numeric, text), public.hours_team(integer),
  public.abat_set_supervisor(uuid, boolean), public.abat_set_person(uuid, text, date),
  public.abat_set_contract(uuid, uuid, boolean, date), public.abat_overview(), public.abat_me(),
  public.abat_line_save(uuid, uuid, date, numeric, text), public.abat_line_delete(uuid),
  public.abat_line_confirm(uuid, boolean, text), public.abat_lines(uuid, date), public.abat_months(uuid),
  public.abat_to_confirm(), public.abat_print_info(uuid) to authenticated;

commit;

-- Check: the new tables, all with Row Level Security on.
select c.relname as "table", c.relrowsecurity as "RLS on"
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('hours_months','hours_uploads','hours_year_summaries','abat_supervisors','abat_people','abat_contracts','abat_supervision')
order by 1;
