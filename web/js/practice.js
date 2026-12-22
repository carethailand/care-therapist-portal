// Opens the practice binder (Portal 099) as its own full page.
// The file comes from the private store (signed-in staff only) and runs inside a locked box
// (<iframe sandbox> without allow-same-origin), so it can't read or change the Portal's or the
// Binder's login, storage or pages. A locked box has no browser storage of its own, so a small
// stand-in is added in memory while opening; the uploaded file itself is never changed.
import { supa } from './supabase.js';
import { latestCopy, BUCKET } from './binder-study.js';

const note = document.getElementById('note');
const box = document.getElementById('box');
const say = (t) => { note.textContent = t; note.hidden = false; box.hidden = true; };
const MAX = 2_000_000;   // never let practice work fill the browser storage the Portal login needs
let key = null; let file = null; let html = ''; let snapshot = ''; let boots = 0;

// Runs INSIDE the box, before the practice file.
function standIn(saved) {
  let data = null;
  const named = !!window.name;
  try { data = JSON.parse(window.name); } catch { try { data = JSON.parse(saved); } catch { /* fresh start */ } }
  if (!data || !data.l || !data.s) data = { l: {}, s: {} };
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  // window.name survives a reload inside the box ("Start over"); the page outside keeps a copy for next time.
  const keep = () => { window.name = JSON.stringify(data); parent.postMessage({ practiceSave: window.name }, '*'); };
  const store = (m) => ({
    getItem: (k) => (has(data[m], k) ? data[m][k] : null),
    setItem: (k, v) => { data[m][k] = String(v); keep(); },
    removeItem: (k) => { delete data[m][k]; keep(); },
    clear: () => { data[m] = {}; keep(); },
    key: (i) => Object.keys(data[m])[i] ?? null,
    get length() { return Object.keys(data[m]).length; },
  });
  Object.defineProperty(window, 'localStorage', { configurable: true, value: store('l') });
  Object.defineProperty(window, 'sessionStorage', { configurable: true, value: store('s') });
  parent.postMessage({ practiceBoot: named ? 'named' : 'new' }, '*');
}

function open() {
  const saved = JSON.stringify(snapshot).replace(/</g, '\\u003c');
  const add = `<script>(${standIn.toString()})(${saved})</` + 'script>';
  const head = /<head[^>]*>/i.exec(html);
  const at = head ? head.index + head[0].length : 0;
  boots = 0;
  box.srcdoc = html.slice(0, at) + add + html.slice(at);
}

window.addEventListener('message', (e) => {
  if (e.source !== box.contentWindow || !e.data) return;
  if (typeof e.data.practiceSave === 'string' && e.data.practiceSave.length < MAX) {
    snapshot = e.data.practiceSave;
    try { localStorage.setItem(key, JSON.stringify({ file, data: snapshot })); } catch { /* full or blocked: practice lasts until the tab closes */ }
  }
  // A browser that forgets window.name on reload would bring back old practice after "Start over": reopen with the latest.
  if (e.data.practiceBoot) { boots += 1; if (boots > 1 && e.data.practiceBoot === 'new') open(); }
});

(async () => {
  try {
    const { data } = await supa.auth.getSession();
    if (!data?.session) { say('Please sign in to the Portal first, then open the practice binder from the Learning tab.'); return; }
    const cur = await latestCopy();
    if (!cur) { say('The practice binder isn’t ready yet, or it isn’t open for your role. Please ask Admin.'); return; }
    const { data: blob, error } = await supa.storage.from(BUCKET).download(cur.path);
    if (error) throw error;
    html = await blob.text();
    file = cur.path;
    key = `care-practice:box:${data.session.user.id}`;   // each person keeps their own practice on a shared device
    try { const old = JSON.parse(localStorage.getItem(key) || 'null'); if (old?.file === file) snapshot = old.data; } catch { /* start fresh */ }
    open();
    box.hidden = false; note.hidden = true;
  } catch (e) {
    say(`Couldn’t open the practice binder. Check your connection and reload this page. (${e.message})`);
  }
})();
