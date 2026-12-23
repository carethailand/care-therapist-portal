// App shell: decides which screen to show, builds the tab bar, routes tabs.
import { rolesText } from './labels.js';
import { APP_VERSION, isConfigured } from './config.js';
import { supa, arrivedVia, signinLink, linkError } from './supabase.js';
import { signIn, signOut, sendPasswordReset, setPassword, currentUser } from './auth.js';
import { loadMe, loadRoles, loadModules } from './data.js';
import { $, esc, showView, setMessage } from './ui.js';
import { icon } from './icons.js';
import * as theme from './theme.js';
import { applyRemembered, loadFestival, clearOnSignOut } from './festival.js';
import { loadBadgeArt, clearBadgeArt } from './badge-art.js';
import './dialog-close.js';
import './scrollbox.js';

// Fixed page frame (Q43): tab content scrolls inside #page-scroll. If a browser
// still has an older index.html without it, build it here.
if (!document.getElementById('page-scroll')) {
  const box = document.createElement('div');
  box.id = 'page-scroll';
  $('#panel').before(box);
  box.append($('#panel'), $('#view-app > footer'));
}

// The style file gets the version too (Q52): without it a browser could pair new page code
// with an old saved app.css after an update (the pet's top bar looked broken that way).
{
  const css = document.querySelector('link[rel="stylesheet"][href^="css/app.css"]');
  if (css && !css.href.includes(`v=${APP_VERSION}`)) css.href = `css/app.css?v=${APP_VERSION}`;
}

// Built tabs. Anything not listed here renders the "coming soon" card.
// ?v=<version> makes the browser fetch a page's new code after each update
// (otherwise it can keep an old saved copy even after a hard refresh).
const TABS = {
  home: () => import(`./tabs/home.js?v=${APP_VERSION}`),
  journey: () => import(`./tabs/journey.js?v=${APP_VERSION}`),
  training: () => import(`./tabs/training.js?v=${APP_VERSION}`),
  leave: () => import(`./tabs/leave.js?v=${APP_VERSION}`),
  connect: () => import(`./tabs/connect.js?v=${APP_VERSION}`),
  team: () => import(`./tabs/team.js?v=${APP_VERSION}`),
  learning: () => import(`./tabs/learning.js?v=${APP_VERSION}`),
  supervision: () => import(`./tabs/supervision.js?v=${APP_VERSION}`),
  documents: () => import(`./tabs/documents.js?v=${APP_VERSION}`),
  hours: () => import(`./tabs/hours.js?v=${APP_VERSION}`),
};
const comingSoon = () => import(`./tabs/coming-soon.js?v=${APP_VERSION}`);

// Icon per tab (see js/icons.js).
const TAB_ICON = {
  home: 'home', journey: 'route', team: 'users', training: 'school', connect: 'message-heart', learning: 'book', resources: 'link',
  journals: 'books', leave: 'beach', hours: 'clock', supervision: 'user-check', documents: 'file-text',
};
// Home is built in: everyone signed in has it, first in the list.
const HOME = { key: 'home', label: 'Home', enabled: true };

// Admin pages: reached from the ⚙️ button, not the tab bar.
const ADMIN_PAGES = {
  staff: { label: 'People', load: () => import(`./admin/staff.js?v=${APP_VERSION}`), roles: ['admin', 'hr'] },
  training: { label: 'Training content', load: () => import(`./admin/training.js?v=${APP_VERSION}`), roles: ['admin'] },
  hours: { label: 'Hours', load: () => import(`./admin/hours.js?v=${APP_VERSION}`), roles: ['admin'] },
  festival: { label: 'Festival', load: () => import(`./admin/festival.js?v=${APP_VERSION}`), roles: ['admin'] },
};
const canAdmin = () => state.ui.some((r) => r === 'admin' || r === 'hr');

