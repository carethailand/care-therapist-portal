// ABAT roadmap (Portal 096): the steps from the course to QABA certification and
// what keeps it going, the 15 h supervised fieldwork log, and the certification date.
//   drawMyRoadmap ....... My supervision → My ABAT roadmap (the person)
//   drawRoadmapConfirm .. My supervision → ABAT roadmap to confirm (contracted supervisor)
//   drawRoadmapTeam ..... Supervision → Team → ABAT hours: everyone's progress (Admin, supervisors)
//   stepsEditor ......... edit steps + QABA form links (Admin, Portal manager, supervisors)
// The database decides who sees and changes what; these pages only show it.
import { supa } from './supabase.js';
import { esc, todayLocal, sortByName, todoDot } from './ui.js';
import { icon } from './icons.js';

const must = ({ data, error }) => { if (error) throw new Error(error.message || String(error)); return data; };
const api = {
  roadmap: (who) => supa.rpc('abat_roadmap', { p_who: who }).then(must),
  tick: (step, on) => supa.rpc('abat_step_tick', { p_step: step, p_on: on }).then(must),
  confirmStep: (who, step, ok, note = null) => supa.rpc('abat_step_confirm', { p_who: who, p_step: step, p_ok: ok, p_note: note }).then(must),
  setCertified: (on) => supa.rpc('abat_set_certified', { p_on: on || null }).then(must),
  fwSave: (l) => supa.rpc('abat_fw_save', { p_id: l.id || null, p_supervisor: l.supervisor_id, p_on: l.held_on, p_activity: l.activity, p_hours: l.hours, p_note: l.note || null }).then(must),
  fwDelete: (id) => supa.rpc('abat_fw_delete', { p_id: id }).then(must),
  fwConfirm: (id, ok, note = null) => supa.rpc('abat_fw_confirm', { p_id: id, p_ok: ok, p_note: note }).then(must),
  fwLines: (who) => supa.rpc('abat_fw_lines', { p_who: who }).then(must),
  toConfirm: () => supa.rpc('abat_roadmap_to_confirm').then(must),
  people: () => supa.rpc('abat_roadmap_people').then(must),
  stepSave: (s) => supa.rpc('abat_step_save', { p_id: s.id || null, p_stage: s.stage, p_kind: s.kind, p_title: s.title, p_detail: s.detail || null, p_needs_supervisor: !!s.needs_supervisor, p_url: s.url || null, p_sort: s.sort_order ?? null }).then(must),
  stepRemove: (id) => supa.rpc('abat_step_remove', { p_id: id }).then(must),
};

