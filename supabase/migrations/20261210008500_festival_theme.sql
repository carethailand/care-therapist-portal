-- (keep) Portal 085 – Festival theme (Christmas and New Year first)
--
-- Run AFTER 084. Safe to run again (keeps what Admin has already set).
--   * Who sees it: everyone signed in (same colours, snow, lights, banner for all).
--   * Who controls it: Admin + Portal manager only (⚙️ Admin → Festival).
--   * One row only. Admin picks the festival and how it switches:
--       off    = never
--       on     = on now, until Admin turns it off
--       dates  = on from the first date to the last date (Thailand days, both included)
--   * The pictures (the tree) are licensed art: they stay in the private pet-art store,
--     folder decor/ (SAFEGUARDS 15). Snow and lights are drawn by the page.
--   * It starts OFF.

begin;

create table if not exists public.site_festival (
  id         smallint primary key check (id = 1),
  theme      text    not null default 'christmas',
  mode       text    not null default 'off' check (mode in ('off', 'on', 'dates')),
  starts_on  date,
  ends_on    date,
  banner     text    not null default 'Wishing you a calm and happy holiday season' check (char_length(banner) <= 120),
  banner_sub text    not null default 'Thank you for the care you give every day. Merry Christmas and a happy New Year from all of us at CARE.' check (char_length(banner_sub) <= 160),
  snow       boolean not null default true,
  lights     boolean not null default true,
  art        boolean not null default true,    -- the tree picture
  updated_at timestamptz not null default now(),
  updated_by uuid references public.therapists (id),
  check (starts_on is null or ends_on is null or starts_on <= ends_on)
);

insert into public.site_festival (id, theme, mode, starts_on, ends_on)
values (1, 'christmas', 'off', date '2026-12-15', date '2027-01-05')
on conflict (id) do nothing;

alter table public.site_festival enable row level security;
revoke all on public.site_festival from anon, authenticated;
grant select on public.site_festival to authenticated;     -- changes only through site_festival_set()

drop policy if exists "site_festival: signed in read" on public.site_festival;
create policy "site_festival: signed in read" on public.site_festival
  for select to authenticated using ((select private.current_therapist_id()) is not null);

-- Admin + Portal manager change the settings here (the check is in the database).
create or replace function public.site_festival_set(
  p_theme text, p_mode text, p_starts_on date, p_ends_on date,
  p_banner text, p_banner_sub text, p_snow boolean, p_lights boolean, p_art boolean
) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.has_any_role(array['admin']::public.app_role[]) then
    raise exception 'Only Admin or the Portal manager can change the festival theme.';
  end if;
  if coalesce(p_theme, '') !~ '^[a-z_]{2,30}$' then raise exception 'Unknown festival.'; end if;
  if p_mode not in ('off', 'on', 'dates') then raise exception 'Choose Off, On now or By dates.'; end if;
  if p_mode = 'dates' and (p_starts_on is null or p_ends_on is null) then
    raise exception 'Pick a first and a last date.';
  end if;
  if p_starts_on is not null and p_ends_on is not null and p_starts_on > p_ends_on then
    raise exception 'The last date must not be before the first date.';
  end if;
  if char_length(coalesce(p_banner, '')) > 120 or char_length(coalesce(p_banner_sub, '')) > 160 then
    raise exception 'The banner words are too long.';
  end if;

  update public.site_festival
     set theme = p_theme, mode = p_mode, starts_on = p_starts_on, ends_on = p_ends_on,
         banner = btrim(coalesce(p_banner, '')), banner_sub = btrim(coalesce(p_banner_sub, '')),
         snow = coalesce(p_snow, true), lights = coalesce(p_lights, true), art = coalesce(p_art, true),
         updated_at = now(), updated_by = private.current_therapist_id()
   where id = 1;
end $$;

revoke execute on function public.site_festival_set(text, text, date, date, text, text, boolean, boolean, boolean) from public, anon;
grant  execute on function public.site_festival_set(text, text, date, date, text, text, boolean, boolean, boolean) to authenticated;

commit;

-- Check: one row, switched off
select theme, mode, starts_on, ends_on, snow, lights, art from public.site_festival;
