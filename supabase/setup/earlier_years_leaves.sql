-- (keep) Portal setup – Learning Hub leaves for earlier years at CARE
--
-- For someone who worked at CARE, left (for example to study), then came back.
-- The Portal counts "years at CARE" only from their latest start date, so their
-- earlier years earn nothing. This gives those earlier years the same way:
-- 50 leaves for every FULL year (a part year doesn't count, like the normal rule).
--   e.g. 1 Jun 2015 to 31 Jul 2019 = 4 full years = 200 leaves.
--
-- 1. Fill in the three lines marked  <-- below.
--    "who" can be their email, full name or nickname (any capitals).
-- 2. Run it. The leaves show in their Learning Hub as "Earlier years at CARE".
-- 3. Safe to run twice: it stops if that person already has earlier-years leaves.
--    It also stops if no one, or more than one person, matches.
--
-- Their normal anniversary leaves (from the latest start date) keep coming as before.
-- Do NOT save a filled-in copy of this file to GitHub (the repo is public).

do $$
declare
  v_who   text := 'REPLACE-WITH-EMAIL-OR-NAME';  -- <--
  v_from_text text := 'YYYY-MM-DD';  -- <-- first day of the earlier time, e.g. '2015-06-01' (keep the ' marks)
  v_to_text   text := 'YYYY-MM-DD';  -- <-- last day of the earlier time,  e.g. '2019-07-31' (keep the ' marks)
  v_from  date;
  v_to    date;
  v_id    uuid;
  v_name  text;
  v_count int;
  v_years int;
begin
  if v_who like 'REPLACE%' then
    raise exception 'Please fill in who at the top first.';
  end if;
  if v_from_text !~ '^\d{4}-\d{2}-\d{2}$' or v_to_text !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'Please fill in both days at the top like ''2015-06-01'' (year-month-day, inside the '' marks).';
  end if;
  v_from := v_from_text::date;
  v_to   := v_to_text::date;
  if v_to <= v_from then
    raise exception 'The last day must be after the first day.';
  end if;

  select count(*) into v_count
    from public.therapists t
   where t.status = 'active'
     and (lower(t.email) = lower(trim(v_who))
       or lower(t.full_name) = lower(trim(v_who))
       or lower(coalesce(t.nickname, '')) = lower(trim(v_who)));
  if v_count = 0 then
    raise exception 'No active staff member matches "%". Check the spelling, or use their email.', v_who;
  elsif v_count > 1 then
    raise exception 'More than one person matches "%". Use their email instead.', v_who;
  end if;

  select t.id, coalesce(nullif(t.nickname, ''), t.full_name) into v_id, v_name
    from public.therapists t
   where t.status = 'active'
     and (lower(t.email) = lower(trim(v_who))
       or lower(t.full_name) = lower(trim(v_who))
       or lower(coalesce(t.nickname, '')) = lower(trim(v_who)));

  if exists (select 1 from public.learning_leaves
              where therapist_id = v_id and source = 'bonus' and reason like 'Earlier years at CARE%') then
    raise exception '% already has earlier-years leaves. Nothing changed.', v_name;
  end if;

  -- full years only: the day after the last day, minus the first day
  v_years := extract(year from age(v_to + 1, v_from))::int;
  if v_years < 1 then
    raise exception 'That is less than one full year, so no leaves. Nothing changed.';
  end if;

  insert into public.learning_leaves (therapist_id, amount, source, reason)
  values (v_id, v_years * 50, 'bonus',
          'Earlier years at CARE: ' || extract(year from v_from) || '–' || extract(year from v_to)
          || ' (' || v_years || ' year' || case when v_years = 1 then '' else 's' end || ')');

  raise notice 'Done: % got % leaves for % earlier year(s) at CARE.', v_name, v_years * 50, v_years;
end $$;
