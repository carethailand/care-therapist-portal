// Direct hours + ABAT supervision hours (Portal 073): database calls, the monthly
// sheet reader, and small helpers shared by My Journey, Supervision and Admin.
//
// PRIVACY: Admin's monthly sheet is read here, inside the browser. Only each
// person's totals (Therapy, Shadow, Clinic, Supervision) ever leave this page.
// The sheet's hidden data (session rows, children's names) is never read: we only
// look at the summary's label column and its "Actual Hours" column.
import { supa } from './supabase.js';

const must = ({ data, error }) => { if (error) throw new Error(error.message || String(error)); return data; };
const XLSX_URL = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/+esm';

export const hoursApi = {
  myMonths: (who) => supa.from('hours_months').select('month,therapy,shadow,clinic,supervision,qcd,rank,direct').eq('therapist_id', who).then(must),
  myYears: (who) => supa.from('hours_year_summaries').select('year,direct,supervision,qcd,note').eq('therapist_id', who).then(must),
  uploads: () => supa.from('hours_uploads').select('month,people,saved_at').then(must),
  monthRows: (month) => supa.from('hours_months').select('therapist_id,therapy,shadow,clinic,supervision,qcd,direct').eq('month', month).then(must),
  saveMonth: (month, rows, parttime = null) => supa.rpc('hours_month_save', { p_month: month, p_rows: rows, ...(parttime ? { p_parttime: parttime } : {}) }).then(must),
  clearMonth: (month) => supa.rpc('hours_month_clear', { p_month: month }).then(must),
  saveYear: (who, year, direct, supervision, qcd, note) => supa.rpc('hours_year_save', { p_who: who, p_year: year, p_direct: direct, p_supervision: supervision, p_qcd: qcd, p_note: note }).then(must),
  team: (year) => supa.rpc('hours_team', { p_year: year }).then(must),
  parttime: (year) => supa.rpc('hours_parttime', { p_year: year }).then(must),
  dashboard: () => supa.rpc('hours_dashboard').then(must),
  people: () => supa.from('therapists').select('id,full_name,nickname,status,staff_roles!staff_roles_therapist_id_fkey(role)').then(must),
  // ABAT
  abatOverview: () => supa.rpc('abat_overview').then(must),
  abatMe: () => supa.rpc('abat_me').then(must),
  abatSetSupervisor: (who, on) => supa.rpc('abat_set_supervisor', { p_who: who, p_on: on }).then(must),
  abatSetPerson: (who, kind, since) => supa.rpc('abat_set_person', { p_who: who, p_kind: kind, p_since: since }).then(must),
  abatSetContract: (cand, sup, on, since) => supa.rpc('abat_set_contract', { p_candidate: cand, p_supervisor: sup, p_on: on, p_since: since }).then(must),
  abatLineSave: (l) => supa.rpc('abat_line_save', { p_id: l.id || null, p_supervisor: l.supervisor_id, p_on: l.held_on, p_hours: l.hours, p_note: l.note || null, p_format: l.format || 'individual', p_mode: l.mode || 'in_person' }).then(must),
  abatLineDelete: (id) => supa.rpc('abat_line_delete', { p_id: id }).then(must),
  abatConfirm: (id, ok, note = null) => supa.rpc('abat_line_confirm', { p_id: id, p_ok: ok, p_note: note }).then(must),
  abatLines: (who, month = null) => supa.rpc('abat_lines', { p_who: who, p_month: month }).then(must),
  abatMonths: (who) => supa.rpc('abat_months', { p_who: who }).then(must),
  abatToConfirm: () => supa.rpc('abat_to_confirm').then(must),
  abatPrintInfo: (who) => supa.rpc('abat_print_info', { p_who: who }).then(must),
};

// Hours badges (Portal 079): rosettes 100–750, then wings every 1,000 up to 10,000.
// Same list as private.hours_badge() in the database.
export const HOUR_MILESTONES = [100, 250, 500, 750, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000];
export const HOUR_NAMES = {
  100: 'Iron rosette', 250: 'Bronze rosette', 500: 'Silver rosette', 750: 'Gold rosette',
  1000: 'Teal wings', 2000: 'Emerald wings', 3000: 'Platinum wings', 4000: 'Sky wings', 5000: 'Diamond wings',
  6000: 'Amethyst wings', 7000: 'Royal purple wings', 8000: 'Ruby wings', 9000: 'Crimson wings', 10000: 'Radiant wings',
};
// What a badge says under its name, e.g. "Teal wings · 1 star lit".
export const hoursAbout = (n) => (n >= 1000 ? `${HOUR_NAMES[n]} · ${n / 1000} star${n > 1000 ? 's' : ''} lit` : HOUR_NAMES[n]);

