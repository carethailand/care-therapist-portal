// Team pet scene (Portal Q49). Ported from the approved mock (pet4: garden
// "season6", the fireplace room "inside", and tricks.js).
//
// This file is CODE ONLY. Every licensed picture (the cat's poses, the trick
// poses, the garden and room pictures, the room gifts) is passed in from the
// private "pet-art" store through short-lived links (SAFEGUARDS 15).
//
// makeScene('out' | 'in', art, opt) draws one place and runs the pet there.
//   art: { links: { 'scene/room.jpg': url, … }, cat: {pet, walker}, tricks: {…} }
//   opt: { still, onMsg(text), onGo(place), onTrickTap(key), onGiftTap(key),
//          comeIn(), leftAgain() }
// "still" (phones, reduced motion): the picture stands still and only moves
// after a tap, a treat or a trick, then stops again.
const NS = 'http://www.w3.org/2000/svg';
let seq = 0;

// Seasons in Thailand → which garden picture (mock names kept inside).
export const SEASON_PIC = { summer: 'scene/garden-hot.jpg', autumn: 'scene/garden-rainy.jpg', winter: 'scene/garden-cool.jpg' };
const FLOWERS = [['flower-1', 40, 618, 60, 78], ['flower-5', 772, 596, 34, 63], ['flower-1', 688, 652, 44, 57], ['flower-5', 418, 694, 30, 56], ['flower-1', 556, 700, 36, 47]];
// Q97 (Songg): the winter picture has snowflakes painted in that just hang there. These flat patches
// (the picture's own sky and mountain colours) cover them; moving snow falls only when it's chosen (setWeather).
const NO_FLAKES = `<g data-r="noFlakes" style="display:none" pointer-events="none"><g fill="#d2e8f7"><rect x="34" y="250" width="84" height="92"/><circle cx="195.5" cy="283" r="14"/><circle cx="391.5" cy="258" r="14"/><rect x="843" y="188" width="84" height="92"/></g>
<g fill="#aad7f6"><path d="M842 243.5 Q887 266 928 300 V312 H842Z"/><circle cx="714" cy="309" r="14"/><circle cx="49" cy="494.5" r="14"/><circle cx="938.5" cy="587" r="11"/><rect x="844" y="490" width="54" height="60"/></g></g>`;
const DOOR = { summer: [604, 600, 76, 150], autumn: [586, 600, 76, 150], winter: [589, 627, 76, 150] };
const GLOW = { summer: [254, 539, 182, 50, 633, 476], autumn: [236, 539, 181, 50, 614, 476], winter: [241, 566, 180, 49, 620, 503] };
// Q56: chimney smoke while the fire is lit (afternoon, evening, night). Top-centre of the chimney cap per picture.
const CHIM = { summer: [316, 318], autumn: [297, 320], winter: [302, 346] };
// Flat wavy smoke ribbon (Songg's chosen style): thin at the chimney, wider as it rises, curling to a point
// at the top, with two small grey curve marks. Built from a wavy centre line; two wisps take turns.
function smokeWisp(H, flip) {
  const N = 60, L = [], Rt = [];
  const c = (t) => [flip * ((3 + 24 * t) * Math.sin(Math.PI * 3 * t - 0.5) + 14 * Math.pow(t, 3)), -H * t];   // wavy centre line
  const at = (t) => {   // point, width and sideways direction (so the ribbon keeps its width round the bends)
    const [x, y] = c(t), [x1, y1] = c(Math.max(0, t - 0.01)), [x2, y2] = c(Math.min(1, t + 0.01));
    const dx = x2 - x1, dy = y2 - y1, n = Math.hypot(dx, dy) || 1;
    return [x, y, (2 + 15 * Math.pow(t, 0.6)) * (1 - Math.pow(t, 4)), -dy / n, dx / n];
  };
  for (let i = 0; i <= N; i++) { const [x, y, w, nx, ny] = at(i / N); L.push([x - nx * w, y - ny * w]); Rt.push([x + nx * w, y + ny * w]); }
  const f1 = (v) => v.toFixed(1);
  const sm = (a) => {   // smooth curve through the points (no corners)
    let d = `M${f1(a[0][0])},${f1(a[0][1])}`;
    for (let i = 1; i < a.length - 1; i++) d += ` Q${f1(a[i][0])},${f1(a[i][1])} ${f1((a[i][0] + a[i + 1][0]) / 2)},${f1((a[i][1] + a[i + 1][1]) / 2)}`;
    const z = a[a.length - 1];
    return `${d} L${f1(z[0])},${f1(z[1])}`;
  };
  const mark = (t0, t1, side) => {
    const pts = [];
    for (let i = 0; i <= 10; i++) { const [x, y, w, nx, ny] = at(t0 + (t1 - t0) * i / 10); pts.push([x + side * nx * w * 0.5, y + side * ny * w * 0.5]); }
    return `<path d="${sm(pts)}" fill="none" stroke="#cdc5bb" stroke-width="2.2" stroke-linecap="round"/>`;
  };
  return `<path d="${sm(L.concat(Rt.reverse()))} Z" fill="#f7f4ef" stroke="#cdc5bb" stroke-width="1.2" stroke-linejoin="round"/>`
    + mark(0.3, 0.46, -flip) + mark(0.6, 0.74, flip);
}
// Three wisps, one starting every 2.4 s, so the smoke flows without gaps.
const SMOKE = `<g data-r="smoke" pointer-events="none" style="display:none"><g data-r="smokeAt">${
  [[1, 0], [-1, -2.4], [1, -4.8]].map(([f, d]) => `<g class="pet-smoke" style="animation-delay:${d}s">${smokeWisp(100, f)}</g>`).join('')}</g></g>`;
// Garden light per time of day: [colour, strength, window glow, blend]. Q55: same colours as the
// room's light (LT below; the room is the main one), a little softer outside so the garden stays bright.
// Q59 (Songg): morning garden has no colour at all, like the garden seen through the room's window.
const TOD = { morning: ['#fff4e2', 0, 0, 'multiply'], afternoon: ['#ffb347', 0.22, 0, 'multiply'],
  evening: ['#e0705a', 0.30, 0.6, 'multiply'], night: ['#000', 0, 1, 'normal'] };
const FGY = { summer: 706, autumn: 706, winter: 733 };
// Room gift spots (one gift per spot), from the approved mock.
const GIFT_SPOTS = {
  room_books: [544, 148, 113.3, 70], room_frame: [665.3, 108.7, 89.3, 109.3], room_bluevase: [500, 256, 86.7, 130.7],
  room_smallvase: [632, 339.3, 46.7, 47.3], room_pilea: [717.3, 277.3, 125.3, 109.3], room_pillow: [278.7, 489.3, 135.3, 111.3],
  room_plant: [42.7, 340, 193.3, 402], room_rug: [160, 704, 710, 96.7],
};
// Christmas twinkle lights (Q51): drawn here, no picture needed. Each string hangs from
// these points and droops between them (sag). The tree shares the big plant's corner.
const LIGHTS = {
  inside: [{ pts: [[112, 128], [214, 128], [316, 128], [420, 128]], sag: 26 }, { pts: [[486, 394], [610, 394], [734, 394], [858, 394]], sag: 30 }],
  // garden: under the left roof edge, then up and down the peaked roof (cool-season house;
  // the other seasons' house sits a little off, so the lights move with the door, see setEnv)
  garden: [{ pts: [[205, 528], [289, 530], [373, 530], [458, 528]], sag: 10 }, { pts: [[452, 524], [534, 442], [615, 362], [697, 433], [780, 504]], sag: 5 }],
};
const BULB = ['#ff4d5e', '#ffc93c', '#4fe08a', '#5cc4ff', '#ff8ad8'];
// Christmas pictures (private pet-art store, decor/…): [file, x, y, width, height]. Each picture
// stands on the bottom of its box. Room + tree boxes are in the room's units; garden boxes are
// for the cool-season house and move with it in the other seasons (see setEnv).
const XMAS = {
  room: [['xmas_bows', 512, 226, 276, 46], ['xmas_stocking_red', 494, 402, 46, 80], ['xmas_stocking_gold', 634, 402, 42, 84], ['xmas_stocking_green', 766, 402, 52, 78]],
  tree: [['xmas_tree', -44, 224, 352, 520], ['xmas_present_yellow', 18, 676, 84, 84], ['xmas_present_red', 178, 674, 60, 90], ['xmas_present_green', 108, 708, 44, 60]],
  garden: [['xmas_gtree_1', 29, 451, 138, 183], ['xmas_gtree_2', 804, 464, 84, 168], ['xmas_wreath', 600, 636, 54, 52], ['xmas_snowman', 108, 560, 68, 94]],
};
export const XMAS_FILES = [...new Set(Object.values(XMAS).flat().map((a) => `decor/${a[0]}.png`))];
// New Year fireworks (Q54): [x, y, size, seconds per burst, start offset], in the garden's
// units. They sit in the open sky, clear of the house and the Garden/Inside buttons; the
// two on the right also show through the room's window.
const NY_FW = [[110, 420, 58, 3.4, 0], [205, 368, 40, 4.1, -1.3], [880, 500, 60, 3.8, -2.2], [935, 418, 42, 4.6, -0.7]];
// Moving fire (Q54): the room picture's own fire is painted out (prepRoom), then flames are
// drawn on top in the picture's colours and flicker (CSS .pet-flame).
// Room units; the flames stand on the hearth at (656, 581).
const FIRE = `<g data-r="fire" pointer-events="none">
<g transform="translate(656 581.5)">
<path class="pet-flame" style="animation-duration:1.15s" d="M-38 0 C-44 -16 -36 -30 -30 -48 C-24 -34 -14 -28 -12 -12 C-11 -4 -16 0 -20 0 Z" fill="#df8035"/>
<path class="pet-flame" style="animation-duration:.95s;animation-delay:-.3s" d="M14 0 C16 -14 26 -22 30 -42 C38 -28 42 -14 38 -2 C36 0 34 0 30 0 Z" fill="#df8035"/>
<path class="pet-flame" style="animation-duration:1.3s;animation-delay:-.6s" d="M-30 0 C-40 -22 -20 -36 -14 -56 C-8 -44 -4 -46 2 -72 C10 -50 26 -42 30 -20 C33 -8 26 0 18 0 Z" fill="#e9843a"/>
<path class="pet-flame" style="animation-duration:.85s;animation-delay:-.2s" d="M-20 0 C-26 -14 -14 -24 -8 -40 C-4 -28 4 -30 8 -44 C14 -28 22 -18 20 -6 C19 -1 14 0 10 0 Z" fill="#fab556"/>
<path class="pet-flame" style="animation-duration:.7s;animation-delay:-.4s" d="M-6 0 C-10 -8 -4 -14 0 -22 C4 -14 9 -8 6 0 Z" fill="#fdd98a"/>
</g></g>`;
// Where the pet walks for each trick.
const TRICK_GO = { box: [[625, 786]], yarn: [[120, 808]], mat: [[600, 800]], plant: [[210, 782]] };

