// Hours tab (Portal 076)
//   My hours ... everyone with a rank: direct hours total, by type, badges, by year,
//                month by month (from Admin's final monthly sheet), past-year summaries.
//                Supervisors also see Supervision; QCDs + supervisors see QCD hours.
//   Team ....... Admin (+ Portal manager): everyone. Supervisors: own + therapists'.
//   Dashboard .. Admin + Portal manager only (Portal 092): company totals, charts, no names.
// ABAT hours stay in Supervision. Admin uploads months in ⚙️ Admin → Hours.
// The database decides who sees whose hours (Portal 074).
import { esc, todayLocal } from '../ui.js';
import { icon } from '../icons.js';
import { rankOf } from '../labels.js';
import { hoursApi as api, hoursTotals, fmtH, monthLabel, n } from '../hours-data.js';
import { hoursCardHtml, drawTeamHours } from '../hours-ui.js';
import { drawHoursDashboard } from '../hours-dash.js';

const VIEW_KEY = 'care-hours-tab';
let year;

export async function render(panel, { me, roles = [] }) {
  year = year ?? Number(todayLocal().slice(0, 4));
  const has = (...r) => roles.some((x) => r.includes(x));
  const mine = !!rankOf(roles);                    // office-only Admin has no hours of their own
  const team = has('admin', 'supervisor');
  const dash = has('admin');
  const thisYear = Number(todayLocal().slice(0, 4));
  let view = (() => { try { return localStorage.getItem(VIEW_KEY); } catch { return null; } })();
  if (view === 'dash' && !dash) view = null;
  if (view !== 'team' && view !== 'dash') view = mine ? 'mine' : 'team';
  if (view === 'team' && !team) view = mine ? 'mine' : 'team';
  if (!mine && !team) { panel.innerHTML = '<section class="card"><h2>Hours</h2><p class="muted">Hours are for therapists and supervisors.</p></section>'; return; }

  panel.innerHTML = `
    <div class="page-head">
      <h1 class="page-title">Hours</h1>
      <span class="spacer"></span>
      ${has('admin') ? `<a class="text-link small" href="#/admin/hours">Upload a month ${icon('arrow-right')}</a>` : ''}
    </div>
    ${(mine ? 1 : 0) + (team ? 1 : 0) + (dash ? 1 : 0) > 1 ? `<div class="seg tr-tabs" role="tablist" id="hr-tabs">
      ${mine ? `<button type="button" role="tab" data-v="mine">${icon('user-check')} My hours</button>` : ''}
      ${team ? `<button type="button" role="tab" data-v="team">${icon('users')} Team</button>` : ''}
      ${dash ? `<button type="button" role="tab" data-v="dash">${icon('route')} Dashboard</button>` : ''}</div>` : ''}
    <div id="hr-mine"${view === 'mine' ? '' : ' hidden'}></div>
    <div id="hr-dash"${view === 'dash' ? '' : ' hidden'}></div>
    <div id="hr-team"${view === 'team' ? '' : ' hidden'}>
      <div class="reg-tools"><label class="hr-inline">Year <select id="hr-year">${[thisYear - 2, thisYear - 1, thisYear].map((y) => `<option${y === year ? ' selected' : ''}>${y}</option>`).join('')}</select></label></div>
      <div id="hr-teambox"></div>
    </div>`;

  const drawTeam = () => drawTeamHours(panel.querySelector('#hr-teambox'), {
    year, canEditYears: has('admin'),
    note: has('admin') ? '' : 'You see your own hours and the therapists’ hours. Other supervisors’ hours are private (Admin sees everyone’s).',
  });
  let teamDrawn = false; let dashDrawn = false;
  const set = (v) => {
    view = v; try { localStorage.setItem(VIEW_KEY, v); } catch { /* private mode */ }
    panel.querySelectorAll('#hr-tabs [data-v]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.v === v)));
    panel.querySelector('#hr-mine').hidden = v !== 'mine';
    panel.querySelector('#hr-team').hidden = v !== 'team';
    panel.querySelector('#hr-dash').hidden = v !== 'dash';
    if (v === 'team' && !teamDrawn) { teamDrawn = true; drawTeam(); }
    if (v === 'dash' && !dashDrawn) { dashDrawn = true; drawHoursDashboard(panel.querySelector('#hr-dash')); }
  };
  panel.querySelector('#hr-tabs')?.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) set(b.dataset.v); });
  panel.querySelector('#hr-year').addEventListener('change', (e) => { year = Number(e.target.value); drawTeam(); });
  if (mine) drawMine(panel.querySelector('#hr-mine'), me, roles);
  set(view);
}

async function drawMine(el, me, roles) {
  el.innerHTML = '<section class="card"><h2>Direct hours</h2><p class="muted">Loading…</p></section>';
  let months; let years;
  try { [months, years] = await Promise.all([api.myMonths(me.id), api.myYears(me.id)]); } catch (e) {
    el.innerHTML = `<section class="card"><h2>Direct hours</h2><p class="error">${esc(e.message)}</p></section>`; return;
  }
  months.sort((a, b) => b.month.localeCompare(a.month));
  years.sort((a, b) => b.year - a.year);
  const t = hoursTotals(months, years);
  const showSup = roles.includes('supervisor');
  const showQcd = showSup || roles.includes('qcd') || t.qcd > 0;
  const clin = !showSup || months.some((m) => n(m.clinic));         // a supervisor's clinic counts as supervision
  el.innerHTML = `${hoursCardHtml(t, { showSup })}
    <section class="card"><h2>Month by month</h2>
      ${months.length ? `<div class="table-wrap"><table class="team-table"><thead><tr><th>Month</th><th>Therapy</th><th>Shadow</th>${clin ? '<th>Clinic</th>' : ''}<th>Direct</th>${showSup ? '<th>Supervision</th>' : ''}${showQcd ? '<th>QCD</th>' : ''}</tr></thead><tbody>
        ${months.map((m) => `<tr><td>${esc(monthLabel(m.month))}</td><td>${fmtH(m.therapy, 2)}</td><td>${fmtH(m.shadow, 2)}</td>${clin ? `<td>${fmtH(m.clinic, 2)}</td>` : ''}<td><b>${fmtH(m.direct, 2)}</b></td>
          ${showSup ? `<td>${n(m.supervision) ? fmtH(m.supervision, 2) : '–'}</td>` : ''}${showQcd ? `<td>${n(m.qcd) ? fmtH(m.qcd, 2) : '–'}</td>` : ''}</tr>`).join('')}
      </tbody></table></div>` : '<p class="muted">No months yet. Admin adds them once a month from the final hours sheet.</p>'}
      ${showSup ? '<p class="muted small">As a supervisor, your Overlap and Clinic hours count as Supervision.</p>' : ''}
    </section>
    ${years.length ? `<section class="card"><h2>Past years</h2>
      <ul class="hr-yearlist">${years.map((y) => `<li><b>${y.year}</b>: ${fmtH(y.direct)} direct h${n(y.supervision) ? `, ${fmtH(y.supervision)} supervision h` : ''}${n(y.qcd) ? `, ${fmtH(y.qcd)} QCD h` : ''}${y.note ? ` <span class="muted">· ${esc(y.note)}</span>` : ''}</li>`).join('')}</ul>
    </section>` : ''}`;
}
