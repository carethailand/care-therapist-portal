-- (keep) Portal 090 – Team pet: treats are free
--
-- Run AFTER 089. Songg's request (2026-12-15): giving the pet a treat costs no hearts.
-- The limit stays: at most 2 treats a day for the whole team (Thailand days), no name kept.
-- Room gifts and tricks still cost hearts. Safe to run again.

begin;

create or replace function public.pet_give_treat()
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me    uuid := private.current_therapist_id();
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
  v_given int;
begin
  if v_me is null then raise exception 'Please sign in again.'; end if;
  insert into public.pet_treats (day, given) values (v_today, 0) on conflict (day) do nothing;
  select given into v_given from public.pet_treats where day = v_today for update;
  if v_given >= 2 then raise exception 'No treats left today. Come back tomorrow!'; end if;
  update public.pet_treats set given = given + 1 where day = v_today returning given into v_given;
  return jsonb_build_object('treats_left', 2 - v_given);
end $$;

commit;

-- Check: the treat function no longer spends hearts (this must say false)
select 'treat spends hearts' as what, (pg_get_functiondef('public.pet_give_treat()'::regprocedure) like '%pet_spend%') as answer;