export const n = (v) => Number(v) || 0;
export const fmtH = (v, d = 1) => {
  const x = Math.round(n(v) * 10 ** d) / 10 ** d;
  return x.toLocaleString('en-GB', { maximumFractionDigits: d });
};
export const monthLabel = (iso, short = false) => new Date(`${String(iso).slice(0, 7)}-01T00:00:00`)
  .toLocaleDateString('en-GB', { month: short ? 'short' : 'long', year: 'numeric' });
export const nameOf = (p) => p?.nickname || p?.full_name || '';

// Totals for one person: { lifetime, therapy, shadow, clinic, supervision, years: [{year, monthly, summary, note}], best, sup }
// Supervisors (Songg, 2026-12-02): their main number, badges and By year count
// direct + supervision (a month saved with rank 'supervisor' adds its supervision).
export function hoursTotals(months = [], years = []) {
  const sup = months.some((m) => m.rank === 'supervisor');
  const t = { lifetime: 0, therapy: 0, shadow: 0, clinic: 0, supervision: 0, qcd: 0, summaryDirect: 0, best: null, byYear: new Map(), sup };
  const yr = (y) => { if (!t.byYear.has(y)) t.byYear.set(y, { year: y, monthly: 0, summary: 0, note: null, supervision: 0 }); return t.byYear.get(y); };
  for (const m of months) {
    const d = n(m.therapy) + n(m.shadow) + n(m.clinic) + (m.rank === 'supervisor' ? n(m.supervision) : 0);
    t.therapy += n(m.therapy); t.shadow += n(m.shadow); t.clinic += n(m.clinic); t.supervision += n(m.supervision); t.qcd += n(m.qcd);
    t.lifetime += d;
    const y = yr(Number(String(m.month).slice(0, 4))); y.monthly += d; y.supervision += n(m.supervision);
    if (d > 0 && (!t.best || d > t.best.direct)) t.best = { month: m.month, direct: d };
  }
  for (const s of years) {
    const d = n(s.direct) + (sup ? n(s.supervision) : 0);
    t.lifetime += d; t.summaryDirect += d; t.supervision += n(s.supervision); t.qcd += n(s.qcd);
    const y = yr(Number(s.year)); y.summary += d; y.note = s.note; y.supervision += n(s.supervision);
  }
  t.years = [...t.byYear.values()].sort((a, b) => a.year - b.year);
  return t;
}

// ---------------------------------------------------------------------------
// Admin's monthly sheet (an Excel summary / pivot table).
// Layout: a header row with "... Actual Hours ..." (and usually "Plan Hours"),
// then for each person a row "Full name ( Nickname )" followed by one row per
// type (Therapy, Shadow, Clinic, Supervision, Office hour, Overlap, ...).
// Returns { people: [{ label, nick, full, total, therapy, shadow, clinic, supervision, overlap, qcd, other, check }], ignored: [type labels] }
// ---------------------------------------------------------------------------
const COUNTED = [['therapy', 'therapy'], ['shadow', 'shadow'], ['clinic', 'clinic'], ['supervision', 'supervision'], ['overlap', 'overlap'], ['qcd', 'qcd']];
const KNOWN_OTHER = ['observe', 'skill', 'office', 'travel', 'meeting', 'training', 'assessment', 'parent', 'makeup', 'make up', 'cancel'];
const BAD_HEADER = /kid|child|client|student|เด็ก|ผู้รับบริการ|address|ที่อยู่/i;
const TOTAL_ROW = /^(grand\s*total|total|ผลรวมทั้งหมด|ผลรวม)$/i;

const typeOf = (label) => {
  const l = label.toLowerCase().trim();
  const starts = (w) => l === w || (l.startsWith(w) && !/[a-z]/.test(l[w.length]));   // whole word only
  for (const [word, key] of COUNTED) if (starts(word)) return key;
  if (KNOWN_OTHER.some(starts)) return 'other';
  return null;
};

