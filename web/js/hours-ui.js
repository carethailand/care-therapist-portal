// Direct hours + ABAT supervision hours (Portal 073): the screens shared by
// My Journey, Supervision and Admin → Hours.
//   drawHoursSummary .. My Journey small card (links to the Hours tab); hoursCardHtml = the full card
//   drawTeamHours ..... Admin: everyone's hours (adds past years); supervisors: own + therapists' (Portal 074)
//   drawMyAbat ........ My supervision → My ABAT hours (person on the ABAT track)
//   drawAbatConfirm ... My supervision → ABAT hours to confirm (their contracted supervisor)
//   abatMonthsDialog .. read-only month table for the team
// The database decides who sees what; these pages only show it.
import { esc, todayLocal, sortByName } from './ui.js';
import { icon } from './icons.js';
import { hoursApi as api, hoursTotals, HOUR_MILESTONES, fmtH, monthLabel, nameOf, n } from './hours-data.js';

const dayText = (iso) => (iso ? new Date(`${String(iso).slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const KIND = { candidate: 'ABAT candidate', certified: 'Certified ABAT' };

// One shared window on the page body, so redrawing a list behind it never closes it.
function dialog() {
  let d = document.querySelector('body > dialog.hr-dlg');
  if (!d) { d = document.createElement('dialog'); d.className = 'dlg hr-dlg'; document.body.append(d); }
  return d;
}
const openDlg = (root, html, wide = false) => { const d = dialog(root); d.classList.toggle('hr-wide', wide); d.innerHTML = html; if (!d.open) d.showModal(); return d; };

// ---------------------------------------------------------------------------
// The hours card (own, or anyone's for the team)
// ---------------------------------------------------------------------------
export function hoursCardHtml(t, { title = 'Direct hours', showSup = false, empty = 'No hours yet. Admin adds them once a month from the final hours sheet.' } = {}) {
  if (!t.lifetime && !t.supervision && !t.qcd) {
    return `<section class="card hr-card"><h2>${esc(title)}</h2><p class="muted">${esc(empty)}</p></section>`;
  }
  const next = HOUR_MILESTONES.find((m) => m > t.lifetime);
  const prev = [...HOUR_MILESTONES].reverse().find((m) => m <= t.lifetime) || 0;
  const pct = next ? Math.round(((t.lifetime - prev) / (next - prev)) * 100) : 100;
  const maxYear = Math.max(1, ...t.years.map((y) => y.monthly + y.summary));
  return `<section class="card hr-card">
    <h2>${esc(title)}</h2>
    <p class="muted small">${showSup ? 'Therapy and school shadow' : 'Therapy, school shadow and clinic'} hours with children, from Admin's final monthly hours sheet.</p>
    <div class="hr-kpis">
      <div class="hr-kpi hr-main"><span>All direct hours</span><b>${fmtH(t.lifetime)} h</b></div>
      <div class="hr-kpi"><span>Therapy</span><b>${fmtH(t.therapy)} h</b></div>
      <div class="hr-kpi"><span>Shadow</span><b>${fmtH(t.shadow)} h</b></div>
      ${!showSup || t.clinic ? `<div class="hr-kpi"><span>Clinic</span><b>${fmtH(t.clinic)} h</b></div>` : ''}
      ${showSup ? `<div class="hr-kpi hr-supkpi"><span>Supervision</span><b>${fmtH(t.supervision)} h</b><small class="muted">not in direct hours</small></div>` : ''}
    </div>
    ${t.summaryDirect ? `<p class="muted small">Includes ${fmtH(t.summaryDirect)} h from past-year summaries (not split by type).</p>` : ''}
    ${next ? `<p class="small hr-next">Next badge: <b>${next.toLocaleString('en-GB')} h</b> · ${fmtH(next - t.lifetime)} h to go</p>
      <div class="hr-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="Progress to ${next} hours"><span style="width:${pct}%"></span></div>`
    : '<p class="small hr-next"><b>Every hours badge earned.</b> Amazing work.</p>'}
    <div class="hr-badges">${HOUR_MILESTONES.map((m) => `<span class="chip${t.lifetime >= m ? ' ok' : ''}">${t.lifetime >= m ? icon('award') : ''}${m.toLocaleString('en-GB')} h</span>`).join('')}</div>
    ${t.years.length ? `<h3 class="hr-sub">By year</h3>
      <div class="hr-years">${t.years.map((y) => `<div class="hr-year" title="${esc(`${y.year}: ${fmtH(y.monthly + y.summary)} h`)}">
        <b>${fmtH(y.monthly + y.summary, 0)}</b>
        <div class="hr-col">${y.summary ? `<span class="hr-sum" style="height:${(y.summary / maxYear) * 100}%"></span>` : ''}${y.monthly ? `<span class="hr-mon" style="height:${(y.monthly / maxYear) * 100}%"></span>` : ''}</div>
        <span class="muted small">${y.year}</span></div>`).join('')}</div>
      <p class="muted small hr-legend"><span class="hr-key hr-mon"></span> monthly from Admin <span class="hr-key hr-sum"></span> past-year summary</p>` : ''}
    ${t.best ? `<p class="small">Best month: <b>${esc(monthLabel(t.best.month))}</b> · ${fmtH(t.best.direct)} h</p>` : ''}
    ${t.qcd ? `<p class="small hr-supline">${icon('user-check')} QCD hours (quality checks for therapists): <b>${fmtH(t.qcd)} h</b> <span class="muted">(not counted in direct hours)</span></p>` : ''}
  </section>`;
}

// My Journey: a small summary that links to the Hours tab.
export async function drawHoursSummary(el, me) {
  try {
    const [months, years] = await Promise.all([api.myMonths(me.id), api.myYears(me.id)]);
    const t = hoursTotals(months, years);
    const next = HOUR_MILESTONES.find((m) => m > t.lifetime);
    el.innerHTML = `<section class="card hr-card">
      <div class="hr-dlg-head"><h2>Direct hours</h2><span class="spacer"></span><a class="text-link small" href="#/hours">See my hours ${icon('arrow-right')}</a></div>
      ${t.lifetime ? `<div class="hr-kpis"><div class="hr-kpi hr-main"><span>All direct hours</span><b>${fmtH(t.lifetime)} h</b></div>
        ${next ? `<div class="hr-kpi"><span>Next badge</span><b>${next.toLocaleString('en-GB')} h</b></div>` : ''}</div>`
      : '<p class="muted">No hours yet. Admin adds them once a month from the final hours sheet.</p>'}
    </section>`;
  } catch { el.innerHTML = ''; }
}

// ---------------------------------------------------------------------------
// Team hours: Admin sees everyone; supervisors see own + therapists' (not other supervisors')
// ---------------------------------------------------------------------------
export async function drawTeamHours(el, { year, canEditYears = false, note = '' } = {}) {
  el.innerHTML = '<p class="muted">Loading…</p>';
  let rows; let uploads = [];
  try { [rows, uploads] = await Promise.all([api.team(year), api.uploads().catch(() => [])]); } catch (e) { el.innerHTML = `<p class="error">${esc(e.message)}</p>`; return; }
  rows = sortByName(rows);
  const yearUploads = uploads.filter((u) => String(u.month).startsWith(String(year))).sort((a, b) => a.month.localeCompare(b.month));
  let q = '';
  const draw = () => {
    const list = rows.filter((r) => !q || `${r.nickname || ''} ${r.full_name}`.toLowerCase().includes(q));
    el.querySelector('#hr-team-body').innerHTML = list.length ? list.map((r) => `<tr data-id="${esc(r.id)}">
      <td><button type="button" class="linklike" data-open="${esc(r.id)}">${esc(nameOf(r))}</button></td>
      <td>${r.year_direct ? fmtH(r.year_direct) : '<span class="muted">–</span>'}</td>
      <td>${r.lifetime ? fmtH(r.lifetime) : '<span class="muted">–</span>'}</td>
      <td>${r.year_supervision ? fmtH(r.year_supervision) : '<span class="muted">–</span>'}</td>
      <td>${r.year_qcd ? fmtH(r.year_qcd) : '<span class="muted">–</span>'}</td>
      <td>${r.last_month ? esc(monthLabel(r.last_month, true)) : '<span class="muted">–</span>'}</td></tr>`).join('')
      : '<tr><td colspan="6" class="muted">No one matches.</td></tr>';
  };
  el.innerHTML = `<section class="card">
    <h2>Direct hours <span class="chip">${year}</span></h2>
    ${note ? `<p class="muted small">${esc(note)}</p>` : ''}
    <p class="muted small">Direct = Therapy + Shadow + Clinic (supervisors: Therapy + Shadow). Months saved for ${year}: ${yearUploads.length ? yearUploads.map((u) => esc(monthLabel(u.month, true).split(' ')[0])).join(', ') : 'none yet'}.</p>
    <div class="reg-tools"><input type="search" id="hr-q" placeholder="Search a name" aria-label="Search a name"></div>
    <div class="table-wrap"><table class="team-table">
      <thead><tr><th>Name</th><th>${year} direct h</th><th>All direct h</th><th>${year} supervision h</th><th>${year} QCD h</th><th>Last month</th></tr></thead>
      <tbody id="hr-team-body"></tbody></table></div>
  </section>`;
  draw();
  el.querySelector('#hr-q').addEventListener('input', (e) => { q = e.target.value.trim().toLowerCase(); draw(); });
  el.querySelector('#hr-team-body').addEventListener('click', (e) => {
    const b = e.target.closest('[data-open]'); if (!b) return;
    personHours(el, rows.find((r) => r.id === b.dataset.open), { canEditYears, onChange: () => drawTeamHours(el, { year, canEditYears, note }) });
  });
}

async function personHours(root, p, { canEditYears, onChange }) {
  const d = openDlg(root, `<h2>${esc(nameOf(p))}</h2><p class="muted">Loading…</p>`, true);
  let months; let years;
  try { [months, years] = await Promise.all([api.myMonths(p.id), api.myYears(p.id)]); } catch (e) { d.innerHTML = `<p class="error">${esc(e.message)}</p><div class="dlg-actions"><button type="button" data-close>Close</button></div>`; d.querySelector('[data-close]').onclick = () => d.close(); return; }
  months.sort((a, b) => b.month.localeCompare(a.month));
  years.sort((a, b) => b.year - a.year);
  const t = hoursTotals(months, years);
  const sup = months.some((m) => m.rank === 'supervisor');
  const clin = !sup || months.some((m) => n(m.clinic));
  const supCol = sup || months.some((m) => n(m.supervision));
  d.innerHTML = `<div class="hr-dlg-head"><h2>${esc(nameOf(p))}</h2><span class="spacer"></span><button type="button" class="small-btn" data-close>Close</button></div>
    ${hoursCardHtml(t, { title: 'Direct hours', showSup: sup, empty: 'No hours saved yet.' })}
    <section class="card"><h2>Month by month</h2>
      ${months.length ? `<div class="table-wrap"><table class="team-table"><thead><tr><th>Month</th><th>Therapy</th><th>Shadow</th>${clin ? '<th>Clinic</th>' : ''}<th>Direct</th>${supCol ? '<th>Supervision</th>' : ''}<th>QCD</th></tr></thead><tbody>
        ${months.map((m) => `<tr><td>${esc(monthLabel(m.month, true))}</td><td>${fmtH(m.therapy, 2)}</td><td>${fmtH(m.shadow, 2)}</td>${clin ? `<td>${fmtH(m.clinic, 2)}</td>` : ''}<td><b>${fmtH(m.direct, 2)}</b></td>${supCol ? `<td>${n(m.supervision) ? fmtH(m.supervision, 2) : '–'}</td>` : ''}<td>${n(m.qcd) ? fmtH(m.qcd, 2) : '–'}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="muted">No months saved yet.</p>'}
    </section>
    <section class="card"><h2>Past years (summaries)</h2>
      <p class="muted small">For years before the monthly uploads. One total per year; it never changes the monthly hours.</p>
      ${years.length ? `<ul class="hr-yearlist">${years.map((y) => `<li><b>${y.year}</b>: ${fmtH(y.direct)} direct h${n(y.supervision) ? `, ${fmtH(y.supervision)} supervision h` : ''}${n(y.qcd) ? `, ${fmtH(y.qcd)} QCD h` : ''}${y.note ? ` <span class="muted">· ${esc(y.note)}</span>` : ''}
        ${canEditYears ? ` <button type="button" class="small-btn" data-year="${y.year}">Edit</button>` : ''}</li>`).join('')}</ul>` : '<p class="muted small">None added.</p>'}
      ${canEditYears ? `<form class="hr-yearform grid2" hidden>
        <label>Year <input name="year" type="number" min="2000" max="${todayLocal().slice(0, 4)}" required></label>
        <label>Direct hours <input name="direct" type="number" min="0" max="5000" step="0.1" required></label>
        <label>Supervision hours (supervisors) <input name="sup" type="number" min="0" max="5000" step="0.1" value="0"></label>
        <label>QCD hours (QCDs and supervisors) <input name="qcd" type="number" min="0" max="5000" step="0.1" value="0"></label>
        <label>Note (optional) <input name="note" maxlength="200" placeholder="From the 2024 timesheet"></label>
        <div class="dlg-actions"><button type="submit" class="primary">Save year</button><button type="button" data-remove hidden>Remove this year</button><button type="button" data-cancel>Cancel</button><span class="hr-msg small"></span></div>
      </form><button type="button" class="small-btn" data-addyear>${icon('plus')} Add a past year</button>` : ''}
    </section>`;
  d.querySelector('[data-close]').onclick = () => d.close();
  if (!canEditYears) return;
  const f = d.querySelector('.hr-yearform'); const msg = f.querySelector('.hr-msg');
  const show = (y) => {
    f.hidden = false; f.reset(); msg.textContent = '';
    f.year.readOnly = !!y; f.querySelector('[data-remove]').hidden = !y;
    if (y) { f.year.value = y.year; f.direct.value = y.direct; f.sup.value = y.supervision; f.qcd.value = y.qcd || 0; f.note.value = y.note || ''; }
    f.year.focus();
  };
  d.querySelector('[data-addyear]').onclick = () => show(null);
  d.querySelectorAll('[data-year]').forEach((b) => { b.onclick = () => show(years.find((y) => y.year === Number(b.dataset.year))); });
  f.querySelector('[data-cancel]').onclick = () => { f.hidden = true; };
  const save = async (remove) => {
    msg.textContent = 'Saving…';
    try {
      await api.saveYear(p.id, Number(f.year.value), remove ? null : Number(f.direct.value), Number(f.sup.value) || 0, Number(f.qcd.value) || 0, f.note.value);
      onChange?.(); personHours(root, p, { canEditYears, onChange });
    } catch (e) { msg.textContent = e.message; msg.className = 'hr-msg small error'; }
  };
  f.addEventListener('submit', (e) => { e.preventDefault(); save(false); });
  f.querySelector('[data-remove]').onclick = () => { if (confirm(`Remove the ${f.year.value} summary?`)) save(true); };
}

// ---------------------------------------------------------------------------
// ABAT: month table
// ---------------------------------------------------------------------------
const STATUS = {
  valid: ['ok', 'Valid'],
  waiting: ['', 'Waiting for supervisor'],
  short: ['warn', 'Needs more supervision'],
  under_20: ['bad', 'Under 20 h: month doesn’t count'],
  no_hours: ['', 'Waiting for Admin’s hours'],
};
export const ABAT_RULE = 'Each month needs 20–140 direct hours (over 140 counts as 140; under 20 means the month doesn’t count), and supervision of at least 5% of those hours by your contracted ABAT supervisor, confirmed by them.';

function statusChip(m) {
  const [cls, label] = STATUS[m.status] || ['', m.status];
  let text = label;
  if (m.status === 'short') text = `Needs ${fmtH(n(m.needed) - n(m.confirmed) - n(m.waiting), 2)} h more`;
  return `<span class="chip ${cls}">${esc(text)}</span>${m.returned ? ` <span class="chip warn">${m.returned} sent back</span>` : ''}`;
}

function monthsTableHtml(months, clickable = true) {
  if (!months.length) return '<p class="muted">No months yet. Months appear once Admin saves your hours or you add supervision.</p>';
  return `<div class="table-wrap"><table class="team-table hr-abat">
    <thead><tr><th>Month</th><th>Direct h <span class="muted">(counted)</span></th><th>Supervised h</th><th>%</th><th>Status</th></tr></thead><tbody>
    ${months.map((m) => {
      const pct = n(m.counted) ? ((n(m.confirmed) / n(m.counted)) * 100) : null;
      return `<tr${clickable ? ` data-month="${esc(m.month)}" class="hr-click" tabindex="0"` : ''}>
        <td>${esc(monthLabel(m.month, true))}</td>
        <td>${m.status === 'no_hours' ? '<span class="muted">–</span>' : `${fmtH(m.counted, 2)}${n(m.direct) > 140 ? ` <span class="muted small">(${fmtH(m.direct, 2)})</span>` : ''}`}</td>
        <td>${fmtH(m.confirmed, 2)}${n(m.waiting) ? ` <span class="muted small">+ ${fmtH(m.waiting, 2)} waiting</span>` : ''}<span class="muted small"> / ${fmtH(m.needed, 2)} needed</span></td>
        <td>${pct == null ? '–' : `${pct.toFixed(1)}%`}</td>
        <td>${statusChip(m)}</td></tr>`;
    }).join('')}</tbody></table></div>`;
}

function abatTotals(months) {
  const valid = months.filter((m) => m.status === 'valid');
  return { months: valid.length, hours: valid.reduce((a, m) => a + n(m.counted), 0), sup: valid.reduce((a, m) => a + n(m.confirmed), 0) };
}

// ---------------------------------------------------------------------------
// My ABAT hours (person on the track)
// ---------------------------------------------------------------------------
export async function drawMyAbat(el, me) {
  let mine;
  try { mine = await api.abatMe(); } catch { el.innerHTML = ''; return; }    // Portal 073 not run yet
  if (!mine) { el.innerHTML = ''; return; }
  el.innerHTML = '<section class="card"><h2>My ABAT hours</h2><p class="muted">Loading…</p></section>';
  let months;
  try { months = await api.abatMonths(me.id); } catch (e) { el.innerHTML = `<section class="card"><h2>My ABAT hours</h2><p class="error">${esc(e.message)}</p></section>`; return; }
  const sups = sortByName(mine.supervisors.filter((s) => s.qualified));
  const tot = abatTotals(months);
  el.innerHTML = `<section class="card">
    <div class="hr-dlg-head"><h2>My ABAT hours</h2><span class="chip track-abat">${esc(KIND[mine.kind])}</span></div>
    <p class="muted small">Hours count from ${esc(dayText(mine.since))}. ${esc(ABAT_RULE)}</p>
    <p class="small">Your ABAT supervisors: ${sups.length ? sups.map((s) => `<b>${esc(nameOf(s))}</b>`).join(', ') : '<span class="muted">none yet. Ask Admin to add your contracted supervisor.</span>'}</p>
    <div class="hr-kpis">
      <div class="hr-kpi hr-main"><span>Valid months</span><b>${tot.months}</b></div>
      <div class="hr-kpi"><span>Direct h in valid months</span><b>${fmtH(tot.hours)}</b></div>
      <div class="hr-kpi"><span>Supervised h (confirmed)</span><b>${fmtH(tot.sup, 2)}</b></div>
    </div>
    ${monthsTableHtml(months)}
    <div class="dlg-actions hr-actions">
      ${sups.length ? `<button type="button" class="primary" data-add>${icon('plus')} Add supervision</button>` : ''}
      <button type="button" data-print>Print for QABA log</button>
    </div>
  </section>`;
  const redraw = () => drawMyAbat(el, me);
  el.querySelector('[data-add]')?.addEventListener('click', () => lineDialog(el, null, sups, redraw));
  el.querySelector('[data-print]').addEventListener('click', () => printAbatLog(me.id));
  wireMonthRows(el, (month) => monthDialog(el, me.id, month, months.find((m) => m.month === month), { own: true, sups, redraw }));
}

function wireMonthRows(el, open) {
  el.querySelectorAll('tr[data-month]').forEach((tr) => {
    tr.addEventListener('click', () => open(tr.dataset.month));
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(tr.dataset.month); } });
  });
}

async function monthDialog(root, who, month, m, { own = false, sups = [], redraw } = {}) {
  const d = openDlg(root, `<h2>${esc(monthLabel(month))}</h2><p class="muted">Loading…</p>`, true);
  let lines;
  try { lines = await api.abatLines(who, month); } catch (e) { d.innerHTML = `<p class="error">${esc(e.message)}</p>`; return; }
  d.innerHTML = `<div class="hr-dlg-head"><h2>${esc(monthLabel(month))}</h2><span class="spacer"></span><button type="button" class="small-btn" data-close>Close</button></div>
    ${m ? `<p class="small">Direct hours: <b>${m.status === 'no_hours' ? 'waiting for Admin' : `${fmtH(m.direct, 2)} h`}</b>${n(m.direct) > 140 ? ' (counts as 140)' : ''} · Supervision needed: <b>${fmtH(m.needed, 2)} h</b> · ${statusChip(m)}</p>` : ''}
    ${lines.length ? `<div class="table-wrap"><table class="team-table"><thead><tr><th>Date</th><th>Supervisor</th><th>Hours</th><th>Note</th><th>Status</th>${own ? '<th></th>' : ''}</tr></thead><tbody>
      ${lines.map((l) => `<tr><td>${esc(dayText(l.held_on))}</td><td>${esc(l.supervisor)}</td><td>${fmtH(l.hours, 2)}</td><td>${esc(l.note || '')}</td>
        <td>${l.confirmed_at ? '<span class="chip ok">Confirmed</span>' : l.returned_note ? `<span class="chip warn">Sent back</span> <span class="small">${esc(l.returned_note)}</span>` : '<span class="chip">Waiting</span>'}</td>
        ${own ? `<td>${l.confirmed_at ? '' : `<button type="button" class="small-btn" data-edit="${esc(l.id)}">Edit</button> <button type="button" class="small-btn" data-del="${esc(l.id)}">Remove</button>`}</td>` : ''}</tr>`).join('')}
    </tbody></table></div>` : '<p class="muted">No supervision added for this month.</p>'}
    ${own && sups.length ? `<div class="dlg-actions"><button type="button" class="primary" data-add>${icon('plus')} Add supervision</button><span class="hr-msg small"></span></div>` : '<span class="hr-msg small"></span>'}`;
  d.querySelector('[data-close]').onclick = () => d.close();
  if (!own) return;
  const msg = d.querySelector('.hr-msg');
  d.querySelector('[data-add]')?.addEventListener('click', () => lineDialog(root, { held_on: lastDayOf(month) }, sups, redraw));
  d.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => lineDialog(root, lines.find((l) => l.id === b.dataset.edit), sups, redraw)));
  d.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Remove this supervision line?')) return;
    try { await api.abatLineDelete(b.dataset.del); d.close(); redraw(); } catch (e) { msg.textContent = e.message; msg.classList.add('error'); }
  }));
}

const lastDayOf = (month) => {
  const today = todayLocal();
  if (String(month).slice(0, 7) === today.slice(0, 7)) return today;
  const [y, m] = String(month).slice(0, 7).split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${String(month).slice(0, 7)}-${String(last).padStart(2, '0')}`;
};

function lineDialog(root, line, sups, redraw) {
  const l = line || {};
  const d = openDlg(root, `<h2>${l.id ? 'Edit supervision' : 'Add supervision'}</h2>
    <form class="grid2 hr-lineform">
      <label>Date <input name="on" type="date" max="${todayLocal()}" value="${esc(l.held_on || todayLocal())}" required></label>
      <label>Supervisor <select name="sup" required>${sups.map((s) => `<option value="${esc(s.id)}"${s.id === l.supervisor_id ? ' selected' : ''}>${esc(nameOf(s))}</option>`).join('')}</select></label>
      <label>Hours <input name="hours" type="number" min="0.25" max="12" step="0.25" value="${esc(l.hours ?? '')}" required></label>
      <label>Note (optional) <input name="note" maxlength="300" value="${esc(l.note || '')}" placeholder="Overlap at school, case ABC"></label>
      <p class="muted small" style="grid-column:1/-1">Case codes only (3 letters). Never a child's name.</p>
      <div class="dlg-actions" style="grid-column:1/-1"><button type="submit" class="primary">Save and send to supervisor</button><button type="button" data-cancel>Cancel</button><span class="hr-msg small"></span></div>
    </form>`);
  const f = d.querySelector('form'); const msg = d.querySelector('.hr-msg');
  d.querySelector('[data-cancel]').onclick = () => d.close();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.textContent = 'Saving…'; msg.className = 'hr-msg small';
    try {
      await api.abatLineSave({ id: l.id, supervisor_id: f.sup.value, held_on: f.on.value, hours: Number(f.hours.value), note: f.note.value.trim() });
      d.close(); redraw();
    } catch (err) { msg.textContent = err.message; msg.className = 'hr-msg small error'; }
  });
}

