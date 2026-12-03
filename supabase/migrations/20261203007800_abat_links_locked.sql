-- (keep) Portal 078 – ABAT course links: only for people who may watch
--
-- Run AFTER 077. Songg's request (2026-12-03): the ABAT course videos have a
-- limited viewing time, so not everyone at CARE should be able to open them.
--
-- Who can open an ABAT lesson link (Canva / video / any link):
--   * Admin (and the Portal manager), to manage the links
--   * Supervisors, for teaching
--   * A learner on ABAT Coursework that is still running: status 'active' and
--     the finish date not passed (an admin extension opens it again)
-- Everyone else (preview, finished, finish date passed, withdrawn) sees the
-- lesson titles but no link. Other programmes are unchanged.
--
-- How: the browser can no longer read training_items.url directly. Links come
-- from training_item_links(), which only returns the ones you may open.
-- Admin still adds and edits links as before. Safe to run again.

-- 1. The browser reads every column of training_items except url.
revoke select on public.training_items from authenticated;
grant  select (id, step_id, sort_order, title, kind, note, body, created_at)
  on public.training_items to authenticated;

-- 2. The links you may open. locked = there is a link, but not for you.
create or replace function public.training_item_links()
returns table (id uuid, url text, locked boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select private.current_therapist_id() as tid,
           private.has_any_role(array['admin','supervisor']::public.app_role[]) as staff
  ), learner as (
    select exists (
      select 1 from public.training_enrollments e, me
       where e.therapist_id = me.tid
         and e.program_key  = 'abat'
         and e.status       = 'active'
         and (e.due_on is null or e.due_on >= (now() at time zone 'Asia/Bangkok')::date)
    ) as ok
  )
  select i.id,
         case when s.program_key <> 'abat' or me.staff or learner.ok then i.url end,
         (i.url is not null and s.program_key = 'abat' and not me.staff and not learner.ok)
    from public.training_items i
    join public.training_steps s on s.id = i.step_id
   cross join me
   cross join learner
   where me.tid is not null;
$$;

revoke execute on function public.training_item_links() from public, anon;
grant  execute on function public.training_item_links() to authenticated;

-- Check: url should NOT be in this list (it's hidden from the browser now).
select column_name as columns_the_browser_can_read
  from information_schema.column_privileges
 where table_schema = 'public' and table_name = 'training_items'
   and grantee = 'authenticated' and privilege_type = 'SELECT'
 order by column_name;