export async function readHoursSheet(file) {
  const mod = await import(XLSX_URL).catch(() => { throw new Error('Could not load the Excel reader. Check the internet connection and try again.'); });
  const XLSX = mod.default?.utils ? mod.default : mod;
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellFormula: false, cellHTML: false, cellStyles: false, bookVBA: false });
  let sawDataSheet = false;
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, blankrows: false, defval: null });
    const h = rows.findIndex((r) => r.some((c) => /actual\s*hours?/i.test(String(c ?? ''))));
    if (h < 0) continue;
    const head = rows[h].map((c) => String(c ?? ''));
    if (head.some((c) => BAD_HEADER.test(c))) { sawDataSheet = true; continue; }   // full data sheet: never read it
    const actual = head.findIndex((c) => /actual\s*hours?/i.test(c));
    const labelCol = head.findIndex((c) => c.trim() !== '');
    if (labelCol < 0 || labelCol >= actual) continue;
    return parseRows(rows.slice(h + 1), labelCol, actual);
  }
  if (sawDataSheet) throw new Error('This file only has the full data sheet. Upload the summary sheet (one row per person, then one row per type).');
  throw new Error('Could not find an "Actual Hours" column. Is this Admin’s monthly summary sheet?');
}

function parseRows(rows, labelCol, actualCol) {
  const people = []; const ignored = new Set(); let cur = null;
  for (const r of rows) {
    const label = String(r[labelCol] ?? '').trim();
    if (!label) continue;
    if (TOTAL_ROW.test(label)) break;
    const val = Number(r[actualCol]) || 0;
    const type = typeOf(label);
    if (type && cur) {
      cur.sum += val;
      if (type === 'other') { ignored.add(label); cur.other += val; } else cur[type] += val;
      continue;
    }
    if (!type) {                                  // a person row
      const m = label.match(/^(.*?)\s*\(\s*([^()]*?)\s*\)\s*$/);
      cur = { label, full: (m ? m[1] : label).trim(), nick: (m ? m[2] : '').trim(), total: val, therapy: 0, shadow: 0, clinic: 0, supervision: 0, overlap: 0, qcd: 0, other: 0, sum: 0 };
      people.push(cur);
    }
  }
  const r2 = (x) => Math.round(x * 100) / 100;
  for (const p of people) {
    for (const k of ['therapy', 'shadow', 'clinic', 'supervision', 'overlap', 'qcd', 'other', 'total', 'sum']) p[k] = r2(p[k]);
    p.check = Math.abs(p.total - p.sum) > 0.05;      // the person's total should equal their type rows
    delete p.sum;
  }
  return { people, ignored: [...ignored].sort() };
}

// Match sheet people to Portal people: nickname first, then full name.
// aliases: { "<lower label>": therapist_id } remembered on this computer only.
export function matchPeople(sheetPeople, portal, aliases = {}) {
  const low = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  return sheetPeople.map((p) => {
    const alias = aliases[low(p.label)];
    if (alias && portal.some((x) => x.id === alias)) return { ...p, who: alias, how: 'alias' };
    const byNick = p.nick ? portal.filter((x) => low(x.nickname) === low(p.nick)) : [];
    if (byNick.length === 1) return { ...p, who: byNick[0].id, how: 'nick' };
    const byFull = portal.filter((x) => low(x.full_name) === low(p.full) || (p.full && low(x.full_name).startsWith(`${low(p.full)} `)));
    if (byFull.length === 1) return { ...p, who: byFull[0].id, how: 'full' };
    return { ...p, who: null, how: byNick.length > 1 ? 'many' : 'none' };
  });
}

// Rank rules (Portal 075). The database applies them when saving; this copy is
// only for the preview, so Admin sees what will be saved.
//   therapist: direct = Therapy + Shadow + Clinic (QCD / Overlap not counted)
//   qcd:       same, plus QCD hours
//   supervisor: direct = Therapy + Shadow; Supervision = Supervision + Overlap + Clinic; plus QCD hours
export const rankFor = (roles = []) => (roles.includes('supervisor') ? 'supervisor' : roles.includes('qcd') ? 'qcd' : 'therapist');
export const RANK_WORD = { therapist: 'Therapist', qcd: 'QCD', supervisor: 'Supervisor' };
export function classify(p, rank) {
  const r2 = (x) => Math.round(x * 100) / 100;
  const sup = rank === 'supervisor';
  const out = {
    therapy: p.therapy, shadow: p.shadow,
    clinic: sup ? 0 : p.clinic,
    supervision: r2(p.supervision + (sup ? p.overlap + p.clinic : 0)),
    qcd: rank === 'qcd' || sup ? p.qcd : 0,
  };
  out.direct = r2(out.therapy + out.shadow + out.clinic);
  return out;
}
