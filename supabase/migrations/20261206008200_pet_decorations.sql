-- (keep) Portal 082 – Team pet: seasonal decorations (Christmas first)
--
-- Run AFTER 081. Safe to run again (keeps what Admin has already put up).
--   * Who sees them: everyone who can see the pet.
--   * Who controls them: Admin + Portal manager (put each one up or take it down).
--   * Christmas comes in three parts:
--       - Christmas in the room: twinkle lights (drawn by the page) + stockings and bows
--       - Christmas in the garden: lights along the roof + wreath, snowman, two little trees
--       - The Christmas tree (with presents), in the same corner as the "Big leafy plant"
--         gift: only one of them shows there at a time.
--     The pictures live in the private pet-art store, folder decor/ (SAFEGUARDS 15).
--   * Everything starts taken down. Decorations are free: no hearts.

begin;

create table if not exists public.pet_decor (
  key       text primary key,
  name      text not null,
  place     text not null check (place in ('inside', 'garden')),
  season    text not null,
  replaces  text,                         -- a room gift key that shares the same spot
  shown     boolean not null default false,
  sort      int not null default 0
);

revoke all on public.pet_decor from anon, authenticated;
grant select on public.pet_decor to authenticated;
alter table public.pet_decor enable row level security;
drop policy if exists "pet_decor: staff read" on public.pet_decor;
create policy "pet_decor: staff read" on public.pet_decor for select to authenticated using ((select private.pet_can_use()));

-- (an early draft had separate light switches: those are folded into the room / garden sets)
delete from public.pet_decor where key in ('xmas_lights_in', 'xmas_lights_out');

insert into public.pet_decor (key, name, place, season, replaces, sort) values
  ('xmas_room',   'Christmas in the room',   'inside', 'christmas', null,         1),
  ('xmas_garden', 'Christmas in the garden', 'garden', 'christmas', null,         2),
  ('xmas_tree',   'Christmas tree',          'inside', 'christmas', 'room_plant', 3)
on conflict (key) do update
  set name = excluded.name, place = excluded.place, season = excluded.season,
      replaces = excluded.replaces, sort = excluded.sort;

-- Put a decoration up (true) or take it down (false). Admin + Portal manager only.
create or replace function public.pet_decor_show(p_key text, p_shown boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.pet_can_manage() then raise exception 'Only Admin or the Portal manager can decorate.'; end if;
  update public.pet_decor set shown = coalesce(p_shown, false) where key = p_key;
  if not found then raise exception 'Unknown decoration.'; end if;
end $$;
revoke execute on function public.pet_decor_show(text, boolean) from public, anon;
grant  execute on function public.pet_decor_show(text, boolean) to authenticated;

-- What the page shows (same as 081, plus 'decor').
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
                                      'bath_today', coalesce(p.last_bath_on = v_today, false))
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

-- Check: the decorations and whether each is up
select name as decoration, place, case when shown then 'up' else 'taken down' end as now,
       coalesce('shares the spot of: ' || replaces, '') as note
  from public.pet_decor order by sort;
