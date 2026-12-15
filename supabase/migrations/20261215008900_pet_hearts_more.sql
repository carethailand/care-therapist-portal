-- (keep) Portal 089 – Team pet: more ways to earn hearts (private thank-yous, ideas, concerns)
--
-- Run AFTER 088. Songg's request (2026-12-15). From the next Monday batch on:
--   * Thank-yous to a PERSON earn hearts whether or not Admin posts them on the board:
--       the person it's for gets 1, the sender gets 2. (Posted thank-yous to a team still
--       earn the sender 2, as before.) Nobody earns from a thank-you to themselves.
--       A kudos request waits until Admin has posted or declined it.
--   * Ideas and concerns earn the SENDER 3 hearts once the team has replied to them
--       (a reply the sender can see, not an internal note). At most 3 such messages count
--       per person per week (Thailand weeks, Monday to Sunday); extra ones still arrive,
--       they just earn nothing that week. Problems and questions earn nothing.
--   * Nothing is counted back in time: only thank-yous settled, and ideas / concerns
--       answered, after hearts were last counted (the date shown at the end).
--   * Anonymity (SAFEGUARDS 12): anonymous senders earn through the same locked link the
--       thank-yous already used. Only wallet totals are stored; nothing records which
--       message earned what, and nobody can see another person's hearts.
-- Safe to run again.

begin;

-- 1. When Admin / a supervisor decided a kudos request (so a declined one can count once) ----
alter table public.connect_messages add column if not exists kudos_decided_at timestamptz;

create or replace function public.connect_kudos_decide(p_message uuid, p_post boolean, p_text text, p_to text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.has_any_role(array['admin','supervisor']::public.app_role[]) then
    raise exception 'Only an admin or a supervisor can post kudos.';
  end if;
  update public.connect_messages
     set kudos_status = case when p_post then 'posted' else 'declined' end,
         kudos_text = case when p_post then nullif(btrim(coalesce(p_text, '')), '') end,
         kudos_to = case when p_to is null then kudos_to else left(nullif(btrim(p_to), ''), 80) end,
         kudos_posted_at = case when p_post then now() end,
         kudos_decided_at = coalesce(kudos_decided_at, now()),
         kudos_by = private.current_therapist_id()
   where id = p_message and kudos_request;
  if not found then raise exception 'This isn''t a kudos request.'; end if;
end $$;

-- 2. The weekly hearts batch, with the new rules ------------------------------------------------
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

  with ev as (
    select m.id, m.kind, m.recipient_id,
           coalesce(m.sender_id, a.sender_id) as sender,
           case
             when m.kind = 'thanks' and m.kudos_status = 'posted' then m.kudos_posted_at
             when m.kind = 'thanks' and m.send_to = 'person' and (m.kudos_status is null or m.kudos_status = 'declined')
               then coalesce(m.kudos_decided_at, m.created_at)
             when m.kind in ('idea', 'concern') then m.first_reply_at
           end as ev_at
      from public.connect_messages m
      left join private.connect_anon_senders a on a.message_id = m.id
  ), due as (
    select * from ev where ev_at >= v_from and ev_at < v_until
  ), ideas as (
    select sender,
           row_number() over (partition by sender, date_trunc('week', ev_at at time zone 'Asia/Bangkok') order by ev_at, id) as n
      from due
     where kind in ('idea', 'concern') and sender is not null
  )
  insert into private.pet_wallets (therapist_id, hearts)
  select who, sum(h)::int from (
    select sender as who, 2 as h from due
     where kind = 'thanks' and sender is not null and sender is distinct from recipient_id
    union all
    select recipient_id, 1 from due
     where kind = 'thanks' and recipient_id is not null and sender is distinct from recipient_id
    union all
    select sender, 3 from ideas where n <= 3
  ) x
  where who is not null
  group by who
  on conflict (therapist_id) do update set hearts = private.pet_wallets.hearts + excluded.hearts;

  update private.pet_hearts_batch set credited_until = v_until where id = 1;
end $$;
revoke execute on function private.pet_credit_hearts() from public, anon, authenticated;

commit;

-- Check: hearts are counted up to this time (Thailand). The new rules apply to everything after it.
select 'hearts counted until' as what, to_char(credited_until at time zone 'Asia/Bangkok', 'YYYY-MM-DD HH24:MI') as thailand_time
  from private.pet_hearts_batch where id = 1;
