-- (keep) Portal 080 – Team pet (database + private art store)
--
-- Run AFTER 079. Safe to run again.
-- One shared pet for all of CARE, shown in CARE Connect next to the kudos board.
--   * Who sees and uses it: everyone signed in (not people who have left).
--   * Who controls it: Admin + Portal manager (name, put room gifts out or away,
--     bath time, prices).
--   * Hearts: each person has their own wallet. A posted kudos gives the sender 2
--     hearts and the person it's for 1 (named AND anonymous kudos). Hearts arrive
--     in ONE weekly batch (each Monday, Thailand time) and only the wallet total is
--     stored: no list of which kudos earned what (SAFEGUARDS 12). Only you can see
--     your own hearts. No leaderboard.
--   * Spend hearts on: room gifts (8 pieces, each bought once; "Gift from <name>"
--     only if the buyer ticks it), tricks (the team chips in, no names), treats
--     (1 heart, at most 2 a day for the whole team, no name).
--   * Pet art lives in a PRIVATE store ("pet-art"): only signed-in staff can open
--     it, through short-lived links. The art is licensed and must never go in the
--     public GitHub repo.

begin;

-- 0. Who can use the pet: anyone signed in who hasn't left --------------------------------
create or replace function private.pet_can_use()
returns boolean
language sql stable security definer
set search_path = ''
as $$ select private.current_therapist_id() is not null $$;

create or replace function private.pet_can_manage()
returns boolean
language sql stable security definer
set search_path = ''
as $$ select private.has_any_role(array['admin']::public.app_role[]) $$;   -- admin + Portal manager

revoke execute on function private.pet_can_use(), private.pet_can_manage() from public, anon;
grant  execute on function private.pet_can_use(), private.pet_can_manage() to authenticated;

-- 1. Tables --------------------------------------------------------------------------------
create table if not exists public.pet (
  id           smallint primary key check (id between 1 and 3),
  animal       text not null default 'cat' check (char_length(animal) between 1 and 30),
  name         text check (char_length(name) between 1 and 30),
  last_bath_on date,
  created_at   timestamptz not null default now()
);

create table if not exists public.pet_tricks (
  key        text primary key check (key ~ '^[a-z]{2,20}$'),
  name       text not null,
  place      text not null check (place in ('inside','garden')),
  cost       int  not null default 30 check (cost between 1 and 500),
  paid       int  not null default 0  check (paid >= 0),
  learned_on date,
  sort       int  not null default 0
);

create table if not exists public.pet_gifts (
  key       text primary key check (key ~ '^[a-z_]{2,30}$'),
  name      text not null,
  spot      text not null,
  size      text not null check (size in ('S','M','B')),
  price     int  not null check (price between 1 and 500),
  bought_on date,                                                   -- day only
  giver_id  uuid references public.therapists (id) on delete set null,  -- only if they chose to show their name
  shown     boolean not null default true,                          -- Admin / GM can put it away
  sort      int  not null default 0,
  check (bought_on is not null or giver_id is null)
);

create table if not exists public.pet_treats (
  day   date primary key,
  given int  not null default 0 check (given between 0 and 2)
);

-- Locked: wallets (totals only) and the weekly batch marker. Functions only.
create table if not exists private.pet_wallets (
  therapist_id uuid primary key references public.therapists (id) on delete cascade,
  hearts       int not null default 0 check (hearts >= 0)
);
create table if not exists private.pet_hearts_batch (
  id             smallint primary key check (id = 1),
  credited_until timestamptz not null
);
alter table private.pet_wallets      enable row level security;   -- no policies: functions only
alter table private.pet_hearts_batch enable row level security;
revoke all on private.pet_wallets, private.pet_hearts_batch from public, anon, authenticated;

-- Reading: everyone signed in. Every change goes through the functions below.
revoke all on public.pet, public.pet_tricks, public.pet_gifts, public.pet_treats from anon, authenticated;
grant select on public.pet, public.pet_tricks, public.pet_gifts, public.pet_treats to authenticated;

