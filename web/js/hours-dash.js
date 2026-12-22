// Hours dashboard (Portal 092): company totals only, for Admin + the Portal manager.
// One database call (hours_dashboard) returns yearly totals, people counts and monthly
// totals. No names, no one's own hours. The database refuses anyone else.
// Charts are plain HTML/CSS + one small SVG (no chart library); every chart has a table.
import { esc, todayLocal } from './ui.js';
import { hoursApi as api, fmtH, monthLabel, n } from './hours-data.js';

const HOURS_PER_YEAR = 8760;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Top of the axis: four even steps, each a "round" number (1, 2, 3, 4, 5, 6, 8 or 10 x a power of ten).
// Big situations outside CARE that can change the hours (public facts, shown as shaded years on the yearly charts).
// Edit this list to add or correct one. Plain wording, no private data.
const EVENTS = [
  { from: 2020, to: 2021, label: 'COVID-19', note: '2020–2021: COVID-19 lockdowns in Thailand. Schools and clinics were closed or limited, so shadow and clinic hours fell.' },
  { from: 2022, to: 2022, label: 'Reopening', note: '2022: schools and clinics came back on site step by step, with some COVID waves still interrupting sessions.' },
];
const bandsHtml = (labels) => EVENTS.map((e) => {
  const i0 = labels.findIndex((l) => Number(l) >= e.from);
  let i1 = -1; labels.forEach((l, i) => { if (Number(l) <= e.to && Number(l) >= e.from) i1 = i; });
  if (i0 < 0 || i1 < i0) return '';
  const N = labels.length;
  return `<div class="dv-band" style="left:${(i0 / N) * 100}%;width:${((i1 - i0 + 1) / N) * 100}%" title="${esc(e.note)}"><span>${esc(e.label)}</span></div>`;
}).join('');

const niceMax = (v) => {
  if (!(v > 0)) return 4;
  const raw = v / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  return 4 * ([1, 2, 3, 4, 5, 6, 8, 10].find((k) => k * p >= raw) || 10) * p;
};
const short = (v) => (v >= 10000 ? `${fmtH(v / 1000, 0)}k` : v >= 1000 ? `${fmtH(v / 1000, 1)}k` : fmtH(v, 0));

// Axes + gridlines around whatever is drawn inside the plot.
function frame(max, inner, xLabels, { cls = '' } = {}) {
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  return `<div class="dv-chart ${cls}">
    <div class="dv-y" aria-hidden="true">${ticks.map((t) => `<span style="bottom:${t * 100}%">${short(max * t)}</span>`).join('')}</div>
    <div class="dv-plot">${ticks.map((t) => `<i class="dv-grid" style="bottom:${t * 100}%" aria-hidden="true"></i>`).join('')}${inner}</div>
    <div class="dv-x" aria-hidden="true">${xLabels.map((l) => `<span>${esc(l)}</span>`).join('')}</div>
  </div>`;
}

// Stacked columns. cols: [{label, tip, parts:[{v, c}]}]
function columns(cols, max, opts = {}) {
  const inner = bandsHtml(cols.map((c) => c.label)) + `<div class="dv-cols">${cols.map((c) => `<div class="dv-col${c.soft ? ' soft' : ''}" title="${esc(c.tip)}">
      ${c.parts.filter((p) => p.v > 0).map((p) => `<i style="height:${(p.v / max) * 100}%;background:${p.c}"></i>`).join('')}</div>`).join('')}</div>`;
  return frame(max, inner, cols.map((c) => c.label), opts);
}

// Smooth-ish area with the last segment dashed when that year is still in progress.
function area(points, max, dashLast) {
  const N = points.length;
  const X = (i) => ((i + 0.5) / N) * 600;
  const Y = (v) => 200 - (v / max) * 200;
  const seg = (a, b) => `M${X(a)},${Y(points[a].v)} ${points.slice(a + 1, b + 1).map((p, k) => `L${X(a + 1 + k)},${Y(p.v)}`).join(' ')}`;
  const last = N - 1;
  const solidEnd = dashLast ? last - 1 : last;
  const line = seg(0, solidEnd);
  const fill = `${line} L${X(solidEnd)},200 L${X(0)},200 Z`;
  const inner = bandsHtml(points.map((p) => p.label)) + `<svg class="dv-area" viewBox="0 0 600 200" preserveAspectRatio="none" aria-hidden="true">
      <path d="${fill}" class="dv-fill"/><path d="${line}" class="dv-line"/>
      ${dashLast ? `<path d="M${X(last - 1)},${Y(points[last - 1].v)} L${X(last)},${Y(points[last].v)}" class="dv-line dash"/>` : ''}</svg>
    ${points.map((p, i) => `<span class="dv-dot${dashLast && i === last ? ' open' : ''}" style="left:${((i + 0.5) / N) * 100}%;bottom:${(p.v / max) * 100}%" title="${esc(p.tip)}"></span>`).join('')}`;
  return frame(max, inner, points.map((p) => p.label), { cls: 'area' });
}