export const FIELDWORK_GOAL = 15;
export const ACTIVITY = {
  direct: '1:1 direct care', data: 'Data collection', bip: 'Running a behaviour plan', observe: 'Observing / shadowing',
  roleplay: 'Role play', feedback: 'Feedback', planning: 'Programme planning meeting',
};
const KIND = { course: 'Course (ticks itself)', fieldwork: '15 h fieldwork log', tick: 'Tick step', info: 'Information only', hours: 'Monthly hours (link to My ABAT hours)' };
const num = (v) => Number(v) || 0;
const h = (v) => { const x = Math.round(num(v) * 100) / 100; return String(x); };
const nameOf = (p) => p?.nickname || p?.full_name || '';
const dayText = (iso) => (iso ? new Date(`${String(iso).slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const daysTo = (iso) => Math.round((new Date(`${iso}T00:00:00`) - new Date(`${todayLocal()}T00:00:00`)) / 86400000);

function dialog() {
  let d = document.querySelector('body > dialog.rm-dlg');
  if (!d) { d = document.createElement('dialog'); d.className = 'dlg rm-dlg'; document.body.append(d); }
  return d;
}
const openDlg = (html) => { const d = dialog(); d.innerHTML = html; if (!d.open) d.showModal(); return d; };

// Is a step done? course / fieldwork work it out; tick steps need a confirm when they need a supervisor.
function stepState(s, r) {
  if (s.kind === 'course') return r.course_done ? 'done' : 'todo';
  if (s.kind === 'fieldwork') return num(r.fw_confirmed) >= FIELDWORK_GOAL ? 'done' : (num(r.fw_confirmed) + num(r.fw_waiting) > 0 ? 'doing' : 'todo');
  if (s.kind !== 'tick') return 'info';
  if (s.confirmed_at || (s.ticked_at && !s.needs_supervisor)) return 'done';
  if (s.ticked_at) return 'waiting';
  if (s.returned_note) return 'back';
  return 'todo';
}
const countable = (s) => ['course', 'fieldwork', 'tick'].includes(s.kind);

// Before certification: the before-exam steps. Once certified: this 2-year cycle's steps only.
function progress(r) {
  const all = r.steps.filter((s) => s.stage === (r.certified_on ? 'after' : 'before') && countable(s));
  return { done: all.filter((s) => stepState(s, r) === 'done').length, total: all.length };
}

function chipFor(state, s, r) {
  const sup = r.supervisors.length ? sortByName(r.supervisors).map(nameOf).join(' or ') : 'your supervisor';
  switch (state) {
    case 'done': return '<span class="chip ok">Done</span>';
    case 'doing': return '<span class="chip warn">In progress</span>';
    case 'waiting': return `<span class="chip warn">Waiting for ${esc(sup)}</span>`;
    case 'back': return '<span class="chip warn">Sent back</span>';
    case 'locked': return '<span class="chip">After the exam</span>';
    case 'info': return '';
    default: return '<span class="chip">To do</span>';
  }
}

function stepRow(s, r, { own, locked }) {
  const state = locked && countable(s) ? 'locked' : stepState(s, r);
  const done = state === 'done';
  let sub = esc(s.detail || '');
  if (s.kind === 'fieldwork') sub = `${h(r.fw_confirmed)} of ${FIELDWORK_GOAL} h confirmed${num(r.fw_waiting) ? ` · ${h(r.fw_waiting)} h waiting` : ''}. ${sub}`;
  if (s.kind === 'tick' && s.needs_supervisor) sub += `${sub ? ' · ' : ''}Needs supervisor${s.confirmed_at && s.confirmed_by ? `: confirmed by ${esc(s.confirmed_by)}` : ''}`;
  if (state === 'back') sub += ` · <span class="error">Sent back: ${esc(s.returned_note)}</span>`;
  const canTick = own && !locked && s.kind === 'tick' && !s.confirmed_at;
  const box = s.kind === 'tick' || s.kind === 'course' || s.kind === 'fieldwork'
    ? (canTick
      ? `<input type="checkbox" class="rm-box" data-tick="${esc(s.id)}"${s.ticked_at ? ' checked' : ''} aria-label="${esc(s.title)} done">`
      : `<span class="rm-dot rm-${done ? 'done' : state === 'waiting' || state === 'doing' ? 'wait' : 'todo'}" aria-hidden="true">${done ? icon('check') : ''}</span>`)
    : '<span class="rm-dot rm-info" aria-hidden="true">i</span>';
  const link = s.url ? `<a class="rm-form" href="${esc(s.url)}" target="_blank" rel="noopener">${icon('external-link')} QABA form</a>` : '';
  const hoursLink = s.kind === 'hours' && !locked ? '<span class="muted small">See <b>My ABAT hours</b> below.</span>' : '';
  return `<div class="rm-step${locked ? ' rm-locked' : ''}${done ? ' rm-isdone' : ''}">
    ${box}
    <div class="rm-t"><b>${esc(s.title)}</b>${sub ? `<small>${sub}</small>` : ''}${hoursLink}</div>
    ${link}${chipFor(state, s, r)}
  </div>`;
}

function roadmapHtml(r, { own }) {
  const p = progress(r);
  const before = r.steps.filter((s) => s.stage === 'before');
  const after = r.steps.filter((s) => s.stage === 'after');
  const locked = !r.certified_on;
  const renewIn = r.renew_by ? daysTo(r.renew_by) : null;
  const renew = r.renew_by
    ? `<p class="${renewIn <= 60 ? 'rm-renew warn' : 'rm-renew'}">${renewIn < 0 ? `Renewal was due ${esc(dayText(r.renew_by))}.` : `Renew by <b>${esc(dayText(r.renew_by))}</b>${renewIn <= 60 ? ` (in ${renewIn} days). Time to start the renewal steps.` : '.'}`}</p>` : '';
  const certBox = own
    ? `<form class="rm-cert" data-cert>
        <label>QABA certified on (or last renewed) <input type="date" name="on" max="${todayLocal()}" value="${esc(r.certified_on || '')}"></label>
        <button type="submit" class="small-btn primary">Save date</button>
        ${r.certified_on ? '<button type="button" class="small-btn" data-clear>Clear</button>' : ''}
        <span class="rm-msg small"></span>
      </form>
      <p class="muted small">After you renew, type the new date: the steps below start fresh for the next 2 years. Admin gives the ABAT badge and 50 Learning Hub leaves once QABA certifies you.</p>`
    : `<p class="small">${r.certified_on ? `QABA certified on <b>${esc(dayText(r.certified_on))}</b>.` : '<span class="muted">Not certified yet.</span>'}</p>`;
  return `
    <div class="rm-stage">Before the exam</div>
    ${before.map((s) => stepRow(s, r, { own, locked: false })).join('') || '<p class="muted small">No steps yet.</p>'}
    ${own || r.fw_confirmed || r.fw_waiting ? '<div data-fw></div>' : ''}
    <div class="rm-exam">${icon('school')}<div><b>Sit the QABA exam</b>${certBox}${renew}</div></div>
    <div class="rm-stage">After certification: staying certified</div>
    ${after.map((s) => stepRow(s, r, { own, locked })).join('') || '<p class="muted small">No steps yet.</p>'}
    <p class="rm-count small muted">${p.done} of ${p.total} steps done</p>`;
}

// ---------------------------------------------------------------------------
// My ABAT roadmap (the person)
// ---------------------------------------------------------------------------
export async function drawMyRoadmap(el, me) {
  let r;
  try { r = await api.roadmap(me.id); } catch { el.innerHTML = ''; return; }   // Portal 096 not run yet
  if (!r) { el.innerHTML = ''; return; }
  const p = progress(r);
  el.innerHTML = `<section class="card rm-card">
    <div class="hr-dlg-head"><h2>${icon('route')} My ABAT roadmap</h2><span class="chip ok">${p.done} of ${p.total} done</span><span class="spacer"></span>
      ${r.can_edit ? '<button type="button" class="small-btn" data-edit>Edit steps</button>' : ''}</div>
    <p class="muted small">Tick each step when you finish it. Steps that need a supervisor go to your ABAT supervisor to confirm.
      ${r.supervisors.length ? `Your ABAT supervisor: ${sortByName(r.supervisors).map((s) => `<b>${esc(nameOf(s))}</b>`).join(', ')}.` : 'You have no ABAT supervisor yet: ask Admin to link your contracted supervisor.'}</p>
    ${roadmapHtml(r, { own: true })}
    <p class="rm-msg small"></p>
  </section>`;
  const redraw = () => drawMyRoadmap(el, me);
  const msg = el.querySelector('.rm-card > .rm-msg');
  el.querySelector('[data-edit]')?.addEventListener('click', () => stepsEditor(redraw));
  el.querySelectorAll('[data-tick]').forEach((b) => b.addEventListener('change', async () => {
    b.disabled = true;
    try { await api.tick(b.dataset.tick, b.checked); redraw(); } catch (e) { b.checked = !b.checked; b.disabled = false; msg.textContent = e.message; msg.className = 'rm-msg small error'; }
  }));
  const cert = el.querySelector('[data-cert]');
  if (cert) {
    const cmsg = cert.querySelector('.rm-msg');
    cert.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!cert.on.value) { cmsg.textContent = 'Pick the date first.'; cmsg.className = 'rm-msg small error'; return; }
      try { await api.setCertified(cert.on.value); redraw(); } catch (err) { cmsg.textContent = err.message; cmsg.className = 'rm-msg small error'; }
    });
    cert.querySelector('[data-clear]')?.addEventListener('click', async () => {
      if (!confirm('Clear your QABA certification date? The "after" steps close again (your ticks are kept).')) return;
      try { await api.setCertified(null); redraw(); } catch (err) { cmsg.textContent = err.message; cmsg.className = 'rm-msg small error'; }
    });
  }
  const fw = el.querySelector('[data-fw]');
  if (fw) drawFieldwork(fw, r, { own: true, redraw });
}

// The 15 h fieldwork log (own: add / edit / remove lines not yet confirmed).
async function drawFieldwork(el, r, { own = false, redraw } = {}) {
  let lines = [];
  try { lines = await api.fwLines(r.id); } catch (e) { el.innerHTML = `<p class="error small">${esc(e.message)}</p>`; return; }
  const ok = num(r.fw_confirmed); const wait = num(r.fw_waiting);
  const sups = sortByName(r.supervisors);
  const okPct = Math.min(100, (ok / FIELDWORK_GOAL) * 100);
  const waitPct = Math.max(0, Math.min(100 - okPct, (wait / FIELDWORK_GOAL) * 100));
  el.innerHTML = `<div class="rm-fw">
    <div class="hr-dlg-head"><h3>Supervised fieldwork</h3><span class="spacer"></span>
      ${own && sups.length ? `<button type="button" class="small-btn primary" data-fwadd>${icon('plus')} Add fieldwork</button>` : ''}</div>
    <p class="small"><b class="rm-big">${h(ok)}</b> of ${FIELDWORK_GOAL} h confirmed${wait ? ` · <span class="muted">${h(wait)} h waiting for your supervisor</span>` : ''}</p>
    <div class="rm-bar" role="img" aria-label="${h(ok)} of ${FIELDWORK_GOAL} hours confirmed"><i class="rm-ok" style="width:${okPct}%"></i><i class="rm-w" style="width:${waitPct}%"></i></div>
    ${lines.length ? `<div class="table-wrap"><table class="team-table"><thead><tr><th>Date</th><th>What I did</th><th>Hours</th><th>Supervisor</th><th>Note</th><th>Status</th>${own ? '<th></th>' : ''}</tr></thead><tbody>
      ${lines.map((l) => `<tr><td>${esc(dayText(l.held_on))}</td><td>${esc(ACTIVITY[l.activity] || l.activity)}</td><td>${h(l.hours)}</td><td>${esc(l.supervisor)}</td><td>${esc(l.note || '')}</td>
        <td>${l.confirmed_at ? '<span class="chip ok">Confirmed</span>' : l.returned_note ? `<span class="chip warn">Sent back</span> <span class="small">${esc(l.returned_note)}</span>` : '<span class="chip">Waiting</span>'}</td>
        ${own ? `<td>${l.confirmed_at ? '' : `<button type="button" class="small-btn" data-fwedit="${esc(l.id)}">Edit</button> <button type="button" class="small-btn" data-fwdel="${esc(l.id)}">Remove</button>`}</td>` : ''}</tr>`).join('')}
    </tbody></table></div>` : `<p class="muted small">${own ? (sups.length ? 'No fieldwork logged yet.' : 'Ask Admin to link your contracted ABAT supervisor, then log your fieldwork here.') : 'No fieldwork logged yet.'}</p>`}
    <p class="muted small">QABA activities: 1:1 direct care, data collection, running a behaviour plan, observing / shadowing, role play, feedback, programme planning meetings. Case codes only (3 letters). Never a child's name.</p>
    <p class="rm-msg small"></p>
  </div>`;
  if (!own) return;
  const msg = el.querySelector('.rm-msg');
  el.querySelector('[data-fwadd]')?.addEventListener('click', () => fwDialog(null, sups, redraw));
  el.querySelectorAll('[data-fwedit]').forEach((b) => b.addEventListener('click', () => fwDialog(lines.find((l) => l.id === b.dataset.fwedit), sups, redraw)));
  el.querySelectorAll('[data-fwdel]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Remove this fieldwork line?')) return;
    try { await api.fwDelete(b.dataset.fwdel); redraw(); } catch (e) { msg.textContent = e.message; msg.className = 'rm-msg small error'; }
  }));
}

function fwDialog(line, sups, redraw) {
  const l = line || {};
  const d = openDlg(`<h2>${l.id ? 'Edit fieldwork' : 'Add fieldwork'}</h2>
    <form class="grid2">
      <label>Date <input name="on" type="date" max="${todayLocal()}" value="${esc(l.held_on || todayLocal())}" required></label>
      <label>What I did <select name="activity" required>${Object.entries(ACTIVITY).map(([k, v]) => `<option value="${k}"${l.activity === k ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
      <label>Hours <input name="hours" type="number" min="0.25" max="8" step="0.25" value="${esc(l.hours ?? '')}" required></label>
      <label>Supervisor <select name="sup" required>${sups.map((s) => `<option value="${esc(s.id)}"${s.id === l.supervisor_id ? ' selected' : ''}>${esc(nameOf(s))}</option>`).join('')}</select></label>
      <label style="grid-column:1/-1">Note (optional) <input name="note" maxlength="300" value="${esc(l.note || '')}" placeholder="Case ABC, school visit"></label>
      <p class="muted small" style="grid-column:1/-1">Case codes only (3 letters). Never a child's name.</p>
      <div class="dlg-actions" style="grid-column:1/-1"><button type="submit" class="primary">Save and send to supervisor</button><button type="button" data-cancel>Cancel</button><span class="rm-msg small"></span></div>
    </form>`);
  const f = d.querySelector('form'); const msg = d.querySelector('.rm-msg');
  d.querySelector('[data-cancel]').onclick = () => d.close();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.textContent = 'Saving…'; msg.className = 'rm-msg small';
    try {
      await api.fwSave({ id: l.id, supervisor_id: f.sup.value, held_on: f.on.value, activity: f.activity.value, hours: Number(f.hours.value), note: f.note.value.trim() });
      d.close(); redraw();
    } catch (err) { msg.textContent = err.message; msg.className = 'rm-msg small error'; }
  });
}