// ---------------------------------------------------------------------------
// ABAT hours to confirm (the supervisor named on each line)
// ---------------------------------------------------------------------------
export async function drawAbatConfirm(el) {
  let list;
  try { list = await api.abatToConfirm(); } catch { el.innerHTML = ''; return; }
  if (!list.length) { el.innerHTML = ''; return; }
  el.innerHTML = `<section class="card">
    <h2>ABAT supervision to confirm <span class="chip warn">${list.length}</span></h2>
    <p class="muted small">Confirm only supervision you really gave. "Send back" asks the person to fix it.</p>
    <div class="table-wrap"><table class="team-table"><thead><tr><th>Person</th><th>Date</th><th>Hours</th><th>Note</th><th></th></tr></thead><tbody>
      ${sortByNameKey(list).map((l) => `<tr><td>${esc(l.candidate)}</td><td>${esc(dayText(l.held_on))}</td><td>${fmtH(l.hours, 2)}</td><td>${esc(l.note || '')}</td>
        <td class="hr-btns"><button type="button" class="small-btn primary" data-ok="${esc(l.id)}">${icon('check')} Confirm</button> <button type="button" class="small-btn" data-back="${esc(l.id)}">Send back</button></td></tr>`).join('')}
    </tbody></table></div><p class="hr-msg small"></p>
  </section>`;
  const msg = el.querySelector('.hr-msg');
  el.onclick = async (e) => {
    const ok = e.target.closest('[data-ok]'); const back = e.target.closest('[data-back]');
    if (!ok && !back) return;
    let note = null;
    if (back) { note = prompt('Why are you sending it back? (They will see this.)'); if (note === null) return; }
    try { await api.abatConfirm(ok ? ok.dataset.ok : back.dataset.back, !!ok, note); drawAbatConfirm(el); } catch (err) { msg.textContent = err.message; msg.classList.add('error'); }
  };
}
const sortByNameKey = (list) => [...list].sort((a, b) => a.candidate.localeCompare(b.candidate) || a.held_on.localeCompare(b.held_on));