const state = { me: null, roles: [], ui: [], modules: [], visible: [] };
// A Portal manager runs the Portal like an admin (state.ui adds 'admin'), but
// leave and CARE Connect always get the real roles: leave details and the Admin
// team inbox stay with Admin / HR. The database enforces the same rules.
const REAL_ROLE_TABS = ['leave', 'connect', 'home', 'journey'];
const rolesFor = (key) => (REAL_ROLE_TABS.includes(key) ? state.roles : state.ui);

// After an update, a page's new code can meet an OLD saved copy of a shared
// file (browsers keep them up to 10 minutes) and fail to load. So when the
// version changes we refresh the saved copies of every shared file, and if a
// page still fails to load we refresh them again and reload once.
const SHARED = ['auth', 'config', 'connect-data', 'data', 'doc-text', 'icons', 'labels', 'learning-data', 'leave-data',
  'milestones', 'stickers', 'supabase', 'team-card', 'team-data', 'theme', 'training-data', 'training-export',
  'tree-art', 'tree', 'ui', 'safmeds', 'onboarding', 'pet-data', 'pet-scene', 'pet-panel', 'festival', 'badge-art', 'binder-study', 'binder-lessons', 'practice'].map((n) => `js/${n}.js`);
async function freshenCode(force = false) {
  let seen = null;
  try { seen = localStorage.getItem('care_portal_code'); } catch { /* storage blocked */ }
  if (!force && seen === APP_VERSION) return;
  await Promise.all(SHARED.map((f) => fetch(f, { cache: 'reload' }).catch(() => null)));
  try { localStorage.setItem('care_portal_code', APP_VERSION); } catch { /* storage blocked */ }
}
async function loadPage(load) {
  try {
    return await load();
  } catch (e) {
    let tried = null;
    try { tried = sessionStorage.getItem('care_portal_reloaded'); } catch { /* storage blocked */ }
    if (tried !== APP_VERSION) {
      try { sessionStorage.setItem('care_portal_reloaded', APP_VERSION); } catch { /* storage blocked */ }
      await freshenCode(true);
      window.location.reload();
      return new Promise(() => {});   // the page is reloading
    }
    throw e;
  }
}

for (const el of document.querySelectorAll('.app-version')) el.textContent = APP_VERSION;

// New version popup. We read the live version number a few seconds after the
// Portal opens (the browser may have shown a saved older copy), whenever
// someone comes back to it (tab or window), and every 5 minutes; after a push
// it differs, and a small bar offers "Update now". Not shown during an exam.
// Tapping the version number at the bottom checks straight away.
let updateOffered = null;   // the version already offered (Later = don't ask again for it)
let lastCheck = 0;
async function liveVersion() {
  try {
    const r = await fetch(`js/config.js?check=${Date.now()}`, { cache: 'no-store' });
    return r.ok ? (await r.text()).match(/APP_VERSION\s*=\s*['"]([^'"]+)['"]/)?.[1] ?? null : null;
  } catch { return null; }   // offline: try again later
}
async function checkForUpdate() {
  if (document.hidden || Date.now() - lastCheck < 60 * 1000) return;
  lastCheck = Date.now();
  const live = await liveVersion();
  if (!live || live === APP_VERSION || live === updateOffered) return;
  if (document.querySelector('.exam-foot')) return;   // mid-exam: ask after
  updateOffered = live;
  showUpdateBar();
}
for (const el of document.querySelectorAll('.app-version')) {
  el.classList.add('app-version-btn');
  el.title = 'Tap to check for a new version';
  el.addEventListener('click', async () => {
    el.textContent = `${APP_VERSION} · checking…`;
    const live = await liveVersion();
    if (live && live !== APP_VERSION) { el.textContent = APP_VERSION; showUpdateBar(); return; }
    el.textContent = `${APP_VERSION} · ${live ? 'up to date ✓' : 'couldn’t check (offline?)'}`;
    setTimeout(() => { el.textContent = APP_VERSION; }, 3000);
  });
}
function showUpdateBar() {
  if (document.querySelector('.update-bar')) return;
  const bar = document.createElement('div');
  bar.className = 'update-bar';
  bar.setAttribute('role', 'status');
  bar.innerHTML = `${icon('sparkles')}
    <p><strong>A new version of the Portal is ready.</strong><span class="muted small">Save anything you're writing first.</span></p>
    <button type="button" class="primary" data-update>Update now</button>
    <button type="button" data-later>Later</button>`;
  bar.querySelector('[data-later]').addEventListener('click', () => bar.remove());
  bar.querySelector('[data-update]').addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    e.currentTarget.textContent = 'Updating…';
    // Fetch fresh copies first so the reload can't pick up old saved files.
    await Promise.all(['js/app.js', './', ...SHARED].map((f) => fetch(f, { cache: 'reload' }).catch(() => null)));
    window.location.reload();
  });
  document.body.append(bar);
}
document.addEventListener('visibilitychange', checkForUpdate);
window.addEventListener('focus', checkForUpdate);
window.addEventListener('online', checkForUpdate);
setTimeout(checkForUpdate, 4000);
setInterval(checkForUpdate, 5 * 60 * 1000);

