-- (keep) Portal 091 – Team pet: hearts for Admin / HR who mark an idea or concern Resolved
--
-- Run AFTER 090. Songg's request (2026-12-15): Admin work hard to support the team, so when they
-- mark a CARE Connect idea or concern as Resolved they earn 3 hearts.
--   * WHO: Admin and HR (the people who see and answer the Admin inbox). Nobody else earns this.
--   * WHAT: an IDEA or CONCERN, marked Resolved after the team has replied (a reply the sender can
--       see, not an internal note). Problems, questions and thank-yous earn nothing this way.
--   * HOW MUCH: 3 hearts, straight away (not the Monday batch). No weekly limit.
--   * ONCE ONLY: each message pays out one time ever. Re-opening it and marking it Resolved again
--       (by anyone) earns nothing more.
--   * Not for your own message: if the sender is the person marking it Resolved, nothing is paid.
--   * Messages that were already Resolved before this step earn nothing (we never recorded who
--       resolved them).
--   * Anonymity (SAFEGUARDS 12): hearts go to the person who clicked Resolved, never to the sender.
--       Only a yes/no mark ("paid") is stored on the message, and the wallet total. The database
--       only compares the sender with the person clicking, to skip your own message; it never
--       shows or stores who the sender is. No list, no leaderboard: you see only your own hearts.
-- Safe to run again.

begin;

-- 1. A yes/no mark so a message pays out only once (not readable by the app: no grant) ------------
alter table public.connect_messages add column if not exists solved_paid boolean not null default false;

-- 2. Status changes now pay the 3 hearts and say how many were earned (0 or 3) ---------------------
drop function if exists public.connect_update(uuid, text, uuid, boolean);

create function public.connect_update(p_message uuid, p_status text, p_assigned uuid, p_unassign boolean)
returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_msg    public.connect_messages;
  v_me     uuid := private.current_therapist_id();
  v_sender uuid;
  v_earned int := 0;
begin
  select * into v_msg from public.connect_messages where id = p_message for update;
  if not found or not private.connect_visible(v_msg.send_to, v_msg.recipient_id, v_msg.forwarded_at) then
    raise exception 'Message not found.';
  end if;
  if p_status is not null and p_status not in ('received','in_progress','resolved') then raise exception 'Unknown status.'; end if;

  update public.connect_messages
     set status = coalesce(p_status, status),
         assigned_to = case when coalesce(p_unassign, false) then null else coalesce(p_assigned, assigned_to) end,
         last_activity_at = now()
   where id = p_message;

  if p_status = 'resolved' and v_msg.status <> 'resolved'
     and not v_msg.solved_paid
     and v_msg.kind in ('idea', 'concern')
     and v_msg.first_reply_at is not null
     and v_me is not null
     and private.has_exact_role(array['admin','hr']::public.app_role[]) then
    -- not for your own message (compared inside the database only; never shown or stored)
    v_sender := coalesce(v_msg.sender_id, (select a.sender_id from private.connect_anon_senders a where a.message_id = p_message));
    if v_sender is distinct from v_me then
      update public.connect_messages set solved_paid = true where id = p_message;
      insert into private.pet_wallets (therapist_id, hearts) values (v_me, 3)
        on conflict (therapist_id) do update set hearts = private.pet_wallets.hearts + 3;
      v_earned := 3;
    end if;
  end if;
  return v_earned;
end $$;

revoke execute on function public.connect_update(uuid, text, uuid, boolean) from public, anon;
grant  execute on function public.connect_update(uuid, text, uuid, boolean) to authenticated;

commit;

-- Check: the first line must say false (the app can't read the mark), the second true (Resolved pays hearts)
select 'app can read solved_paid' as what,
       has_column_privilege('authenticated', 'public.connect_messages', 'solved_paid', 'select') as answer
union all
select 'connect_update pays hearts', (pg_get_functiondef('public.connect_update(uuid,text,uuid,boolean)'::regprocedure) like '%pet_wallets%');
