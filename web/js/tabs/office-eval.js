// Supervision → Office team yearly evaluation (Portal 083).
//   Team → Office evaluations ... the GM (Portal manager role only): pick a job checklist
//                                  for each office person, score 0–3 with comments, write the
//                                  summary, mark finished, choose extra people who may see it,
//                                  share it, print it. People without a Portal login (e.g. the
//                                  housekeeper): a short name, scored and printed only.
//   My supervision .............. the person sees theirs once shared and signs; extra viewers
//                                  see the ones the GM picked them for (once finished).
// The database decides who sees what and works the scores out again.
import { supa } from '../supabase.js';
import { esc, todayLocal, byName, todoDot } from '../ui.js';
import { icon } from '../icons.js';

const must = ({ data, error }) => { if (error) throw new Error(error.message || String(error)); return data; };
const api = {
  role: () => supa.rpc('oe_role').then(must),
  forms: () => supa.rpc('oe_forms').then(must),
  formSave: (key, title, items, archived) => supa.rpc('oe_form_save', { p_key: key, p_title: title, p_items: items, p_archived: archived }).then(must),
  staff: () => supa.rpc('oe_staff').then(must),
  people: (year) => supa.rpc('oe_people', { p_year: year }).then(must),
  mine: () => supa.rpc('oe_mine').then(must),
  get: (id) => supa.rpc('oe_get', { p_id: id }).then(must),
  start: (year, who, paper, form) => supa.rpc('oe_start', { p_year: year, p_who: who, p_paper_name: paper, p_form: form }).then(must),
  save: (id, s) => supa.rpc('oe_save', { p_id: id, p_scores: s.scores, p_notes: s.notes, p_summary: s.summary }).then(must),
  finish: (id, ready) => supa.rpc('oe_finish', { p_id: id, p_ready: ready }).then(must),
  share: (id, show) => supa.rpc('oe_share', { p_id: id, p_show: show }).then(must),
  sign: (id, comment) => supa.rpc('oe_sign', { p_id: id, p_comment: comment }).then(must),
  viewers: (id, ids) => supa.rpc('oe_viewers_set', { p_id: id, p_who: ids }).then(must),
  remove: (id) => supa.rpc('oe_delete', { p_id: id }).then(must),
};

const SCALE = ['Not meet (below 40%)', 'Some meet (40%+)', 'Meet (70%+)', 'Exceeded (90%+)'];
const SCALE_TEXT = SCALE.map((l, i) => `${i} ${l}`).join(' · ');
const SUMMARY = [
  ['strengths', 'Strengths'],
  ['improve', 'To improve'],
  ['goals', 'Goals for next year'],
];