// ---------------------------------------------------------------------------
// To confirm (contracted supervisor): fieldwork lines + roadmap steps
// ---------------------------------------------------------------------------
export async function drawRoadmapConfirm(el) {
  let w;
  try { w = await api.toConfirm(); } catch { el.innerHTML = ''; return; }
  const fw = w?.fieldwork || []; const steps = w?.steps || [];
  if (!fw.length && !steps.length) { el.innerHTML = ''; return; }
  el.innerHTML = `<section class="card">
    <h2>ABAT roadmap to confirm <span class="chip warn">${fw.length + steps.length}</span>${todoDot('Waiting for you to confirm')}</h2>
    <p class="muted small">Confirm only what you really saw or signed. "Send back" asks the person to fix it.</p>
    ${steps.length ? `<h3 class="hr-sub">Roadmap steps</h3><div class="table-wrap"><table class="team-table"><thead><tr><th>Person</th><th>Step</th><th>Ticked</th><th></th></tr></thead><tbody>
      ${steps.map((s, i) => `<tr><td>${esc(s.candidate)}</td><td>${esc(s.title)}</td><td>${esc(dayText(s.ticked_at))}</td>
        <td class="hr-btns"><button type="button" class="small-btn primary" data-sok="${i}">${icon('check')} Confirm</button> <button type="button" class="small-btn" data-sback="${i}">Send back</button></td></tr>`).join('')}
    </tbody></table></div>` : ''}
    ${fw.length ? `<h3 class="hr-sub">Supervised fieldwork</h3><div class="table-wrap"><table class="team-table"><thead><tr><th>Person</th><th>Date</th><th>What they did</th><th>Hours</th><th>Note</th><th></th></tr></thead><tbody>
      ${fw.map((l) => `<tr><td>${esc(l.candidate)}</td><td>${esc(dayText(l.held_on))}</td><td>${esc(ACTIVITY[l.activity] || l.activity)}</td><td>${h(l.hours)}</td><td>${esc(l.note || '')}</td>
        <td class="hr-btns"><button type="button" class="small-btn primary" data-fok="${esc(l.id)}">${icon('check')} Confirm</button> <button type="button" class="small-btn" data-fback="${esc(l.id)}">Send back</button></td></tr>`).join('')}
    </tbody></table></div>` : ''}
    <p class="rm-msg small"></p>
  </section>`;
  const msg = el.querySelector('.rm-msg');
  el.onclick = async (e) => {
    const b = e.target.closest('[data-sok],[data-sback],[data-fok],[data-fback]');
    if (!b) return;
    const back = 'sback' in b.dataset || 'fback' in b.dataset;
    let note = null;
    if (back) { note = prompt('Why are you sending it back? (They will see this.)'); if (note === null) return; }
    try {
      if ('sok' in b.dataset || 'sback' in b.dataset) {
        const s = steps[Number(b.dataset.sok ?? b.dataset.sback)];
        await api.confirmStep(s.therapist_id, s.step_id, !back, note);
      } else {
        await api.fwConfirm(b.dataset.fok || b.dataset.fback, !back, note);
      }
      drawRoadmapConfirm(el);
      window.dispatchEvent(new CustomEvent('todo-refresh'));
    } catch (err) { msg.textContent = err.message; msg.className = 'rm-msg small error'; }
  };
}