alter table public.pet        enable row level security;
alter table public.pet_tricks enable row level security;
alter table public.pet_gifts  enable row level security;
alter table public.pet_treats enable row level security;

drop policy if exists "pet: staff read"        on public.pet;
drop policy if exists "pet_tricks: staff read" on public.pet_tricks;
drop policy if exists "pet_gifts: staff read"  on public.pet_gifts;
drop policy if exists "pet_treats: staff read" on public.pet_treats;
create policy "pet: staff read"        on public.pet        for select to authenticated using ((select private.pet_can_use()));
create policy "pet_tricks: staff read" on public.pet_tricks for select to authenticated using ((select private.pet_can_use()));
create policy "pet_gifts: staff read"  on public.pet_gifts  for select to authenticated using ((select private.pet_can_use()));
create policy "pet_treats: staff read" on public.pet_treats for select to authenticated using ((select private.pet_can_use()));

-- 2. Starting data (re-running keeps what the team has already done) ------------------------
insert into public.pet (id, animal) values (1, 'cat') on conflict (id) do nothing;

insert into public.pet_tricks (key, name, place, sort) values
  ('box',   'Sit in a box',       'inside', 1),
  ('yarn',  'Play with yarn',     'inside', 2),
  ('mat',   'Stretch on the mat', 'garden', 3),
  ('plant', 'Peek at the plant',  'garden', 4)
on conflict (key) do update set name = excluded.name, place = excluded.place, sort = excluded.sort;

-- Prices: Small 3, Medium 8, Big 15 (Admin / GM can change them later).
insert into public.pet_gifts (key, name, spot, size, price, sort) values
  ('room_books',     'Row of books',     'Shelf (left)',         'S',  3, 1),
  ('room_frame',     'Picture frame',    'Shelf (right)',        'M',  8, 2),
  ('room_bluevase',  'Blue vase',        'Mantel (left)',        'M',  8, 3),
  ('room_smallvase', 'Little vase',      'Mantel (middle)',      'S',  3, 4),
  ('room_pilea',     'Round-leaf plant', 'Mantel (right)',       'M',  8, 5),
  ('room_pillow',    'Red cushion',      'Armchair',             'S',  3, 6),
  ('room_plant',     'Big leafy plant',  'Corner by the window', 'B', 15, 7),
  ('room_rug',       'Round rug',        'Floor',                'B', 15, 8)
on conflict (key) do update set name = excluded.name, spot = excluded.spot, size = excluded.size, sort = excluded.sort;

