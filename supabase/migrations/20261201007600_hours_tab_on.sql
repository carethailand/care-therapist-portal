-- (keep) Portal 076 – Switch on the Hours tab
--
-- Run AFTER 075. The Hours tab (until now an empty placeholder, hidden) becomes
-- the home for direct hours:
--   * My hours: everyone with a rank (applicant, therapist, senior, QCD, supervisor).
--   * Team: Admin + Portal manager see everyone; supervisors see their own and the
--     therapists' (the database rule from Portal 074 still decides).
-- HR is not included (office role). ABAT hours stay in the Supervision tab.
-- Nothing is deleted. Safe to run again.

begin;

update public.app_modules
   set enabled     = true,
       label       = 'Hours',
       description = 'Your direct hours, badges and month by month',
       roles       = array['admin','manager','supervisor','qcd','senior','therapist','applicant']::public.app_role[]
 where key = 'hours';

commit;

-- Check (expect 1 row, enabled = true).
select key, label, enabled, roles from public.app_modules where key = 'hours';
