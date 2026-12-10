-- (keep) Portal 083 – Office team yearly evaluation
--
-- The GM (Portal manager role, exactly — NOT every admin, because office staff
-- are admins themselves) scores office staff once a year on a job checklist:
-- Admin Assistant, Scheduling Administrator, Housekeeper (12 items each, 0–3).
--   * GM: picks the checklist, scores, writes the summary, marks it finished,
--     shares it, edits the checklists, and picks extra people who may see it.
--   * The person: sees theirs only after the GM shares it, then signs.
--   * Extra viewers (picked by the GM): see it once it's finished.
--   * Someone with no Portal login (e.g. housekeeper): the GM types a short
--     name, scores and prints it. No sharing or signing.
-- Each evaluation keeps a copy of the checklist it was scored with, so editing a
-- checklist only changes new evaluations. Scores are worked out here, not in
-- the browser. No child data anywhere.
-- Safe to run again.

begin;

-- 1. Who is the GM? (exact role)
create or replace function private.oe_is_gm()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.has_exact_role(array['manager']::public.app_role[])
$$;
revoke execute on function private.oe_is_gm() from public, anon;
grant  execute on function private.oe_is_gm() to authenticated;

-- 2. Tables -----------------------------------------------------------------
create table if not exists public.office_eval_forms (
  key         text primary key check (key ~ '^[a-z0-9_]{2,30}$'),
  title       text not null check (length(title) between 2 and 80),
  items       jsonb not null,            -- [{key, title, detail}]
  archived    boolean not null default false,
  sort_order  integer not null default 100,
  updated_by  uuid references public.therapists (id) on delete set null,
  updated_at  timestamptz not null default now()
);