// Colour mode button(s): Auto → Light → Dark.
function drawThemeButtons() {
  const c = theme.getChoice();
  for (const b of document.querySelectorAll('.theme-btn')) {
    b.innerHTML = `${icon(theme.iconName(c))}<span>${theme.label(c)}</span>`;
    b.title = `Colour mode: ${theme.label(c)}. Tap to change.`;
  }
}
theme.apply();
applyRemembered();   // festival colours, lights and snow from the last visit (Portal 085)
drawThemeButtons();
for (const b of document.querySelectorAll('.theme-btn')) {
  b.addEventListener('click', () => { theme.setChoice(theme.next(theme.getChoice())); drawThemeButtons(); });
}

// ---------------------------------------------------------------------------
// Start-up
// ---------------------------------------------------------------------------
async function boot() {
  if (!isConfigured()) return showView('view-setup');
  await freshenCode();

  supa.auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') showSetPassword('Choose a new password');
    if (event === 'SIGNED_OUT') { clearOnSignOut(); clearBadgeArt(); applyRemembered(); showView('view-login'); }
  });

  if (signinLink) return showLinkView();

  const user = await currentUser();
  if (!user) {
    if (linkError) setMessage($('#login-msg'), 'That sign-in link has expired or was already used. Please ask your admin for a new one.', 'error');
    return showView('view-login');
  }

  if (arrivedVia === 'invite') return showSetPassword('Welcome! Choose your password');
  if (arrivedVia === 'recovery') return showSetPassword('Choose a new password');

  await enterApp(user);
}

async function enterApp(user) {
  // Logins made by an admin start with a temporary password.
  if (user.user_metadata?.must_change_password) return showSetPassword('Welcome! Please choose your own password');

  showView('view-loading');
  try {
    state.me = await loadMe(user.id);
    if (!state.me) {
      $('#unlinked-email').textContent = user.email;
      return showView('view-unlinked');
    }
    [state.roles, state.modules] = await Promise.all([loadRoles(state.me.id), loadModules()]);
    state.ui = state.roles.includes('manager') && !state.roles.includes('admin') ? [...state.roles, 'admin'] : state.roles;
  } catch (e) {
    $('#load-error').textContent = e.message || String(e);
    return showView('view-error');
  }

  const isAdmin = state.ui.includes('admin');
  state.visible = state.modules.filter(
    (m) => (m.enabled && m.roles.some((r) => state.roles.includes(r))) || isAdmin,
  );

  $('#who').textContent = state.me.nickname || state.me.full_name;
  $('#who-roles').textContent = rolesText(state.roles);
  $('#admin-btn').hidden = !canAdmin();
  renderNav();
  showView('view-app');
  await Promise.race([Promise.all([loadFestival(), loadBadgeArt()]), new Promise((r) => setTimeout(r, 1500))]);   // Portal 085 + 086: never holds sign-in for long
  route();
  checkDot(true);
  checkSvDot(true);
}

