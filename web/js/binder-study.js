// CARE Binder self-study (Portal 099): the Learning tab card (lessons, "Open practice binder",
// practice checklist), the "who has finished" table and the admin upload of a new practice copy.
// The practice binder itself opens in practice.html, inside a locked box (see js/practice.js).
import { supa } from './supabase.js';
import { esc, fmtDate, sortByName } from './ui.js';
import { icon } from './icons.js';
import { TRACKS, ITEMS, LESSONS } from './binder-lessons.js';

export const BUCKET = 'binder-practice';
const must = ({ data, error }) => { if (error) throw error; return data; };
let mine = null;          // { tracks, ticks }
let track = null;         // the level being shown

// null when the SQL isn't run yet, or the person has no level: the card is then not shown.
export async function loadBinder() {
  mine = await supa.rpc('binder_mine').then(must).catch(() => null);
  if (!mine?.tracks?.length) mine = null;
  if (mine && !mine.tracks.includes(track)) track = mine.tracks[0];
  return mine;
}

// The newest practice copy in the private store: { path, name } or null.
// Files are saved as <time>__<file name>, so the newest sorts first.
export async function latestCopy() {
  const list = await supa.storage.from(BUCKET).list('', { limit: 100, sortBy: { column: 'name', order: 'desc' } }).then(must);
  const f = (list || []).find((x) => /^\d+__.+\.html$/i.test(x.name));
  return f ? { path: f.name, name: f.name.replace(/^\d+__/, ''), at: Number(f.name.split('__')[0]) } : null;
}

const isDone = (t, item) => mine.ticks.some((x) => x.track === t && x.item === item);
const count = (t) => ITEMS[t].filter(([k]) => isDone(t, k)).length;

export const binderNote = () => {
  if (!mine) return '';
  const n = mine.tracks.reduce((a, t) => a + count(t), 0);
  const all = mine.tracks.reduce((a, t) => a + ITEMS[t].length, 0);
  return n === all ? '<span class="chip ok">Practice finished</span>' : `<span class="chip">${n}/${all}</span><span class="muted small lh-fold-note">lessons and practice</span>`;
};