let env;   // { panelEl, ctx, openDlg, closeDlg, printReports, year }
let mineBox = null;   // My supervision card, redrawn after signing
const dayText = (iso) => (iso ? new Date(`${String(iso).slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const num = (v) => (v == null ? '—' : Number(v).toFixed(2));
const sum = (scores) => Object.values(scores).reduce((a, b) => a + b, 0);
const needsNote = (st, k) => typeof st.scores[k] === 'number' && st.scores[k] <= 1 && !String(st.notes[k] || '').trim();

// 'gm' or null (also null until Portal 083 is run).
export async function oeRole() { try { return await api.role(); } catch { return null; } }

function stateChip(p) {
  if (!p.eval_id) return '<span class="chip">Not started</span>';
  if (p.signed_at) return '<span class="chip ok">Signed</span>';
  if (p.shared_at) return '<span class="chip">Shared · not signed yet</span>';
  if (p.finished_at) return p.paper ? '<span class="chip ok">Finished · print it</span>' : '<span class="chip warn">Finished · not shared</span>';
  return `<span class="chip">Draft ${p.scored || 0}/${p.item_count || 0}</span>`;
}

// ---------------------------------------------------------------------------
// GM: the year list
// ---------------------------------------------------------------------------
export async function drawOfficeTeam(box, e) {
  env = e;
  box.innerHTML = '<p class="muted">Loading…</p>';
  let list;
  try { list = await api.people(env.year); } catch (err) { box.innerHTML = `<section class="card"><p class="error">${esc(err.message)}</p></section>`; return; }
  list.sort((a, b) => a.name.localeCompare(b.name));
  box.innerHTML = `<section class="card">
    <div class="oe-head"><h2>Office evaluations ${esc(String(env.year))}</h2><span class="spacer"></span>
      <button type="button" class="small-btn" data-forms>${icon('settings')} Edit checklists</button>
      <button type="button" class="small-btn" data-paper>${icon('plus')} Someone without a login</button></div>
    <p class="muted small">${icon('lock')} Only you (the GM) score these. Each person sees theirs after you share it. Scores: ${esc(SCALE_TEXT)}.</p>
    ${list.length ? `<ul class="se-hist scrollbox sb-s" aria-label="History">${list.map((p, i) => `<li><button type="button" data-i="${i}">
        <span><b>${esc(p.name)}</b>${p.paper ? ' <span class="muted small">(no login)</span>' : ''}${p.form_title ? ` · <span class="muted">${esc(p.form_title)}</span>` : ''}</span>
        <span>${p.average != null && p.finished_at ? `<b>${num(p.average)}</b><span class="muted small"> / 3</span> ` : ''}${p.viewers ? `<span class="chip" title="Extra people who can see it">${icon('users')} ${p.viewers}</span> ` : ''}${stateChip(p)}</span>
      </button></li>`).join('')}</ul>` : '<p class="muted">No office staff found. Office staff are people whose only roles are Admin, HR or Portal manager.</p>'}
  </section>`;
  box.querySelector('[data-forms]').addEventListener('click', () => formsDialog(box));
  box.querySelector('[data-paper]').addEventListener('click', () => startDialog(null, box));
  box.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => {
    const p = list[Number(b.dataset.i)];
    if (p.eval_id) openEval(p.eval_id, box); else startDialog(p, box);
  }));
}

async function startDialog(p, box) {
  let forms;
  try { forms = (await api.forms()).filter((f) => !f.archived); } catch (err) { alert(err.message); return; }
  const d = env.openDlg(`<div class="lh-form">
    <h2>${p ? `Evaluate ${esc(p.name)} · ${esc(String(env.year))}` : `Someone without a Portal login · ${esc(String(env.year))}`}</h2>
    ${p ? '' : `<label class="sv-q"><span>Short name</span><input type="text" maxlength="40" data-name placeholder="Nickname"></label>
      <p class="muted small">Only you can see it. You score it here and print it to go through on paper. It can’t be shared or signed in the Portal.</p>`}
    <label class="sv-q"><span>Checklist</span><select data-form>${forms.map((f) => `<option value="${esc(f.key)}">${esc(f.title)} (${f.items.length} items)</option>`).join('')}</select></label>
    <p class="error" data-msg hidden></p>
    <div class="dlg-actions"><button type="button" class="primary" data-go>Start</button><button type="button" data-close>Cancel</button></div></div>`);
  d.querySelector('[data-close]').addEventListener('click', env.closeDlg);
  d.querySelector('[data-go]').addEventListener('click', async () => {
    const msg = d.querySelector('[data-msg]');
    const name = d.querySelector('[data-name]')?.value.trim() || null;
    if (!p && !name) { msg.textContent = 'Type a short name first.'; msg.hidden = false; return; }
    let id;
    try { id = await api.start(env.year, p?.person_id || null, name, d.querySelector('[data-form]').value); } catch (err) { msg.textContent = err.message; msg.hidden = false; return; }
    env.closeDlg(); openEval(id, box);
  });
}

async function openEval(id, box) {
  let rec;
  try { rec = await api.get(id); } catch (err) { alert(err.message); return; }
  if (rec.is_gm && !rec.finished_at) editor(rec, box); else viewer(rec, box);
}

// ---------------------------------------------------------------------------
// GM: score (autosaves)
// ---------------------------------------------------------------------------
function editor(rec, box) {
  const st = { scores: Object.fromEntries(Object.entries(rec.scores || {}).map(([k, v]) => [k, Number(v)])), notes: { ...(rec.notes || {}) }, summary: { ...(rec.summary || {}) } };
  const items = rec.items || [];
  let timer = null; let dirty = false; let saving = null;

  const d = env.openDlg(`<div class="sv-live">
    <div class="sv-live-head">
      <h2>${esc(rec.name)} · ${esc(rec.form_title)} · ${esc(String(rec.year))}</h2>
      <span class="spacer"></span>
      <span class="sv-draft small" data-saved>${icon('lock')} Draft · only you can see it</span>
      <button type="button" data-close>Close</button>
    </div>
    <div class="sv-live-main se-view">
      <p class="muted small">${esc(SCALE_TEXT)}. A score of 0 or 1 needs a comment with evidence.</p>
      <div data-rows>${items.map((i, n) => rowHtml(i, n)).join('')}</div>
      <div class="se-kpis" data-kpis></div>
      <h3>Summary</h3>
      ${SUMMARY.map(([k, l]) => `<label class="sv-q"><span>${esc(l)}</span><textarea rows="3" maxlength="3000" data-sum="${k}">${esc(st.summary[k] || '')}</textarea></label>`).join('')}
      <label class="sv-q"><span>Follow-up date</span><input type="date" data-sum="follow_up" value="${esc(st.summary.follow_up || '')}"></label>
      <p class="muted small">When it’s finished, you can print it, choose extra people who may see it${rec.therapist_id ? `, and share it with ${esc(rec.name)}, who reads it and signs` : ''}. You can reopen it to edit until it’s shared.</p>
      <p class="error" data-msg hidden></p>
      <div class="dlg-actions"><button type="button" class="primary" data-finish>${icon('check')} Mark as finished</button>
        <button type="button" class="se-del" data-del>Delete</button></div>
    </div></div>`, true);
  d.classList.add('sv-full');
  const root = d.querySelector('.sv-live');

  function rowHtml(i, n) {
    const v = st.scores[i.key]; const warn = needsNote(st, i.key);
    return `<div class="se-row oe-row" data-row="${esc(i.key)}">
      <div class="se-text"><span class="se-no">${n + 1}.</span><b>${esc(i.title)}</b>${i.detail ? `<br><span class="muted small">${esc(i.detail)}</span>` : ''}</div>
      <span class="sv-pick">${[0, 1, 2, 3].map((x) => `<button type="button" data-r="${esc(i.key)}" data-v="${x}" aria-pressed="${v === x}" title="${esc(SCALE[x])}">${x}</button>`).join('')}</span>
      <textarea class="se-note${warn ? ' oe-need' : ''}" rows="1" maxlength="1000" data-note="${esc(i.key)}" aria-label="Comment for item ${n + 1}"
        placeholder="${typeof v === 'number' && v <= 1 ? 'Evidence needed for a 0 or 1' : 'Comment (optional)'}">${esc(st.notes[i.key] || '')}</textarea>
      ${warn ? '<p class="oe-warn small">Add an example: a score of 0 or 1 needs evidence.</p>' : ''}</div>`;
  }
  const kpis = () => {
    const n = Object.keys(st.scores).length; const t = sum(st.scores);
    root.querySelector('[data-kpis]').innerHTML = `
      <div class="se-kpi"><span class="muted small">Total</span><b>${n ? t : '—'}<span class="sv-of"> / ${items.length * 3}</span></b></div>
      <div class="se-kpi"><span class="muted small">Average</span><b>${n ? (t / n).toFixed(2) : '—'}<span class="sv-of"> / 3</span></b></div>
      <div class="se-kpi"><span class="muted small">Items scored</span><b>${n}<span class="sv-of"> / ${items.length}</span></b></div>`;
  };
  const stEl = d.querySelector('[data-saved]');
  const status = (html, warn = false) => { stEl.innerHTML = html; stEl.classList.toggle('sv-draft-warn', warn); };
  const push = async () => {
    clearTimeout(timer);
    if (saving) await saving;
    if (!dirty) return true;
    dirty = false;
    saving = api.save(rec.id, st).then(() => { status(`${icon('lock')} Saved · only you can see it`); return true; })
      .catch((err) => { dirty = true; status(`${icon('lock')} Not saved yet: ${esc(err.message)}`, true); return false; });
    const ok = await saving; saving = null; return ok;
  };
  const changed = () => { dirty = true; status(`${icon('lock')} Saving…`); clearTimeout(timer); timer = setTimeout(push, 1200); };
  const repaintRow = (k) => {
    const n = items.findIndex((x) => x.key === k);
    const row = root.querySelector(`[data-row="${CSS.escape(k)}"]`);
    const hadFocus = document.activeElement?.dataset?.note === k;
    row.outerHTML = rowHtml(items[n], n);
    if (hadFocus) { const t = root.querySelector(`[data-note="${CSS.escape(k)}"]`); t.focus(); t.setSelectionRange(t.value.length, t.value.length); }
  };
  const onCancel = (e) => {
    if (!root.isConnected) { d.removeEventListener('cancel', onCancel); return; }
    e.preventDefault(); root.querySelector('[data-close]').click();
  };
  d.addEventListener('cancel', onCancel);
  const leave = () => { clearTimeout(timer); d.removeEventListener('cancel', onCancel); d.classList.remove('sv-full'); env.closeDlg(); drawOfficeTeam(box, env); };

  root.addEventListener('click', async (e) => {
    const r = e.target.closest('[data-r]');
    if (r) {
      const k = r.dataset.r; const v = Number(r.dataset.v);
      if (st.scores[k] === v) delete st.scores[k]; else st.scores[k] = v;     // tap again to clear
      repaintRow(k); kpis(); changed(); return;
    }
    if (e.target.closest('[data-finish]')) {
      const msg = root.querySelector('[data-msg]');
      const missing = items.filter((i) => typeof st.scores[i.key] !== 'number').length;
      const noEvidence = items.filter((i) => needsNote(st, i.key)).length;
      if (missing) { msg.textContent = `Score every item first (${missing} left).`; msg.hidden = false; return; }
      if (noEvidence) { msg.textContent = `Add evidence to every 0 or 1 (${noEvidence} left).`; msg.hidden = false; return; }
      if (!confirm(`Mark ${rec.name}’s evaluation as finished? Average ${(sum(st.scores) / items.length).toFixed(2)} / 3.`)) return;
      dirty = true;
      if (!(await push())) return;
      try { await api.finish(rec.id, true); } catch (err) { msg.textContent = err.message; msg.hidden = false; return; }
      d.removeEventListener('cancel', onCancel); d.classList.remove('sv-full'); env.closeDlg(); openEval(rec.id, box); return;
    }
    if (e.target.closest('[data-del]')) {
      if (!confirm(`Delete ${rec.name}’s ${rec.year} evaluation? This can’t be undone.`)) return;
      clearTimeout(timer); dirty = false;
      try { await api.remove(rec.id); } catch (err) { alert(err.message); return; }
      leave();
    }
  });
  root.addEventListener('input', (e) => {
    const n = e.target.closest('[data-note]');
    if (n) {
      const k = n.dataset.note; const before = needsNote(st, k);
      st.notes[k] = n.value; changed();
      if (before !== needsNote(st, k)) repaintRow(k);
      return;
    }
    const s = e.target.closest('[data-sum]');
    if (s) { st.summary[s.dataset.sum] = s.value; changed(); }
  });
  root.querySelector('[data-close]').addEventListener('click', async () => {
    if (dirty && !(await push()) && !confirm('Some changes aren’t saved. Close anyway?')) return;
    leave();
  });
  kpis();
}

// ---------------------------------------------------------------------------
// Read-only view: GM (finished), the person (shared), extra viewers (finished)
// ---------------------------------------------------------------------------
function bodyHtml(rec) {
  const items = rec.items || []; const sc = rec.scores || {}; const notes = rec.notes || {}; const s = rec.summary || {};
  return `<div class="se-kpis">
      <div class="se-kpi"><span class="muted small">Total</span><b>${rec.total ?? '—'}<span class="sv-of"> / ${items.length * 3}</span></b></div>
      <div class="se-kpi"><span class="muted small">Average</span><b>${num(rec.average)}<span class="sv-of"> / 3</span></b></div>
    </div>
    <p class="muted small">${esc(SCALE_TEXT)}</p>
    <ul class="sv-items oe-items">${items.map((i, n) => `<li><span><span class="se-no">${n + 1}.</span><b>${esc(i.title)}</b>${i.detail ? `<br><span class="muted small">${esc(i.detail)}</span>` : ''}${notes[i.key] ? `<br><span class="oe-comment">${esc(notes[i.key])}</span>` : ''}</span><b>${sc[i.key] ?? '—'}</b></li>`).join('')}</ul>
    ${SUMMARY.filter(([k]) => String(s[k] || '').trim()).map(([k, l]) => `<h4>${esc(l)}</h4><p class="se-pre">${esc(s[k])}</p>`).join('')}
    ${s.follow_up ? `<h4>Follow-up date</h4><p>${esc(dayText(s.follow_up))}</p>` : ''}`;
}

function viewer(rec, box) {
  const gm = rec.is_gm; const back = () => (box ? drawOfficeTeam(box, env) : null);
  const d = env.openDlg(`<div class="sv-live">
    <div class="sv-live-head">
      <h2>${rec.is_me ? 'Your' : `${esc(rec.name)}’s`} ${esc(String(rec.year))} evaluation · ${esc(rec.form_title)}</h2>
      <span class="muted small">by ${esc(rec.evaluator || '—')}${rec.shared_at ? ` · shared ${esc(dayText(rec.shared_at))}` : ''}</span>
      <span class="spacer"></span>
      <button type="button" data-print>Print</button>
      ${gm && !rec.shared_at ? '<button type="button" data-reopen>Reopen to edit</button>' : ''}
      ${gm && rec.therapist_id && !rec.shared_at ? `<button type="button" class="primary" data-show>Share with ${esc(rec.name)}</button>` : ''}
      ${gm && rec.shared_at && !rec.signed_at ? `<button type="button" data-hide>Hide from ${esc(rec.name)}</button>` : ''}
      <button type="button" data-close>Close</button>
    </div>
    <div class="sv-live-main se-view">
      ${bodyHtml(rec)}
      ${gm ? `<details class="oe-viewers"><summary>${icon('users')} Who can see it (${rec.viewers.length + (rec.therapist_id ? 2 : 1)})</summary>
          <p class="muted small">Always: you${rec.therapist_id ? ` and ${esc(rec.name)} (after you share it)` : ''}. Tick anyone else who may read it (they see it while it’s finished).</p>
          <div data-vlist><p class="muted">Loading…</p></div>
          <p class="error" data-vmsg hidden></p>
          <div class="dlg-actions"><button type="button" class="small-btn" data-vsave>Save who can see it</button></div></details>`
        : rec.viewers.length ? `<p class="muted small">${icon('users')} Also shared with: ${esc(rec.viewers.map((v) => v.name).join(', '))}</p>` : ''}
      <div class="se-sign">
        ${rec.signed_at ? `<p>${icon('check')} Signed by ${esc(rec.name)} ${esc(dayText(rec.signed_at))}.${rec.sign_comment ? `<br><span class="muted small">Comment: ${esc(rec.sign_comment)}</span>` : ''}</p>`
          : rec.is_me ? `<label class="sv-q"><span>Your comments (optional)</span><textarea rows="3" maxlength="2000" data-signnote></textarea></label>
             <p class="muted small">Signing says you’ve seen and discussed this evaluation. It doesn’t have to mean you agree.</p>
             <div class="dlg-actions"><button type="button" class="primary" data-sign>${icon('check')} Sign</button></div>`
          : `<p class="muted">${!rec.therapist_id ? 'No Portal login: print it to go through and sign on paper.' : rec.shared_at ? 'Shared · not signed yet.' : `Not shared with ${esc(rec.name)} yet.`}</p>`}
      </div>
    </div></div>`, true);
  d.classList.add('sv-full');
  const close = () => { d.classList.remove('sv-full'); env.closeDlg(); back(); };
  const again = () => { d.classList.remove('sv-full'); env.closeDlg(); openEval(rec.id, box); };
  d.querySelector('[data-close]').addEventListener('click', close);
  const act = (q, fn) => async () => { if (q && !confirm(q)) return; try { await fn(); } catch (err) { alert(err.message); return; } again(); };
  d.querySelector('[data-reopen]')?.addEventListener('click', act('Reopen this evaluation to edit it? Extra viewers won’t see it until you mark it finished again.', () => api.finish(rec.id, false)));
  d.querySelector('[data-show]')?.addEventListener('click', act(`Share this evaluation with ${rec.name}? They can read it and sign.`, () => api.share(rec.id, true)));
  d.querySelector('[data-hide]')?.addEventListener('click', act(`Hide this evaluation from ${rec.name} again?`, () => api.share(rec.id, false)));
  d.querySelector('[data-sign]')?.addEventListener('click', async () => {
    if (!confirm('Sign this evaluation to say you’ve seen it?')) return;
    try { await api.sign(rec.id, d.querySelector('[data-signnote]').value); } catch (err) { alert(err.message); return; }
    window.dispatchEvent(new CustomEvent('todo-refresh'));   // Portal 097: update the red dot
    d.classList.remove('sv-full'); env.closeDlg(); if (mineBox) drawMyOffice(mineBox, env);
  });
  d.querySelector('[data-print]').addEventListener('click', () => {
    const html = `<article class="se-print oe-print"><h1>แบบประเมินผลการปฏิบัติงานประจำปี – ${esc(rec.form_title)}</h1>
      <p>Annual performance evaluation · ${esc(String(rec.year))} · ${esc(rec.name)} · evaluator ${esc(rec.evaluator || '—')}</p>
      ${bodyHtml(rec)}
      ${rec.sign_comment ? `<h4>Comment from ${esc(rec.name)}</h4><p class="se-pre">${esc(rec.sign_comment)}</p>` : ''}
      <div class="se-print-sign"><span>ผู้รับการประเมิน / Staff member</span><span>ผู้ประเมิน / Evaluator</span><span>วันที่ / Date</span></div>
      <p class="muted small">CARE Therapist Portal · printed ${esc(dayText(todayLocal()))}</p></article>`;
    env.printReports(html, `Office evaluation ${rec.year} - ${rec.name}`);
  });
  if (gm) {
    const det = d.querySelector('.oe-viewers');
    let loaded = false;
    det.addEventListener('toggle', async () => {
      if (!det.open || loaded) return;
      loaded = true;
      const on = new Set(rec.viewers.map((v) => v.id));
      let staff;
      try { staff = (await api.staff()).filter((s) => s.id !== rec.therapist_id && s.id !== env.ctx.me.id).sort(byName); } catch (err) { d.querySelector('[data-vlist]').innerHTML = `<p class="error">${esc(err.message)}</p>`; return; }
      d.querySelector('[data-vlist]').innerHTML = `<div class="oe-vgrid">${staff.map((s) => `<label class="oe-v"><input type="checkbox" value="${esc(s.id)}"${on.has(s.id) ? ' checked' : ''}> ${esc(s.nickname || s.full_name)}</label>`).join('')}</div>`;
    });
    d.querySelector('[data-vsave]').addEventListener('click', async () => {
      const ids = [...d.querySelectorAll('[data-vlist] input:checked')].map((x) => x.value);
      const msg = d.querySelector('[data-vmsg]');
      if (!loaded) return;
      try { await api.viewers(rec.id, ids); } catch (err) { msg.textContent = err.message; msg.hidden = false; return; }
      again();
    });
  }
}

// ---------------------------------------------------------------------------
// GM: edit or add checklists
// ---------------------------------------------------------------------------
async function formsDialog(box) {
  let forms;
  try { forms = await api.forms(); } catch (err) { alert(err.message); return; }
  const d = env.openDlg(`<div class="lh-form"><h2>Office checklists</h2>
    <p class="muted small">Changes apply to evaluations you start from now on. Ones already started keep the checklist they began with.</p>
    <ul class="se-hist">${forms.map((f, i) => `<li><button type="button" data-i="${i}"><span><b>${esc(f.title)}</b>${f.archived ? ' <span class="chip">Hidden</span>' : ''}</span><span class="muted small">${f.items.length} items</span></button></li>`).join('')}</ul>
    <div class="dlg-actions"><button type="button" data-add>${icon('plus')} Add a checklist</button><button type="button" data-close>Close</button></div></div>`);
  d.querySelector('[data-close]').addEventListener('click', () => { env.closeDlg(); drawOfficeTeam(box, env); });
  d.querySelector('[data-add]').addEventListener('click', () => formEditor(null, box));
  d.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => formEditor(forms[Number(b.dataset.i)], box)));
}

function formEditor(f, box) {
  const st = { title: f?.title || '', archived: !!f?.archived, items: (f?.items || [{ title: '', detail: '' }]).map((i) => ({ title: i.title, detail: i.detail || '' })) };
  const d = env.openDlg('<div class="sv-live"><div class="sv-live-head"><h2 data-h></h2><span class="spacer"></span><button type="button" data-close>Back</button></div><div class="sv-live-main se-view" data-main></div></div>', true);
  d.classList.add('sv-full');
  d.querySelector('[data-h]').textContent = f ? `Edit checklist · ${f.title}` : 'New checklist';
  const main = d.querySelector('[data-main]');
  const paint = () => {
    main.innerHTML = `<label class="sv-q"><span>Job / checklist name</span><input type="text" maxlength="80" data-t value="${esc(st.title)}"></label>
      ${st.items.map((i, n) => `<div class="oe-fitem"><div class="oe-fhead"><b>${n + 1}.</b><span class="spacer"></span>
          <button type="button" class="small-btn" data-up="${n}" aria-label="Move item ${n + 1} up"${n ? '' : ' hidden'}>↑</button>
          <button type="button" class="small-btn" data-down="${n}" aria-label="Move item ${n + 1} down"${n < st.items.length - 1 ? '' : ' hidden'}>↓</button>
          <button type="button" class="small-btn se-del" data-rm="${n}">Remove</button></div>
        <input type="text" maxlength="200" data-it="${n}" placeholder="Topic (หัวข้อประเมิน)" value="${esc(i.title)}">
        <textarea rows="2" maxlength="600" data-id="${n}" placeholder="What good looks like (รายละเอียด/พฤติกรรมที่คาดหวัง)">${esc(i.detail)}</textarea></div>`).join('')}
      <div class="dlg-actions" style="justify-content:flex-start"><button type="button" class="small-btn" data-more>${icon('plus')} Add item</button></div>
      ${f ? `<label class="oe-v"><input type="checkbox" data-arch${st.archived ? ' checked' : ''}> Hide this checklist (can’t be picked for new evaluations)</label>` : ''}
      <p class="error" data-msg hidden></p>
      <div class="dlg-actions"><button type="button" class="primary" data-save>Save checklist</button></div>`;
  };
  main.addEventListener('input', (e) => {
    const t = e.target;
    if (t.matches('[data-t]')) st.title = t.value;
    else if (t.matches('[data-it]')) st.items[Number(t.dataset.it)].title = t.value;
    else if (t.matches('[data-id]')) st.items[Number(t.dataset.id)].detail = t.value;
    else if (t.matches('[data-arch]')) st.archived = t.checked;
  });
  main.addEventListener('change', (e) => { if (e.target.matches('[data-arch]')) st.archived = e.target.checked; });
  main.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const swap = (a, c) => { [st.items[a], st.items[c]] = [st.items[c], st.items[a]]; paint(); };
    if (b.dataset.up) return swap(Number(b.dataset.up), Number(b.dataset.up) - 1);
    if (b.dataset.down) return swap(Number(b.dataset.down), Number(b.dataset.down) + 1);
    if (b.dataset.rm) { if (st.items.length > 1) { st.items.splice(Number(b.dataset.rm), 1); paint(); } return; }
    if (b.hasAttribute('data-more')) { st.items.push({ title: '', detail: '' }); paint(); main.querySelector(`[data-it="${st.items.length - 1}"]`).focus(); return; }
    if (b.hasAttribute('data-save')) {
      const msg = main.querySelector('[data-msg]');
      const items = st.items.filter((i) => i.title.trim());
      if (st.title.trim().length < 2) { msg.textContent = 'Give the checklist a name.'; msg.hidden = false; return; }
      if (!items.length) { msg.textContent = 'Add at least one item with a topic.'; msg.hidden = false; return; }
      try { await api.formSave(f?.key || null, st.title.trim(), items, st.archived); } catch (err) { msg.textContent = err.message; msg.hidden = false; return; }
      d.classList.remove('sv-full'); formsDialog(box);
    }
  });
  d.querySelector('[data-close]').addEventListener('click', () => { d.classList.remove('sv-full'); formsDialog(box); });
  paint();
}

// ---------------------------------------------------------------------------
// My supervision: my own evaluation + ones shared with me
// ---------------------------------------------------------------------------
export async function drawMyOffice(box, e) {
  env = e; mineBox = box;
  let list;
  try { list = await api.mine(); } catch { box.innerHTML = ''; return; }     // Portal 083 not run yet
  if (!list.length) { box.innerHTML = ''; return; }
  const own = list.filter((x) => x.is_me);
  const others = list.filter((x) => !x.is_me).sort((a, b) => b.year - a.year || a.name.localeCompare(b.name));
  const li = (x) => `<li><button type="button" data-id="${esc(x.id)}">
      <span><b>${x.is_me ? esc(String(x.year)) : `${esc(x.name)} · ${esc(String(x.year))}`}</b> · <span class="muted">${esc(x.form_title)}</span></span>
      <span>${x.average != null ? `<b>${num(x.average)}</b><span class="muted small"> / 3</span> ` : ''}${x.is_me ? (x.signed_at ? '<span class="chip ok">Signed</span>' : `<span class="chip warn">Please read and sign</span>${todoDot('Please read and sign')}`) : ''}</span></button></li>`;
  box.innerHTML = `<section class="card">
    ${own.length ? `<h2>My yearly evaluation</h2>
      <p class="muted small">${icon('lock')} Your job evaluation from the GM. It shows here once the GM shares it.</p>
      <ul class="se-hist scrollbox sb-s" aria-label="History">${own.map(li).join('')}</ul>` : ''}
    ${others.length ? `<h2>Office evaluations shared with you</h2>
      <p class="muted small">${icon('lock')} The GM chose you to see these. Please keep them private.</p>
      <ul class="se-hist scrollbox sb-s" aria-label="History">${others.map(li).join('')}</ul>` : ''}
  </section>`;
  box.querySelectorAll('[data-id]').forEach((b) => b.addEventListener('click', async () => {
    let rec;
    try { rec = await api.get(b.dataset.id); } catch (err) { alert(err.message); return; }
    viewer(rec, null);
  }));
}