// ---------------------------------------------------------------------------
// The red dot on the CARE Connect tab (Portal 058): new board news (badges,
// kudos) or something new in your inbox since you last opened CARE Connect.
// Checked on start, when you move between tabs (at most once a minute) and
// when you come back to the Portal. Opening CARE Connect clears it.
// ---------------------------------------------------------------------------
let dotAt = 0;
async function checkDot(force = false) {
  if (!state.me || !state.visible.some((m) => m.key === 'connect')) return;
  if (!force && Date.now() - dotAt < 60000) return;
  dotAt = Date.now();
  let n = { board: 0, inbox: 0 };
  try {
    const { connectDot } = await import('./connect-data.js');
    n = await connectDot();
  } catch { return; }   // not on Portal 058 yet: no dot
  const onConnect = window.location.hash.startsWith('#/connect');
  setDot(!onConnect && (n?.board > 0 || n?.inbox > 0), n);
}
function setDot(on, n = {}) {
  const what = [n.board ? 'new on the CARE board' : '', n.inbox ? 'new in your inbox' : ''].filter(Boolean).join(' and ');
  setTabDot('connect', on, `Something ${what}`);
}
function setTabDot(key, on, text) {
  const a = document.querySelector(`#tabs a[data-key="${key}"]`);
  if (!a) return;
  a.querySelector('.tab-dot')?.remove();
  if (!on) return;
  a.insertAdjacentHTML('beforeend', `<span class="tab-dot" role="img" aria-label="${esc(text)}" title="${esc(text)}"></span>`);
}
// Red dots for things waiting for you (Portal 088, 097, 101). Supervision tab: QCD scores to
// Accept, yearly review / supervisor / office evaluation to sign, and (December only) the
// year-end reflection; ABAT hours / roadmap items for their contracted supervisor to
// confirm (Portal 101). Reports & Forms tab: incident reports waiting for your review
// (supervisors). They stay until the thing is done (opening the tab does not clear them).
// The counts go to window.careTodo + a 'todo-changed' event so tabs can show dots inside.
let svDotAt = 0;
const SV_KEYS = ['qcd', 'review', 'reflection', 'sup_eval', 'office', 'abat_hours', 'abat_roadmap'];
async function checkSvDot(force = false) {
  if (!state.me) return;
  if (!force && Date.now() - svDotAt < 60000) return;
  svDotAt = Date.now();
  let n = null;
  try {
    const { data, error } = await supa.rpc('my_todo');
    if (!error) n = data || {};
    else {                                   // not on Portal 097 yet: QCD dot only (Portal 088)
      const r = await supa.rpc('sv_accept_count');
      if (r.error) return;
      n = { qcd: Number(r.data) || 0 };
    }
  } catch { return; }
  window.careTodo = n;
  window.dispatchEvent(new CustomEvent('todo-changed', { detail: n }));
  const sv = SV_KEYS.reduce((a, k) => a + (Number(n[k]) || 0), 0);
  setTabDot('supervision', sv > 0, `Waiting for you: ${todoText(n)}`);
  const inc = Number(n.incidents) || 0;
  setTabDot('documents', inc > 0, `${inc} incident report${inc === 1 ? '' : 's'} waiting for your review`);
}
function todoText(n) {
  const s = (k, one, many) => (n[k] > 0 ? (n[k] === 1 ? one : `${n[k]} ${many}`) : '');
  return [s('qcd', 'QCD score to accept', 'QCD scores to accept'), s('review', 'yearly review to sign', 'yearly reviews to sign'),
    n.reflection > 0 ? 'year-end reflection to submit' : '', s('sup_eval', 'supervisor evaluation to sign', 'supervisor evaluations to sign'),
    s('office', 'office evaluation to sign', 'office evaluations to sign'),
    s('abat_hours', 'ABAT supervision entry to confirm', 'ABAT supervision entries to confirm'), s('abat_roadmap', 'ABAT roadmap item to confirm', 'ABAT roadmap items to confirm')].filter(Boolean).join(', ');
}
window.addEventListener('sv-accept-changed', () => checkSvDot(true));
window.addEventListener('todo-refresh', () => checkSvDot(true));   // a tab finished something
window.addEventListener('connect-seen', () => setDot(false));
window.addEventListener('hashchange', () => { checkDot(); checkSvDot(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { checkDot(); checkSvDot(); } });

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------
function renderNav() {
  $('#tabs').innerHTML = [HOME, ...state.visible]
    .map((m) => `<a href="#/${esc(m.key)}" data-key="${esc(m.key)}"${m.enabled ? '' : ' class="preview" title="Hidden from staff (admin preview)"'}>${icon(TAB_ICON[m.key] ?? 'sparkles')}<span>${esc(m.label)}</span>${m.enabled ? '' : ' <small>hidden</small>'}</a>`)
    .join('');
}

async function route() {
  if (!state.me) return;
  const want = window.location.hash.startsWith('#/') ? window.location.hash.slice(2) : '';
  const panel = $('#panel');
  $('#page-scroll').scrollTop = 0;   // a new tab starts at the top

  if (want.startsWith('admin/')) {
    const page = ADMIN_PAGES[want.slice(6)];
    if (page && state.ui.some((r) => page.roles.includes(r))) {
      for (const a of document.querySelectorAll('#tabs a')) a.removeAttribute('aria-current');
      $('#admin-btn').setAttribute('aria-current', 'page');
      const key = want.slice(6);
      const mine = Object.entries(ADMIN_PAGES).filter(([, pg]) => state.ui.some((r) => pg.roles.includes(r)));
      panel.innerHTML = `${mine.length > 1 ? `<nav class="subnav" aria-label="Admin pages">${mine.map(([k, pg]) =>
        `<a href="#/admin/${k}"${k === key ? ' aria-current="page"' : ''}>${esc(pg.label)}</a>`).join('')}</nav>` : ''}
        <div id="admin-page"><p class="muted">Loading…</p></div>`;
      try {
        const mod = await loadPage(page.load);
        await mod.render(panel.querySelector('#admin-page'), { me: state.me, roles: state.ui });
      } catch (e) {
        panel.querySelector('#admin-page').innerHTML = `<p class="error">This page didn't load. Please refresh (Cmd+Shift+R). ${esc(e.message)}</p>`;
      }
      return;
    }
  }
  $('#admin-btn').removeAttribute('aria-current');

  const module = want === 'home' || !want ? HOME : (state.visible.find((m) => m.key === want) || HOME);
  markTab(module);
  for (const a of document.querySelectorAll('#tabs a')) {
    a.toggleAttribute('aria-current', a.dataset.key === module.key);
  }
  panel.innerHTML = '<p class="muted">Loading…</p>';
  try {
    const mod = await loadPage(TABS[module.key] || comingSoon);
    await mod.render(panel, { me: state.me, roles: rolesFor(module.key), module, visible: state.visible, canAdmin: canAdmin(), menuTabs: menuTabs() });
  } catch (e) {
    panel.innerHTML = `<section class="card"><p class="error">This page didn't load. Please refresh (Cmd+Shift+R).</p><p class="muted small">${esc(e.message)}</p></section>`;
  }
}

window.addEventListener('hashchange', route);

// Explorer badge (Portal 060): tell the Portal the first time each tab opens
// (once per tab per visit; stops once the badge is earned). Only real tabs in
// my menu count, not admin previews of hidden tabs.
const tabsSent = new Set();
let explorerDone = false;
const menuTabs = () => [HOME, ...state.visible].filter((m) => m.enabled).map((m) => m.key);
async function markTab(module) {
  if (explorerDone || !module.enabled || tabsSent.has(module.key)) return;
  tabsSent.add(module.key);
  try {
    const { tabSeen } = await import('./team-data.js');
    const r = await tabSeen(module.key, menuTabs());
    if (r?.done) explorerDone = true;
  } catch { tabsSent.delete(module.key); }   // e.g. SQL not run yet: try again next time
}

// ---------------------------------------------------------------------------
// Forms
// ---------------------------------------------------------------------------
$('#login-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const msg = $('#login-msg');
  const btn = ev.submitter;
  btn.disabled = true;
  setMessage(msg, '');
  try {
    await signIn($('#login-email').value, $('#login-password').value);
    await enterApp(await currentUser());
  } catch (e) {
    setMessage(msg, e.message, 'error');
  } finally {
    btn.disabled = false;
  }
});

