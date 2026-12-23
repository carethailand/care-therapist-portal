-- (keep) Portal 103 – Pet snow choice
-- The sky choices are now: follow the season (nothing falls), rain, or snow.
-- "No rain" is gone: it looked the same as following the season.
-- Run after 102. Safe to run again. Don't run 102 again afterwards.

begin;

alter table public.pet drop constraint if exists pet_sky_check;
update public.pet set sky = 'auto' where sky = 'clear';
alter table public.pet add  constraint pet_sky_check check (sky in ('auto', 'rain', 'snow'));

create or replace function public.pet_set_sky(p_sky text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_sky text := case when p_sky = 'clear' then 'auto' else p_sky end;   -- a page still open from Q97
begin
  if not private.pet_can_manage() then raise exception 'Only Admin or the Portal manager can change the sky.'; end if;
  if v_sky is null or v_sky not in ('auto', 'rain', 'snow') then raise exception 'Unknown sky.'; end if;
  update public.pet set sky = v_sky, sky_on = (now() at time zone 'Asia/Bangkok')::date where id = 1;
end $$;
revoke execute on function public.pet_set_sky(text) from public, anon;
grant  execute on function public.pet_set_sky(text) to authenticated;

commit;

notify pgrst, 'reload schema';

-- Check
select 'Portal 103 ready: pet snow choice' as result, sky as sky_now from public.pet where id = 1;