// ---------------------------------------------------------------------------
// Team: everyone on a roadmap (Admin, Portal manager, supervisors)
// ---------------------------------------------------------------------------
export async function drawRoadmapTeam(el) {
  let list;
  try { list = await api.people(); } catch { el.innerHTML = ''; return; }
  if (!list) { el.innerHTML = ''; return; }
  list = sortByName(list);
  el.innerHTML = `<section class="card">
    <div class="hr-dlg-head"><h2>${icon('route')} ABAT roadmap</h2><span class="spacer"></span><button type="button" class="small-btn" data-edit>Edit steps</button></div>
    <p class="muted small">Everyone on the ABAT course or ABAT track. Tap a name to see their roadmap. Steps waiting for you show in My supervision.</p>
    ${list.length ? `<div class="table-wrap"><table class="team-table"><thead><tr><th>Name</th><th>Before the exam</th><th>Fieldwork</th><th>QABA certified</th><th>Renew by</th></tr></thead><tbody>
      ${list.map((p) => {
        const soon = p.renew_by && daysTo(p.renew_by) <= 60;
        return `<tr><td><button type="button" class="linklike" data-rm="${esc(p.id)}">${esc(nameOf(p))}</button></td>
        <td>${p.before_done} of ${p.before_total}</td><td>${h(p.fw_confirmed)} of ${FIELDWORK_GOAL} h</td>
        <td>${p.certified_on ? esc(dayText(p.certified_on)) : '<span class="muted">not yet</span>'}</td>
        <td>${p.renew_by ? `${soon ? '<span class="chip warn">' : ''}${esc(dayText(p.renew_by))}${soon ? '</span>' : ''}` : ''}</td></tr>`;
      }).join('')}
    </tbody></table></div>` : '<p class="muted">No one is on the ABAT course or ABAT track yet.</p>'}
  </section>`;
  el.querySelector('[data-edit]').addEventListener('click', () => stepsEditor(() => drawRoadmapTeam(el)));
  el.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => roadmapDialog(b.dataset.rm)));
}