$('#forgot-btn').addEventListener('click', async () => {
  const msg = $('#login-msg');
  const email = $('#login-email').value;
  if (!email) return setMessage(msg, 'Type your email above first, then tap "Forgot password".', 'error');
  try {
    await sendPasswordReset(email);
    setMessage(msg, 'If that email has an account, a reset link is on its way.', 'ok');
  } catch (e) {
    setMessage(msg, e.message, 'error');
  }
});

// A sign-in link from an admin: one tap on Continue uses it (only once), then
// the person chooses their password. The screen is built here (not in
// index.html) so an old saved copy of index.html can't break it.
function showLinkView() {
  let view = document.getElementById('view-link');
  if (!view) {
    view = document.createElement('main');
    view.id = 'view-link';
    view.className = 'center';
    view.setAttribute('data-view', '');
    view.innerHTML = `
      <section class="card narrow login-card">
        <img src="assets/care-logo.png" alt="CARE" class="login-logo">
        <h1 id="link-heading"></h1>
        <p class="muted" id="link-text"></p>
        <button type="button" id="link-go" class="primary">Continue</button>
        <p id="link-msg" class="msg" role="status" hidden></p>
      </section>`;
    document.body.prepend(view);
    view.querySelector('#link-go').addEventListener('click', useLink);
  }
  const invite = signinLink.kind === 'invite';
  $('#link-heading').textContent = invite ? 'Welcome to the CARE Portal' : 'Choose a new password';
  $('#link-text').textContent = invite ? 'Tap Continue to choose your password.' : 'Tap Continue to set a new password for your account.';
  setMessage($('#link-msg'), '');
  showView('view-link');
}
async function useLink(ev) {
  const btn = ev.currentTarget;
  btn.disabled = true;
  const { error } = await supa.auth.verifyOtp({ token_hash: signinLink.token, type: signinLink.kind });
  if (error) {
    btn.disabled = false;
    return setMessage($('#link-msg'), 'This link has expired or was already used. Please ask your admin for a new one.', 'error');
  }
  showSetPassword(signinLink.kind === 'invite' ? 'Welcome! Choose your password' : 'Choose a new password');
}

function showSetPassword(heading) {
  $('#setpw-heading').textContent = heading;
  $('#setpw-form').reset();
  setMessage($('#setpw-msg'), '');
  showView('view-set-password');
}

$('#setpw-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const msg = $('#setpw-msg');
  const pw = $('#setpw-password').value;
  if (pw !== $('#setpw-confirm').value) return setMessage(msg, 'The two passwords do not match.', 'error');
  try {
    const user = await setPassword(pw);
    history.replaceState(null, '', window.location.pathname);
    await enterApp(user);
  } catch (e) {
    setMessage(msg, e.message, 'error');
  }
});

$('#change-pw-btn').addEventListener('click', () => showSetPassword('Change your password'));
// Cancel goes back to the app if it's loaded; otherwise (first sign-in) it signs out.
$('#setpw-cancel').addEventListener('click', () => (state.me && $('#tabs').childElementCount ? showView('view-app') : signOut()));
for (const b of document.querySelectorAll('.signout-btn')) b.addEventListener('click', signOut);
$('#retry-btn').addEventListener('click', boot);

boot();