const mk = (t, a = {}, p = null) => {
  const e = document.createElementNS(NS, t);
  for (const k in a) e.setAttribute(k, a[k]);
  if (p) p.appendChild(e);
  return e;
};
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

// Read one drawing from the art store as SVG nodes (never as page HTML).
// Ids get a per-scene prefix so two scenes on one page don't clash.
function importG(str, P) {
  for (const [, id] of [...str.matchAll(/\bid="([^"]+)"/g)]) {
    str = str.split(`id="${id}"`).join(`id="${P}${id}"`).split(`url(#${id})`).join(`url(#${P}${id})`).split(`href="#${id}"`).join(`href="#${P}${id}"`);
  }
  const doc = new DOMParser().parseFromString(`<svg xmlns="${NS}">${str}</svg>`, 'image/svg+xml');
  if (doc.querySelector('parsererror')) throw new Error('Pet art could not be read.');
  for (const el of doc.querySelectorAll('script,foreignObject,iframe,image,use')) el.remove();
  for (const el of doc.querySelectorAll('*')) {
    for (const a of [...el.attributes]) if (/^on/i.test(a.name) || /href$/i.test(a.name)) el.removeAttribute(a.name);
  }
  const g = document.importNode(doc.documentElement.firstElementChild, true);
  g.removeAttribute('id');
  return g;
}

function sceneMarkup(IN, P) {
  const dish = `<g data-r="dish" style="opacity:0;transition:opacity .5s"><g data-r="dishIn"><ellipse cx="725" cy="747" rx="42" ry="6" fill="#000" opacity=".13"/><rect x="695" y="728" width="6" height="18" rx="2" fill="#B98760"/><rect x="749" y="728" width="6" height="18" rx="2" fill="#B98760"/><rect x="688" y="724" width="74" height="7" rx="3" fill="#C99A73"/><path d="M693 701 H757 Q753 726 725 726 Q697 726 693 701Z" fill="#8FCBD6"/><rect x="690" y="696" width="70" height="8" rx="4" fill="#6FB4C2"/><g data-r="fish" opacity="0"><path d="M707 695 q13 -12 28 0 l9 -7 v14 l-9 -7 q-15 12 -28 0Z" fill="#F2A33A"/><circle cx="714" cy="693" r="1.8" fill="#5b3a29"/></g></g></g>`;
  const tail = `<ellipse data-r="shadow" cx="560" cy="746" rx="70" ry="7" fill="#000" opacity=".14"/>`;
  const shade = `<rect data-r="tint" x="0" y="0" width="985" height="985" fill="#ffb38a" opacity="0" pointer-events="none" style="transition:opacity 1.2s"/><rect data-r="night" x="0" y="0" width="985" height="985" fill="#34457f" opacity="0" pointer-events="none" style="transition:opacity 1.2s;mix-blend-mode:multiply"/>`;
  const defs = `<defs><filter id="${P}gsoft" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="2.5"/></filter><filter id="${P}gaura" x="-80%" y="-250%" width="260%" height="600%"><feGaussianBlur stdDeviation="20"/></filter>${BULB.map((c, i) => `<radialGradient id="${P}bulb${i}"><stop offset="0" stop-color="${c}" stop-opacity=".95"/><stop offset=".35" stop-color="${c}" stop-opacity=".45"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join('')}</defs>`;
  if (!IN) {
    return `<svg class="pet-sc" viewBox="0 228 985 757" role="img" aria-label="The team pet's garden"><g data-r="world">
<image data-r="bg" x="0" y="0" width="985" height="985" preserveAspectRatio="none"/>${NO_FLAKES}${SMOKE}${dish}
<g data-r="rainFl" style="display:none" pointer-events="none">${FLOWERS.map(([f, x, y, w, h]) => `<image href="assets/tree/${f}.svg" x="${x}" y="${y}" width="${w}" height="${h}"/>`).join('')}</g>
<g data-r="decor"></g><g data-r="tricks"></g>${tail}
<image data-r="fg" x="0" y="0" width="985" height="985" pointer-events="none"/><g data-r="weather"></g><g data-r="fx" pointer-events="none"></g>${shade}<g data-r="sky" pointer-events="none"></g><g data-r="lights"></g><g data-r="nyBanner"></g>
</g>${defs}<g data-r="glow" opacity="0" pointer-events="none" style="transition:opacity 1.2s"><g filter="url(#${P}gaura)" fill="#FFC24D" stroke="#FFC24D" stroke-width="34" stroke-linejoin="round" opacity=".65"><use href="#${P}gw"/><use href="#${P}gr"/></g><g filter="url(#${P}gsoft)" fill="#FFD36B" style="mix-blend-mode:screen" opacity=".9"><rect id="${P}gw" data-r="gw" x="254" y="539" width="182" height="50" rx="5"/><circle id="${P}gr" data-r="gr" cx="633" cy="476" r="30"/></g><g filter="url(#${P}gsoft)" fill="#FFF1B8" opacity=".25"><use href="#${P}gw"/><use href="#${P}gr"/></g></g><g data-r="stars" opacity="0" pointer-events="none" style="transition:opacity 1.2s"></g>
</svg>`;
  }
  return `<svg class="pet-sc" viewBox="0 120 900 692" role="img" aria-label="The team pet's fireplace room"><g data-r="world">