async function roadmapDialog(who) {
  const d = openDlg('<p class="muted">Loading…</p>');
  d.classList.add('rm-wide');
  let r;
  try { r = await api.roadmap(who); } catch (e) { d.innerHTML = `<p class="error">${esc(e.message)}</p>`; return; }
  if (!r) { d.innerHTML = '<p class="muted">You can\'t see this roadmap.</p><div class="dlg-actions"><button type="button" data-close>Close</button></div>'; d.querySelector('[data-close]').onclick = () => d.close(); return; }
  const p = progress(r);
  d.innerHTML = `<div class="hr-dlg-head"><h2>${esc(r.name)}: ABAT roadmap</h2><span class="chip ok">${p.done} of ${p.total} done</span><span class="spacer"></span><button type="button" class="small-btn" data-close>Close</button></div>
    <p class="muted small">ABAT supervisor: ${r.supervisors.length ? sortByName(r.supervisors).map((s) => esc(nameOf(s))).join(', ') : 'none yet'}.${r.can_confirm ? ' Steps waiting for you are in My supervision → ABAT roadmap to confirm.' : ''}</p>
    ${roadmapHtml(r, { own: false })}`;
  d.querySelector('[data-close]').onclick = () => d.close();
  const fw = d.querySelector('[data-fw]');
  if (fw) drawFieldwork(fw, r, { own: false });
}

