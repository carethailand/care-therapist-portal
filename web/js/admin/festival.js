// ⚙️ Admin → Festival (Portal 085)
// Admin (and the Portal manager) switch the whole Portal into a festival look:
// colours, twinkle lights, snow, a faint tree behind the cards and a greeting on Home.
// Off, On now, or By dates (the first and last day are both included). The database checks who may save.
import { esc, setMessage } from '../ui.js';
import { THEMES, fetchFestival, saveFestival, festivalOn } from '../festival.js';

const dayText = (iso) => (iso ? new Date(`${String(iso).slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

export async function render(panel) {
  panel.innerHTML = `<div class="page-head"><h1 class="page-title">Festival</h1></div><p class="muted">Loading…</p>`;
  let row;
  try { row = await fetchFestival(); } catch (e) {
    panel.innerHTML = `<div class="page-head"><h1 class="page-title">Festival</h1></div><p class="error">This didn't load. ${esc(e.message)}</p><p class="muted">If you haven't run Portal 085 yet, do that first (docs/SUPABASE_SETUP.md, step 85).</p>`;
    return;
  }
  if (!row) { panel.innerHTML = `<div class="page-head"><h1 class="page-title">Festival</h1></div><p class="muted">Run Portal 085 first (docs/SUPABASE_SETUP.md, step 85).</p>`; return; }

  const themeOpts = Object.entries(THEMES).map(([k, t]) => `<option value="${esc(k)}"${k === row.theme ? ' selected' : ''}>${esc(t.name)}</option>`).join('');
  panel.innerHTML = `
    <div class="page-head"><h1 class="page-title">Festival</h1></div>
    <p class="muted">Dress the whole Portal for a festival. Everyone sees the same thing. Nothing is deleted: switching it off puts the normal look straight back.</p>
    <form id="fest-form" style="display:grid;gap:16px">
      <p id="fest-now" class="small" role="status" style="margin:0"></p>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;align-items:start">
        <section class="card" style="display:grid;gap:14px">
          <h2 style="margin:0">When</h2>
          <label>Festival
            <select id="f-theme">${themeOpts}</select>
          </label>
          <fieldset style="border:0;padding:0;margin:0;display:grid;gap:6px">
            <legend class="small muted" style="padding:0">Switch</legend>
            <label style="display:flex;gap:8px;align-items:center"><input type="radio" name="f-mode" value="dates"> By dates (switches on and off by itself)</label>
            <label style="display:flex;gap:8px;align-items:center"><input type="radio" name="f-mode" value="on"> On now (until I turn it off)</label>
            <label style="display:flex;gap:8px;align-items:center"><input type="radio" name="f-mode" value="off"> Off</label>
          </fieldset>
          <div id="f-dates" style="display:flex;gap:12px;flex-wrap:wrap">
            <label>First day <input type="date" id="f-start"></label>
            <label>Last day <input type="date" id="f-end"></label>
          </div>
        </section>
        <section class="card" style="display:grid;gap:14px">
          <h2 style="margin:0">What people see</h2>
          <label>Greeting on Home <input type="text" id="f-banner" maxlength="120"></label>
          <label>Small line under it <input type="text" id="f-sub" maxlength="160"></label>
          <fieldset style="border:0;padding:0;margin:0;display:flex;gap:8px 20px;flex-wrap:wrap">
            <legend class="small muted" style="padding:0">Decorations</legend>
            <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="f-lights"> Twinkle lights</label>
            <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="f-snow"> Snow</label>
            <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="f-art"> Tree picture</label>
          </fieldset>
          <p class="small muted" style="margin:0">Everyone can also choose <strong>Full</strong>, <strong>Calm</strong> (no snow or blinking, saves battery) or <strong>Off</strong> on their own device, with the small Festival button at the top.</p>
        </section>
      </div>
      <div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap">
        <button type="submit" class="primary">Save</button>
        <p id="fest-msg" class="msg" role="status" hidden style="margin:0"></p>
      </div>
    </form>`;

  const f = (id) => panel.querySelector(id);
  f('#f-start').value = String(row.starts_on || '').slice(0, 10);
  f('#f-end').value = String(row.ends_on || '').slice(0, 10);
  f('#f-banner').value = row.banner || '';
  f('#f-sub').value = row.banner_sub || '';
  f('#f-lights').checked = row.lights !== false;
  f('#f-snow').checked = row.snow !== false;
  f('#f-art').checked = row.art !== false;
  panel.querySelector(`input[name="f-mode"][value="${row.mode}"]`).checked = true;

  const mode = () => panel.querySelector('input[name="f-mode"]:checked')?.value || 'off';
  const showDates = () => { f('#f-dates').hidden = mode() !== 'dates'; };
  const status = (r) => {
    const on = festivalOn(r);
    f('#fest-now').innerHTML = on
      ? `<strong>It is ON now.</strong> Everyone sees ${esc(THEMES[r.theme]?.name || 'the festival look')}.`
      : r.mode === 'dates' && r.starts_on ? `<strong>It is off right now.</strong> It will switch on by itself from ${esc(dayText(r.starts_on))} to ${esc(dayText(r.ends_on))}.` : '<strong>It is off.</strong> The normal look shows.';
  };
  status(row);
  showDates();
  panel.querySelectorAll('input[name="f-mode"]').forEach((r) => r.addEventListener('change', showDates));

  f('#fest-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = f('#fest-msg');
    const v = {
      theme: f('#f-theme').value, mode: mode(), starts_on: f('#f-start').value, ends_on: f('#f-end').value,
      banner: f('#f-banner').value, banner_sub: f('#f-sub').value,
      lights: f('#f-lights').checked, snow: f('#f-snow').checked, art: f('#f-art').checked,
    };
    if (v.mode === 'dates' && (!v.starts_on || !v.ends_on)) return setMessage(msg, 'Pick a first day and a last day.', 'error');
    if (v.starts_on && v.ends_on && v.starts_on > v.ends_on) return setMessage(msg, 'The last day can’t be before the first day.', 'error');
    const btn = e.submitter; if (btn) btn.disabled = true;
    try {
      await saveFestival(v);
      row = { ...row, ...v };
      status(row);
      setMessage(msg, 'Saved. Everyone sees it the next time their page loads.', 'ok');
    } catch (err) {
      setMessage(msg, err.message || String(err), 'error');
    } finally { if (btn) btn.disabled = false; }
  });
}
