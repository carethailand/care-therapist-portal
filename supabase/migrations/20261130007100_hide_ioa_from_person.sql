-- (keep) Portal 071 – Hide the IOA from the person being reviewed
--
-- Run AFTER 070. The IOA (how alike the two supervisors scored) is for supervisors and
-- Admin only. The person's own year report and kept summary no longer include it.
-- Supervisors and Admin still see it everywhere they did. Nothing is deleted.
-- Safe to run again.

begin;

create or replace function public.sv_year_report(p_who uuid, p_year integer)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := private.current_therapist_id();
  y public.sv_yearly; t public.therapists; f public.sv_clinical; s public.sv_year_summaries;
begin
  select * into t from public.therapists where id = p_who;
  if t.id is null then return null; end if;
  select * into y from public.sv_yearly where therapist_id = p_who and year = p_year;
  if not (private.sv_yearly_team() or (p_who = v_me and y.release_end_at is not null)) then
    select * into s from public.sv_year_summaries where therapist_id = p_who and year = p_year;
    if p_who = v_me and s.therapist_id is not null then
      return jsonb_build_object('closed', true, 'summary', to_jsonb(s) - 'closed_by' - 'ioa');
    end if;
    raise exception 'This report isn''t available to you.';
  end if;
  select * into s from public.sv_year_summaries where therapist_id = p_who and year = p_year;
  select * into f from public.sv_clinical where therapist_id = p_who and year = p_year and role = 'final';
  return jsonb_build_object(
    'id', t.id, 'name', coalesce(t.nickname, t.full_name), 'full_name', t.full_name,
    'level', coalesce(f.level, private.sv_level(t.id)),
    'lead', private.onb_name(y.lead_id), 'second', private.onb_name(y.second_id),
    'mid_review_at', y.mid_review_at, 'end_review_at', y.end_review_at,
    'release_mid_at', y.release_mid_at, 'release_end_at', y.release_end_at,
    'signed_at', y.signed_at, 'sign_comment', y.sign_comment,
    'closed', s.therapist_id is not null,
    'summary', case when s.therapist_id is not null then to_jsonb(s) - 'closed_by'
                     - (case when private.sv_yearly_team() then '' else 'ioa' end) end,
    'clinical', case when f.therapist_id is not null then jsonb_build_object('form_version', f.form_version, 'level', f.level,
                  'scores', f.scores, 'sections', f.sections, 'total', f.total, 'notes', f.notes,
                  'ioa', case when private.sv_yearly_team() then f.ioa end) end,
    'admin', coalesce((select jsonb_agg(jsonb_build_object('half', e.half, 'section', e.section, 'form_version', e.form_version,
                  'scores', e.scores, 'average', e.average, 'note', e.note, 'scorer', private.onb_name(e.scored_by))
                  order by e.half, e.section)
                from public.sv_admin_evals e where e.therapist_id = p_who and e.year = p_year), '[]'::jsonb),
    'qcd', coalesce((select jsonb_agg(jsonb_build_object(
                  'id', r.id, 'form_version', r.form_version, 'level', r.level, 'held_on', r.held_on, 'case_code', r.case_code,
                  'scores', r.scores, 'sections', r.sections, 'total', r.total, 'notes', r.notes, 'tallies', r.tallies,
                  'recorder', private.onb_name(r.recorded_by))
                  order by r.held_on desc, r.recorded_at desc)
                from public.sv_records r where r.therapist_id = p_who and r.form_key = 'qcd'
                  and extract(year from r.held_on) = p_year), '[]'::jsonb));
end $$;

create or replace function public.sv_year_summary_list(p_year integer)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(to_jsonb(s) - 'closed_by' - (case when private.sv_yearly_team() then '' else 'ioa' end)
                            || jsonb_build_object('closed_by_name', private.onb_name(s.closed_by))
                            order by lower(s.name)), '[]'::jsonb)
  from public.sv_year_summaries s
  where s.year = p_year and (private.sv_yearly_team() or s.therapist_id = private.current_therapist_id())
$$;

revoke execute on function public.sv_year_report(uuid, integer), public.sv_year_summary_list(integer) from public, anon;
grant  execute on function public.sv_year_report(uuid, integer), public.sv_year_summary_list(integer) to authenticated;

commit;
