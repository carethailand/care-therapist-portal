// Supervision → Team → Checklists (Q96): every checklist in one place, to read or edit.
// Blank lists only: never a score, a note or the name of anyone evaluated.
// Who can edit hasn't changed (the database checks again):
//   QCD session, Yearly clinical ... supervisors + admin / Portal manager
//   Office evaluations ............. the GM (only the GM sees this row)
//   Admin evaluation ............... Admin + Portal manager (who scores each part: Year-end tools)
//   Supervisor evaluation .......... only the evaluator, set person by person (private.sv_sup_evaluators)
import { esc } from '../ui.js';
import { icon } from '../icons.js';

const ROWS = [
  { key: 'qcd', name: 'QCD session', who: 'For junior, senior and QCD', by: 'Scored by QCD and supervisors', edit: true },
  { key: 'yearly_clinical', name: 'Yearly clinical', who: 'For junior, senior and QCD', by: 'Scored by the lead and second supervisor', edit: true },
  { key: 'admin_eval', name: 'Admin evaluation', who: 'For everyone except office staff', by: 'Scored by HR, Billing / Payroll and Scheduling', edit: true },
  { key: 'sup_eval', name: 'Supervisor evaluation', who: 'For supervisors', by: 'Scored by the supervisor evaluator only', edit: true },
  { key: 'office', name: 'Office evaluations', who: 'For office staff', by: 'Scored by the GM', edit: true, gm: true },
];

// env: { openDlg, closeDlg, form(key), edit(key), canEdit(key), officeGm, officeForms(), editOffice() }
// canEdit: (key) => may this person edit that checklist?
export function drawChecklists(box, env) {
  const rows = ROWS.filter((r) => !r.gm || env.officeGm);
  box.innerHTML = `<section class="card">
    <h2>Checklists</h2>
    <p class="muted small">Every checklist in one place. These are the blank lists: scores stay with each person’s own review.</p>
    <ul class="ck-list">${rows.map((r) => `<li>
      <div class="ck-what"><b>${esc(r.name)}</b><span class="muted small">${esc(r.who)} · ${esc(r.by)}</span></div>
      <div class="ck-act"><button type="button" class="small-btn" data-read="${r.key}" aria-label="Read ${esc(r.name)}">${icon('file-text')} Read</button>
        ${r.edit && (r.gm || env.canEdit(r.key)) ? `<button type="button" class="small-btn" data-edit="${r.key}" aria-label="Edit ${esc(r.name)}">${icon('settings')} Edit</button>` : ''}</div></li>`).join('')}</ul>
  </section>`;
  box.onclick = async (e) => {
    const b = e.target.closest('[data-read],[data-edit]'); if (!b) return;
    if (b.dataset.edit) { if (b.dataset.edit === 'office') env.editOffice(); else env.edit(b.dataset.edit); return; }
    b.disabled = true;
    try { await read(rows.find((r) => r.key === b.dataset.read), env); } catch (err) { alert(err.message); } finally { b.disabled = false; }
  };
}

async function read(row, env) {
  let sections; let scale = []; let levels = [];
  if (row.key === 'office') {
    sections = (await env.officeForms()).filter((f) => !f.archived);
  } else {
    const f = await env.form(row.key);
    if (!f) throw new Error('This checklist isn’t set up yet.');
    const body = f.body;
    sections = body.sections;
    levels = (body.levels || []).filter((l) => sections.some((s) => s.items.some((i) => (i.levels || []).includes(l.key))));
    scale = body.anchors ? [1, 2, 3, 4, 5, 'na'].filter((k) => body.anchors[k]).map((k) => [k === 'na' ? 'N/A' : k, body.anchors[k]])
      : (body.scale?.labels || []).map((l) => [l.v, l.label]);
  }
  const total = sections.reduce((n, s) => n + s.items.length, 0);
  // Say who an item is for only when it isn't for every level.
  const lvl = (i) => (levels.length && !levels.every((l) => (i.levels || []).includes(l.key))
    ? ` <span class="chip">${esc(levels.filter((l) => (i.levels || []).includes(l.key)).map((l) => l.label).join(', '))} only</span>` : '');
  const d = env.openDlg(`<div class="lh-form"><h2>${esc(row.name)} <span class="chip">${total} items</span></h2>
    <p class="muted small">${esc(row.who)} · ${esc(row.by)}. Tap a part to open it.</p>
    ${scale.length ? `<ul class="ck-scale">${scale.map(([v, l]) => `<li><b>${esc(String(v))}</b> ${esc(l)}</li>`).join('')}</ul>` : ''}
    ${sections.map((s) => `<details class="ck-part"><summary><b>${esc(s.title)}</b> <span class="muted small">${s.items.length} items${s.weight ? ` · ${s.weight}% of the score` : ''}</span></summary>
      <ol>${s.items.map((i) => `<li>${esc(i.text || i.title)}${lvl(i)}${i.detail ? `<div class="muted small">${esc(i.detail)}</div>` : ''}</li>`).join('')}</ol></details>`).join('')}
    <div class="dlg-actions"><button type="button" data-close>Close</button></div></div>`, true);
  d.querySelector('[data-close]').addEventListener('click', env.closeDlg);
}
