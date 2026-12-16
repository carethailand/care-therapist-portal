-- (keep) Portal setup – give hearts by hand
--
-- Use this to thank someone with team-pet hearts for help the Portal can't see
-- (for example Admin helping outside the Portal).
--
-- 1. Fill in the two lines marked  <-- below.
--    "who" can be their email, full name or nickname (any capitals).
-- 2. Run it. The hearts go straight into their wallet (no Monday wait).
--    It stops and changes nothing if no one, or more than one person, matches.
-- 3. Made a mistake? Run it again with a minus number, e.g. -5.
--    A wallet never goes below 0.
--
-- Only people who can open the Supabase dashboard can run this. Nothing in the
-- app changes, and no one is told who gave the hearts.
-- Do NOT save a filled-in copy of this file to GitHub (the repo is public).

do $$
declare
  v_who    text := 'REPLACE-WITH-EMAIL-OR-NAME';   -- <--
  v_hearts int  := 5;                              -- <-- how many (minus to take back)
  v_id     uuid;
  v_name   text;
  v_count  int;
  v_total  int;
begin
  if v_who like 'REPLACE%' then
    raise exception 'Please fill in who at the top first.';
  end if;
  if v_hearts is null or v_hearts = 0 or v_hearts < -500 or v_hearts > 500 then
    raise exception 'Hearts must be between -500 and 500 (not 0).';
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

  insert into private.pet_wallets (therapist_id, hearts)
  values (v_id, greatest(v_hearts, 0))
  on conflict (therapist_id) do update
    set hearts = greatest(private.pet_wallets.hearts + v_hearts, 0)
  returning hearts into v_total;

  raise notice 'Done: % now has % hearts.', v_name, v_total;
end $$;