// ---------------------------------------------------------------------------
// Edit steps + QABA form links (Admin, Portal manager, supervisors; checked in the database)
// ---------------------------------------------------------------------------
export async function stepsEditor(onChange) {
  const d = openDlg('<p class="muted">Loading…</p>');
  d.classList.add('rm-wide');
  const { data, error } = await supa.from('abat_steps').select('id,stage,sort_order,kind,title,detail,needs_supervisor,url').eq('active', true);
  if (error) { d.innerHTML = `<p class="error">${esc(error.message)}</p>`; return; }
  const steps = (data || []).sort((a, b) => (a.stage === b.stage ? a.sort_order - b.sort_order : a.stage === 'before' ? -1 : 1));
  const rows = (stage) => steps.filter((s) => s.stage === stage).map((s, i) => `<tr>
      <td>${i + 1}</td><td><b>${esc(s.title)}</b>${s.detail ? `<br><span class="muted small">${esc(s.detail)}</span>` : ''}</td>
      <td class="small">${esc(KIND[s.kind])}${s.needs_supervisor ? '<br>Needs supervisor' : ''}</td>
      <td class="small">${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">Link</a>` : '<span class="muted">none</span>'}</td>
      <td class="hr-btns"><button type="button" class="small-btn" data-sedit="${esc(s.id)}">Edit</button> <button type="button" class="small-btn" data-sdel="${esc(s.id)}">Remove</button></td></tr>`).join('');
  d.innerHTML = `<div class="hr-dlg-head"><h2>Edit ABAT roadmap steps</h2><span class="spacer"></span><button type="button" class="small-btn" data-close>Close</button></div>
    <p class="muted small">Admin, the Portal manager and supervisors can change these. Paste each QABA form as a Google Drive link ("anyone with the link can view"). Steps show as 1, 2, 3… To move one, Edit it and change its order number.</p>
    ${['before', 'after'].map((st) => `<h3 class="hr-sub">${st === 'before' ? 'Before the exam' : 'After certification'}</h3>
      <div class="table-wrap"><table class="team-table"><thead><tr><th>#</th><th>Step</th><th>Type</th><th>Form</th><th></th></tr></thead><tbody>${rows(st) || '<tr><td colspan="5" class="muted">No steps.</td></tr>'}</tbody></table></div>`).join('')}
    <div class="dlg-actions"><button type="button" class="primary" data-sadd>${icon('plus')} Add a step</button><span class="rm-msg small"></span></div>`;
  const msg = d.querySelector('.rm-msg');
  const changed = () => { onChange?.(); stepsEditor(onChange); };
  d.querySelector('[data-close]').onclick = () => { d.close(); onChange?.(); };
  d.querySelector('[data-sadd]').onclick = () => stepForm(null, changed);
  d.querySelectorAll('[data-sedit]').forEach((b) => b.addEventListener('click', () => stepForm(steps.find((s) => s.id === b.dataset.sedit), changed)));
  d.querySelectorAll('[data-sdel]').forEach((b) => b.addEventListener('click', async () => {
    const s = steps.find((x) => x.id === b.dataset.sdel);
    if (!confirm(`Remove "${s.title}" from the roadmap? People's ticks are kept.`)) return;
    try { await api.stepRemove(s.id); changed(); } catch (e) { msg.textContent = e.message; msg.className = 'rm-msg small error'; }
  }));
}