create table if not exists public.office_evals (
  id            uuid primary key default gen_random_uuid(),
  year          integer not null check (year between 2024 and 2100),
  therapist_id  uuid references public.therapists (id) on delete cascade,
  paper_name    text check (paper_name is null or length(paper_name) between 1 and 40),
  form_key      text not null references public.office_eval_forms (key),
  form_title    text not null,
  items         jsonb not null,           -- copy of the checklist when started
  scores        jsonb not null default '{}'::jsonb,   -- {item: 0..3}
  notes         jsonb not null default '{}'::jsonb,   -- {item: text}
  summary       jsonb not null default '{}'::jsonb,   -- {strengths, improve, goals, follow_up}
  total         integer,
  average       numeric(4,2),
  scored        integer not null default 0,
  evaluator_id  uuid references public.therapists (id) on delete set null,
  finished_at   timestamptz,
  shared_at     timestamptz,
  signed_at     timestamptz,
  sign_comment  text,
  created_by    uuid references public.therapists (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_by    uuid references public.therapists (id) on delete set null,
  updated_at    timestamptz not null default now(),
  constraint office_evals_who check ((therapist_id is null) <> (paper_name is null))
);
create unique index if not exists office_evals_one_a_year
  on public.office_evals (year, therapist_id) where therapist_id is not null;

create table if not exists public.office_eval_viewers (
  eval_id       uuid not null references public.office_evals (id) on delete cascade,
  therapist_id  uuid not null references public.therapists (id) on delete cascade,
  added_by      uuid references public.therapists (id) on delete set null,
  added_at      timestamptz not null default now(),
  primary key (eval_id, therapist_id)
);
create index if not exists office_eval_viewers_who on public.office_eval_viewers (therapist_id);

-- 3. Who can read one evaluation?
create or replace function private.oe_can_read(p_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.office_evals e
    where e.id = p_id
      and ( private.oe_is_gm()
            or (e.therapist_id = private.current_therapist_id() and e.shared_at is not null)
            or (e.finished_at is not null and exists (
                  select 1 from public.office_eval_viewers v
                  where v.eval_id = e.id and v.therapist_id = private.current_therapist_id()))))
$$;
revoke execute on function private.oe_can_read(uuid) from public, anon;
grant  execute on function private.oe_can_read(uuid) to authenticated;

alter table public.office_eval_forms   enable row level security;
alter table public.office_evals        enable row level security;
alter table public.office_eval_viewers enable row level security;

drop policy if exists office_eval_forms_read on public.office_eval_forms;
create policy office_eval_forms_read on public.office_eval_forms
  for select to authenticated using (private.oe_is_gm());
drop policy if exists office_evals_read on public.office_evals;
create policy office_evals_read on public.office_evals
  for select to authenticated using (private.oe_can_read(id));
drop policy if exists office_eval_viewers_read on public.office_eval_viewers;
create policy office_eval_viewers_read on public.office_eval_viewers
  for select to authenticated using (private.oe_can_read(eval_id));

-- Read only from the app; every change goes through the functions below.
revoke all on public.office_eval_forms, public.office_evals, public.office_eval_viewers from anon, authenticated;
grant select on public.office_eval_forms, public.office_evals, public.office_eval_viewers to authenticated;

-- 4. The three checklists (added once; the GM's later edits are kept) ---------
insert into public.office_eval_forms (key, title, sort_order, items) values
('admin_assistant', 'Admin Assistant', 10, '[
 {"key":"i1","title":"การทำ IC / Payroll","detail":"การทำ IC และ Payroll ได้อย่างถูกต้องและครบถ้วน ไม่ให้เกิดข้อผิดพลาด"},
 {"key":"i2","title":"การจัดการข้อมูลและฐานข้อมูล","detail":"บันทึกและปรับปรุงข้อมูลนักเรียน ผู้ปกครอง และพนักงานอย่างเป็นระบบ"},
 {"key":"i3","title":"การจัดการใบแจ้งหนี้และใบเสร็จ","detail":"จัดทำ-ส่งใบแจ้งหนี้ ใบเสร็จ และติดตามเอกสารการชำระเงินตามขั้นตอนให้ตรงเวลา"},
 {"key":"i4","title":"การประสานงาน","detail":"ประสานงานกับผู้ปกครอง พนักงาน โรงเรียน และหน่วยงานภายนอกได้อย่างเหมาะสม"},
 {"key":"i5","title":"การบริการและการสื่อสาร","detail":"ให้ข้อมูลครบถ้วนและใช้ถ้อยคำสุภาพ ชัดเจน และตอบกลับภายในเวลาที่เหมาะสม"},
 {"key":"i6","title":"การจัดเก็บและรักษาความลับ","detail":"จัดเก็บเอกสารและข้อมูลสำคัญอย่างปลอดภัย จำกัดการเข้าถึงตามหน้าที่"},
 {"key":"i7","title":"งานฝ่ายบุคคล","detail":"สนับสนุนด้านเอกสาร การจัดการอบรมของพนักงาน การลา การรับพนักงานใหม่ และงานด้าน HR อื่นๆ ตามที่ได้รับมอบหมาย"},
 {"key":"i8","title":"การจัดการงานหลายรายการ","detail":"จัดลำดับความสำคัญและดำเนินงานหลายเรื่องได้โดยไม่ตกหล่น"},
 {"key":"i9","title":"ความตรงต่อเวลาและความรับผิดชอบ","detail":"ส่งมอบงานตรงเวลา แจ้งปัญหาและติดตามงานจนเสร็จ"},
 {"key":"i10","title":"การใช้โปรแกรมและระบบงาน","detail":"ใช้ Word, Excel, Google Workspace, Canva และระบบโปรแกรมภายในต่างๆ ได้เหมาะสม"},
 {"key":"i11","title":"การแก้ไขปัญหาเฉพาะหน้า","detail":"ตรวจพบข้อผิดพลาดและเสนอแนวทางแก้ไขได้อย่างเหมาะสม"},
 {"key":"i12","title":"การทำงานเป็นทีม","detail":"ให้ความร่วมมือและสนับสนุนทีม รับฟังข้อเสนอแนะ และ update ข้อมูลกับทีมและหัวหน้าทีม"}
]'::jsonb),
('scheduling_admin', 'Scheduling Administrator', 20, '[
 {"key":"i1","title":"ความถูกต้องของตารางเวลา","detail":"จัดตารางเด็ก นักบำบัด และ Supervisor ได้ถูกต้อง ลดการชนหรือซ้ำซ้อน"},
 {"key":"i2","title":"การจัดสรรบุคลากร","detail":"จับคู่บุคลากรกับเคสตามความเหมาะสม ทักษะ และข้อจำกัดของแต่ละเคส"},
 {"key":"i3","title":"การจัดการการเปลี่ยนแปลง","detail":"ปรับตารางเมื่อมีการลา ยกเลิก หรือเปลี่ยนแปลงบริการได้รวดเร็วตามเวลา"},
 {"key":"i4","title":"การแจ้งตารางและยืนยันนัด","detail":"แจ้งตารางและยืนยันนัดกับผู้เกี่ยวข้องครบถ้วนและทันเวลา"},
 {"key":"i5","title":"การประสานงานกับทีม","detail":"ประสานงานกับผู้ปกครอง Therapist, Senior, Supervisor และ Admin ได้ชัดเจน"},
 {"key":"i6","title":"การติดตามชั่วโมงการบริการ","detail":"ตรวจสอบชั่วโมง Plan และ Actual และข้อมูล Time Logging"},
 {"key":"i7","title":"การแก้ไขตารางที่ขัดแย้ง","detail":"ตรวจสอบและแก้ไขตารางชน ชั่วโมงเกิน หรือช่วงเวลาที่ไม่เหมาะสม"},
 {"key":"i8","title":"การบันทึกและจัดเก็บข้อมูล","detail":"บันทึกข้อมูลการเปลี่ยนแปลงและข้อมูลตารางอย่างเป็นระบบ"},
 {"key":"i9","title":"การจัดลำดับความสำคัญ","detail":"จัดการงานเร่งด่วนและผลกระทบต่อการให้บริการได้เหมาะสม"},
 {"key":"i10","title":"ความตรงต่อเวลาและการติดตามงาน","detail":"ดำเนินงานตามกำหนด ติดตามคำตอบและยืนยันผลจนเสร็จ"},
 {"key":"i11","title":"การรักษาความลับ","detail":"ดูแลข้อมูลเด็ก ผู้ปกครอง และพนักงานอย่างเหมาะสม"},
 {"key":"i12","title":"การทำงานเป็นทีมและการสื่อสาร","detail":"สื่อสาร ประสานงานและร่วมมือกับทุกฝ่าย"}
]'::jsonb),
('housekeeper', 'Housekeeper (แม่บ้าน)', 30, '[
 {"key":"i1","title":"ความสะอาดพื้นที่ส่วนกลาง","detail":"ทำความสะอาดทางเดิน โถงรับรอง และพื้นที่ส่วนกลางให้สะอาดสม่ำเสมอ"},
 {"key":"i2","title":"ความสะอาดห้องเรียนและห้องบำบัด","detail":"ทำความสะอาดพื้น โต๊ะ เก้าอี้ และพื้นผิวที่ใช้งานตามรอบที่กำหนด"},
 {"key":"i3","title":"ความสะอาดห้องน้ำ","detail":"ทำความสะอาดและตรวจสอบห้องน้ำให้ถูกสุขลักษณะ มีกระดาษและสบู่พร้อมใช้"},
 {"key":"i4","title":"การจัดเก็บอุปกรณ์และของใช้","detail":"จัดเก็บอุปกรณ์ทำความสะอาดและของใช้ให้เป็นระเบียบและปลอดภัย"},
 {"key":"i5","title":"การจัดการขยะ","detail":"เก็บและแยกขยะตามประเภท นำไปทิ้งตามรอบ ไม่ปล่อยให้ล้นหรือมีกลิ่น"},
 {"key":"i6","title":"การดูแลความปลอดภัย","detail":"ระมัดระวังพื้นเปียก สายไฟ และสิ่งกีดขวาง พร้อมติดป้ายเตือนเมื่อจำเป็น"},
 {"key":"i7","title":"การใช้ผลิตภัณฑ์ทำความสะอาด","detail":"เลือกใช้และผสมน้ำยาตามฉลาก ไม่ใช้สารเคมีผิดประเภทหรือเกินปริมาณ"},
 {"key":"i8","title":"การดูแลอุปกรณ์และทรัพย์สิน","detail":"ใช้งานอุปกรณ์อย่างถูกวิธี แจ้งเมื่อชำรุดหรือจำเป็นต้องเติมของ"},
 {"key":"i9","title":"การปฏิบัติตามตารางงาน","detail":"ทำงานตามตารางและตรวจเช็กพื้นที่ตามรอบที่ได้รับมอบหมาย"},
 {"key":"i10","title":"สุขอนามัยส่วนบุคคล","detail":"แต่งกายสะอาด ล้างมือ และปฏิบัติตามหลักสุขอนามัย"},
 {"key":"i11","title":"มารยาทและการทำงานในพื้นที่เด็ก","detail":"ใช้คำพูดสุภาพ ระมัดระวังสิ่งของและความเป็นส่วนตัวของเด็ก"},
 {"key":"i12","title":"ความรับผิดชอบและการรายงาน","detail":"ตรงต่อเวลา แจ้งปัญหา ความเสียหาย หรือเหตุผิดปกติทันที"}
]'::jsonb)
on conflict (key) do nothing;

-- 5. Helpers ----------------------------------------------------------------
create or replace function private.oe_gm_or_fail()
returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not private.oe_is_gm() then
    raise exception 'Only the GM can do this.';
  end if;
  return private.current_therapist_id();
end $$;
revoke execute on function private.oe_gm_or_fail() from public, anon, authenticated;

-- Office staff = active CARE staff whose only roles are office roles.
create or replace function private.oe_is_office(p_who uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.therapists t where t.id = p_who and t.status <> 'exited' and t.track = 'care_hire')
     and exists (select 1 from public.staff_roles r where r.therapist_id = p_who and r.role in ('admin','hr','manager'))
     and not exists (select 1 from public.staff_roles r where r.therapist_id = p_who
                     and r.role in ('applicant','therapist','senior','qcd','supervisor'))
$$;
revoke execute on function private.oe_is_office(uuid) from public, anon, authenticated;

-- 6. Functions the page uses ------------------------------------------------
-- 'gm' or null
create or replace function public.oe_role()
returns text
language sql stable security definer
set search_path = ''
as $$
  select case when private.oe_is_gm() then 'gm' end
$$;

-- Checklists (GM only)
create or replace function public.oe_forms()
returns setof public.office_eval_forms
language sql stable security definer
set search_path = ''
as $$
  select f.* from public.office_eval_forms f
  where private.oe_is_gm()
  order by f.archived, f.sort_order, lower(f.title)
$$;

-- Add (p_key null) or change a checklist. Item keys are renumbered i1, i2, …
create or replace function public.oe_form_save(p_key text, p_title text, p_items jsonb, p_archived boolean)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := private.oe_gm_or_fail();
  v_key text := p_key;
  v_items jsonb;
  v_n integer;
begin
  if coalesce(length(trim(p_title)), 0) not between 2 and 80 then
    raise exception 'The checklist name needs 2–80 characters.';
  end if;
  if jsonb_typeof(p_items) <> 'array' then raise exception 'The checklist has no items.'; end if;
  v_n := jsonb_array_length(p_items);
  if v_n < 1 or v_n > 40 then raise exception 'A checklist needs 1–40 items.'; end if;
  if exists (select 1 from jsonb_array_elements(p_items) x
             where coalesce(length(trim(x->>'title')), 0) not between 1 and 200
                or coalesce(length(x->>'detail'), 0) > 600) then
    raise exception 'Each item needs a title (up to 200 characters) and a detail of up to 600.';
  end if;
  select jsonb_agg(jsonb_build_object('key', 'i' || o, 'title', trim(x->>'title'), 'detail', trim(coalesce(x->>'detail', ''))) order by o)
    into v_items
    from jsonb_array_elements(p_items) with ordinality as a(x, o);

  if v_key is null then
    v_key := 'job_' || substr(md5(gen_random_uuid()::text), 1, 10);
    insert into public.office_eval_forms (key, title, items, archived, sort_order, updated_by)
    values (v_key, trim(p_title), v_items, false,
            coalesce((select max(sort_order) from public.office_eval_forms), 0) + 10, v_me);
  else
    update public.office_eval_forms
       set title = trim(p_title), items = v_items, archived = coalesce(p_archived, false),
           updated_by = v_me, updated_at = now()
     where key = v_key;
    if not found then raise exception 'Checklist not found.'; end if;
  end if;
  return v_key;
end $$;

-- People to pick as extra viewers (GM only), A–Z
create or replace function public.oe_staff()
returns table (id uuid, full_name text, nickname text)
language sql stable security definer
set search_path = ''
as $$
  select t.id, t.full_name, t.nickname
  from public.therapists t
  where private.oe_is_gm() and t.status <> 'exited' and t.track = 'care_hire'
    and exists (select 1 from public.staff_roles r where r.therapist_id = t.id and r.role <> 'applicant')
  order by lower(coalesce(t.nickname, t.full_name))
$$;

-- GM's year list: every office person (except the GM) + their evaluation,
-- plus evaluations of people without a Portal login.
create or replace function public.oe_people(p_year integer)
returns table (person_id uuid, name text, eval_id uuid, paper boolean, form_title text,
               total integer, average numeric, scored integer, item_count integer,
               finished_at timestamptz, shared_at timestamptz, signed_at timestamptz, viewers integer)
language sql stable security definer
set search_path = ''
as $$
  select * from (
    select t.id as pid, coalesce(t.nickname, t.full_name) as nm, e.id, false, e.form_title,
           e.total, e.average, coalesce(e.scored, 0), jsonb_array_length(coalesce(e.items, '[]'::jsonb)),
           e.finished_at, e.shared_at, e.signed_at,
           (select count(*)::integer from public.office_eval_viewers v where v.eval_id = e.id)
    from public.therapists t
    left join public.office_evals e on e.therapist_id = t.id and e.year = p_year
    where private.oe_is_gm()
      and t.id is distinct from private.current_therapist_id()
      and (private.oe_is_office(t.id) or e.id is not null)
    union all
    select null, e.paper_name, e.id, true, e.form_title,
           e.total, e.average, e.scored, jsonb_array_length(e.items),
           e.finished_at, null, null,
           (select count(*)::integer from public.office_eval_viewers v where v.eval_id = e.id)
    from public.office_evals e
    where private.oe_is_gm() and e.year = p_year and e.therapist_id is null
  ) x
  order by lower(x.nm)
$$;

-- Evaluations I can see as the person or as an extra viewer (any year).
create or replace function public.oe_mine()
returns table (id uuid, year integer, name text, form_title text, average numeric, total integer,
               item_count integer, shared_at timestamptz, signed_at timestamptz, is_me boolean)
language sql stable security definer
set search_path = ''
as $$
  select e.id, e.year, coalesce(private.onb_name(e.therapist_id), e.paper_name), e.form_title, e.average, e.total,
         jsonb_array_length(e.items), e.shared_at, e.signed_at,
         e.therapist_id is not distinct from private.current_therapist_id()
  from public.office_evals e
  where (e.therapist_id = private.current_therapist_id() and e.shared_at is not null)
     or (e.finished_at is not null and exists (
           select 1 from public.office_eval_viewers v
           where v.eval_id = e.id and v.therapist_id = private.current_therapist_id()))
  order by e.year desc, lower(coalesce(private.onb_name(e.therapist_id), e.paper_name))
$$;

-- One evaluation, in full
create or replace function public.oe_get(p_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  e public.office_evals;
begin
  if not private.oe_can_read(p_id) then raise exception 'Evaluation not found.'; end if;
  select * into e from public.office_evals where id = p_id;
  return to_jsonb(e) || jsonb_build_object(
    'name', coalesce(private.onb_name(e.therapist_id), e.paper_name),
    'evaluator', private.onb_name(e.evaluator_id),
    'updated_by_name', private.onb_name(e.updated_by),
    'is_gm', private.oe_is_gm(),
    'is_me', e.therapist_id is not distinct from private.current_therapist_id(),
    'viewers', coalesce((select jsonb_agg(jsonb_build_object('id', v.therapist_id, 'name', private.onb_name(v.therapist_id))
                                          order by lower(private.onb_name(v.therapist_id)))
                         from public.office_eval_viewers v where v.eval_id = e.id), '[]'::jsonb));
end $$;

-- Start an evaluation (GM). p_who = a staff member, or p_paper_name for
-- someone without a Portal login.
create or replace function public.oe_start(p_year integer, p_who uuid, p_paper_name text, p_form text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := private.oe_gm_or_fail();
  f public.office_eval_forms;
  v_id uuid;
begin
  select * into f from public.office_eval_forms where key = p_form and not archived;
  if not found then raise exception 'Choose a checklist.'; end if;
  if p_who is not null then
    if p_who = v_me then raise exception 'You can’t evaluate yourself.'; end if;
    if not private.oe_is_office(p_who) then raise exception 'Only office staff are evaluated here.'; end if;
    if exists (select 1 from public.office_evals where year = p_year and therapist_id = p_who) then
      raise exception 'This person already has an evaluation for %.', p_year;
    end if;
    p_paper_name := null;
  elsif coalesce(length(trim(p_paper_name)), 0) not between 1 and 40 then
    raise exception 'Type a short name (up to 40 characters).';
  end if;
  insert into public.office_evals (year, therapist_id, paper_name, form_key, form_title, items,
                                   evaluator_id, created_by, updated_by)
  values (p_year, p_who, nullif(trim(p_paper_name), ''), f.key, f.title, f.items, v_me, v_me, v_me)
  returning id into v_id;
  return v_id;
end $$;

-- Save scores, notes and summary (GM, while not finished)
create or replace function public.oe_save(p_id uuid, p_scores jsonb, p_notes jsonb, p_summary jsonb)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := private.oe_gm_or_fail();
  e public.office_evals;
  v_keys text[];
  v_scores jsonb := '{}'::jsonb;
  v_notes jsonb := '{}'::jsonb;
  v_summary jsonb := '{}'::jsonb;
  k text; v jsonb;
begin
  select * into e from public.office_evals where id = p_id for update;
  if not found then raise exception 'Evaluation not found.'; end if;
  if e.finished_at is not null then raise exception 'It’s marked finished. Reopen it to edit.'; end if;
  select array_agg(x->>'key') into v_keys from jsonb_array_elements(e.items) x;

  for k, v in select * from jsonb_each(coalesce(p_scores, '{}'::jsonb)) loop
    if jsonb_typeof(v) = 'null' then continue; end if;
    if not (k = any (v_keys)) then raise exception 'A score doesn’t match the checklist.'; end if;
    if jsonb_typeof(v) <> 'number' or (v::text)::numeric not in (0, 1, 2, 3) then
      raise exception 'Scores are 0, 1, 2 or 3.';
    end if;
    v_scores := v_scores || jsonb_build_object(k, (v::text)::integer);
  end loop;
  for k, v in select * from jsonb_each(coalesce(p_notes, '{}'::jsonb)) loop
    if not (k = any (v_keys)) or jsonb_typeof(v) <> 'string' or length(trim(v #>> '{}')) = 0 then continue; end if;
    v_notes := v_notes || jsonb_build_object(k, left(trim(v #>> '{}'), 1000));
  end loop;
  foreach k in array array['strengths','improve','goals','follow_up'] loop
    if jsonb_typeof(p_summary->k) = 'string' and length(trim(p_summary->>k)) > 0 then
      v_summary := v_summary || jsonb_build_object(k, left(trim(p_summary->>k), case when k = 'follow_up' then 60 else 3000 end));
    end if;
  end loop;

  update public.office_evals set
    scores = v_scores, notes = v_notes, summary = v_summary,
    scored = (select count(*) from jsonb_each(v_scores)),
    total = (select sum((value::text)::integer) from jsonb_each(v_scores)),
    average = (select round(avg((value::text)::numeric), 2) from jsonb_each(v_scores)),
    updated_by = v_me, updated_at = now()
  where id = p_id;
end $$;

-- Mark finished (p_ready true) or reopen to edit (false, only before sharing)
create or replace function public.oe_finish(p_id uuid, p_ready boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := private.oe_gm_or_fail();
  e public.office_evals;
begin
  select * into e from public.office_evals where id = p_id for update;
  if not found then raise exception 'Evaluation not found.'; end if;
  if p_ready then
    if e.scored < jsonb_array_length(e.items) then raise exception 'Score every item first.'; end if;
    if exists (select 1 from jsonb_each(e.scores) s
               where (s.value::text)::integer <= 1 and coalesce(length(e.notes->>s.key), 0) = 0) then
      raise exception 'Every score of 0 or 1 needs a comment with evidence.';
    end if;
    update public.office_evals set finished_at = coalesce(finished_at, now()), updated_by = v_me, updated_at = now() where id = p_id;
  else
    if e.shared_at is not null then raise exception 'It’s already shared. Hide it first to edit.'; end if;
    update public.office_evals set finished_at = null, updated_by = v_me, updated_at = now() where id = p_id;
  end if;
end $$;

-- Share with the person (true) or hide again (false, only before they sign)
create or replace function public.oe_share(p_id uuid, p_show boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := private.oe_gm_or_fail();
  e public.office_evals;
begin
  select * into e from public.office_evals where id = p_id for update;
  if not found then raise exception 'Evaluation not found.'; end if;
  if e.therapist_id is null then raise exception 'This person has no Portal login. Print it instead.'; end if;
  if p_show then
    if e.finished_at is null then raise exception 'Mark it finished first.'; end if;
    update public.office_evals set shared_at = coalesce(shared_at, now()) where id = p_id;
  else
    if e.signed_at is not null then raise exception 'It’s signed, so it can’t be hidden.'; end if;
    update public.office_evals set shared_at = null where id = p_id;
  end if;
end $$;

-- The person signs to say they've seen it (comment optional)
create or replace function public.oe_sign(p_id uuid, p_comment text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.office_evals
     set signed_at = now(), sign_comment = nullif(left(trim(coalesce(p_comment, '')), 2000), '')
   where id = p_id and therapist_id = private.current_therapist_id()
     and shared_at is not null and signed_at is null;
  if not found then raise exception 'Nothing to sign.'; end if;
end $$;

-- Extra viewers (GM). Replaces the list.
create or replace function public.oe_viewers_set(p_id uuid, p_who uuid[])
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := private.oe_gm_or_fail();
  v_person uuid;
begin
  select therapist_id into v_person from public.office_evals where id = p_id;
  if not found then raise exception 'Evaluation not found.'; end if;
  if coalesce(array_length(p_who, 1), 0) > 20 then raise exception 'Up to 20 people.'; end if;
  delete from public.office_eval_viewers where eval_id = p_id and not (therapist_id = any (coalesce(p_who, '{}')));
  insert into public.office_eval_viewers (eval_id, therapist_id, added_by)
  select p_id, t.id, v_me
  from public.therapists t
  where t.id = any (coalesce(p_who, '{}')) and t.status <> 'exited'
    and t.id <> v_me and t.id is distinct from v_person
  on conflict do nothing;
end $$;

-- Delete a draft or finished evaluation that hasn't been shared (GM)
create or replace function public.oe_delete(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform private.oe_gm_or_fail();
  delete from public.office_evals where id = p_id and shared_at is null;
  if not found then raise exception 'Only an evaluation that hasn’t been shared can be deleted.'; end if;
end $$;

revoke execute on function public.oe_role(), public.oe_forms(), public.oe_form_save(text, text, jsonb, boolean),
  public.oe_staff(), public.oe_people(integer), public.oe_mine(), public.oe_get(uuid),
  public.oe_start(integer, uuid, text, text), public.oe_save(uuid, jsonb, jsonb, jsonb),
  public.oe_finish(uuid, boolean), public.oe_share(uuid, boolean), public.oe_sign(uuid, text),
  public.oe_viewers_set(uuid, uuid[]), public.oe_delete(uuid) from public, anon;
grant execute on function public.oe_role(), public.oe_forms(), public.oe_form_save(text, text, jsonb, boolean),
  public.oe_staff(), public.oe_people(integer), public.oe_mine(), public.oe_get(uuid),
  public.oe_start(integer, uuid, text, text), public.oe_save(uuid, jsonb, jsonb, jsonb),
  public.oe_finish(uuid, boolean), public.oe_share(uuid, boolean), public.oe_sign(uuid, text),
  public.oe_viewers_set(uuid, uuid[]), public.oe_delete(uuid) to authenticated;

-- 7. The GM can open the Supervision tab (office staff already can).
update public.app_modules
   set roles = array(select distinct unnest(roles || array['manager']::public.app_role[]))
 where key = 'supervision' and not ('manager' = any (roles));

commit;

-- Check: should list the 3 checklists with 12 items each.
select key, title, jsonb_array_length(items) as items from public.office_eval_forms order by sort_order;
