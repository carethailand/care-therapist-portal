// Festival theme (Portal 085): Admin switches the whole Portal into a festival look.
//   * Colours (light + dark), a string of twinkle lights under the tab bar, gentle snow,
//     a faint tree behind the cards, and a greeting card on Home.
//   * Same for everyone. Admin sets it in ⚙️ Admin → Festival (on / off / by dates).
//   * Lights and snow are drawn here (no pictures). The tree is licensed art: it lives only
//     in the private pet-art store, folder decor/ (SAFEGUARDS 15), and shows after sign-in.
//   * Each person can set the look on their own device (browser storage only): Full, Calm
//     (no moving snow, no blinking, no blur: saves battery) or Off (the normal look).
//   * The last settings are remembered on the device, so the sign-in page can show the
//     colours, lights and snow too (it can't read the database before sign-in).
import { supa } from './supabase.js';
import { todayLocal, esc } from './ui.js';
import { icon } from './icons.js';

const CACHE_KEY = 'care_portal_festival';
const MODE_KEY = 'care_portal_festival_mode';   // 'full' | 'calm' | 'off'
const BUCKET = 'pet-art';
const CREDIT = 'Tree picture: Designed by Freepik';

// Add a festival here (and its colours in app.css) to offer it in ⚙️ Admin → Festival.
export const THEMES = {
  christmas: { name: 'Christmas and New Year', art: 'decor/xmas_web_tree.png' },
};

const BULB = ['#ff4d5e', '#ffc93c', '#4fe08a', '#5cc4ff', '#ff8ad8'];   // same bulbs as the pet's lights

const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode: still works for now */ } };

let row = null;        // the saved settings (or null)
let artUrl = null;     // short-lived link to the tree picture
let signedIn = false;

export const festivalOn = (r = row, today = todayLocal()) => {
  if (!r || !THEMES[r.theme]) return false;
  if (r.mode === 'on') return true;
  if (r.mode === 'dates') return !!(r.starts_on && r.ends_on && String(r.starts_on).slice(0, 10) <= today && today <= String(r.ends_on).slice(0, 10));
  return false;
};

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// This device's choice. A device that asks for less motion starts on Calm.
export const deviceMode = () => { const v = get(MODE_KEY); return v === 'full' || v === 'calm' || v === 'off' ? v : reduced() ? 'calm' : 'full'; };
const NEXT = { full: 'calm', calm: 'off', off: 'full' };
const MODE_LABEL = { full: 'Full', calm: 'Calm', off: 'Off' };
const MODE_HELP = {
  full: 'Full festival look: snow and blinking lights. Tap for Calm.',
  calm: 'Calm: colours, tree and still lights, no snow or blinking (saves battery). Tap for Off.',
  off: 'Festival look is off on this device (the normal look). Tap for Full.',
};
function cycleMode() { const m = deviceMode(); set(MODE_KEY, reduced() && NEXT[m] === 'full' ? 'calm' : NEXT[m]); paint(); }