<rect x="0" y="0" width="900" height="855" fill="#cfe6ee"/><svg data-r="winView" x="118" y="110" width="298" height="356" viewBox="770 330 215 257" preserveAspectRatio="xMidYMid slice"><image data-r="bg" x="0" y="0" width="985" height="985"/>${NO_FLAKES}<rect data-r="winNight" x="0" y="0" width="985" height="985" fill="#0d1630" opacity="0" style="transition:opacity 1.2s"/><g data-r="stars" opacity="0" pointer-events="none" style="transition:opacity 1.2s"></g><g data-r="sky" pointer-events="none"></g><g data-r="weather"></g></svg><image data-r="room" x="0" y="0" width="900" height="855"/>${FIRE}
<g data-r="gsUnder"></g>${dish}<g data-r="gifts"></g><g data-r="decor"></g><g data-r="tricks"></g>${tail}
<g data-r="fx" pointer-events="none"></g>${shade}<g data-r="lights"></g>
</g>${defs}<g data-r="glow" opacity="0" pointer-events="none" style="transition:opacity 1.2s"><g filter="url(#${P}gaura)" fill="#FF9A3D" stroke="#FF9A3D" stroke-width="60" stroke-linejoin="round" opacity=".65"><use href="#${P}gw"/></g><g style="display:none"><rect id="${P}gw" x="570" y="505" width="150" height="76" rx="5"/></g></g>
</svg>`;
}

export function makeScene(kind, art, opt = {}) {
  const IN = kind === 'in';
  const P = `pet${++seq}-`;
  const still = !!opt.still;
  const say = (t) => opt.onMsg && opt.onMsg(t);
  const host = document.createElement('div');
  host.className = `pet-scene pet-${kind}${still ? ' pet-still' : ''}`;
  host.innerHTML = sceneMarkup(IN, P);
  const svg = host.firstElementChild;
  const R = (n) => svg.querySelector(`[data-r="${n}"]`);
  const world = R('world');
  // Q56: tall cartoon smoke wisp from the chimney (art store effects/smoke.json, from a Freepik pack;
  // 100 tall, bottom-centre at 0,0). Three take turns (every other one mirrored) with the same smooth
  // rise / sway / fade as the drawn smoke; without the file the drawn wavy smoke stays.
  const wisp = !IN && art.smoke && art.smoke.wisp && art.smoke.wisp.svg;
  if (wisp) {
    R('smokeAt').innerHTML = [[1, 0], [-1, -2.4], [1, -4.8]].map(([f, d]) =>
      `<g class="pet-smoke" style="animation-delay:${d}s"><g transform="scale(${f} 1)">${wisp}</g></g>`).join('');
  }

  // ---- the cat (poses + walker) ----
  const petG = importG(art.cat.pet, P);
  const wkG = importG(art.cat.walker, P);
  petG.style.cursor = 'pointer';
  R('shadow').after(petG);
  petG.after(wkG);
  const bathBack = mk('g', { 'pointer-events': 'none' }), bathFront = mk('g', { 'pointer-events': 'none' });   // Q97 shower
  petG.before(bathBack);
  wkG.after(bathFront);
  const POSES = {};
  // The sleeping pose's art has no "tail" part, so the tail never moved (Q51). Its curled
  // tail is shapes 4-8 of that pose: group them so the tail can swish slowly from its base.
  {
    const sl = petG.querySelector('.pose[data-p="sleep"]');
    const parts = sl && !sl.querySelector('.tail') ? [...sl.children].filter((c) => c.tagName === 'path' || c.tagName === 'g').slice(3, 8) : [];
    if (parts.length === 5) {
      const tg = mk('g', { class: 'tail', 'data-px': 372, 'data-py': 225 });
      parts[0].before(tg);
      for (const c of parts) tg.appendChild(c);
    }
  }
  for (const g of petG.querySelectorAll('.pose')) {
    POSES[g.dataset.p] = { g, sc: +(g.dataset.s || 1), ax: +g.dataset.ax, ay: +g.dataset.ay, eyes: [...g.querySelectorAll('.eye')], ec: null,
      tail: g.querySelector('.tail'), head: g.querySelector('.head'), shut: g.querySelector('.shut'), joy: g.querySelector('.joy') };
  }
  const WL = [...wkG.querySelectorAll('.wleg')];
  const WT = wkG.querySelector('.wtail');
  const HEAD = mk('g');
  { const WKg = wkG.querySelector('.wk'), ch = [...WKg.children]; WKg.insertBefore(HEAD, ch[9]); [...ch.slice(9, 29), ch[30]].forEach((c) => c && HEAD.appendChild(c)); }

  // ---- state ----
  const PS = IN ? 2.5 : 2.0;
  const WS = PS * 2.9 / 2.2;
  // Garden (Q50): every spot is out on the lawn, well in front of the house wall
  // (house base is y≈698, or ≈722 in the cool season), so the walk stays on the grass.
  const SPOTS = IN ? { house: [540, 778], garden: [330, 798] } : { house: [560, 800], garden: [250, 805] };
  const STAND = IN ? [405, 762] : [300, 805];
  R('dishIn').setAttribute('transform', IN ? 'translate(540 764) scale(1.25) translate(-725 -747)' : 'translate(-318 58)');
  let X = SPOTS.house[0], FLOOR = SPOTS.house[1], where = 'house', pose = null, act = null;
  let blinkAt = 1500, zT = 0, nextIdle = performance.now() + 12000, WALK = null, FEED = null, pendingFeed = false;
  let night = false, wx = 'clear', away = false, season = 'summer', time = 'afternoon';
  let busy = false, visiting = false, live = null, dishSeen = null;
  let running = false, paused = true, lastT = 0, dead = false;
  const FXL = [], RAIN = [], SNOW = [];
  let BATH = null, fresh = false, freshT = 0;   // Q97
  let nextSolo = performance.now() + 60000, lastSolo = null;   // Q101: next trick the pet does by itself
  let trickRun = 0;   // Q101: goes up when a visit is cut short, so its old timers do nothing

  const setPose = (p) => { if (p === pose) return; pose = p; for (const k in POSES) POSES[k].g.style.display = k === p ? '' : 'none'; };
  const play = (m) => { act = { m, t0: performance.now() }; kick(); };
  const showPet = () => { wkG.style.display = 'none'; petG.style.display = ''; };
  const showWalker = () => { petG.style.display = 'none'; wkG.style.display = ''; };

  function fxAdd(el, dur, dx, dy, delay) { el.setAttribute('opacity', 0); FXL.push({ el, t0: performance.now() + delay, dur, dx, dy }); kick(); }
  function heartsFx(x, y, n) {
    for (let i = 0; i < n; i++) {
      const t = mk('text', { 'font-size': 12 * (IN ? 1.2 : 1), fill: '#E8657A', x: x - 15 + Math.random() * 30, y }, R('fx'));
      t.textContent = '♥︎';
      fxAdd(t, 1600, 0, -40, i * 140);
    }
  }
  function zzz() {
    const t = mk('text', { 'font-size': 10 + Math.random() * 4, fill: '#fff', x: X + PS * 45, y: FLOOR - PS * 55 }, R('fx'));
    t.textContent = 'z';
    fxAdd(t, 2600, 14, -30, 0);
  }
  function bubbles() {
    for (let i = 0; i < 16; i++) {
      const c = mk('circle', { cx: X - 70 + Math.random() * 140, cy: FLOOR - Math.random() * 90, r: 4 + Math.random() * 9, fill: '#e9f7ff', 'fill-opacity': 0.35, stroke: '#fff', 'stroke-width': 1.5 }, R('fx'));
      fxAdd(c, 2400 + Math.random() * 900, -10 + Math.random() * 20, -70 - Math.random() * 60, i * 120);
    }
    kick();
  }

  // ---- shower (Q97): a tub with a shower head; foam, rinse, shake dry, sparkle ----
  // Everything is drawn here (no licensed picture). Units: the tub stands on 0,0.
  const BK = IN ? 1.25 : 1, BATH_AT = IN ? [430, 790] : [470, 812], LIFT = 30;
  const BT = { water: 1.2, foam: 2.2, rinse: 10, off: 13, shake: 14.2, end: 16 };   // seconds
  const FOAM = [[-24, 0, 11], [-10, -4, 14], [8, -5, 15], [24, 0, 11], [-14, -16, 10], [2, -20, 13], [15, -15, 10]];
  const RIM = [[-104, 0, 13], [-84, -6, 17], [-60, 0, 15], [-36, 3, 13], [-12, 2, 14], [12, 3, 13], [36, 2, 15], [60, -1, 15], [84, -6, 17], [104, 0, 13]];
  const foamBits = (a) => a.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="#cfe6f2" stroke-width="1.6"/>`).join('')
    + a.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r - 1.5}" fill="#fff"/><path d="M${x - r * 0.45} ${y - r * 0.3} a${r * 0.5} ${r * 0.5} 0 0 1 ${r * 0.45} ${-r * 0.3}" fill="none" stroke="#dceef7" stroke-width="2" stroke-linecap="round"/>`).join('');
  const star4 = (r) => `M0 ${-r} Q${r * 0.16} ${-r * 0.16} ${r} 0 Q${r * 0.16} ${r * 0.16} 0 ${r} Q${-r * 0.16} ${r * 0.16} ${-r} 0 Q${-r * 0.16} ${-r * 0.16} 0 ${-r}Z`;
  function twinkle(delay = 0, box = 1) {
    const g = mk('g', {}, R('fx')), x = X + (Math.random() - 0.5) * 150 * BK * box, y = FLOOR - (30 + Math.random() * 150) * BK;
    mk('path', { d: star4((8 + Math.random() * 8) * BK), fill: '#fff6c9', stroke: '#ffd766', 'stroke-width': 1.2, transform: `translate(${x} ${y})` }, g);
    fxAdd(g, 1300, 0, -8, delay);
  }
  // One soap bubble that floats up (used all through the shower).
  function bubble() {
    const g = mk('g', {}, R('fx')), r = (4 + Math.random() * 9) * BK, x = X + (Math.random() - 0.5) * 200 * BK, y = FLOOR - (80 + Math.random() * 90) * BK;
    mk('circle', { cx: x, cy: y, r, fill: '#e6f6ff', 'fill-opacity': 0.4, stroke: '#fff', 'stroke-width': 1.6 }, g);
    mk('circle', { cx: x - r * 0.35, cy: y - r * 0.35, r: r * 0.22, fill: '#fff' }, g);
    fxAdd(g, 2400 + Math.random() * 900, -20 + Math.random() * 40, (-70 - Math.random() * 70) * BK, 0);
  }
  function bathDraw() {
    // the head of the sitting pet, so the foam and the water land on it
    let top = 170, hx = 0;
    try { const G = POSES.sit, b = G.g.getBBox(); top = (G.ay - b.y) * G.sc * PS / BK; if (G.head) { const h = G.head.getBBox(); hx = (h.x + h.width / 2 - G.ax) * G.sc * PS / BK; } } catch { /* keep the usual size */ }
    const y = -(top + LIFT), sh = y - 78;
    bathBack.innerHTML = `<ellipse cx="0" cy="2" rx="128" ry="10" fill="#000" opacity=".15"/>
      <path d="M132 0 V${sh - 22} Q132 ${sh - 44} 110 ${sh - 44} H${hx + 22} Q${hx} ${sh - 44} ${hx} ${sh - 22} V${sh - 8}" fill="none" stroke="#8a9aa6" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M130 -4 V${sh - 22} Q130 ${sh - 42} 110 ${sh - 46} H${hx + 24}" fill="none" stroke="#c3d0d8" stroke-width="2.6" stroke-linecap="round"/>
      <rect x="116" y="-7" width="32" height="9" rx="4" fill="#7b8b97"/><circle cx="132" cy="-118" r="10" fill="#e8657a"/><path d="M125 -118 H139 M132 -125 V-111" stroke="#fff" stroke-width="3" stroke-linecap="round"/>
      <path d="M${hx - 34} ${sh + 8} Q${hx - 28} ${sh - 14} ${hx} ${sh - 14} Q${hx + 28} ${sh - 14} ${hx + 34} ${sh + 8}Z" fill="#a9b8c2"/><rect x="${hx - 38}" y="${sh + 5}" width="76" height="8" rx="4" fill="#7b8b97"/>
      <ellipse cx="0" cy="-74" rx="110" ry="16" fill="#3f8da6"/><ellipse cx="0" cy="-71" rx="103" ry="12" fill="#9fdcec"/>`;
    bathFront.innerHTML = `<g data-b="water" opacity="0"></g>
      <g data-b="cap" transform="translate(${hx} ${y + 4}) scale(0)">${foamBits(FOAM)}</g>
      <path d="M-112 -74 Q0 -50 112 -74 L98 -18 Q94 -3 78 -3 H-78 Q-94 -3 -98 -18Z" fill="#6fb8cc"/>
      <path d="M-104 -42 Q0 -20 104 -42 L98 -18 Q94 -3 78 -3 H-78 Q-94 -3 -98 -18Z" fill="#5aa5bb"/>
      <path d="M-95 -60 Q-92 -34 -84 -16" fill="none" stroke="#b9e4ee" stroke-width="6" stroke-linecap="round" opacity=".8"/>
      <path d="M-112 -74 Q0 -50 112 -74" fill="none" stroke="#e9f7fb" stroke-width="9" stroke-linecap="round"/>
      <path d="M-70 -3 q-8 9 -16 5 M70 -3 q8 9 16 5" stroke="#4a8fa4" stroke-width="7" stroke-linecap="round" fill="none"/>
      <g data-b="rim" transform="translate(0 -72) scale(1 0)">${foamBits(RIM.map(([x, v, r]) => [x, v + 12 * (1 - (x / 112) ** 2), r]))}</g>
      <g data-b="duck"><path d="M-22 4 Q-26 -14 -8 -12 Q8 -10 16 -16 Q22 10 0 12 Q-16 13 -22 4Z" fill="#ffd34d"/><circle cx="-12" cy="-19" r="12" fill="#ffd34d"/><path d="M-23 -19 L-34 -15 L-23 -12Z" fill="#f28c38"/><circle cx="-15" cy="-22" r="2" fill="#4a3528"/><path d="M-4 -4 Q6 4 12 -6" fill="none" stroke="#eab52e" stroke-width="3" stroke-linecap="round"/></g>`;
    const w = bathFront.querySelector('[data-b="water"]');
    BATH.y0 = sh + 14; BATH.y1 = -80; BATH.hy = y + 6;
    BATH.drops = Array.from({ length: 26 }, () => {
      const u = Math.random() * 2 - 1;
      return { u, p: Math.random(), x: hx + u * 32, l: mk('line', { stroke: '#d9f1fb', 'stroke-width': 3.4, 'stroke-linecap': 'round', opacity: 0.9 }, w) };
    });
    BATH.q = (n) => bathFront.querySelector(`[data-b="${n}"]`);
    BATH.cap = `translate(${hx} ${y + 4})`;
    for (const g of [bathBack, bathFront]) { g.setAttribute('transform', `translate(${BATH_AT[0]} ${BATH_AT[1]}) scale(${BK})`); g.setAttribute('opacity', 0); }
  }
  function bathEnd() {
    if (!BATH) return;
    BATH = null;
    busy = false;
    bathBack.innerHTML = bathFront.innerHTML = '';
    nextIdle = performance.now() + 25000;
  }
  function shower() {
    if (night || away || BATH) return false;
    if (busy || FEED) return false;
    busy = true;
    act = null;
    walkTo(BATH_AT[0], BATH_AT[1] - 2, true, () => {
      where = 'garden';
      BATH = { t: 0, bub: 0 };
      bathDraw();
      kick();
    });
    return true;
  }
  // Runs every frame of the shower; returns the extra lift and wiggle for the pet.
  function bathTick(dt) {
    const B = BATH, t = (B.t += dt / 1000), up = (a, d) => Math.max(0, Math.min(1, (t - a) / d));
    const inTub = ease(up(0.1, 0.7)) * (1 - ease(up(BT.off, 0.8)));
    for (const g of [bathBack, bathFront]) g.setAttribute('opacity', inTub.toFixed(2));
    B.q('water').setAttribute('opacity', (up(BT.water, 0.4) * (1 - up(BT.off - 0.7, 0.5))).toFixed(2));
    for (const d of B.drops) {
      d.p += dt / 1000 * 1.7;
      if (d.p > 1) d.p -= 1;
      // the middle drops stop on the head; the outer ones fall into the tub
      const end = Math.abs(d.u) < 0.75 ? B.hy : B.y1, y = B.y0 + (end - B.y0) * d.p, x = d.x + d.u * 34 * d.p;
      d.l.setAttribute('x1', x); d.l.setAttribute('y1', y); d.l.setAttribute('x2', x + d.u * 3); d.l.setAttribute('y2', Math.min(end, y + 15));
    }
    const foam = ease(up(BT.foam, 3)) * (1 - ease(up(BT.rinse, 2)));
    B.q('cap').setAttribute('transform', `${B.cap} scale(${(foam * (1 + 0.03 * Math.sin(t * 5))).toFixed(3)})`);
    B.q('rim').setAttribute('transform', `translate(0 -72) scale(1 ${ease(up(BT.foam, 2.5)).toFixed(3)})`);
    B.q('duck').setAttribute('transform', `translate(${74 + 3 * Math.sin(t * 1.3)} ${-84 + 3 * Math.sin(t * 2.4)}) rotate(${5 * Math.sin(t * 1.9)})`);
    B.bub -= dt;
    if (t > BT.foam && t < BT.off - 0.5 && B.bub < 0) { B.bub = 190; bubble(); }
    if (t > BT.shake && !B.shook) {
      B.shook = true;
      for (let i = 0; i < 18; i++) {   // drops fly off as the pet shakes dry
        const s = i % 2 ? 1 : -1, c = mk('circle', { cx: X + s * 40 * BK, cy: FLOOR - (50 + Math.random() * 110) * BK, r: (2.5 + Math.random() * 3) * BK, fill: '#bfe6f5' }, R('fx'));
        fxAdd(c, 700, s * (40 + Math.random() * 70) * BK, (-20 + Math.random() * 60) * BK, i * 45);
      }
    }
    const lift = -LIFT * BK * inTub;
    const wig = t > BT.shake && t < BT.end - 0.6 ? 6 * Math.sin(t * 42) * (1 - up(BT.shake, 1.2)) : (t > BT.foam && t < BT.rinse ? 1.6 * Math.sin(t * 5) : 0);
    if (t >= BT.end) {
      bathEnd();
      fresh = true;
      for (let i = 0; i < 9; i++) twinkle(i * 130);
      play('happy');
      if (opt.onBathDone) opt.onBathDone();
    }
    return [lift, wig];
  }

  // ---- walking ----
  function walkTo(x, y, fast, then) {
    WALK = { x: X, y: FLOOR, to: where, tx: x, ty: y, ph: 0, fast, dir: Math.sign(x - X) || 1,
      then: () => { showPet(); X = x; FLOOR = y; if (then) then(); } };
    showWalker();
    kick();
  }
  const path = (pts, fast, then) => { const [p, ...rest] = pts; if (!p) { if (then) then(); return; } walkTo(p[0], p[1], fast, () => path(rest, fast, then)); };
  function idleWalk() {
    if (night || (wx === 'rain' && !IN && where === 'house')) { nextIdle = performance.now() + 20000; return; }
    act = null;
    const to = where === 'house' ? 'garden' : 'house';
    const [tx, ty] = SPOTS[to];
    WALK = { x: X, y: FLOOR, to, tx, ty, ph: 0, dir: Math.sign(tx - X) || 1 };
    showWalker();
  }

  // ---- treat: walk to the bowl and eat ----
  function feedNow() {
    pendingFeed = false;
    dishSeen = { seen: false };
    R('dish').style.opacity = 1;
    act = null;
    R('fish').setAttribute('opacity', 1);
    const start = (W) => { if (W) W.dir = 1; X = STAND[0]; FLOOR = STAND[1]; where = 'house'; showWalker(); FEED = { t0: performance.now() }; };
    if (!WALK && Math.hypot(X - STAND[0], FLOOR - STAND[1]) < 3) start(null);
    else if (WALK) Object.assign(WALK, { tx: STAND[0], ty: STAND[1], to: 'house', then: start });
    else { WALK = { x: X, y: FLOOR, to: 'house', tx: STAND[0], ty: STAND[1], ph: 0, dir: Math.sign(STAND[0] - X) || 1, then: start }; showWalker(); }
    kick();
  }

  // ---- night: the pet curls up and sleeps ----
  function goNight(n) {
    bathEnd();
    WALK = null; FEED = null; act = null;
    R('fish').setAttribute('opacity', 0);
    HEAD.removeAttribute('transform');
    showPet();
    [X, FLOOR] = SPOTS.house;
    where = 'house';
    kick();
    if (!n) nextIdle = performance.now() + 15000;
  }

  // ---- the frame loop ----
  const moving = () => !!(FEED || WALK || act || live || busy || FXL.length || pendingFeed || (dishSeen && !dishSeen.done));
  function kick() {
    if (dead || running || paused) return;
    running = true;
    lastT = 0;
    requestAnimationFrame(frame);
  }
  function frame(now) {
    if (dead || !svg.isConnected) { running = false; return; }
    const dt = Math.min(100, now - (lastT || now));
    lastT = now;
    step(now, dt);
    if (paused || (still && !moving())) { running = false; return; }
    requestAnimationFrame(frame);
  }

  function step(now, dt) {
    // effects (hearts, z, bubbles) and rain
    for (let i = FXL.length - 1; i >= 0; i--) {
      const f = FXL[i], k = (now - f.t0) / f.dur;
      if (k < 0) continue;
      if (k >= 1 || !f.el.isConnected) { f.el.remove(); FXL.splice(i, 1); continue; }
      f.el.setAttribute('transform', `translate(${f.dx * k} ${f.dy * k})`);
      f.el.setAttribute('opacity', 1 - k);
    }
    if (!still) { for (const r of RAIN) moveDrop(r, dt / 1000); for (const f of SNOW) moveFlake(f, dt / 1000); }
    // the bowl goes away a moment after eating
    if (dishSeen && !dishSeen.done) {
      if (FEED) dishSeen.seen = true;
      else if (dishSeen.seen && !WALK) { dishSeen.done = true; setTimeout(() => { if (!FEED) R('dish').style.opacity = 0; }, 900); }
    }
    if (pendingFeed && !busy && !FEED && !(WALK && WALK.then)) feedNow();
    if (live) trickTick(now);

    if (FEED) {
      const e = (now - FEED.t0) / 1000, d = 4.6;
      if (e > d) { FEED = null; R('fish').setAttribute('opacity', 0); HEAD.removeAttribute('transform'); showPet(); play('happy'); }
      else {
        const k = ease(Math.min(1, e / 0.7) * Math.min(1, (d - e) / 0.6)), nib = (e > 0.7 && e < d - 0.6) ? 3 * Math.abs(Math.sin(e * 9)) : 0;
        HEAD.setAttribute('transform', `rotate(${55 * k + nib} 670 84)`);
        WL.forEach((l) => l.removeAttribute('transform'));
        WT.setAttribute('transform', `rotate(${5 * Math.sin(now / 260)} ${WT.dataset.px} ${WT.dataset.py})`);
        wkG.setAttribute('transform', `translate(${X},${FLOOR}) scale(${WS}) translate(-663.5,-116.2)`);
        R('fish').setAttribute('opacity', e < d - 1.6 ? 1 : Math.max(0, (d - 0.6 - e) / 1));
        shadowAt(X, FLOOR, 64);
        return;
      }
    }
    if (WALK) {
      const W = WALK, dx = W.tx - W.x, dy = W.ty - W.y, d = Math.hypot(dx, dy), sp = (W.fast ? 210 : 95) * dt / 1000;
      if (d <= Math.max(sp, 0.5)) {
        X = W.tx; FLOOR = W.ty; where = W.to; WALK = null;
        if (W.then) { W.then(W); return; }
        showPet();
        nextIdle = now + 35000 + Math.random() * 20000;
      } else {
        W.x += dx / d * sp; W.y += dy / d * sp; W.dir = Math.sign(dx) || W.dir; W.ph += 4.2 * dt / 1000;
        const a = 13 * Math.sin(W.ph);
        WL.forEach((l) => l.setAttribute('transform', `rotate(${l.dataset.ph === '1' ? -a : a} ${l.dataset.px} ${l.dataset.py})`));
        WT.setAttribute('transform', `rotate(${4 * Math.sin(W.ph * 0.5)} ${WT.dataset.px} ${WT.dataset.py})`);
        const bob = Math.abs(Math.cos(W.ph)) * 1.2;
        wkG.setAttribute('transform', `translate(${W.x},${W.y}) scale(${W.dir},1) scale(${WS}) translate(-663.5,${-116.2 - bob})`);
        shadowAt(W.x, W.y, 64);
        return;
      }
    }
    if (live) return;   // a trick pose is on show; the pet itself is hidden
    let sy = 1 + 0.01 * Math.sin(now / 900), hDy = 0, tail = 4 * Math.sin(now / 1500), shut = false, joy = false;
    let want = night ? 'sleep' : 'sit', lift = 0, wig = 0;
    if (BATH) { joy = BATH.t > BT.foam && BATH.t < BT.off; shut = BATH.t > BT.shake; tail = 7 * Math.sin(now / 260); [lift, wig] = bathTick(dt); }
    else if (fresh && !still && !away && !night && now > freshT) { freshT = now + 2600 + Math.random() * 2200; twinkle(0, 0.9); }
    if (away && IN && !still && !night && !busy && now > nextSolo && soloTrick(now)) return;   // Q101: pops inside to play
    if (!still && !act && !night && !away && !busy && now > nextIdle) {
      nextIdle = now + 40000;
      if (now > nextSolo && soloTrick(now)) return;
      if (Math.random() < 0.3) act = { m: 'nap', t0: now }; else { idleWalk(); return; }
    }
    if (act) {
      const e = (now - act.t0) / 1000;
      if (act.m === 'happy') { if (!act.h) { act.h = 1; heartsFx(X, FLOOR - PS * 90, 5); } if (e > 1.8) act = null; else { joy = true; tail = 8 * Math.sin(now / 180); } }
      else if (act.m === 'nap') { if (e > 8) act = null; else want = 'sleep'; }
      else if (act.m === 'purr') { if (e > 2.2) act = null; else { shut = true; tail = 8 * Math.sin(now / 300); sy = 1 + 0.012 * Math.sin(e * 12); } }
      else act = null;
    }
    setPose(want);
    const G = POSES[pose];
    if (!G) return;
    if (pose === 'sleep') { sy = 1 + 0.018 * Math.sin(now / 1300); tail = 3.5 * Math.sin(now / 2100); if (!still && !away && now > zT) { zT = now + 1600; zzz(); } }
    petG.setAttribute('transform', `translate(${X},${FLOOR + lift}) rotate(${wig}) scale(${PS * G.sc}) translate(${-G.ax},${-G.ay})`);
    shadowAt(X, FLOOR, pose === 'sleep' || pose === 'eat' ? 90 : 74);
    G.g.setAttribute('transform', `translate(0 ${G.ay * (1 - sy)}) scale(1 ${sy})`);
    if (G.head) G.head.setAttribute('transform', `rotate(${hDy} 530 173)`);
    if (G.tail) G.tail.setAttribute('transform', `rotate(${tail} ${G.tail.dataset.px} ${G.tail.dataset.py})`);
    const blink = !still && now > blinkAt && now < blinkAt + 150;
    if (now > blinkAt + 150) blinkAt = now + 2800 + Math.random() * 3500;
    if (!G.ec) {
      try { const ec = G.eyes.map((e) => { const b = e.getBBox(); return b.y + b.height / 2; }); if (ec.every((v) => v)) G.ec = ec; } catch { /* not on screen yet */ }
    }
    G.eyes.forEach((e, i) => {
      e.style.display = (shut || joy) && G.shut ? 'none' : '';
      e.setAttribute('transform', blink && G.ec ? `translate(0 ${G.ec[i] * 0.9}) scale(1 .1)` : '');
    });
    if (G.shut) { G.shut.style.display = shut && !joy ? '' : 'none'; G.joy.style.display = joy ? '' : 'none'; }
  }
  function shadowAt(x, y, rx) { const s = R('shadow'); s.setAttribute('cx', x); s.setAttribute('cy', y + 1); s.setAttribute('rx', rx); }

  // ---- taps ----
  petG.addEventListener('click', (e) => {
    e.stopPropagation();
    if (night) { say('Shh, the pet is sleeping. Back in the morning!'); return; }
    if (WALK || FEED || busy) return;
    if (Math.random() < 0.6) { play('purr'); say('Purrr… (tapping is always free)'); }
    else { play('happy'); say('Your pet is happy to see you!'); }
  });

  // ---- weather ----
  function moveDrop(r, s) {
    r.y += r.v * s; r.x -= r.v * s * 0.18;
    if (r.y > 985) { r.y = 190; r.x = Math.random() * 985; }
    r.l.setAttribute('x1', r.x); r.l.setAttribute('y1', r.y); r.l.setAttribute('x2', r.x + 2); r.l.setAttribute('y2', r.y - 18);
  }
  // Snow: small round flakes and a few crystals that drift down, sway and turn slowly.
  function moveFlake(f, s) {
    f.t += s; f.y += f.v * s;
    if (f.y > f.y1) { f.y = f.y0; f.x = f.x0 + Math.random() * f.w; }
    f.el.setAttribute('transform', `translate(${(f.x + f.sw * Math.sin(f.t * f.hz)).toFixed(1)} ${f.y.toFixed(1)}) rotate(${(f.t * f.turn).toFixed(1)})`);
  }
  function setSnow(g) {
    if (still) return;   // "Reduce motion": no flakes hanging in the air
    const n = IN ? 26 : 70, x0 = IN ? 765 : -10, w = IN ? 225 : 1005, y0 = IN ? 318 : 215, y1 = IN ? 600 : 985;
    for (let i = 0; i < n; i++) {
      const near = Math.random(), el = mk('g', { opacity: (0.7 + near * 0.3).toFixed(2) }, g), r = (IN ? 1.6 : 2.2) + near * (IN ? 2 : 3.6);
      if (i % 6 === 0) {
        const c = r * 1.9;
        let d = '';
        for (let k = 0; k < 6; k++) {
          const a = k * Math.PI / 3, p = (q, b) => `${(Math.cos(a + b) * c * q).toFixed(1)} ${(Math.sin(a + b) * c * q).toFixed(1)}`;
          d += `M0 0L${p(1, 0)}M${p(0.55, 0)}L${p(0.9, 0.42)}M${p(0.55, 0)}L${p(0.9, -0.42)}`;
        }
        mk('path', { d, stroke: '#fff', 'stroke-width': IN ? 1 : 1.5, 'stroke-linecap': 'round', fill: 'none' }, el);
      } else mk('circle', { r: r.toFixed(1), fill: '#fff' }, el);
      const f = { el, x0, w, y0, y1, x: x0 + Math.random() * w, y: y0 + Math.random() * (y1 - y0), v: (IN ? 14 : 24) + near * (IN ? 14 : 30),
        sw: 5 + Math.random() * 11, hz: 0.5 + Math.random() * 0.7, turn: (Math.random() - 0.5) * 50, t: Math.random() * 20 };
      SNOW.push(f);
      moveFlake(f, 0);
    }
  }
  function setWeather(w) {
    wx = w;
    const g = R('weather');
    g.innerHTML = '';
    RAIN.length = SNOW.length = 0;
    if (w === 'snow') setSnow(g);   // Q98: only when it's chosen
    if (w !== 'rain') return;
    // Q97 (Songg): the rain is only an effect: the season's garden and sky stay as they are, no clouds
    g.innerHTML = Array.from({ length: IN ? 0 : 16 }, (_, i) => `<g class="pet-splash" style="animation-delay:${(-i * 0.37 % 1.4).toFixed(2)}s"><ellipse cx="${40 + i * 137 % 900}" cy="${748 + i * 53 % 190}" rx="13" ry="4" fill="none" stroke="#7fb0da" stroke-width="2.2"/></g>`).join('');
    const n = IN ? 60 : 130;   // Q97: fuller rain, little splashes
    for (let i = 0; i < n; i++) {
      const l = mk('line', { stroke: i % 3 ? '#7fb0da' : '#e8f4ff', 'stroke-width': 2 + Math.random() * 1.4, 'stroke-linecap': 'round', opacity: 0.55 + Math.random() * 0.4 }, g);
      const r = { l, x: IN ? 770 + Math.random() * 215 : Math.random() * 985, y: 190 + Math.random() * 795, v: 480 + Math.random() * 160 };
      RAIN.push(r);
      moveDrop(r, 0);
    }
  }
  // stars for the night sky
  {
    let h = '';
    for (let i = 0; i < 120; i++) {
      const sx = IN ? 760 + Math.random() * 225 : Math.random() * 985, sy = IN ? 320 + Math.random() * 220 : 230 + Math.random() * 240;
      if (!IN && sx > 140 && sx < 880 && sy > 290) continue;
      h += `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="${(1 + Math.random() * 2.2).toFixed(1)}" fill="#fff" opacity="${(0.5 + Math.random() * 0.5).toFixed(2)}"/>`;
    }
    // garden: a crescent moon with a soft glow (Q51), fading in with the stars at night
    if (!IN) {
      const [mx, my] = [846, 334];
      h += `<radialGradient id="${P}moonG"><stop offset="0" stop-color="#fff6c8" stop-opacity=".55"/><stop offset=".45" stop-color="#ffeaa0" stop-opacity=".18"/><stop offset="1" stop-color="#ffeaa0" stop-opacity="0"/></radialGradient>`
        + `<mask id="${P}moonM"><rect x="${mx - 40}" y="${my - 40}" width="80" height="80" fill="#fff"/><circle cx="${mx + 13}" cy="${my - 9}" r="25" fill="#000"/></mask>`
        + `<circle cx="${mx}" cy="${my}" r="95" fill="url(#${P}moonG)"/>`
        + `<circle cx="${mx}" cy="${my}" r="28" fill="#fff4c4" mask="url(#${P}moonM)"/>`;
    }
    R('stars').innerHTML = h;
  }

  // ---- garden: front plants drawn over the cat (cut from the picture) ----
  const FGC = {};
  function makeFg(name) {
    const fg = R('fg');
    fg.setAttribute('href', FGC[name] || '');
    if (FGC[name] || !art.links[SEASON_PIC[name]]) return;
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => {
      try {
        const W = 985, c = document.createElement('canvas');
        c.width = c.height = W;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(im, 0, 0, W, W);
        const id = g.getImageData(0, 0, W, W), d = id.data, y0 = FGY[name];
        const cnt = {};
        for (let y = y0; y < y0 + 60; y += 2) for (let x = 300; x < 700; x += 2) { const i = (y * W + x) * 4, k = (d[i] >> 3) + ',' + (d[i + 1] >> 3) + ',' + (d[i + 2] >> 3); cnt[k] = (cnt[k] || 0) + 1; }
        const L = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0][0].split(',').map((v) => v * 8 + 4);
        const lawn = (p) => { const i = p * 4; return Math.abs(d[i] - L[0]) + Math.abs(d[i + 1] - L[1]) + Math.abs(d[i + 2] - L[2]) < 60; };
        const m = new Uint8Array(W * W), st = [], seed = (p) => { if (!m[p] && !lawn(p)) { m[p] = 1; st.push(p); } };
        for (let x = 0; x < W; x++) seed((W - 1) * W + x);
        for (let y = y0; y < W; y++) { seed(y * W); seed(y * W + W - 1); }
        while (st.length) { const p = st.pop(), x = p % W; if (x > 0 && ((p - 1) / W | 0) >= y0) seed(p - 1); if (x < W - 1) seed(p + 1); if (((p - W) / W | 0) >= y0) seed(p - W); if (p + W < W * W) seed(p + W); }
        for (let p = 0; p < W * W; p++) if (!m[p]) d[p * 4 + 3] = 0;
        g.putImageData(id, 0, 0);
        FGC[name] = c.toDataURL('image/png');
        if (season === name) fg.setAttribute('href', FGC[name]);
      } catch { /* the picture can't be read: no front plants, that's fine */ }
    };
    im.src = art.links[SEASON_PIC[name]];
  }

  // ---- inside: see-through window + take out the cat drawn in the picture ----
  let roomHref = '';
  function prepRoom() {
    const src = art.links['scene/room.jpg'];
    if (!src) return;
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => {
      try {
        const W = im.width, H = im.height, k = W / 900, c = document.createElement('canvas');
        c.width = W; c.height = H;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(im, 0, 0);
        const id = g.getImageData(0, 0, W, H), d = id.data;
        const at = (x, y) => (y * W + x) * 4, set = (i, r, gg, b, a) => { d[i] = r; d[i + 1] = gg; d[i + 2] = b; if (a != null) d[i + 3] = a; };
        const PX = [[122, 253], [282, 411]], PY = [[114, 225], [238, 344], [352, 461]];
        for (const [x0, x1] of PX) for (const [y0, y1] of PY) for (let y = Math.round(y0 * k); y <= Math.round(y1 * k); y++) for (let x = Math.round(x0 * k); x <= Math.round(x1 * k); x++) { const i = at(x, y), r = d[i], gg = d[i + 1], b = d[i + 2]; if (!(gg > b + 18 && r < 215)) d[i + 3] = 0; }
        for (let y = Math.round(549 * k); y < Math.round(688 * k); y++) for (let x = Math.round(693 * k); x <= Math.round(818 * k); x++) {
          const X9 = x / k, Y9 = y / k, i = at(x, y);
          if (Y9 >= 493 && Y9 < 602.5) { if (X9 <= 720.5 && Y9 >= 505 && Y9 <= 581.5) set(i, 59, 28, 36); else if (X9 <= 742.5) set(i, 22, 6, 11); else if (X9 < 743.5) set(i, 143, 129, 127); else set(i, 207, 194, 186); }
          else if (Y9 >= 602.5 && Y9 < 603.5 && X9 < 743.5) set(i, 147, 132, 130); else set(i, 207, 194, 186);
        }
        for (let y = Math.round(688 * k); y < Math.round(756 * k); y++) for (let x = Math.round(683 * k); x <= Math.round(820 * k); x++) {
          const mx = Math.round(1038 * k) - x;
          let j = at(mx, y);
          for (let o = 0; o <= 90; o += 3) for (const off of o ? [o, -o] : [0]) { const ok = (v) => { for (const e of [-12, -6, 0, 6, 12]) { if (d[at(v + e, y)] < 150) return false; } return true; }; if (ok(mx + off)) { j = at(mx + off, y); o = 999; break; } }
          const i = at(x, y);
          set(i, d[j], d[j + 1], d[j + 2]);
        }
        // Q54: paint out the picture's still fire (the moving flames, FIRE, take its place).
        for (let y = Math.round(504 * k); y <= Math.round(586 * k); y++) for (let x = Math.round(589 * k); x <= Math.round(721 * k); x++) {
          const Y9 = y / k, i = at(x, y);
          if (Y9 <= 580.8) set(i, 59, 28, 36);
          else if (d[i] > 60) set(i, 27, 15, 19);
        }
        g.putImageData(id, 0, 0);
        roomHref = c.toDataURL('image/png');
      } catch { roomHref = src; }
      R('room').setAttribute('href', roomHref);
      drawLight();
    };
    im.onerror = () => say('The room picture could not be opened.');
    im.src = src;
  }

  // ---- inside: room light (morning glare, golden afternoon, blue night + moon, fire) ----
  let drawLight = () => {};
  if (IN) {
    const WN = { x0: 108, y0: 102, x1: 425, y1: 472, cu: 0.511, rv: [0.333, 0.657], gap: 0.028 };
    const LT = {
      morning: { grade: ['#ffe3b5', 0.30, 'soft-light'], patch: [[300, 690], [610, 690], [830, 850], [480, 850]], col: '#fff0c4', beam: 0.30, pop: 0.55, glare: 1 },
      afternoon: { grade: ['#ffb347', 0.40, 'multiply'], patch: [[250, 698], [525, 698], [655, 850], [330, 850]], col: '#ffd27a', beam: 0.42, pop: 0.70 },
      evening: { grade: ['#e0705a', 0.38, 'multiply'], patch: [[390, 690], [650, 690], [900, 845], [610, 845]], col: '#ff9e6b', beam: 0.20, pop: 0.40 },
      night: { grade: ['#34457f', 0.80, 'multiply'], patch: [[230, 700], [480, 700], [575, 848], [310, 848]], col: '#a9c2ff', beam: 0.24, pop: 0.45, moon: 1 },
    };
    const SEA = { summer: 1.15, winter: 0.8, autumn: 1 };
    const defs = mk('defs', {}, world);
    defs.innerHTML = `<filter id="${P}lb" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="9"/></filter><filter id="${P}lb2" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3"/></filter>`
      + `<radialGradient id="${P}glr"><stop offset="0" stop-color="#fff8e0" stop-opacity="1"/><stop offset=".35" stop-color="#ffe9a8" stop-opacity=".6"/><stop offset="1" stop-color="#ffe9a8" stop-opacity="0"/></radialGradient>`
      + `<linearGradient id="${P}bmg" x1="0" y1="0" x2="0" y2="1"><stop data-r="bm0" offset="0" stop-color="#fff" stop-opacity=".9"/><stop data-r="bm1" offset="1" stop-color="#fff" stop-opacity=".15"/></linearGradient>`
      + `<clipPath id="${P}fbx"><rect x="566" y="494" width="176" height="106"/></clipPath>`
      + `<radialGradient id="${P}flg"><stop offset="0" stop-color="#ffb070" stop-opacity=".5"/><stop offset=".6" stop-color="#ff9a4d" stop-opacity=".15"/><stop offset="1" stop-color="#ff9a4d" stop-opacity="0"/></radialGradient>`
      + `<radialGradient id="${P}gmg"><stop offset="0" stop-color="#9a9a9a"/><stop offset=".55" stop-color="#d2d2d2"/><stop offset="1" stop-color="#fff"/></radialGradient>`
      + `<mask id="${P}gmk"><rect x="0" y="0" width="900" height="855" fill="#fff"/><ellipse cx="640" cy="660" rx="300" ry="210" fill="url(#${P}gmg)"/></mask>`;
    const L = mk('g', { 'pointer-events': 'none' });
    world.insertBefore(L, R('tint'));
    const grade = mk('rect', { x: 0, y: 0, width: 900, height: 855, opacity: 0 }, L);
    grade.style.transition = 'opacity 1.2s, fill 1.2s';
    const fire = mk('image', { x: 0, y: 0, width: 900, height: 855, 'clip-path': `url(#${P}fbx)`, opacity: 0 }, L);
    fire.style.transition = 'opacity 1.2s';
    fire.after(R('fire'));   // Q54: the moving flames stay bright above the evening/night fireplace
    // Q54: firelight in the evening and at night: near the fireplace the night shade is lighter
    // (mask gmk on the grade) plus a faint, steady warm tint (no flicker: Songg).
    const fl = mk('g', { opacity: 0 }, L);
    fl.style.transition = 'opacity 1.2s';
    fl.style.mixBlendMode = 'soft-light';
    mk('ellipse', { cx: 640, cy: 660, rx: 300, ry: 210, fill: `url(#${P}flg)` }, fl);
    const beamG = mk('g', { 'pointer-events': 'none' });
    beamG.style.transition = 'opacity 1.2s';
    beamG.style.mixBlendMode = 'screen';
    R('tricks').before(beamG);
    const moon = mk('g', { opacity: 0 }, R('winView'));
    moon.style.transition = 'opacity 1.2s';
    moon.innerHTML = `<mask id="${P}mm"><rect x="770" y="330" width="215" height="257" fill="#fff"/><circle cx="944" cy="368" r="15" fill="#000"/></mask><circle cx="935" cy="375" r="16" fill="#ffe27a" mask="url(#${P}mm)"/>`;
    const bil = (q, u, v) => { const a = [q[0][0] + (q[1][0] - q[0][0]) * u, q[0][1] + (q[1][1] - q[0][1]) * u], b = [q[3][0] + (q[2][0] - q[3][0]) * u, q[3][1] + (q[2][1] - q[3][1]) * u]; return [a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v]; };
    const hull = (p) => {
      p = p.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const c = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
      const lo = [], up = [];
      for (const x of p) { while (lo.length > 1 && c(lo[lo.length - 2], lo[lo.length - 1], x) <= 0) lo.pop(); lo.push(x); }
      for (const x of p.reverse()) { while (up.length > 1 && c(up[up.length - 2], up[up.length - 1], x) <= 0) up.pop(); up.push(x); }
      return lo.slice(0, -1).concat(up.slice(0, -1));
    };
    const pts = (a) => a.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ');
    drawLight = () => {
      const C = LT[time], k = SEA[season] || 1, rain = wx === 'rain';
      let g = C.grade;
      if (rain) g = time === 'night' ? ['#2c3a63', 0.82, 'multiply'] : ['#8f9bb0', 0.30, 'multiply'];
      grade.setAttribute('fill', g[0]); grade.style.mixBlendMode = g[2]; grade.setAttribute('opacity', g[1]);
      if (time === 'night' || time === 'evening' || (rain && time !== 'morning')) grade.setAttribute('mask', `url(#${P}gmk)`); else grade.removeAttribute('mask');   // Q54 firelight
      R('tint').setAttribute('opacity', 0); R('night').setAttribute('opacity', 0);
      beamG.innerHTML = '';
      if (!rain) {
        svg.querySelector('[data-r="bm0"]').setAttribute('stop-color', C.col);
        svg.querySelector('[data-r="bm1"]').setAttribute('stop-color', C.col);
        const q = C.patch, win = [[WN.x0, WN.y0], [WN.x1, WN.y0], [WN.x1, WN.y1], [WN.x0, WN.y1]];
        mk('polygon', { points: pts(hull(win.concat(q))), fill: `url(#${P}bmg)`, opacity: (C.beam * k).toFixed(2), filter: `url(#${P}lb)` }, beamG);
        const us = [[0, WN.cu - WN.gap / 2], [WN.cu + WN.gap / 2, 1]], vs = [[0, WN.rv[0] - WN.gap / 2], [WN.rv[0] + WN.gap / 2, WN.rv[1] - WN.gap / 2], [WN.rv[1] + WN.gap / 2, 1]];
        const pg = mk('g', { opacity: (C.pop * k).toFixed(2), filter: `url(#${P}lb2)` }, beamG);
        for (const [u0, u1] of us) for (const [v0, v1] of vs) { const qq = [1 - v1, 1 - v0]; mk('polygon', { points: pts([bil(q, u0, qq[0]), bil(q, u1, qq[0]), bil(q, u1, qq[1]), bil(q, u0, qq[1])]), fill: C.col }, pg); }
        if (C.glare) {
          mk('circle', { cx: 330, cy: 175, r: 150, fill: `url(#${P}glr)`, opacity: (0.9 * k).toFixed(2) }, beamG);
          const rays = mk('g', { stroke: '#fff4cf', 'stroke-width': 3, 'stroke-linecap': 'round', opacity: 0.55, filter: `url(#${P}lb2)` }, beamG);
          for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, r0 = 24, r1 = i % 2 ? 95 : 150; mk('line', { x1: 330 + Math.cos(a) * r0, y1: 175 + Math.sin(a) * r0, x2: 330 + Math.cos(a) * r1, y2: 175 + Math.sin(a) * r1 }, rays); }
        }
      }
      moon.setAttribute('opacity', time === 'night' && !rain ? 1 : 0);
      if (roomHref) fire.setAttribute('href', roomHref);
      fire.setAttribute('opacity', time === 'morning' ? 0 : 1);   // Q56: fire is lit from the afternoon
      R('fire').style.display = time === 'morning' ? 'none' : '';
      fl.setAttribute('opacity', time === 'night' ? 1 : time === 'evening' || (rain && time !== 'morning') ? 0.6 : 0);
    };
  }

  // ---- door (garden) and window + arrow (inside) take you to the other place ----
  let door = null;
  if (!IN) {
    const r = mk('rect', { fill: '#fff', 'fill-opacity': 0, rx: 40, 'aria-label': 'Go inside' });
    r.style.cursor = 'pointer';
    r.addEventListener('click', (e) => { e.stopPropagation(); if (opt.onGo) opt.onGo('in'); });
    R('dish').before(r);
    door = r;
  } else {
    const v = R('winView');
    const r = mk('rect', { x: v.getAttribute('x'), y: v.getAttribute('y'), width: v.getAttribute('width'), height: v.getAttribute('height'), fill: '#fff', 'fill-opacity': 0 });
    r.style.cursor = 'pointer';
    r.addEventListener('click', (e) => { e.stopPropagation(); if (opt.onGo) opt.onGo('out'); });
    R('gsUnder').before(r);
    const t = mk('g', { style: 'cursor:pointer', 'aria-label': 'Back to the garden' }, world);
    t.innerHTML = '<circle cx="60" cy="460" r="34" fill="#fff" opacity=".85"/><path d="M72 444 L52 460 L72 476" fill="none" stroke="#3d7a63" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>';
    t.addEventListener('click', (e) => { e.stopPropagation(); if (opt.onGo) opt.onGo('out'); });
  }

  // ---- room gifts (inside only) ----
  function setGifts(gifts) {
    if (!IN) return;
    const lay = R('gifts'), under = R('gsUnder');
    lay.innerHTML = '';
    under.innerHTML = '';
    for (const g of gifts) {
      const b = GIFT_SPOTS[g.key], url = art.links[`gifts/${g.key}.png`];
      if (!g.bought || !g.shown || !b || !url) continue;
      const im = mk('image', { href: url, x: b[0], y: b[1], width: b[2], height: b[3], 'aria-label': g.name }, g.key === 'room_rug' ? under : lay);
      im.style.cursor = 'pointer';
      im.addEventListener('click', (e) => { e.stopPropagation(); if (opt.onGiftTap) opt.onGiftTap(g.key); });
    }
  }

  // ---- seasonal decorations (Q51): twinkle lights + the Christmas tree ----
  // Each bulb: a soft glow (aura) and a small bright bulb. They twinkle gently, each at its
  // own pace (CSS .pet-bulb); still on phones / reduced motion, paused when not on screen.
  function lightString(lay, { pts, sag }, n0) {
    let d = `M${pts[0][0]} ${pts[0][1]}`, n = n0;
    const wire = mk('path', { fill: 'none', stroke: '#2f4a35', 'stroke-width': 2.2, 'stroke-linecap': 'round', opacity: 0.85 });
    const aura = mk('path', { fill: 'none', stroke: '#ffd37a', 'stroke-width': 40, 'stroke-linecap': 'round', opacity: 0.22, filter: `url(#${P}gaura)` });
    const bulbs = mk('g');
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      const cx = (ax + bx) / 2, cy = (ay + by) / 2 + sag * 2;   // a curve that droops by "sag" in the middle
      d += ` Q${cx} ${cy} ${bx} ${by}`;
      const per = Math.max(5, Math.round(Math.hypot(bx - ax, by - ay) / 21));
      for (let k = 1; k < per; k++) {
        const t = k / per, u = 1 - t;
        const x = u * u * ax + 2 * u * t * cx + t * t * bx, y = u * u * ay + 2 * u * t * cy + t * t * by;
        const c = n++ % BULB.length;
        const b = mk('g', { class: 'pet-bulb' }, bulbs);
        b.style.animationDelay = `${-((n * 0.73) % 3.2).toFixed(2)}s`;
        b.style.animationDuration = `${(2.6 + (n % 5) * 0.35).toFixed(2)}s`;
        mk('circle', { cx: x, cy: y + 8, r: 30, fill: `url(#${P}bulb${c})` }, b);
        mk('rect', { x: x - 2.8, y: y - 1, width: 5.6, height: 5, rx: 1.2, fill: '#3b4a3c' }, b);
        mk('ellipse', { cx: x, cy: y + 9, rx: 5, ry: 6.6, fill: BULB[c] }, b);
        mk('ellipse', { cx: x - 1.5, cy: y + 7, rx: 1.6, ry: 2.2, fill: '#fff', opacity: 0.85 }, b);
      }
    }
    wire.setAttribute('d', d); aura.setAttribute('d', d);
    lay.append(aura, wire, bulbs);
    return n;
  }
  function pics(lay, set) {
    for (const [f, x, y, w, h] of XMAS[set]) {
      const url = art.links[`decor/${f}.png`];
      if (!url) continue;
      if (f === 'xmas_tree') mk('ellipse', { cx: x + w / 2, cy: y + h - 4, rx: w * 0.36, ry: 12, fill: '#000', opacity: 0.12 }, lay);
      const im = mk('image', { href: url, x, y, width: w, height: h, preserveAspectRatio: 'xMidYMax meet' }, lay);
      if (f === 'xmas_tree' || f === 'xmas_snowman') {
        im.style.cursor = 'pointer';
        im.addEventListener('click', (e) => { e.stopPropagation(); if (opt.onDecorTap) opt.onDecorTap(f); });
      } else im.setAttribute('pointer-events', 'none');
    }
  }
  function setDecor(list) {
    const lay = R('decor');
    lay.innerHTML = '';
    R('lights').innerHTML = '';
    const up = Object.fromEntries((list || []).filter((d) => d.shown).map((d) => [d.key, d]));
    if (IN && up.xmas_tree) pics(lay, 'tree');
    if (IN && up.xmas_room) pics(lay, 'room');
    if (!IN && up.xmas_garden) pics(lay, 'garden');
    if (up[IN ? 'xmas_room' : 'xmas_garden']) {
      const g = mk('g', { class: 'pet-lights', 'pointer-events': 'none' }, R('lights'));   // above the night shade, so they glow
      let n = 0;
      for (const str of LIGHTS[IN ? 'inside' : 'garden']) n = lightString(g, str, n);
    }
  }

  // ---- New Year (Q54): fireworks in the garden sky + a "Happy New Year" banner ----
  // Comes up by itself around New Year (the panel decides the dates). Drawn here, no
  // pictures. The room sees the fireworks through its window (the same sky).
  function setNewYear(year) {
    const sky = R('sky');
    sky.innerHTML = '';
    if (!IN) R('nyBanner').innerHTML = '';
    if (!year) return;
    NY_FW.forEach(([x, y, r, dur, delay], i) => {
      const g = mk('g', { transform: `translate(${x} ${y})` }, sky);
      const fw = mk('g', { class: 'pet-fw' }, g);
      fw.style.animationDuration = `${dur}s`;
      fw.style.animationDelay = `${delay}s`;
      const c1 = BULB[i % BULB.length], c2 = BULB[(i + 2) % BULB.length];
      mk('circle', { r: r * 0.5, fill: `url(#${P}bulb${i % BULB.length})` }, fw);
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2 + i, c = k % 2 ? c2 : c1, cs = Math.cos(a), sn = Math.sin(a);
        mk('line', { x1: cs * r * 0.42, y1: sn * r * 0.42, x2: cs * r * 0.8, y2: sn * r * 0.8, stroke: c, 'stroke-width': 4, 'stroke-linecap': 'round' }, fw);
        mk('circle', { cx: cs * r, cy: sn * r, r: 3.6, fill: c }, fw);
      }
    });
    if (IN) return;
    // The banner hangs on the front of the house, just under the roof (cool-season house;
    // it moves with the house in the other seasons, like the Christmas decorations).
    const b = mk('g', { class: 'pet-nyb' }, R('nyBanner'));
    b.style.cursor = 'pointer';
    b.addEventListener('click', (e) => { e.stopPropagation(); if (opt.onDecorTap) opt.onDecorTap('newyear'); });
    mk('path', { d: 'M236 524 L196 527 L210 542 L196 558 L244 560 Z', fill: '#b8343a' }, b);
    mk('path', { d: 'M732 524 L772 527 L758 542 L772 558 L724 560 Z', fill: '#b8343a' }, b);
    mk('path', { d: 'M222 516 Q484 532 746 516 L746 552 Q484 568 222 552 Z', fill: '#e5484d' }, b);
    mk('path', { d: 'M222 520 Q484 536 746 520 M222 548 Q484 564 746 548', fill: 'none', stroke: '#ffd36b', 'stroke-width': 2.2, opacity: 0.9 }, b);
    for (const x of [230, 738]) mk('circle', { cx: x, cy: 522, r: 4.5, fill: '#7a5b3e' }, b);
    const t = mk('text', { x: 484, y: 552, 'text-anchor': 'middle', 'font-size': 28, 'font-weight': 800, fill: '#fff', textLength: 440, lengthAdjust: 'spacingAndGlyphs', 'font-family': 'inherit' }, b);
    t.textContent = 'HAPPY NEW YEAR ';
    mk('tspan', { fill: '#ffd36b' }, t).textContent = String(year);
  }

  // ---- tricks (items stay in the scene; a taught trick plays its pose) ----
  const TG = {};
  let learned = {};
  for (const k in art.tricks) {
    const a = art.tricks[k];
    if (a.place !== kind) continue;
    const g = mk('g', { transform: `translate(${a.T[0]} ${a.T[1]}) scale(${a.S}) translate(${-a.origin[0]} ${-a.origin[1]})` }, R('tricks'));
    const fixed = mk('g', {}, g), pz = mk('g', {}, g);
    pz.style.transition = 'opacity .35s';
    pz.style.opacity = 0;
    pz.style.display = 'none';
    const anim = [];
    for (const p of a.paths) {
      if (p.kind === 'item') { const f = mk('path', { d: p.d, fill: p.fill }, fixed); f.style.cursor = 'pointer'; }
      const q = mk('path', { d: p.d, fill: p.fill }, pz);
      if (p.kind !== 'item') anim.push({ el: q, kind: p.kind, eye: p.eye });
    }
    const cb = a.catBox;
    TG[k] = { a, fixed, pose: pz, anim, cx: (cb[0] + cb[2]) / 2, by: a.catBottom };
    fixed.addEventListener('click', (e) => {
      e.stopPropagation();
      if (learned[k] && !busy) startTrick(k);
      else if (opt.onTrickTap) opt.onTrickTap(k);
    });
  }
  function trickTick(now) {
    const g = TG[live], t = now / 1000, a = g.a;
    const s = 1 + 0.014 * Math.sin(t * 2 * Math.PI / 3.2), br = `translate(${g.cx} ${g.by}) scale(1 ${s}) translate(${-g.cx} ${-g.by})`;
    const ang = 7 * Math.sin(t * 2 * Math.PI / 3), tb = a.tailBase;
    const ph = t % 3.6, k = ph < 0.16 ? Math.max(0.08, Math.abs(1 - ph / 0.08)) : 1;
    for (const n of g.anim) {
      let tr = br;
      if (n.kind === 'tail' && tb) tr += ` rotate(${ang} ${tb[0]} ${tb[1]})`;
      if (n.eye && k < 1) tr += ` translate(${n.eye[0]} ${n.eye[1]}) scale(1 ${k}) translate(${-n.eye[0]} ${-n.eye[1]})`;
      n.el.setAttribute('transform', tr);
    }
  }
  function showTrickPose(k, on) {
    const g = TG[k];
    if (on) {
      g.pose.style.display = '';
      requestAnimationFrame(() => { g.pose.style.opacity = 1; });
      g.fixed.style.visibility = 'hidden';
      petG.style.visibility = R('shadow').style.visibility = 'hidden';
      live = k;
    } else {
      g.pose.style.opacity = 0;
      setTimeout(() => { g.pose.style.display = 'none'; }, 350);
      g.fixed.style.visibility = '';
      petG.style.visibility = R('shadow').style.visibility = '';
      live = null;
    }
  }
  function leave() {
    if (busy) return;
    busy = true;
    path(X > 600 ? [[600, 808], [-160, 808]] : [[X, 808], [-160, 808]], true, () => {
      busy = false;
      visiting = false;
      if (opt.leftAgain) opt.leftAgain();
    });
  }
  function startTrick(k, solo = false) {
    if (!TG[k]) return false;
    if (night) { say('Shh, the pet is sleeping. Try again in the morning.'); return false; }
    if (busy || FEED || WALK) return false;
    if (away) {
      if (!IN) { say(wx === 'rain' ? "It's raining, so your pet stays dry inside. Try the garden later. 🌧️" : 'Your pet is inside right now. Try again in a moment.'); return false; }
      if (!opt.comeIn) return false;
      visiting = true;
      opt.comeIn();
      X = -140; FLOOR = 808; where = 'house';
      say(solo ? 'Your pet is popping in to play! 🐾' : 'Your pet heard you and is coming in! 🐾');
    }
    busy = true;
    act = null;
    nextIdle = performance.now() + 90000;
    const go = TRICK_GO[k] || [[X, FLOOR]];
    const run = ++trickRun;
    const pts = (visiting && IN && go[0][0] > 600) ? [[600, 808], ...go] : go;
    path(pts, visiting, () => {
      showTrickPose(k, true);
      setTimeout(() => {
        if (run !== trickRun) return;
        showTrickPose(k, false);
        play('happy');
        busy = false;
        nextIdle = performance.now() + 40000;
        if (visiting) setTimeout(() => { if (run === trickRun) leave(); }, 2600);
      }, 6500);
    });
    kick();
    return true;
  }

  // Q101: the person went back to the garden mid-visit, so the pet goes back out straight away
  // (this scene is paused then, and the visit would never finish). A treat is always eaten first.
  function endVisit() {
    if (!visiting || FEED || pendingFeed) return;
    trickRun++;
    if (live) showTrickPose(live, false);
    WALK = null; act = null;
    busy = visiting = false;
    if (opt.leftAgain) opt.leftAgain();
  }

  // Q101: now and then the pet does a trick by itself, only ones the team has already taught.
  // Called from step() only: never at night and never on still phones / reduced motion. In the
  // day the pet lives in the garden, so for a room trick it pops inside, then goes back out.
  function soloTrick(now) {
    if (BATH || pendingFeed || (wx === 'rain' && !IN)) return false;
    const known = Object.keys(TG).filter((k) => learned[k]);
    if (!known.length) return false;
    const others = known.filter((k) => k !== lastSolo), pick = others.length ? others : known;
    const k = pick[Math.floor(Math.random() * pick.length)];
    if (!startTrick(k, true)) return false;
    lastSolo = k;
    nextSolo = now + 180000 + Math.random() * 120000;   // every 3 to 5 minutes
    return true;
  }

  // ---- what the panel can do ----
  if (IN) prepRoom();
  setWeather('clear');
  return {
    el: host,
    kind,
    get busy() { return busy || !!FEED || !!WALK; },
    get visiting() { return visiting; },
    setEnv({ t, s, w }) {
      const nightWas = night;
      time = t; season = s;
      night = t === 'night';
      const pic = art.links[SEASON_PIC[s]];
      if (pic) R('bg').setAttribute('href', pic);
      const T = TOD[t];
      R('tint').setAttribute('fill', T[0]);
      R('tint').setAttribute('opacity', T[1]);
      R('tint').style.mixBlendMode = T[3];
      R('glow').setAttribute('opacity', T[2]);
      R('stars').setAttribute('opacity', night ? 1 : 0);
      R('night').setAttribute('opacity', night ? 0.75 : 0);   // Q55: room's night blue (multiply)
      if (!IN) {
        makeFg(s);
        const g = GLOW[s] || GLOW.summer;
        ['x', 'y', 'width', 'height'].forEach((a, i) => R('gw').setAttribute(a, g[i]));
        R('gr').setAttribute('cx', g[4]); R('gr').setAttribute('cy', g[5]);
        const b = DOOR[s] || DOOR.summer;
        const shift = `translate(${b[0] - DOOR.winter[0]} ${b[1] - DOOR.winter[1]})`;
        R('lights').setAttribute('transform', shift);
        R('decor').setAttribute('transform', shift);
        R('nyBanner').setAttribute('transform', shift);
        const ch = CHIM[s] || CHIM.summer;
        R('smokeAt').setAttribute('transform', `translate(${ch[0]} ${ch[1]})`);
        R('smoke').style.display = t === 'morning' ? 'none' : '';   // Q56: smoke while the fire is lit
        ['x', 'y', 'width', 'height'].forEach((a, i) => door.setAttribute(a, b[i]));
        R('rainFl').style.display = s === 'autumn' ? '' : 'none';
      } else {
        R('winNight').setAttribute('opacity', night ? 0.6 : 0);
      }
      R('noFlakes').style.display = s === 'winter' ? '' : 'none';
      if (w !== wx) setWeather(w);
      drawLight();
      if (night !== nightWas) goNight(night);
      kick();
    },
    setAway(a) {
      away = !!a;
      for (const el of [petG, wkG, R('shadow'), R('fish')]) el.style.visibility = away ? 'hidden' : '';
      if (away) { bathEnd(); WALK = null; act = null; showPet(); [X, FLOOR] = SPOTS.house; where = 'house'; }
      kick();
    },
    setGifts,
    setLearned(list) { learned = Object.fromEntries(list.filter((t) => t.learned).map((t) => [t.key, true])); },
    hasTrick: (k) => !!TG[k],
    trick: (k) => startTrick(k),
    endVisit,
    feed() { if (night) return false; if (busy || FEED) pendingFeed = true; else feedNow(); kick(); return true; },
    happy() { play('happy'); },
    bubbles,
    shower,
    setFresh(v) { fresh = !!v; },
    hearts(n = 6) { heartsFx(X, FLOOR - PS * 75, n); },
    spot(key) { const b = GIFT_SPOTS[key]; if (b) heartsFx(b[0] + b[2] / 2, b[1] + 10, 4); },
    pause(p) { if (paused && !p) nextSolo = Math.max(nextSolo, performance.now() + 20000); paused = !!p; host.classList.toggle('pet-paused', paused); if (!paused) kick(); },
    setDecor,
    setNewYear,
    destroy() { dead = true; host.remove(); },
  };
}
