-- (keep) Portal 081 – Team pet: 3 starter hearts + catch-up for older kudos
--
-- Run AFTER 080. Safe to run again (nobody gets anything twice).
--   * Starter hearts: everyone gets 3 hearts once, the first time they open the pet
--     (people who already opened it get theirs on their next visit). New staff get
--     theirs the same way. Nobody gets them twice.
--   * Catch-up: kudos posted BEFORE the pet started counting (080 counted from the
--     Monday of the week it was first run) now earn hearts too, the same way:
--     sender +2, the person it's for +1 (named and anonymous kudos). Done once, right
--     now, when this file runs. Like the weekly batch, only wallet totals are saved:
--     no list of which kudos earned what (SAFEGUARDS 12).

begin;

-- 1. Who already got their 3 starter hearts, and one-time jobs already done (locked) --------
create table if not exists private.pet_starter (
  therapist_id uuid primary key references public.therapists (id) on delete cascade,
  given_at     timestamptz not null default now()
);
create table if not exists private.pet_once (
  key     text primary key,
  done_at timestamptz not null default now()
);
alter table private.pet_starter enable row level security;   -- no policies: functions only
alter table private.pet_once    enable row level security;
revoke all on private.pet_starter, private.pet_once from public, anon, authenticated;

-- 2. Catch-up: hearts for kudos posted before the pet started counting (once only) ---------
do $$
declare
  v_until timestamptz;
begin
  if exists (select 1 from private.pet_once where key = 'catch_up_old_kudos') then return; end if;
  -- 080 started counting at Monday 00:00 (Thailand) of the week it first ran: 30 Nov 2026.
  select least(timestamptz '2026-11-30 00:00:00+07', credited_until) into v_until
    from private.pet_hearts_batch where id = 1;
  if v_until is null then raise exception 'Run 080 (team pet) first.'; end if;

  insert into private.pet_wallets (therapist_id, hearts)
  select who, sum(h)::int from (
    select coalesce(m.sender_id, a.sender_id) as who, 2 as h
      from public.connect_messages m
      left join private.connect_anon_senders a on a.message_id = m.id
     where m.kudos_status = 'posted' and m.kudos_posted_at < v_until
    union all
    select m.recipient_id, 1
      from public.connect_messages m
     where m.kudos_status = 'posted' and m.kudos_posted_at < v_until
  ) x
  where who is not null
  group by who
  on conflict (therapist_id) do update set hearts = private.pet_wallets.hearts + excluded.hearts;

  insert into private.pet_once (key) values ('catch_up_old_kudos');
end $$;

-- 3. Give my 3 starter hearts if I haven't had them. True = just given now. -----------------
create or replace function private.pet_give_starter(p_me uuid)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into private.pet_starter (therapist_id) values (p_me) on conflict (therapist_id) do nothing;
  if not found then return false; end if;
  insert into private.pet_wallets (therapist_id, hearts) values (p_me, 3)
  on conflict (therapist_id) do update set hearts = private.pet_wallets.hearts + 3;
  return true;
end $$;
revoke execute on function private.pet_give_starter(uuid) from public, anon, authenticated;

-- 4. What the page shows (same as 080, plus starter hearts and 'starter_new') ----------------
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
    'treats_left', 2 - coalesce((select given from public.pet_treats where day = v_today), 0),
    'my_hearts', coalesce((select hearts from private.pet_wallets where therapist_id = v_me), 0),
    'starter_new', v_new,
    'can_manage', private.pet_can_manage(),
    'today', v_today);
end $$;
revoke execute on function public.pet_state() from public, anon;
grant  execute on function public.pet_state() to authenticated;

commit;

-- Check: catch-up done once, and how many people have had hearts so far (no names, no amounts)
select 'catch-up for older kudos' as what,
       coalesce((select 'done ' || to_char(done_at at time zone 'Asia/Bangkok', 'YYYY-MM-DD HH24:MI')
                   from private.pet_once where key = 'catch_up_old_kudos'), 'NOT done') as result
union all
select 'people with a hearts wallet', count(*)::text from private.pet_wallets
union all
select 'people given 3 starter hearts', count(*)::text from private.pet_starter;
