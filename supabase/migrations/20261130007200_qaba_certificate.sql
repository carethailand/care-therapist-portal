-- (keep) Portal 072 – QABA certificate: hours, dates, signature, register
--
-- Run AFTER 071. QABA approved CARE as an ABAT coursework provider. Its rules say
-- every certificate must show: the participant's name, the QABA approved-provider
-- logo, the course title, the date(s) of attendance, the provider's printed name
-- and QABA provider number, and the number of hours completed.
--
--   * New course settings (Admin → Training content → Course settings):
--       hours, QABA provider number, "QABA approved from" date, and the printed
--       name + role under the signature.
--   * Each certificate now keeps its own "attended from" date and hours, so it
--     always reprints the same way. Certificates already issued are filled in.
--   * The signature picture lives in a private store ("cert-signature"). It is
--     NOT in the public code. Only signed-in people can load it, when a
--     certificate opens. Upload it in the Supabase dashboard (see SUPABASE_SETUP).
--   * Certificates can no longer be wiped out by deleting a person's record.
--
-- Nothing is deleted. Safe to run again.

begin;

-- 1. Course settings ---------------------------------------------------------------
alter table public.training_programs
  add column if not exists certificate_hours       numeric(5,1) check (certificate_hours > 0 and certificate_hours <= 999),
  add column if not exists certificate_provider_no text check (char_length(certificate_provider_no) <= 40),
  add column if not exists certificate_qaba_from   date,
  add column if not exists certificate_signer      text check (char_length(certificate_signer) <= 80),
  add column if not exists certificate_signer_role text check (char_length(certificate_signer_role) <= 80);

update public.training_programs
   set certificate_title       = 'Applied Behavior Analysis Technician (ABAT) Coursework',
       certificate_hours       = coalesce(certificate_hours, 40),
       certificate_provider_no = coalesce(certificate_provider_no, 'QCB-581'),
       certificate_qaba_from   = coalesce(certificate_qaba_from, (now() at time zone 'Asia/Bangkok')::date),
       certificate_signer_role = coalesce(certificate_signer_role, 'Clinical Director'),
       -- The old small print said the course was not QABA certified; it is now approved.
       certificate_note        = case when certificate_note ilike '%does not itself confer%' then null else certificate_note end
 where key = 'abat';

-- 2. Each certificate keeps its own dates and hours ------------------------------------
alter table public.certificates
  add column if not exists attended_from date,
  add column if not exists hours         numeric(5,1);

update public.certificates c
   set attended_from = e.started_on
  from public.training_enrollments e
 where e.id = c.enrollment_id and c.attended_from is null;

update public.certificates c
   set hours = p.certificate_hours
  from public.training_programs p
 where p.key = c.program_key and c.hours is null and p.certificate_hours is not null;

-- 3. Certificates are records: deleting a person must not delete them ----------------
alter table public.certificates drop constraint if exists certificates_therapist_id_fkey;
alter table public.certificates
  add constraint certificates_therapist_id_fkey
  foreign key (therapist_id) references public.therapists (id) on delete restrict;

-- 4. New certificates get the dates and hours too --------------------------------------
create or replace function private.issue_certificate(p_enrollment uuid)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_e    public.training_enrollments;
  v_t    public.therapists;
  v_p    public.training_programs;
  v_id   uuid;
begin
  select id into v_id from public.certificates where enrollment_id = p_enrollment;
  if found then return v_id; end if;

  select * into v_e from public.training_enrollments where id = p_enrollment;
  select * into v_t from public.therapists           where id = v_e.therapist_id;
  select * into v_p from public.training_programs    where key = v_e.program_key;

  insert into public.certificates (code, therapist_id, program_key, enrollment_id, full_name, title, attended_from, hours)
  values ('CARE-' || upper(v_p.key) || '-'
            || to_char(now() at time zone 'Asia/Bangkok', 'YYYY') || '-'
            || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)),
          v_t.id, v_p.key, p_enrollment, v_t.full_name,
          coalesce(v_p.certificate_title, v_p.title),
          v_e.started_on, v_p.certificate_hours)
  returning id into v_id;

  insert into public.journey_events (therapist_id, stage, event_type, title, recorded_by)
  values (v_t.id, v_t.stage, 'certificate', 'Certificate: ' || coalesce(v_p.certificate_title, v_p.title) || ' 🎓', null);
  return v_id;
end $$;

-- 5. Private signature store -------------------------------------------------------------
-- One picture, "signature.png". Signed-in people can read it (it prints on their
-- certificate); nobody can add or change it from the app. Upload it in the dashboard.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cert-signature', 'cert-signature', false, 1048576, array['image/png','image/jpeg','image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "cert-signature: signed-in read" on storage.objects;
create policy "cert-signature: signed-in read" on storage.objects
  for select to authenticated
  using (bucket_id = 'cert-signature');

commit;

-- Check: the ABAT course settings and how many certificates got dates / hours.
select key, certificate_title, certificate_hours, certificate_provider_no, certificate_qaba_from,
       certificate_signer_role,
       (select count(*) from public.certificates c where c.program_key = p.key) as certificates,
       (select count(*) from public.certificates c where c.program_key = p.key and c.attended_from is not null) as with_dates
  from public.training_programs p
 order by sort_order;