function stepForm(step, done) {
  const s = step || { stage: 'before', kind: 'tick', sort_order: 100 };
  const d = openDlg(`<h2>${s.id ? 'Edit step' : 'Add a step'}</h2>
    <form class="grid2">
      <label style="grid-column:1/-1">Title <input name="title" maxlength="120" required value="${esc(s.title || '')}"></label>
      <label style="grid-column:1/-1">Short help text (optional) <input name="detail" maxlength="300" value="${esc(s.detail || '')}"></label>
      <label>When <select name="stage"><option value="before"${s.stage === 'before' ? ' selected' : ''}>Before the exam</option><option value="after"${s.stage === 'after' ? ' selected' : ''}>After certification</option></select></label>
      <label>Type <select name="kind">${Object.entries(KIND).map(([k, v]) => `<option value="${k}"${s.kind === k ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
      <label>Order number <span class="muted small">(lowest first; 25 goes between 20 and 30)</span> <input name="sort" type="number" min="0" max="999" step="1" value="${esc(s.sort_order ?? 100)}"></label>
      <label class="check" style="align-self:end"><input type="checkbox" name="sup"${s.needs_supervisor ? ' checked' : ''}> Needs supervisor to confirm</label>
      <label style="grid-column:1/-1">QABA form link (optional) <input name="url" type="url" placeholder="https://drive.google.com/…" value="${esc(s.url || '')}"></label>
      <div class="dlg-actions" style="grid-column:1/-1"><button type="submit" class="primary">Save</button><button type="button" data-cancel>Cancel</button><span class="rm-msg small"></span></div>
    </form>`);
  const f = d.querySelector('form'); const msg = d.querySelector('.rm-msg');
  d.querySelector('[data-cancel]').onclick = () => done();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api.stepSave({ id: s.id, stage: f.stage.value, kind: f.kind.value, title: f.elements.title.value.trim(), detail: f.detail.value.trim(),
        needs_supervisor: f.sup.checked, url: f.url.value.trim(), sort_order: f.sort.value === '' ? null : Number(f.sort.value) });
      done();
    } catch (err) { msg.textContent = err.message; msg.className = 'rm-msg small error'; }
  });
}