const ring = (parts, total) => {
  let off = 0;
  const gap = parts.filter((p) => p.v > 0).length > 1 ? 0.8 : 0;
  return `<svg class="dv-ring" viewBox="0 0 42 42" aria-hidden="true"><circle cx="21" cy="21" r="15.915" class="dv-ring-bg"/>
    ${parts.filter((p) => p.v > 0).map((p) => {
      const len = (p.v / total) * 100; const el = `<circle cx="21" cy="21" r="15.915" fill="none" stroke="${p.c}" stroke-width="5" stroke-dasharray="${Math.max(0, len - gap)} ${100 - Math.max(0, len - gap)}" stroke-dashoffset="${-off}" transform="rotate(-90 21 21)"><title>${esc(p.tip)}</title></circle>`;
      off += len; return el;
    }).join('')}</svg>`;
};

const tableOf = (head, rows) => `<details class="dv-table"><summary>Show as a table</summary><div class="table-wrap"><table class="team-table"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;

export async function drawHoursDashboard(el) {
  el.innerHTML = '<section class="card"><p class="muted">Loading…</p></section>';
  let d;
  try { d = await api.dashboard(); } catch (e) { el.innerHTML = `<section class="card"><p class="error">${esc(e.message)}</p></section>`; return; }
  const years = (d.years || []).map((y) => ({ ...y, year: Number(y.year), direct: n(y.direct), supervision: n(y.supervision), people: n(y.people), people_now: n(y.people_now), people_left: n(y.people_left), gone: n(y.left_that_year), people_other: n(y.people_other), direct_left: n(y.direct_left), months_saved: n(y.months_saved), bill: n(y.direct) + n(y.supervision) })).sort((a, b) => a.year - b.year);
  const months = (d.months || []).map((m) => ({ ...m, therapy: n(m.therapy), shadow: n(m.shadow), clinic: n(m.clinic), direct: n(m.direct), supervision: n(m.supervision), people: n(m.people), pt: n(m.parttime), bill: n(m.direct) + n(m.supervision) })).sort((a, b) => a.month.localeCompare(b.month));
  const pp = d.people || {};
  if (!years.length) { el.innerHTML = '<section class="card"><h2>Dashboard</h2><p class="muted">No hours yet. Once Admin has added hours, the numbers appear here.</p></section>'; return; }

  const thisYear = Number(todayLocal().slice(0, 4));
  const lbl = (y) => (y.year === thisYear && y.months_saved < 12 ? `${y.year} so far` : String(y.year));
  const hasOther = years.some((y) => y.people_other > 0);
  const hasGone = (d.years || []).some((y) => 'left_that_year' in y);   // Portal 098
  const hasPt = (pp.parttime_months || 0) > 0;
  const total = years.reduce((a, y) => a + y.bill, 0);
  const totalDirect = years.reduce((a, y) => a + y.direct, 0);
  const left = years.reduce((a, y) => a + y.direct_left, 0);

  // This year so far vs the same months last year (monthly uploads only).
  const curM = months.filter((m) => Number(m.month.slice(0, 4)) === thisYear);
  const prevM = months.filter((m) => Number(m.month.slice(0, 4)) === thisYear - 1);
  let vs = null;
  if (curM.length && prevM.length) {
    const nums = new Set(curM.map((m) => m.month.slice(5, 7)));
    const same = prevM.filter((m) => nums.has(m.month.slice(5, 7)));
    if (same.length === curM.length) {
      const a = curM.reduce((s, m) => s + m.bill, 0); const b = same.reduce((s, m) => s + m.bill, 0);
      if (b > 0) vs = { pct: Math.round(((a - b) / b) * 100), a, b };
    }
  }

  // Month facts (monthly uploads only; skip a month with very few people, e.g. a half-finished upload).
  const full = months.filter((m) => m.bill > 0);
  const best = full.reduce((a, m) => (!a || m.bill > a.bill ? m : a), null);
  const worst = full.reduce((a, m) => (!a || m.bill < a.bill ? m : a), null);
  // Part-time team slot hours stay out of the per-person average (they are not counted as people).
  const perPerson = (list) => { const h = list.reduce((s, m) => s + m.bill - m.pt, 0); const p = list.reduce((s, m) => s + m.people, 0); return p ? h / p : null; };
  const ppCur = perPerson(curM); const ppPrev = perPerson(prevM);

  const typeSum = months.reduce((a, m) => ({ t: a.t + m.therapy, s: a.s + m.shadow, c: a.c + m.clinic + m.supervision }), { t: 0, s: 0, c: 0 });
  const typeAll = typeSum.t + typeSum.s + typeSum.c;
  const pct = (v, all) => (all ? Math.round((v / all) * 100) : 0);
  const firstM = months[0]; const lastM = months[months.length - 1];

  const yMax = niceMax(Math.max(...years.map((y) => y.bill)));
  const pMax = niceMax(Math.max(...years.map((y) => y.people)));
  const mMax = niceMax(Math.max(1, ...months.map((m) => m.bill)));

  // "Each year" shows finished years only (no half-year point). "Adding up" includes this year so far.
  const inProgress = (y) => y.year === thisYear && y.months_saved < 12;
  const growth = (mode) => {
    let run = 0;
    const pts = years.filter((y) => mode === 'sum' || !inProgress(y)).map((y) => { run += y.bill; const v = mode === 'sum' ? run : y.bill; return { v, label: String(y.year), tip: mode === 'sum' ? `${lbl(y)}: ${fmtH(run, 0)} hours in total up to the end of it` : `${lbl(y)}: ${fmtH(y.bill, 0)} hours in that year` }; });
    return area(pts, niceMax(Math.max(...pts.map((p) => p.v))), false);
  };
  el.innerHTML = `<div class="dv">
    <section class="dv-hero" aria-label="Headline numbers">
      <div class="dv-hero-top">Hours CARE has provided, ${years[0].year} to today</div>
      <div class="dv-big"><b>${fmtH(total, 0)}</b> <span>hours</span></div>
      <div class="dv-hero-note">Therapy, shadow, clinic, overlap and supervision hours that CARE bills. QCD (free to families) is not included.</div>
      <div class="dv-facts">
        <div><b>${fmtH(total / HOURS_PER_YEAR, 1)} years</b><span>non-stop, day and night</span></div>
        <div><b>${fmtH(pp.ever, 0)} people</b><span>have given hours${pp.now != null ? ` (${fmtH(pp.now, 0)} now)` : ''}</span></div>
        ${vs ? `<div><b>${vs.pct > 0 ? '+' : ''}${vs.pct}%</b><span>${thisYear} vs the same months of ${thisYear - 1}</span></div>` : ''}
      </div>
    </section>

    <section class="card dv-card">
      <h2>Growth, year by year</h2>
      <p class="muted small">“Each year” = the hours in that year alone; “Adding up” = all hours so far. All billable hours per year: therapists’ Therapy, Shadow and Clinic, plus supervisors’ own Therapy, Shadow, Overlap, Clinic and Supervision. They add up on top of each other, as CARE bills them. QCD hours are free to families and are not counted. ${years[0].year}–${Math.max(...years.filter((y) => y.months_saved === 0).map((y) => y.year), 0) || years[0].year} are one total per person; school shadow is counted with 1:1 therapy. “Each year” shows finished years only: this year so far is in the big number and in “Adding up”.</p>
      <div class="seg" role="tablist" id="dv-gmode"><button type="button" role="tab" data-m="each" aria-selected="true">Each year</button><button type="button" role="tab" data-m="sum" aria-selected="false">Adding up</button></div>
      <div id="dv-growth">${growth('each')}</div>
      <ul class="dv-events">${EVENTS.filter((e) => years.some((y) => y.year >= e.from && y.year <= e.to)).map((e) => `<li><b>${esc(e.label)}</b> ${esc(e.note)}</li>`).join('')}</ul>
      ${tableOf(['Year', 'All hours', 'of which direct', 'of which supervision', 'People'], years.map((y) => [lbl(y), fmtH(y.bill, 0), fmtH(y.direct, 0), y.supervision ? fmtH(y.supervision, 0) : '–', String(y.people)]))}
    </section>

    <section class="card dv-card">
      <h2>Therapists each year</h2>
      <p class="muted small">People with hours in that year. ${hasGone ? '“Have since left” = marked “Left CARE” in Admin → People.' : '“Have since left” = has hours in an earlier year but none in the latest year (or is marked as left in the Portal).'}${hasOther ? ' Includes former therapists who have no Portal record, counted from the yearly logs.' : ''}</p>
      <div class="dv-legend"><span><i style="background:var(--dv-now)"></i>Still at CARE</span><span><i style="background:var(--dv-left)"></i>Have since left</span></div>
      ${columns(years.map((y) => ({ label: String(y.year), tip: `${lbl(y)}: ${y.people} people (${y.people_now} still here, ${y.people_left} left)`, parts: [{ v: y.people_now, c: 'var(--dv-now)' }, { v: y.people_left, c: 'var(--dv-left)' }] })), pMax)}
      ${tableOf(['Year', 'People', 'Still at CARE', 'Have since left', 'Average hours per person'], years.map((y) => [lbl(y), String(y.people), String(y.people_now), String(y.people_left), y.people ? fmtH(y.bill / y.people, 0) : '–']))}
    </section>

    ${hasGone ? `<section class="card dv-card">
      <h2>People who left, each year</h2>
      <p class="muted small">Each person is counted once, in the last year they have hours. The % is out of everyone with hours in that year.</p>
      <ul class="dv-gone">${years.map((y) => `<li><b>${esc(lbl(y))}</b><span class="dv-gone-bar" aria-hidden="true"><i style="width:${pct(y.gone, y.people)}%"></i></span><span>${y.gone ? `${y.gone} of ${y.people} (${pct(y.gone, y.people)}%)` : `none of ${y.people}`}</span></li>`).join('')}</ul>
    </section>` : ''}

    <div class="dv-rings">
      <section class="card dv-card"><h2>Who gives the hours</h2>
        <div class="dv-ringrow"><div class="dv-ringbox">${ring([{ v: n(pp.ever) - n(pp.left), c: 'var(--dv-now)', tip: `Still at CARE: ${n(pp.ever) - n(pp.left)}` }, { v: n(pp.left), c: 'var(--dv-left)', tip: `Have left: ${n(pp.left)}` }], Math.max(1, n(pp.ever)))}<div class="dv-ringmid"><b>${fmtH(pp.ever, 0)}</b><span>people ever</span></div></div>
          <ul class="dv-key"><li><i style="background:var(--dv-now)"></i>Still at CARE · <b>${fmtH(n(pp.ever) - n(pp.left), 0)}</b></li><li><i style="background:var(--dv-left)"></i>Have left · <b>${fmtH(pp.left, 0)}</b></li>
          <li class="muted small">${totalDirect ? `Direct hours given by people who have left: ${pct(left, totalDirect)}%` : ''}</li></ul></div></section>
      <section class="card dv-card"><h2>What the hours are</h2>
        ${typeAll ? `<div class="dv-ringrow"><div class="dv-ringbox">${ring([{ v: typeSum.t, c: 'var(--dv-1)', tip: `Therapy: ${fmtH(typeSum.t, 0)} h` }, { v: typeSum.s, c: 'var(--dv-2)', tip: `Shadow: ${fmtH(typeSum.s, 0)} h` }, { v: typeSum.c, c: 'var(--dv-3)', tip: `Clinic and supervision: ${fmtH(typeSum.c, 0)} h` }], typeAll)}<div class="dv-ringmid"><b>${fmtH(typeAll, 0)}</b><span>hours</span></div></div>
          <ul class="dv-key"><li><i style="background:var(--dv-1)"></i>Therapy · <b>${pct(typeSum.t, typeAll)}%</b></li><li><i style="background:var(--dv-2)"></i>Shadow · <b>${pct(typeSum.s, typeAll)}%</b></li><li><i style="background:var(--dv-3)"></i>Clinic and supervision · <b>${pct(typeSum.c, typeAll)}%</b></li>
          <li class="muted small">${esc(monthLabel(firstM.month, true))} to ${esc(monthLabel(lastM.month, true))} (the months Admin has uploaded; older years have no split)</li></ul></div>` : '<p class="muted">The split appears once Admin has uploaded months.</p>'}</section>
    </div>

    ${months.length ? `<section class="card dv-card">
      <h2>Month by month</h2>
      ${hasOther ? '<p class="muted small">The months show people who have a Portal record. The yearly charts also include former therapists with no Portal record.</p>' : ''}
      ${hasPt ? '<p class="muted small">From the months where Admin used the Part-time team slot, those hours are included in the totals. They are never counted as people.</p>' : ''}
      <div class="dv-legend"><span><i style="background:var(--dv-1)"></i>Therapy</span><span><i style="background:var(--dv-2)"></i>Shadow</span><span><i style="background:var(--dv-3)"></i>Clinic and supervision</span></div>
      ${columns(months.map((m) => ({ label: `${MONTHS[Number(m.month.slice(5, 7)) - 1][0]}`, tip: `${monthLabel(m.month)}: ${fmtH(m.bill, 0)} h (Therapy ${fmtH(m.therapy, 0)}, Shadow ${fmtH(m.shadow, 0)}, Clinic and supervision ${fmtH(m.clinic + m.supervision, 0)}) · ${m.people} people`, parts: [{ v: m.therapy, c: 'var(--dv-1)' }, { v: m.shadow, c: 'var(--dv-2)' }, { v: m.clinic + m.supervision, c: 'var(--dv-3)' }] })), mMax, { cls: 'months' })}
      <h3 class="hr-sub">Busy and quiet months</h3>
      <p class="muted small">Darker = more hours. Hover or tap a square for the number.</p>
      ${heat(months)}
      <div class="dv-facts2">
        ${best ? `<div><span>Busiest month</span><b>${esc(monthLabel(best.month))}</b> · ${fmtH(best.bill, 0)} h</div>` : ''}
        ${worst && worst !== best ? `<div><span>Quietest month</span><b>${esc(monthLabel(worst.month))}</b> · ${fmtH(worst.bill, 0)} h</div>` : ''}
        ${ppCur != null ? `<div><span>Average per person</span><b>${fmtH(ppCur, 0)} h</b> a month in ${thisYear}${ppPrev != null ? ` (${thisYear - 1}: ${fmtH(ppPrev, 0)} h)` : ''}</div>` : ''}
      </div>
      ${tableOf(['Month', 'Therapy', 'Shadow', 'Clinic and supervision', 'All hours', 'People'], [...months].reverse().map((m) => [monthLabel(m.month), fmtH(m.therapy, 0), fmtH(m.shadow, 0), fmtH(m.clinic + m.supervision, 0), fmtH(m.bill, 0), String(m.people)]))}
    </section>` : ''}
    <p class="muted small">Company totals only: no names and no one’s own hours. Seen by Admin and the Portal manager.</p>
  </div>`;
  el.querySelector('#dv-gmode').addEventListener('click', (e) => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    el.querySelectorAll('#dv-gmode [data-m]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    el.querySelector('#dv-growth').innerHTML = growth(b.dataset.m);
  });
}

// Year rows x 12 month squares, darker = more hours.
function heat(months) {
  const byYear = new Map();
  for (const m of months) { const y = Number(m.month.slice(0, 4)); if (!byYear.has(y)) byYear.set(y, new Map()); byYear.get(y).set(Number(m.month.slice(5, 7)), m); }
  const vals = months.filter((m) => m.bill > 0).map((m) => m.bill);
  const lo = Math.min(...vals); const hi = Math.max(...vals);
  return `<div class="dv-heat" role="img" aria-label="Heat-map of hours per month; the table below has the numbers.">
    <span></span>${MONTHS.map((m) => `<span class="dv-hm">${m[0]}</span>`).join('')}
    ${[...byYear.keys()].sort().map((y) => `<span class="dv-hy">${y}</span>${Array.from({ length: 12 }, (_, i) => {
      const m = byYear.get(y).get(i + 1);
      if (!m) return '<span class="dv-cell none"></span>';
      const k = hi > lo ? Math.min(1, Math.max(0.1, (m.bill - lo) / (hi - lo))) : 0.5;
      return `<span class="dv-cell${k > 0.55 ? ' dark' : ''}" style="--k:${Math.round(k * 100)}%" title="${esc(monthLabel(m.month))}: ${fmtH(m.bill, 0)} h">${short(m.bill)}</span>`;
    }).join('')}`).join('')}
  </div>`;
}
