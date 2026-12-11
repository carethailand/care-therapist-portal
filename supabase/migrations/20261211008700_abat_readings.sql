-- (keep) Portal 087 – ABAT reading list, inside each course module
--
-- Run AFTER 086. Songg's request (2026-12-11): put the ABAT reading list up for
-- learners, listed under each module. A reading that belongs to two modules
-- shows in both, and the second one says "Also in Module N: skip it if you've
-- already read it there."
--
--   * Who sees it: the same people who see the ABAT course (everyone signed in
--     reads the citations, like the module titles).
--   * Links ("Open"): same rule as the ABAT lesson links (Portal 078): only
--     Admin / Portal manager, supervisors and running ABAT learners get a link.
--     Everyone else sees the citation and "Link soon". Links come from
--     training_reading_links(); the browser cannot read the url column itself.
--   * Who changes it: Admin and the Portal manager only (checked here, in the
--     database): add, edit, remove, in ⚙️ Admin → Training content.
--   * The first list (9 modules, from Songg's Word file) is loaded below ONLY
--     when this table is empty. It is public journal citations, no people data.
--     The old single "Required & Recommended Readings" document is removed in
--     the same step (its text is kept in the private ABAT course setup file).
--   * The PDFs themselves are NOT stored in the Portal or on GitHub. Paste a
--     Google Drive share link ("anyone with the link can view") as the link.
-- Safe to run again.

begin;

-- 1. The readings ---------------------------------------------------------------
create table if not exists public.training_readings (
  id           uuid primary key default gen_random_uuid(),
  item_id      uuid not null references public.training_items (id) on delete cascade,  -- the module
  sort_order   integer not null default 0,
  kind         text not null default 'required' check (kind in ('required', 'recommended', 'text')),
  citation     text not null check (char_length(citation) between 1 and 700),
  note         text check (note is null or char_length(note) <= 200),
  url          text check (url is null or url ~* '^https?://'),
  also_item_id uuid references public.training_items (id) on delete set null,          -- the module where it is first listed
  created_at   timestamptz not null default now(),
  check (also_item_id is distinct from item_id)
);
create index if not exists training_readings_item_idx on public.training_readings (item_id, sort_order);

alter table public.training_readings enable row level security;
revoke all on public.training_readings from anon, authenticated;
-- The browser reads everything except url (links come from training_reading_links()).
grant select (id, item_id, sort_order, kind, citation, note, also_item_id, created_at)
  on public.training_readings to authenticated;
grant insert, update, delete on public.training_readings to authenticated;   -- Admin only, by the policies below

drop policy if exists "training_readings: signed-in read" on public.training_readings;
create policy "training_readings: signed-in read" on public.training_readings
  for select to authenticated using ((select private.current_therapist_id()) is not null);
drop policy if exists "training_readings: admin add" on public.training_readings;
create policy "training_readings: admin add" on public.training_readings
  for insert to authenticated with check ((select private.has_any_role(array['admin']::public.app_role[])));
drop policy if exists "training_readings: admin edit" on public.training_readings;
create policy "training_readings: admin edit" on public.training_readings
  for update to authenticated
  using      ((select private.has_any_role(array['admin']::public.app_role[])))
  with check ((select private.has_any_role(array['admin']::public.app_role[])));
drop policy if exists "training_readings: admin delete" on public.training_readings;
create policy "training_readings: admin delete" on public.training_readings
  for delete to authenticated using ((select private.has_any_role(array['admin']::public.app_role[])));

-- 2. The links you may open (same rule as training_item_links, Portal 078) -----------
create or replace function public.training_reading_links()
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
  select r.id,
         case when s.program_key <> 'abat' or me.staff or learner.ok then r.url end,
         (r.url is not null and s.program_key = 'abat' and not me.staff and not learner.ok)
    from public.training_readings r
    join public.training_items i on i.id = r.item_id
    join public.training_steps s on s.id = i.step_id
   cross join me
   cross join learner
   where me.tid is not null;
$$;

revoke execute on function public.training_reading_links() from public, anon;
grant  execute on function public.training_reading_links() to authenticated;

-- 3. First list, from Songg's Word file (only when the table is empty) ---------------
do $$
declare
  v_n integer;
begin
  if exists (select 1 from public.training_readings) then
    return;
  end if;

  with mods as (
    select m.n, (select i.id
                   from public.training_items i
                   join public.training_steps s on s.id = i.step_id
                  where s.program_key = 'abat' and s.kind = 'learn'
                    and i.title like 'Module ' || m.n || ' %'
                  order by i.created_at, i.id limit 1) as item_id
      from generate_series(1, 9) as m(n)
  ), src (n, sort_order, kind, citation, note, also_n) as (values
    (1, 10, 'required',    'Lovaas, O. I. (1987). Behavioral treatment and normal educational and intellectual functioning in young autistic children. Journal of Consulting and Clinical Psychology, 55(1), 3–9.', null, null),
    (1, 20, 'text',        'Cooper, J. O., Heron, T. E., & Heward, W. L. (2020). Applied Behavior Analysis (3rd ed.). Pearson.', 'Relevant chapters.', null),
    (1, 30, 'recommended', 'Schreibman, L., Dawson, G., Stahmer, A. C., et al. (2015). Naturalistic Developmental Behavioral Interventions: Empirically validated treatments for autism spectrum disorder. Journal of Autism and Developmental Disorders, 45(8), 2411–2428.', null, null),
    (2, 10, 'required',    'QABA / Ethics Code for Behavior Analysts (current edition). Provider-supplied code of ethics, policies and procedures.', null, null),
    (2, 20, 'recommended', 'Rohrer, J. L., Marshall, K. B., Suzio, C., & Weiss, M. J. (2021). Soft skills: The case for compassionate approaches or how behavior analysis keeps finding its heart. Behavior Analysis in Practice, 14(4), 1135–1143.', null, null),
    (3, 10, 'required',    'Baer, D. M., Wolf, M. M., & Risley, T. R. (1968). Some current dimensions of applied behavior analysis. Journal of Applied Behavior Analysis, 1(1), 91–97.', null, null),
    (3, 20, 'required',    'Sundberg, M. L., & Michael, J. (2001). The benefits of Skinner’s analysis of verbal behavior for children with autism. Behavior Modification, 25(5), 698–724.', null, null),
    (3, 30, 'required',    'Premack, D. (1959). Toward empirical behavior laws: I. Positive reinforcement. Psychological Review, 66(4), 219–233.', 'Premack principle.', null),
    (3, 40, 'text',        'Cooper, J. O., Heron, T. E., & Heward, W. L. (2020). Applied Behavior Analysis (3rd ed.). Pearson.', 'Relevant chapters.', null),
    (4, 10, 'required',    'Carr, E. G., & Durand, V. M. (1985). Reducing behavior problems through functional communication training. Journal of Applied Behavior Analysis, 18(2), 111–126.', null, null),
    (4, 20, 'required',    'Bondy, A., & Frost, L. (1994). The picture exchange communication system. Focus on Autistic Behavior, 9(3), 1–19.', 'Visual and augmentative communication.', null),
    (4, 30, 'text',        'Cooper, J. O., Heron, T. E., & Heward, W. L. (2020). Applied Behavior Analysis (3rd ed.). Pearson.', 'Relevant chapters.', null),
    (5, 10, 'text',        'Cooper, J. O., Heron, T. E., & Heward, W. L. (2020). Applied Behavior Analysis (3rd ed.). Pearson.', 'Relevant chapters.', null),
    (5, 20, 'recommended', 'Schreibman, L., Dawson, G., Stahmer, A. C., et al. (2015). Naturalistic Developmental Behavioral Interventions: Empirically validated treatments for autism spectrum disorder. Journal of Autism and Developmental Disorders, 45(8), 2411–2428.', null, 1),
    (6, 10, 'required',    'Hart, B., & Risley, T. R. (1975). Incidental teaching of language in the preschool. Journal of Applied Behavior Analysis, 8(4), 411–420.', null, null),
    (6, 20, 'required',    'Sundberg, M. L., & Michael, J. (2001). The benefits of Skinner’s analysis of verbal behavior for children with autism. Behavior Modification, 25(5), 698–724.', null, 3),
    (7, 10, 'text',        'Cooper, J. O., Heron, T. E., & Heward, W. L. (2020). Applied Behavior Analysis (3rd ed.). Pearson.', 'Relevant chapters.', null),
    (7, 20, 'recommended', 'Schreibman, L., Dawson, G., Stahmer, A. C., et al. (2015). Naturalistic Developmental Behavioral Interventions: Empirically validated treatments for autism spectrum disorder. Journal of Autism and Developmental Disorders, 45(8), 2411–2428.', 'PRT as an NDBI.', 1),
    (8, 10, 'required',    'Iwata, B. A., Dorsey, M. F., Slifer, K. J., Bauman, K. E., & Richman, G. S. (1982/1994). Toward a functional analysis of self-injury. Journal of Applied Behavior Analysis, 27(2), 197–209.', null, null),
    (8, 20, 'required',    'Carr, E. G., & Durand, V. M. (1985). Reducing behavior problems through functional communication training. Journal of Applied Behavior Analysis, 18(2), 111–126.', null, 4),
    (8, 30, 'recommended', 'Hanley, G. P., Jin, C. S., Vanselow, N. R., & Hanratty, L. A. (2014). Producing meaningful improvements in problem behavior of children with autism via synthesized analyses and treatments. Journal of Applied Behavior Analysis, 47(1), 16–36.', null, null),
    (8, 40, 'recommended', 'Tarbox, C., Tarbox, J., et al. (2023). Kind extinction: A procedural variation on traditional extinction. Behavior Analysis in Practice.', null, null),
    (9, 10, 'required',    'Baer, D. M., Wolf, M. M., & Risley, T. R. (1968). Some current dimensions of applied behavior analysis. Journal of Applied Behavior Analysis, 1(1), 91–97.', 'Measurement and the dimensions of ABA.', 3),
    (9, 20, 'text',        'Cooper, J. O., Heron, T. E., & Heward, W. L. (2020). Applied Behavior Analysis (3rd ed.). Pearson.', 'Relevant chapters.', null)
  )
  insert into public.training_readings (item_id, sort_order, kind, citation, note, also_item_id)
  select m.item_id, s.sort_order, s.kind, s.citation, s.note, a.item_id
    from src s
    join mods m on m.n = s.n
    left join mods a on a.n = s.also_n
   where m.item_id is not null;

  get diagnostics v_n = row_count;

  -- The old single document is replaced by the readings under each module.
  if v_n > 0 then
    delete from public.training_items i
     using public.training_steps s
     where s.id = i.step_id and s.program_key = 'abat' and s.kind = 'learn'
       and i.title = 'Required & Recommended Readings' and i.kind = 'document';
  end if;
end $$;

commit;

-- Check 1: readings per module (expect 3, 2, 4, 3, 2, 2, 2, 4, 2 for Modules 1–9 on a first run).
select regexp_replace(i.title, ' — .*$', '') as module, count(r.id) as readings
  from public.training_items i
  join public.training_steps s on s.id = i.step_id and s.program_key = 'abat' and s.kind = 'learn'
  left join public.training_readings r on r.item_id = i.id
 where i.title like 'Module %'
 group by i.title, i.sort_order
 order by i.sort_order;

-- Check 2: the browser can read these columns (url must NOT be in this list).
select column_name as columns_the_browser_can_read
  from information_schema.column_privileges
 where table_schema = 'public' and table_name = 'training_readings'
   and grantee = 'authenticated' and privilege_type = 'SELECT'
 order by column_name;