// Team: who is on the ABAT track, each opens their months (Admin; supervisors see therapists').
export async function drawAbatTeam(el, { empty = false } = {}) {
  let ov;
  try { ov = await api.abatOverview(); } catch { el.innerHTML = ''; return; }
  if (!ov || !ov.people.length) { el.innerHTML = empty ? '<section class="card"><h2>ABAT track</h2><p class="muted">No one you can see is on the ABAT track yet. Admin adds people in ⚙️ Admin → Hours → ABAT track.</p></section>' : ''; return; }
  const list = sortByName(ov.people);
  el.innerHTML = `<section class="card"><h2>ABAT track</h2>
    <p class="muted small">${esc(ABAT_RULE)} Tap a name to see their months.</p>
    <div class="table-wrap"><table class="team-table"><thead><tr><th>Name</th><th>Track</th><th>Supervisors</th></tr></thead><tbody>
    ${list.map((p) => `<tr><td><button type="button" class="linklike" data-ab="${esc(p.id)}">${esc(nameOf(p))}</button></td><td>${esc(KIND[p.kind])}</td>
      <td>${sortByName(p.supervisors).map((s) => esc(nameOf(s))).join(', ') || '<span class="muted">none</span>'}</td></tr>`).join('')}
    </tbody></table></div></section>`;
  el.querySelectorAll('[data-ab]').forEach((b) => b.addEventListener('click', () => abatMonthsDialog(el, list.find((p) => p.id === b.dataset.ab))));
}