export function binderHtml() {
  if (!mine) return '';
  const t = track; const n = count(t);
  return `<div class="bs">
    ${mine.tracks.length > 1 ? `<div class="seg" role="tablist" aria-label="Which lessons">${mine.tracks.map((k) => `
      <button type="button" role="tab" data-bs-track="${k}" aria-selected="${k === t}">${esc(TRACKS[k].label)}</button>`).join('')}</div>` : ''}
    <p class="muted small">Read how the CARE Binder works, then try it in a safe practice copy. All children and staff in it are invented, so you can’t break anything.</p>
    <p class="bs-open"><a class="bs-btn" href="practice.html" target="_blank" rel="noopener">${icon('external-link')} Open practice binder</a>
      <span class="muted small">Opens in a new tab. Tap <strong>${esc(TRACKS[t].role)}</strong> to sign in (no password).</span></p>
    <h3 class="lh-h3">Practice checklist <span class="chip ${n === ITEMS[t].length ? 'ok' : ''}">${n}/${ITEMS[t].length}</span></h3>
    <p class="muted small">Tick each one after you have tried it. The practice binder can’t tick it for you.</p>
    <ul class="bs-list">${ITEMS[t].map(([k, label, hint]) => `<li><label>
      <input type="checkbox" data-bs-item="${k}" ${isDone(t, k) ? 'checked' : ''}>
      <span>${esc(label)}${hint ? ` <span class="muted small">(${esc(hint)})</span>` : ''}</span></label></li>`).join('')}</ul>
    <p class="error" data-bs-msg role="alert" hidden></p>
    <h3 class="lh-h3">Lessons: ${esc(TRACKS[t].title)}</h3>
    ${LESSONS[t].map((s) => { const tag = s.numbered ? 'ol' : 'ul'; return `<details class="bs-lesson"><summary>${esc(s.title)}${icon('chevron-down')}</summary>
      <${tag}>${s.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</${tag}></details>`; }).join('')}
  </div>`;
}

// root: the element holding the card.
export function wireBinder(root) {
  const box = root.querySelector('.bs');
  if (!box) return;
  const redraw = () => {
    const open = [...box.querySelectorAll('.bs-lesson')].map((d) => d.open);
    box.outerHTML = binderHtml();
    const note = root.querySelector('[data-bs-note]'); if (note) note.innerHTML = binderNote();
    return { open };
  };
  for (const b of box.querySelectorAll('[data-bs-track]')) b.addEventListener('click', () => { track = b.dataset.bsTrack; redraw(); wireBinder(root); });
  for (const c of box.querySelectorAll('[data-bs-item]')) c.addEventListener('change', async () => {
    const item = c.dataset.bsItem; const t = track; const on = c.checked;
    c.disabled = true;
    try {
      await supa.rpc('binder_tick', { p_track: t, p_item: item, p_on: on }).then(must);
      mine.ticks = mine.ticks.filter((x) => !(x.track === t && x.item === item));
      if (on) mine.ticks.push({ track: t, item, done_at: new Date().toISOString() });
      if (!box.isConnected) return;
      const { open } = redraw();
      root.querySelectorAll('.bs-lesson').forEach((d, i) => { d.open = !!open[i]; });
      wireBinder(root);
      root.querySelector(`[data-bs-item="${item}"]`)?.focus();
    } catch (e) {
      c.checked = !on; c.disabled = false;
      const m = box.querySelector('[data-bs-msg]'); m.textContent = `Not saved: ${e.message}`; m.hidden = false;
    }
  });
}

// ---- Team view: who has finished -------------------------------------------------------------
export const loadBinderTeam = () => supa.rpc('binder_team').then(must).then(sortByName).catch(() => null);

export function binderTeamHtml(list) {
  if (!list?.length) return '';
  const fin = list.filter((p) => p.done >= p.total).length;
  return `<section class="card">
    <h2>CARE Binder practice <span class="chip">${fin} of ${list.length} finished</span></h2>
    <p class="muted small">Each person ticks their own checklist, so this shows what they say they have tried.</p>
    <div class="table-wrap tb-scroll scrollbox sb-l"><table class="lh-table">
      <thead><tr><th>Name</th><th>Level</th><th>Practice</th><th>Last tick</th></tr></thead>
      <tbody>${list.map((p) => `<tr><td>${esc(p.nickname || p.full_name)}</td><td>${esc(TRACKS[p.track]?.label || p.track)}</td>
        <td>${p.done >= p.total ? '<span class="chip ok">Finished</span>' : `${p.done}/${p.total}`}</td>
        <td>${p.last_done ? fmtDate(p.last_done) : '—'}</td></tr>`).join('')}</tbody>
    </table></div></section>`;
}

// ---- Manage: upload a new practice copy (Admin / Portal manager) --------------------------------
export async function binderAdminHtml() {
  let cur = null; let err = '';
  try { cur = await latestCopy(); } catch (e) { err = e.message; }
  return `<section class="card" data-bs-admin>
    <h2>Practice binder file</h2>
    <p class="muted small">After a Binder update, choose the new practice copy here. Staff get it the next time they open it, and their practice starts fresh.</p>
    <p>${err ? `<span class="error">${esc(err)}</span>` : cur ? `Now: <strong>${esc(cur.name)}</strong> <span class="muted small">· uploaded ${fmtDate(localDate(cur.at))}</span>` : '<strong>No file yet.</strong> The “Open practice binder” button works after you upload one.'}</p>
    <label class="bs-file">New practice copy (.html) <input type="file" accept=".html,text/html" data-bs-file></label>
    <p class="small" data-bs-up role="status" hidden></p>
  </section>`;
}
const localDate = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// Refuse anything that isn't the practice copy (above all, the real Binder).
export function checkCopy(name, text) {
  if (!/\.html$/i.test(name)) return 'Please choose the practice binder .html file.';
  if (!text.includes('PRACTICE COPY') || !text.includes('care-practice:')) return 'This doesn’t look like the practice copy, so it was not uploaded.';
  if (/https:\/\/[a-z0-9]{15,}\.supabase\.co/i.test(text)) return 'This file has a real database address in it, so it was not uploaded. Please use the practice copy.';
  return null;
}

export function wireBinderAdmin(root, done) {
  const input = root.querySelector('[data-bs-file]');
  if (!input) return;
  const say = (t, bad = false) => { const m = root.querySelector('[data-bs-up]'); if (!m) return; m.textContent = t; m.className = bad ? 'small error' : 'small'; m.hidden = false; };
  input.addEventListener('change', async () => {
    const f = input.files[0]; if (!f) return;
    input.disabled = true; say('Checking the file…');
    try {
      const bad = checkCopy(f.name, await f.text());
      if (bad) { say(bad, true); return; }
      say('Uploading…');
      const store = supa.storage.from(BUCKET);
      const old = must(await store.list('', { limit: 100 })) || [];
      const path = `${Date.now()}__${f.name.replace(/[^A-Za-z0-9._-]+/g, '-')}`;
      must(await store.upload(path, new Blob([f], { type: 'text/html' }), { contentType: 'text/html' }));
      // The new copy is safe: tidy the older ones (if this fails, the newest is still the one used).
      const gone = old.map((x) => x.name).filter((n) => /^\d+__/.test(n));
      if (gone.length) await store.remove(gone);
      done?.();
    } catch (e) { say(`Not uploaded: ${e.message}`, true); } finally { input.disabled = false; input.value = ''; }
  });
}