// ---- the settings --------------------------------------------------------------
export async function fetchFestival() {
  const { data, error } = await supa.from('site_festival').select('*').eq('id', 1).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

export async function saveFestival(v) {
  const { error } = await supa.rpc('site_festival_set', {
    p_theme: v.theme, p_mode: v.mode, p_starts_on: v.starts_on || null, p_ends_on: v.ends_on || null,
    p_banner: v.banner, p_banner_sub: v.banner_sub, p_snow: !!v.snow, p_lights: !!v.lights, p_art: !!v.art,
  });
  if (error) throw new Error(error.message);
  await loadFestival();
}

// Called after sign-in (and after Admin saves): read the row, remember it, paint.
export async function loadFestival() {
  signedIn = true;
  try {
    row = await fetchFestival();
    if (row) set(CACHE_KEY, JSON.stringify(row));
  } catch { /* Portal 085 not run yet, or offline: keep what the device remembers */ }
  artUrl = null;
  if (festivalOn() && row?.art) {
    try {
      const { data } = await supa.storage.from(BUCKET).createSignedUrl(THEMES[row.theme].art, 3600);
      artUrl = data?.signedUrl || null;
    } catch { /* picture not uploaded yet: the theme still works without it */ }
  }
  paint();
}

// Before sign-in: the colours, lights and snow from the last visit.
export function applyRemembered() {
  try { row = JSON.parse(get(CACHE_KEY) || 'null'); } catch { row = null; }
  paint();
}

export function clearOnSignOut() { signedIn = false; artUrl = null; paint(); }

// ---- the Home greeting -----------------------------------------------------------
export function festivalBanner() {
  if (!festivalOn() || deviceMode() === 'off' || !row?.banner) return '';
  return `<article class="card fest-banner"><p class="fest-banner-title">${esc(row.banner)}</p>${row.banner_sub ? `<p class="muted small">${esc(row.banner_sub)}</p>` : ''}</article>`;
}

// ---- painting --------------------------------------------------------------------
const root = document.documentElement;
let lightsEl = null, artEl = null, creditEl = null, snowBtn = null, canvas = null, raf = 0, flakes = [];

function paint() {
  const on = festivalOn();
  const mode = deviceMode();
  if (!on) { delete root.dataset.festival; delete root.dataset.festivalMotion; teardown(); drawModeButton(false); return; }
  drawModeButton(signedIn);
  if (mode === 'off') { delete root.dataset.festival; delete root.dataset.festivalMotion; teardownArt(); return; }
  root.dataset.festival = row.theme;
  root.dataset.festivalMotion = mode === 'full' ? 'full' : 'calm';
  drawLights(row.lights !== false);
  drawArt(signedIn && row.art !== false && artUrl);
  startSnow(row.snow !== false && mode === 'full');
}

function teardownArt() {
  lightsEl?.remove(); lightsEl = null;
  artEl?.remove(); artEl = null;
  creditEl?.remove(); creditEl = null;
  stopSnow();
}
function teardown() { teardownArt(); snowBtn?.remove(); snowBtn = null; }

// Twinkle lights: a drooping string just under the tab bar (or the top of the page when signed out).
function drawLights(show) {
  if (!show) { lightsEl?.remove(); lightsEl = null; return; }
  if (!lightsEl) {
    lightsEl = document.createElement('div');
    lightsEl.id = 'fest-lights';
    lightsEl.setAttribute('aria-hidden', 'true');
    document.body.append(lightsEl);
  }
  const W = Math.max(320, window.innerWidth), step = W < 600 ? 34 : 44, n = Math.ceil(W / step), sag = 9;
  let wire = '', bulbs = '';
  for (let i = 0; i < n; i++) {
    const x0 = i * step, xm = x0 + step / 2, x1 = x0 + step, c = BULB[i % BULB.length];
    wire += `M${x0} 2Q${xm} ${2 + 2 * sag} ${x1} 2`;
    bulbs += `<g class="fest-bulb" style="color:${c};animation-delay:${((i * 37) % 260) / 100}s"><rect x="${xm - 1.6}" y="${sag + 1}" width="3.2" height="3" rx="1" fill="#6b7b86"/><ellipse cx="${xm}" cy="${sag + 8}" rx="3.6" ry="5" fill="currentColor"/></g>`;
  }
  lightsEl.innerHTML = `<svg width="${n * step}" height="28" viewBox="0 0 ${n * step} 28"><path d="${wire}" fill="none" stroke="#7c8e99" stroke-width="1"/>${bulbs}</svg>`;
  placeLights();
  requestAnimationFrame(placeLights);
}

function placeLights() {
  if (!lightsEl) return;
  const tabs = document.getElementById('tabs');
  const top = document.querySelector('.topbar');
  const shown = tabs && tabs.offsetParent !== null;
  let y = 0;
  if (shown) {
    const t = tabs.getBoundingClientRect();
    // On a computer the tabs are a rail down the left: hang the lights under the top bar instead.
    y = t.width < window.innerWidth * 0.6 && top ? top.getBoundingClientRect().bottom : t.bottom;
  }
  lightsEl.style.top = `${Math.round(y)}px`;
}
window.addEventListener('resize', () => { if (lightsEl) { drawLights(true); } });
window.addEventListener('hashchange', () => setTimeout(placeLights, 60));
// The top bar can change height after the page loads (fonts, wrapping, phones): follow it.
if (window.ResizeObserver) {
  const ro = new ResizeObserver(() => placeLights());
  const watch = () => { for (const el of [document.querySelector('.topbar'), document.getElementById('tabs')]) if (el) ro.observe(el); };
  watch(); window.addEventListener('load', watch);
}

// The tree: behind the cards, bottom right.
function drawArt(url) {
  if (!url) { artEl?.remove(); artEl = null; creditEl?.remove(); creditEl = null; return; }
  if (!artEl) {
    artEl = document.createElement('img');
    artEl.id = 'fest-art'; artEl.alt = ''; artEl.setAttribute('aria-hidden', 'true'); artEl.draggable = false;
    document.body.prepend(artEl);
  }
  if (artEl.src !== url) artEl.src = url;
  if (!creditEl) {
    const foot = document.querySelector('#view-app footer');
    if (foot) { creditEl = document.createElement('p'); creditEl.className = 'muted small fest-credit'; creditEl.textContent = CREDIT; foot.before(creditEl); }
  }
}

// A small switch next to the colour-mode button: Full / Calm / Off, for this device only.
function drawModeButton(show) {
  if (!show) { snowBtn?.remove(); snowBtn = null; return; }
  if (!snowBtn) {
    const anchor = document.getElementById('theme-btn');
    if (!anchor) return;
    snowBtn = document.createElement('button');
    snowBtn.type = 'button'; snowBtn.className = 'snow-btn';   // not .theme-btn: app.js rewrites every .theme-btn as the colour-mode button
    snowBtn.addEventListener('click', cycleMode);
    anchor.after(snowBtn);
  }
  const m = deviceMode();
  snowBtn.innerHTML = `${icon('sparkles')}<span>Festival: ${MODE_LABEL[m]}</span>`;
  snowBtn.title = MODE_HELP[m];
  snowBtn.setAttribute('aria-label', `Festival look: ${MODE_LABEL[m]}. ${MODE_HELP[m]}`);
}

// Gentle snow on a canvas that never takes clicks.
function stopSnow() {
  cancelAnimationFrame(raf); raf = 0; flakes = [];
  canvas?.remove(); canvas = null;
}
function startSnow(want) {
  if (!want) { stopSnow(); return; }
  if (canvas) return;
  canvas = document.createElement('canvas');
  canvas.id = 'fest-snow'; canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  const ctx = canvas.getContext('2d');
  let w = 0, h = 0;
  const size = () => {
    const d = Math.min(2, window.devicePixelRatio || 1);
    w = window.innerWidth; h = window.innerHeight;
    canvas.width = w * d; canvas.height = h * d;
    ctx.setTransform(d, 0, 0, d, 0, 0);
  };
  size();
  window.addEventListener('resize', size);
  const count = Math.min(70, Math.round(w / 20));
  flakes = Array.from({ length: count }, () => ({
    x: Math.random() * w, y: Math.random() * h, r: 1.2 + Math.random() * 2.6,
    vy: 0.25 + Math.random() * 0.6, ph: Math.random() * 6.28, sw: 0.3 + Math.random() * 0.7,
  }));
  const tick = () => {
    raf = requestAnimationFrame(tick);
    if (document.hidden) return;
    ctx.clearRect(0, 0, w, h);
    const dark = root.dataset.theme === 'dark';
    ctx.fillStyle = dark ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.95)';
    ctx.strokeStyle = 'rgba(90,120,140,.35)';
    for (const f of flakes) {
      f.y += f.vy; f.ph += 0.01; f.x += Math.sin(f.ph) * f.sw;
      if (f.y > h + 6) { f.y = -6; f.x = Math.random() * w; }
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.283); ctx.fill();
      if (!dark) ctx.stroke();
    }
  };
  tick();
}