// Team: one person's ABAT months (read-only).
export async function abatMonthsDialog(root, p) {
  const d = openDlg(root, `<h2>${esc(nameOf(p))}: ABAT hours</h2><p class="muted">Loading…</p>`, true);
  let months;
  try { months = await api.abatMonths(p.id); } catch (e) { d.innerHTML = `<p class="error">${esc(e.message)}</p>`; return; }
  const tot = abatTotals(months);
  d.innerHTML = `<div class="hr-dlg-head"><h2>${esc(nameOf(p))}: ABAT hours</h2><span class="spacer"></span>
      <button type="button" class="small-btn" data-print>Print</button><button type="button" class="small-btn" data-close>Close</button></div>
    <p class="small">${tot.months} valid months · ${fmtH(tot.hours)} direct h · ${fmtH(tot.sup, 2)} supervised h confirmed</p>
    ${monthsTableHtml(months)}`;
  d.querySelector('[data-close]').onclick = () => d.close();
  d.querySelector('[data-print]').onclick = () => printAbatLog(p.id);
  wireMonthRows(d, (month) => monthDialog(root, p.id, month, months.find((m) => m.month === month)));
}

// ---------------------------------------------------------------------------
// Print for the QABA log: every month with its supervision lines + signature lines.
// ---------------------------------------------------------------------------
export async function printAbatLog(who) {
  let info; let months; let lines;
  try { [info, months, lines] = await Promise.all([api.abatPrintInfo(who), api.abatMonths(who), api.abatLines(who)]); } catch (e) { alert(e.message); return; }
  if (!info) { alert('This person is not on the ABAT track.'); return; }
  const asc = [...months].sort((a, b) => a.month.localeCompare(b.month));
  const tot = abatTotals(months);
  const html = `<div class="record hr-print">
    <h2>ABAT supervised fieldwork log</h2>
    <p class="rec-sub">${esc(info.full_name)}${info.nickname ? ` (${esc(info.nickname)})` : ''} · ${esc(KIND[info.kind])} · hours from ${esc(dayText(info.since))} · printed ${esc(dayText(todayLocal()))}</p>
    <p class="small">${esc(ABAT_RULE)} Transfer these numbers to QABA's own monthly supervision log / verification form.</p>
    <table><thead><tr><th>Month</th><th>Direct h</th><th>Counted h</th><th>Supervision needed</th><th>Supervision confirmed</th><th>Status</th></tr></thead><tbody>
      ${asc.map((m) => `<tr><td>${esc(monthLabel(m.month))}</td><td>${m.status === 'no_hours' ? '–' : fmtH(m.direct, 2)}</td><td>${m.status === 'no_hours' ? '–' : fmtH(m.counted, 2)}</td><td>${fmtH(m.needed, 2)}</td><td>${fmtH(m.confirmed, 2)}</td><td>${esc((STATUS[m.status] || ['', m.status])[1])}</td></tr>`).join('')}
      <tr><td><b>Valid months: ${tot.months}</b></td><td></td><td><b>${fmtH(tot.hours, 2)}</b></td><td></td><td><b>${fmtH(tot.sup, 2)}</b></td><td></td></tr>
    </tbody></table>
    <h3>Supervision sessions</h3>
    <table><thead><tr><th>Date</th><th>Supervisor</th><th>Hours</th><th>Note</th><th>Confirmed</th></tr></thead><tbody>
      ${lines.length ? lines.map((l) => `<tr><td>${esc(dayText(l.held_on))}</td><td>${esc(l.supervisor)}</td><td>${fmtH(l.hours, 2)}</td><td>${esc(l.note || '')}</td><td>${l.confirmed_at ? esc(dayText(l.confirmed_at)) : 'Not yet'}</td></tr>`).join('') : '<tr><td colspan="5">None</td></tr>'}
    </tbody></table>
    <div class="hr-signs"><p>${info.kind === 'candidate' ? 'ABAT candidate' : 'ABAT'}: ______________________ Date: __________</p><p>Supervisor: ______________________ Date: __________</p></div>
  </div>`;
  const area = document.getElementById('print-area');
  area.innerHTML = html;
  const page = document.createElement('style');
  page.textContent = '@page { size: A4 portrait; margin: 12mm; }';
  document.head.append(page);
  const oldTitle = document.title;
  document.title = `ABAT log – ${info.nickname || info.full_name}`;
  const done = () => { area.innerHTML = ''; page.remove(); document.title = oldTitle; window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
}
