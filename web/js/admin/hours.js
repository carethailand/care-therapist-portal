// ⚙️ Admin → Hours (Portal 073)
//   Monthly upload ... Admin: add Admin's FINAL monthly hours sheet (one summary sheet
//                      for everyone), check the preview, save. Saving a month again
//                      replaces it. Only totals are saved (Therapy, Shadow, Clinic,
//                      Supervision); the file never leaves this browser.
//   (Everyone's hours + past years are in the Hours tab → Team.)
//   ABAT track ....... Admin: qualified ABAT (BCBA) supervisors, who is on the ABAT
//                      track, and each person's contracted supervisors.
import { esc, todayLocal, sortByName } from '../ui.js';
import { icon } from '../icons.js';
import { hoursApi as api, readHoursSheet, matchPeople, fmtH, monthLabel, nameOf, rankFor, classify, RANK_WORD } from '../hours-data.js';
import { abatMonthsDialog } from '../hours-ui.js';

const ALIAS_KEY = 'care-hours-aliases';
const VIEW_KEY = 'care-hours-view';
const getAliases = () => { try { return JSON.parse(localStorage.getItem(ALIAS_KEY) || '{}'); } catch { return {}; } };
const setAliases = (a) => { try { localStorage.setItem(ALIAS_KEY, JSON.stringify(a)); } catch { /* private mode */ } };
const low = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const dayText = (iso) => (iso ? new Date(`${String(iso).slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

let root;

export async function render(panel) {
  root = panel;
  const views = [['upload', 'Monthly upload'], ['abat', 'ABAT track']];
  let view = (() => { try { return localStorage.getItem(VIEW_KEY); } catch { return null; } })();
  if (!views.some(([k]) => k === view)) view = views[0][0];
  panel.innerHTML = `<div class="page-head"><h1 class="page-title">Hours</h1></div>
    <div class="seg tr-tabs" role="tablist" id="hr-views">${views.map(([k, l]) => `<button type="button" role="tab" data-v="${k}">${esc(l)}</button>`).join('')}</div>
    <div id="hr-view"></div>`;
  const set = (v) => {
    view = v; try { localStorage.setItem(VIEW_KEY, v); } catch { /* private mode */ }
    panel.querySelectorAll('[data-v]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.v === v)));
    const box = panel.querySelector('#hr-view');
    if (v === 'upload') drawUpload(box);
    if (v === 'abat') drawAbat(box);
  };
  panel.querySelector('#hr-views').addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) set(b.dataset.v); });
  set(view);
}

// ---------------------------------------------------------------------------
// Monthly upload
// ---------------------------------------------------------------------------
const lastMonth = () => {
  const [y, m] = todayLocal().slice(0, 7).split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
};

async function drawUpload(box) {
  box.innerHTML = `<section class="card">
      <h2>Add a month</h2>
      <p class="muted small">Use Admin's <b>final</b> monthly hours sheet (the summary: one row per person, then one row per type). It is read here in your browser. Only each person's totals for Therapy, Shadow, Clinic and Supervision are saved: no children's names, no sessions, no rates.</p>
      <div class="grid2">
        <label>Month <input type="month" id="hr-month" max="${todayLocal().slice(0, 7)}" value="${lastMonth()}"></label>
        <label>Final hours sheet (Excel) <input type="file" id="hr-file" accept=".xlsx,.xls,.xlsm"></label>
      </div>
      <p class="hr-msg small" id="hr-upmsg" aria-live="polite"></p>
      <p class="muted small">Everyone's hours and past years: <a class="text-link" href="#/hours">Hours tab → Team</a>.</p>
      <div id="hr-preview"></div>
    </section>
    <section class="card"><h2>Saved months</h2><div id="hr-saved"><p class="muted">Loading…</p></div></section>`;
  drawSaved(box);
  const msg = box.querySelector('#hr-upmsg');
  box.querySelector('#hr-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    box.querySelector('#hr-preview').innerHTML = '';
    if (!file) return;
    msg.textContent = 'Reading the sheet…'; msg.className = 'hr-msg small';
    try {
      const [sheet, people] = await Promise.all([readHoursSheet(file), api.people()]);
      e.target.value = '';                       // nothing of the file is kept
      if (!sheet.people.length) throw new Error('No people found in the sheet.');
      msg.textContent = '';
      drawPreview(box, sheet, sortByName(people));
    } catch (err) { msg.textContent = err.message; msg.className = 'hr-msg small error'; e.target.value = ''; }
  });
}

async function drawSaved(box) {
  const el = box.querySelector('#hr-saved');
  let ups;
  try { ups = (await api.uploads()).sort((a, b) => b.month.localeCompare(a.month)); } catch (e) { el.innerHTML = `<p class="error">${esc(e.message)}</p>`; return; }
  el.innerHTML = ups.length ? `<div class="table-wrap"><table class="team-table"><thead><tr><th>Month</th><th>People</th><th>Saved</th><th></th></tr></thead><tbody>
    ${ups.map((u) => `<tr><td>${esc(monthLabel(u.month))}</td><td>${u.people}</td><td>${esc(dayText(u.saved_at))}</td>
      <td><button type="button" class="small-btn" data-clear="${esc(u.month)}">Remove month</button></td></tr>`).join('')}
    </tbody></table></div>` : '<p class="muted">No months saved yet.</p>';
  el.querySelectorAll('[data-clear]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm(`Remove all hours for ${monthLabel(b.dataset.clear)}? (Upload it again to bring them back.)`)) return;
    try { await api.clearMonth(b.dataset.clear); drawSaved(box); } catch (e) { alert(e.message); }
  }));
}

function drawPreview(box, sheet, portal) {
  const month = `${box.querySelector('#hr-month').value}-01`;
  const aliases = getAliases();
  const rolesOf = (id) => (portal.find((x) => x.id === id)?.staff_roles || []).map((r) => r.role);
  // What will be saved for this row (the database applies the same rank rules).
  const work = (r) => { r.rank = rankFor(r.who ? rolesOf(r.who) : []); Object.assign(r, { out: classify(r, r.rank) }); return r; };
  const nothing = (r) => !r.out.direct && !r.out.supervision && !r.out.qcd;
  const rows = matchPeople(sheet.people, portal, aliases).map(work)
    .map((r) => ({ ...r, skip: nothing(r) }))
    .map((r) => ({ ...r, pt: !r.skip && !r.who && r.how !== 'many' }))   // no match = part-timer: goes to the shared Part-time team slot
    .sort((a, b) => (a.nick || a.full).localeCompare(b.nick || b.full));
  const el = box.querySelector('#hr-preview');
  // A row with no match yet starts on "Pick a person or Skip", so choosing Skip really skips it.
  const opts = (sel, open = false, pt = false) => `${open ? '<option value="?" selected disabled>Pick a person, Part-time team or Skip…</option>' : ''}<option value="pt"${pt ? ' selected' : ''}>Part-time team (shared slot)</option><option value=""${!sel && !pt && !open ? ' selected' : ''}>Skip (don't save)</option>${portal.map((x) => `<option value="${esc(x.id)}"${x.id === sel ? ' selected' : ''}>${esc(nameOf(x))}${x.status === 'exited' ? ' (left)' : ''}</option>`).join('')}`;
  const h = (v) => (v ? fmtH(v, 2) : '–');
  const say = (text, kind = 'error') => {
    // Show the message next to the button AND above the table, and bring it into view.
    for (const m of el.querySelectorAll('.hr-say')) { m.textContent = text; m.className = `hr-say hr-msg small ${kind}`; }
    el.querySelector('.hr-say')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  const draw = async () => {
    let saved = null;
    try { saved = (await api.uploads()).find((u) => u.month === month) || null; } catch { /* ignore */ }
    const n = rows.filter((r) => !r.skip && r.who).length;
    const ptRows = rows.filter((r) => !r.skip && !r.who && r.pt);
    const ptSum = (k) => Math.round(ptRows.reduce((a, r) => a + (r.out[k] || 0), 0) * 100) / 100;
    el.innerHTML = `
      <h3 class="hr-sub">Check before saving: ${esc(monthLabel(month))}</h3>
      ${saved ? `<p class="chip warn">${esc(monthLabel(month))} is already saved (${saved.people} people). Saving replaces it.</p>` : ''}
      <p class="muted small">Direct = Therapy + Shadow + Clinic. Supervisors: Overlap and Clinic count as Supervision. QCD hours count for QCDs and supervisors only.${sheet.ignored.length ? ` Not counted: ${sheet.ignored.map(esc).join(', ')}.` : ''}</p>
      <p class="hr-say hr-msg small" aria-live="polite"></p>
      <div class="table-wrap"><table class="team-table hr-prev"><thead><tr><th>In the sheet</th><th>Portal person</th><th>Therapy</th><th>Shadow</th><th>Clinic</th><th>Direct</th><th>Supervision</th><th>QCD</th><th>Status</th></tr></thead><tbody>
      ${rows.map((r, i) => `<tr${r.skip ? ' class="hr-skip"' : ''}>
        <td>${esc(r.nick || r.full)}${r.nick ? `<div class="muted small">${esc(r.full)}</div>` : ''}</td>
        <td><select data-i="${i}" aria-label="Portal person for ${esc(r.nick || r.full)}">${opts(r.skip ? '' : r.who, !r.skip && !r.who && !r.pt, !r.skip && !r.who && r.pt)}</select>${r.who && !r.skip ? `<div class="muted small">${esc(RANK_WORD[r.rank])}</div>` : ''}</td>
        <td>${h(r.out.therapy)}</td><td>${h(r.out.shadow)}</td><td>${h(r.out.clinic)}</td><td><b>${h(r.out.direct)}</b></td><td>${h(r.out.supervision)}</td><td>${h(r.out.qcd)}</td>
        <td>${r.skip ? `<span class="chip">${nothing(r) ? 'Nothing to count' : 'Skipped'}</span>`
          : r.pt ? '<span class="chip">Part-time team</span>'
          : !r.who ? `<span class="chip warn">${r.how === 'many' ? 'Pick one' : 'No match'}</span>`
          : '<span class="chip ok">Matched</span>'}${r.check ? ' <span class="chip warn" title="The person’s total in the sheet is not the sum of their rows">Check total</span>' : ''}</td></tr>`).join('')}
      </tbody></table></div>
      ${ptRows.length ? `<p class="muted small"><b>Part-time team:</b> ${ptRows.length} ${ptRows.length === 1 ? 'name has' : 'names have'} no Portal account, so ${ptRows.length === 1 ? 'its' : 'their'} hours are added together into one shared slot: ${h(ptSum('direct'))} direct h${ptSum('supervision') ? `, ${h(ptSum('supervision'))} supervision h` : ''}. No names are saved. If one of them is really a Portal person, pick that person in the list instead.</p>` : ''}
      <div class="dlg-actions hr-actions"><button type="button" class="primary" id="hr-save">Save ${esc(monthLabel(month))} (${n} people${ptRows.length ? ` + part-time team` : ''})</button><button type="button" id="hr-cancel">Cancel</button><span class="hr-say hr-msg small" aria-live="polite"></span></div>`;
    el.querySelectorAll('select[data-i]').forEach((s) => s.addEventListener('change', () => {
      const r = rows[Number(s.dataset.i)];
      r.pt = s.value === 'pt';
      r.who = s.value && !r.pt ? s.value : null; r.skip = !s.value;
      if (r.who) { aliases[low(r.label)] = s.value; setAliases(aliases); r.how = 'alias'; }
      work(r);
      draw();
    }));
    el.querySelector('#hr-cancel').onclick = () => { el.innerHTML = ''; };
    const btn = el.querySelector('#hr-save');
    btn.onclick = async () => {
      try {
        const pick = rows.filter((r) => !r.skip && r.who);
        const unsure = rows.filter((r) => !r.skip && !r.who && !r.pt);
        if (unsure.length) return say(`Pick a Portal person, or "Skip (don't save)", for: ${unsure.map((r) => r.nick || r.full).join(', ')}.`);
        const dup = pick.find((r, i) => pick.findIndex((x) => x.who === r.who) !== i);
        if (dup) return say(`${nameOf(portal.find((x) => x.id === dup.who))} is picked for two rows. Change one of them.`);
        if (!pick.length && !ptRows.length) return say('Nothing to save: every row is skipped.');
        btn.disabled = true; say('Saving…', '');
        const parttime = ptRows.length ? { therapy: ptSum('therapy'), shadow: ptSum('shadow'), clinic: ptSum('clinic'), supervision: ptSum('supervision'), people: ptRows.length } : null;
        const n2 = await api.saveMonth(month, pick.map((r) => ({ therapist_id: r.who, therapy: r.therapy, shadow: r.shadow, clinic: r.clinic, overlap: r.overlap, qcd: r.qcd, supervision: r.supervision })), parttime);
        el.innerHTML = `<p class="chip ok hr-done">${icon('check')} Saved ${esc(monthLabel(month))}: ${n2} people${parttime ? ` + part-time team (${parttime.people} ${parttime.people === 1 ? 'name' : 'names'})` : ''}.</p>`;
        el.querySelector('.hr-done').scrollIntoView({ block: 'center', behavior: 'smooth' });
        drawSaved(box);
      } catch (e) {
        btn.disabled = false;
        say(`Not saved: ${e.message || e}`);
      }
    };
  };
  box.querySelector('#hr-month').onchange = () => { el.innerHTML = '<p class="muted small">Month changed: add the sheet again.</p>'; };
  draw();
}

// ---------------------------------------------------------------------------
// ABAT track set-up
// ---------------------------------------------------------------------------
async function drawAbat(box) {
  box.innerHTML = '<p class="muted">Loading…</p>';
  let ov; let people;
  try { [ov, people] = await Promise.all([api.abatOverview(), api.people()]); } catch (e) { box.innerHTML = `<p class="error">${esc(e.message)}</p>`; return; }
  const current = sortByName(people.filter((p) => p.status !== 'exited'));
  const supRole = (p) => (p.staff_roles || []).some((r) => r.role === 'supervisor');
  const qualified = new Set(ov.supervisors.map((s) => s.id));
  const onTrack = sortByName(ov.people);
  const onIds = new Set(onTrack.map((p) => p.id));
  const qualList = sortByName(ov.supervisors);
  box.innerHTML = `
    <section class="card">
      <h2>Qualified ABAT supervisors</h2>
      <p class="muted small">Tick the supervisors who can supervise ABAT hours (BCBA). Only supervisors are listed.</p>
      <div class="hr-checks">${current.filter(supRole).map((p) => `<label class="check"><input type="checkbox" data-qual="${esc(p.id)}"${qualified.has(p.id) ? ' checked' : ''}> ${esc(nameOf(p))}</label>`).join('') || '<p class="muted">No supervisors.</p>'}</div>
    </section>
    <section class="card">
      <h2>People on the ABAT track</h2>
      <p class="muted small">Candidates (before certification) and certified ABATs. Each month needs 20–140 direct hours and supervision of at least 5%, by one of their contracted supervisors. Hours count from the start date.</p>
      ${onTrack.length ? `<div class="table-wrap tb-scroll scrollbox sb-l"><table class="team-table"><thead><tr><th>Name</th><th>Track</th><th>From</th><th>Contracted supervisors</th><th></th></tr></thead><tbody>
        ${onTrack.map((p) => `<tr>
          <td><button type="button" class="linklike" data-months="${esc(p.id)}">${esc(nameOf(p))}</button></td>
          <td><select data-kind="${esc(p.id)}"><option value="candidate"${p.kind === 'candidate' ? ' selected' : ''}>Candidate</option><option value="certified"${p.kind === 'certified' ? ' selected' : ''}>Certified ABAT</option></select></td>
          <td><input type="date" data-since="${esc(p.id)}" value="${esc(p.since)}" aria-label="Hours count from"></td>
          <td><div class="chips">${sortByName(p.supervisors).map((s) => `<span class="chip">${esc(nameOf(s))} · from ${esc(dayText(s.since))} <button type="button" class="linklike" data-unlink="${esc(p.id)}|${esc(s.id)}" aria-label="Remove ${esc(nameOf(s))}">×</button></span>`).join('')}</div>
            ${qualList.filter((s) => s.id !== p.id && !p.supervisors.some((x) => x.id === s.id)).length ? `<div class="hr-link"><select data-linksup="${esc(p.id)}" aria-label="Add a supervisor"><option value="">Add supervisor…</option>${qualList.filter((s) => s.id !== p.id && !p.supervisors.some((x) => x.id === s.id)).map((s) => `<option value="${esc(s.id)}">${esc(nameOf(s))}</option>`).join('')}</select>
              <input type="date" data-linksince="${esc(p.id)}" value="${esc(p.since)}" aria-label="Contract from"><button type="button" class="small-btn" data-link="${esc(p.id)}">Add</button></div>` : ''}</td>
          <td><button type="button" class="small-btn" data-off="${esc(p.id)}">Take off track</button></td></tr>`).join('')}
      </tbody></table></div>` : '<p class="muted">No one yet.</p>'}
      <h3 class="hr-sub">Add a person</h3>
      <div class="grid2">
        <label>Person <select id="ab-who"><option value="">Pick…</option>${current.filter((p) => !onIds.has(p.id)).map((p) => `<option value="${esc(p.id)}">${esc(nameOf(p))}</option>`).join('')}</select></label>
        <label>Track <select id="ab-kind"><option value="candidate">Candidate</option><option value="certified">Certified ABAT</option></select></label>
        <label>Hours count from <input type="date" id="ab-since" value="${todayLocal()}"></label>
      </div>
      <div class="dlg-actions"><button type="button" class="primary" id="ab-add">${icon('plus')} Add to ABAT track</button></div>
    </section>
    <p class="hr-msg small" id="ab-msg" aria-live="polite"></p>`;
  const msg = box.querySelector('#ab-msg');
  const run = async (fn) => { msg.textContent = 'Saving…'; msg.className = 'hr-msg small'; try { await fn(); drawAbat(box); } catch (e) { msg.textContent = e.message; msg.className = 'hr-msg small error'; } };
  const sinceOf = (id) => box.querySelector(`[data-since="${id}"]`).value;
  box.querySelectorAll('[data-qual]').forEach((c) => c.addEventListener('change', () => run(() => api.abatSetSupervisor(c.dataset.qual, c.checked))));
  box.querySelectorAll('[data-kind]').forEach((s) => s.addEventListener('change', () => run(() => api.abatSetPerson(s.dataset.kind, s.value, sinceOf(s.dataset.kind)))));
  box.querySelectorAll('[data-since]').forEach((s) => s.addEventListener('change', () => run(() => api.abatSetPerson(s.dataset.since, box.querySelector(`[data-kind="${s.dataset.since}"]`).value, s.value))));
  box.querySelectorAll('[data-unlink]').forEach((b) => b.addEventListener('click', () => {
    const [cand, sup] = b.dataset.unlink.split('|');
    if (confirm('Remove this contracted supervisor? Supervision already logged stays.')) run(() => api.abatSetContract(cand, sup, false, null));
  }));
  box.querySelectorAll('[data-link]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.link; const sup = box.querySelector(`[data-linksup="${id}"]`).value;
    if (!sup) { msg.textContent = 'Pick a supervisor first.'; msg.className = 'hr-msg small error'; return; }
    run(() => api.abatSetContract(id, sup, true, box.querySelector(`[data-linksince="${id}"]`).value));
  }));
  box.querySelectorAll('[data-off]').forEach((b) => b.addEventListener('click', () => {
    if (confirm('Take this person off the ABAT track? Their hours and supervision records stay.')) run(() => api.abatSetPerson(b.dataset.off, null, null));
  }));
  box.querySelectorAll('[data-months]').forEach((b) => b.addEventListener('click', () => abatMonthsDialog(box, onTrack.find((p) => p.id === b.dataset.months))));
  box.querySelector('#ab-add').addEventListener('click', () => {
    const who = box.querySelector('#ab-who').value;
    if (!who) { msg.textContent = 'Pick a person first.'; msg.className = 'hr-msg small error'; return; }
    run(() => api.abatSetPerson(who, box.querySelector('#ab-kind').value, box.querySelector('#ab-since').value));
  });
}
