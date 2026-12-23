-- (keep) Portal 102 – Pet rain choice
-- Admin + Portal manager choose today's sky for the team pet: follow the season,
-- rain, or no rain. Everyone sees the same sky. The choice lasts for today
-- (Thailand date), then the sky follows the season again.
-- Run after 101. Safe to run again. Don't run 080, 081 or 082 again afterwards.

begin;

alter table public.pet add column if not exists sky    text not null default 'auto';
alter table public.pet add column if not exists sky_on date;
alter table public.pet drop constraint if exists pet_sky_check;
alter table public.pet add  constraint pet_sky_check check (sky in ('auto', 'rain', 'clear'));

create or replace function public.pet_set_sky(p_sky text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.pet_can_manage() then raise exception 'Only Admin or the Portal manager can change the sky.'; end if;
  if p_sky is null or p_sky not in ('auto', 'rain', 'clear') then raise exception 'Unknown sky.'; end if;
  update public.pet set sky = p_sky, sky_on = (now() at time zone 'Asia/Bangkok')::date where id = 1;
end $$;
revoke execute on function public.pet_set_sky(text) from public, anon;
grant  execute on function public.pet_set_sky(text) to authenticated;

-- What the page shows (same as 082, plus 'sky').
create or replace function public.pet_state()
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me    uuid := private.current_therapist_id();
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
  v_new   boolean;
begin
  if v_me is null then raise exception 'Please sign in again.'; end if;
  perform private.pet_credit_hearts();
  v_new := private.pet_give_starter(v_me);
  return jsonb_build_object(
    'pet', (select jsonb_build_object('id', p.id, 'animal', p.animal, 'name', p.name,
                                      'bath_today', coalesce(p.last_bath_on = v_today, false),
                                      'sky', case when p.sky_on = v_today then p.sky else 'auto' end)
              from public.pet p where p.id = 1),
    'tricks', (select coalesce(jsonb_agg(jsonb_build_object('key', t.key, 'name', t.name, 'place', t.place,
                                         'cost', t.cost, 'paid', least(t.paid, t.cost),
                                         'learned', t.learned_on is not null) order by t.sort), '[]')
                 from public.pet_tricks t),
    'gifts', (select coalesce(jsonb_agg(jsonb_build_object('key', g.key, 'name', g.name, 'spot', g.spot,
                                        'size', g.size, 'price', g.price,
                                        'bought', g.bought_on is not null, 'bought_on', g.bought_on,
                                        'from', coalesce(th.nickname, th.full_name),
                                        'shown', g.shown) order by g.sort), '[]')
                from public.pet_gifts g left join public.therapists th on th.id = g.giver_id),
    'decor', (select coalesce(jsonb_agg(jsonb_build_object('key', d.key, 'name', d.name, 'place', d.place,
                                        'season', d.season, 'replaces', d.replaces, 'shown', d.shown) order by d.sort), '[]')
                from public.pet_decor d),
    'treats_left', 2 - coalesce((select given from public.pet_treats where day = v_today), 0),
    'my_hearts', coalesce((select hearts from private.pet_wallets where therapist_id = v_me), 0),
    'starter_new', v_new,
    'can_manage', private.pet_can_manage(),
    'today', v_today);
end $$;
revoke execute on function public.pet_state() from public, anon;
grant  execute on function public.pet_state() to authenticated;

commit;

notify pgrst, 'reload schema';

-- Check
select 'Portal 102 ready: pet rain choice' as result, sky as sky_now from public.pet where id = 1;