-- Hearts count kudos posted from the start of the week this file is first run.
insert into private.pet_hearts_batch (id, credited_until)
values (1, date_trunc('week', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok')
on conflict (id) do nothing;

-- 3. Weekly hearts batch ---------------------------------------------------------------------
-- Adds hearts for every kudos posted before this Monday 00:00 (Thailand) that hasn't been
-- counted yet: sender +2, the person it's for +1. Only totals are saved. Runs by itself the
-- first time anyone opens the pet in a new week.
create or replace function private.pet_credit_hearts()
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_from  timestamptz;
  v_until timestamptz := date_trunc('week', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok';
begin
  select credited_until into v_from from private.pet_hearts_batch where id = 1 for update;
  if v_from is null or v_from >= v_until then return; end if;

  insert into private.pet_wallets (therapist_id, hearts)
  select who, sum(h)::int from (
    select coalesce(m.sender_id, a.sender_id) as who, 2 as h
      from public.connect_messages m
      left join private.connect_anon_senders a on a.message_id = m.id
     where m.kudos_status = 'posted' and m.kudos_posted_at >= v_from and m.kudos_posted_at < v_until
    union all
    select m.recipient_id, 1
      from public.connect_messages m
     where m.kudos_status = 'posted' and m.kudos_posted_at >= v_from and m.kudos_posted_at < v_until
  ) x
  where who is not null
  group by who
  on conflict (therapist_id) do update set hearts = private.pet_wallets.hearts + excluded.hearts;

  update private.pet_hearts_batch set credited_until = v_until where id = 1;
end $$;
revoke execute on function private.pet_credit_hearts() from public, anon, authenticated;

-- Take hearts from my wallet, or stop with a friendly message.
create or replace function private.pet_spend(p_me uuid, p_hearts int)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  update private.pet_wallets set hearts = hearts - p_hearts
   where therapist_id = p_me and hearts >= p_hearts;
  if not found then
    raise exception 'Not enough hearts yet: you need %. Send a kudos to earn 2 (they arrive each Monday).', p_hearts;
  end if;
end $$;
revoke execute on function private.pet_spend(uuid, int) from public, anon, authenticated;

-- 4. What the page shows -----------------------------------------------------------------------
create or replace function public.pet_state()
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me    uuid := private.current_therapist_id();
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
begin
  if v_me is null then raise exception 'Please sign in again.'; end if;
  perform private.pet_credit_hearts();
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
    'treats_left', 2 - coalesce((select given from public.pet_treats where day = v_today), 0),
    'my_hearts', coalesce((select hearts from private.pet_wallets where therapist_id = v_me), 0),
    'can_manage', private.pet_can_manage(),
    'today', v_today);
end $$;

-- 5. Things everyone can do -------------------------------------------------------------------
-- Chip in hearts to teach a trick (no names kept). Using a learned trick is free.
create or replace function public.pet_chip_in(p_trick text, p_hearts int default 1)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := private.current_therapist_id();
  t    public.pet_tricks;
  v_n  int;
begin
  if v_me is null then raise exception 'Please sign in again.'; end if;
  if p_hearts is null or p_hearts < 1 or p_hearts > 100 then raise exception 'Chip in 1 to 100 hearts.'; end if;
  select * into t from public.pet_tricks where key = p_trick for update;
  if not found then raise exception 'Unknown trick.'; end if;
  if t.learned_on is not null then raise exception 'The pet already knows this trick.'; end if;
  v_n := least(p_hearts, t.cost - t.paid);
  perform private.pet_spend(v_me, v_n);
  update public.pet_tricks
     set paid = paid + v_n,
         learned_on = case when paid + v_n >= cost then (now() at time zone 'Asia/Bangkok')::date end
   where key = p_trick
  returning * into t;
  return jsonb_build_object('paid', t.paid, 'cost', t.cost, 'learned', t.learned_on is not null, 'spent', v_n);
end $$;

-- Buy a room gift (each one once). The name is saved only if the buyer chooses to show it.
create or replace function public.pet_buy_gift(p_key text, p_show_name boolean default true)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := private.current_therapist_id();
  g    public.pet_gifts;
begin
  if v_me is null then raise exception 'Please sign in again.'; end if;
  select * into g from public.pet_gifts where key = p_key for update;
  if not found then raise exception 'Unknown gift.'; end if;
  if g.bought_on is not null then raise exception 'Someone has already given this one. Pick another gift.'; end if;
  perform private.pet_spend(v_me, g.price);
  update public.pet_gifts
     set bought_on = (now() at time zone 'Asia/Bangkok')::date,
         giver_id  = case when coalesce(p_show_name, true) then v_me end,
         shown     = true
   where key = p_key;
  return jsonb_build_object('key', p_key, 'spent', g.price);
end $$;

-- Give a treat: 1 heart, at most 2 a day for the whole team, no name kept.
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
  perform private.pet_spend(v_me, 1);
  update public.pet_treats set given = given + 1 where day = v_today returning given into v_given;
  return jsonb_build_object('treats_left', 2 - v_given);
end $$;

-- 6. Admin + Portal manager ---------------------------------------------------------------------
create or replace function public.pet_set_name(p_name text, p_animal text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.pet_can_manage() then raise exception 'Only Admin or the Portal manager can name the pet.'; end if;
  update public.pet
     set name   = nullif(left(btrim(coalesce(p_name, '')), 30), ''),
         animal = coalesce(nullif(left(btrim(coalesce(p_animal, '')), 30), ''), animal)
   where id = 1;
end $$;

-- Put a bought gift out in the room or away in storage.
create or replace function public.pet_gift_show(p_key text, p_shown boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.pet_can_manage() then raise exception 'Only Admin or the Portal manager can tidy the room.'; end if;
  update public.pet_gifts set shown = coalesce(p_shown, true) where key = p_key and bought_on is not null;
  if not found then raise exception 'That gift hasn''t been given yet.'; end if;
end $$;

create or replace function public.pet_bath()
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.pet_can_manage() then raise exception 'Only Admin or the Portal manager can give a bath.'; end if;
  update public.pet set last_bath_on = (now() at time zone 'Asia/Bangkok')::date where id = 1;
end $$;

-- Change a price: p_kind 'gift' or 'trick'. A trick that is already learned stays learned.
create or replace function public.pet_set_price(p_kind text, p_key text, p_price int)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.pet_can_manage() then raise exception 'Only Admin or the Portal manager can change prices.'; end if;
  if p_price is null or p_price < 1 or p_price > 500 then raise exception 'Price must be 1 to 500 hearts.'; end if;
  if p_kind = 'gift' then
    update public.pet_gifts set price = p_price where key = p_key;
    if not found then raise exception 'Unknown gift.'; end if;
  elsif p_kind = 'trick' then
    -- a lower price can finish a trick that the team has already paid enough for
    update public.pet_tricks
       set cost = p_price,
           learned_on = coalesce(learned_on, case when paid >= p_price then (now() at time zone 'Asia/Bangkok')::date end)
     where key = p_key;
    if not found then raise exception 'Unknown trick.'; end if;
  else
    raise exception 'Unknown kind.';
  end if;
end $$;

revoke execute on function public.pet_state(), public.pet_chip_in(text, int), public.pet_buy_gift(text, boolean),
                           public.pet_give_treat(), public.pet_set_name(text, text), public.pet_gift_show(text, boolean),
                           public.pet_bath(), public.pet_set_price(text, text, int)
  from public, anon;
grant  execute on function public.pet_state(), public.pet_chip_in(text, int), public.pet_buy_gift(text, boolean),
                           public.pet_give_treat(), public.pet_set_name(text, text), public.pet_gift_show(text, boolean),
                           public.pet_bath(), public.pet_set_price(text, text, int)
  to authenticated;

-- 7. Private art store -------------------------------------------------------------------------
-- Upload the art in the dashboard (Storage → pet-art). Only signed-in staff can read it.
-- Nobody can add or change files from the app.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pet-art', 'pet-art', false, 10485760,
        array['image/jpeg','image/png','image/webp','image/svg+xml','application/json'])
on conflict (id) do update
  set public = false, file_size_limit = 10485760,
      allowed_mime_types = array['image/jpeg','image/png','image/webp','image/svg+xml','application/json'];

drop policy if exists "pet-art: staff read" on storage.objects;
create policy "pet-art: staff read" on storage.objects
  for select to authenticated
  using (bucket_id = 'pet-art' and (select private.pet_can_use()));

commit;

-- Check: the pet, its tricks and gifts, and when hearts were last counted
select 'pet' as what, coalesce(name, '(no name yet)') as item, animal as detail from public.pet
union all
select 'trick', name, paid || ' / ' || cost || ' hearts' from public.pet_tricks
union all
select 'gift', name, spot || ' · ' || price || ' hearts' || case when bought_on is not null then ' · given' else '' end from public.pet_gifts
union all
select 'hearts counted until', to_char(credited_until at time zone 'Asia/Bangkok', 'YYYY-MM-DD HH24:MI'), 'Thailand time'
  from private.pet_hearts_batch
union all
select 'art store', id, case when public then 'PUBLIC (wrong!)' else 'private' end from storage.buckets where id = 'pet-art';
