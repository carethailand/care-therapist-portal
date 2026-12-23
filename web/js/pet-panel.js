// The team pet panel in CARE Connect (Portal 080 + Q49), built from the approved
// mock (pet4/home.html): a garden and a fireplace room, a Garden / Inside switch,
// treats, room gifts, tricks, and Admin + Portal manager settings.
// Everyone signed in sees and uses the pet; the database decides everything
// (hearts, prices, who may change what). Hearts are private: only you see yours.
import {
  petState, chipIn, buyGift, giveTreat, setName, giftShow, bath, setSky, setPrice, decorShow, artLinks, artJson,
} from './pet-data.js';
import { makeScene } from './pet-scene.js';
import { esc } from './ui.js';
import { icon } from './icons.js';

const SIZE = { S: 'Small', M: 'Medium', B: 'Big' };
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// Q61: phones and tablets move like the website. Only people who switched on
// "Reduce motion" on their device get a still picture (it moves after a tap).
const isStill = () => reduce();

// Thailand clock → time of day, season, and today's weather (the same for everyone).
function bkk() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, month: +p.month, hour: +p.hour };
}
function envNow(sky) {
  const { day, month, hour } = bkk();
  // Q59 (Songg): morning 6-14, afternoon 14-17 (golden light, fire lit), evening 17-19, night 19-6.
  const t = hour >= 6 && hour < 14 ? 'morning' : hour >= 14 && hour < 17 ? 'afternoon' : hour >= 17 && hour < 19 ? 'evening' : 'night';
  const s = month >= 3 && month <= 5 ? 'summer' : month >= 6 && month <= 10 ? 'autumn' : 'winter';   // hot / rainy / cool
  // Rainy season: some afternoons it rains (picked from the date, so everyone sees the same sky).
  let h = 0;
  for (const c of day) h = (h * 31 + c.charCodeAt(0)) % 1000;
  // Q97: Admin / Portal manager can choose today's sky for everyone.
  const w = sky === 'rain' || sky === 'clear' ? sky : s === 'autumn' && hour >= 14 && hour < 18 && h % 10 < 4 ? 'rain' : 'clear';
  return { t, s, w };
}

// New Year (Q54): fireworks + banner show by themselves from 30 Dec to 5 Jan (Thailand date).
// Returns the year to write on the banner, or null outside those days.
const NY_FROM = 30, NY_TO = 5;
function newYear(day) {
  const [y, m, d] = String(day || '').split('-').map(Number);
  if (m === 12 && d >= NY_FROM) return y + 1;
  if (m === 1 && d <= NY_TO) return y;
  return null;
}

export async function mountPet(box, { onError } = {}) {
  box.innerHTML = '<p class="muted">Loading the team pet…</p>';
  let st;
  let art;
  try {
    st = await petState();
  } catch (e) {
    box.innerHTML = `<h2>🐾 Team pet</h2><p class="muted">The team pet isn't ready yet. ${esc(e.message)}</p>`;
    return null;
  }
  try {
    const [links, cat, tricks, smoke] = await Promise.all([artLinks(), artJson('cat/cat.json'), artJson('cat/tricks.json'),
      artJson('effects/smoke.json').catch(() => null)]);   // Q56: optional
    art = { links, cat, tricks, smoke };
  } catch (e) {
    box.innerHTML = `<h2>🐾 Team pet</h2><p class="muted">The pet's pictures aren't in the art store yet. ${esc(e.message)}</p>`;
    if (onError) onError(e);
    return null;
  }

  const still = isStill();
  let env = envNow(st.pet?.sky);
  let visit = null;    // 'in' while the pet pops inside for a trick
  let view = null;
  let shown = true;    // the panel is on screen (phones: Pet tab; desktop: scrolled into view)
  let shownNY = null;  // the year the New Year fireworks are up for (null = not up)

  box.innerHTML = `
    <div class="pet-head">
      <h2 data-name></h2>
      <span class="pet-wallet" title="Only you can see your hearts">♥︎ My hearts: <b data-hearts></b></span>
    </div>
    <div class="pet-stage" data-stage>
      <div class="pet-top">
        <div class="pet-where" role="tablist" aria-label="Where to look">
          <button type="button" role="tab" data-go="out">🏡 Garden<span class="pet-dot" title="The pet is here"></span></button>
          <button type="button" role="tab" data-go="in">🛋️ Inside<span class="pet-dot" title="The pet is here"></span></button>
        </div>
        <div class="pet-note" data-note hidden><span data-note-t></span><button type="button" data-note-b></button></div>
      </div>
    </div>
    <p class="pet-msg muted small" data-msg aria-live="polite"></p>
    <div class="pet-actions">
      <button type="button" class="small-btn primary" data-treat>🐟 Treat · free</button>
      <button type="button" class="small-btn" data-shop>${icon('gift')} Room gifts</button>
      <button type="button" class="small-btn" data-tricks>${icon('sparkles')} Tricks</button>
      <button type="button" class="small-btn" data-admin hidden>${icon('settings')} Pet settings</button>
    </div>
    <p class="pet-info muted small"><span data-treats></span><span data-chips></span><span data-fresh hidden> · Fresh from a shower ✨ <button type="button" class="pet-watch" data-watch>Watch it again</button></span></p>
    <p class="muted small pet-how">Everyone starts with 3 hearts. Send a thank-you to earn 2 (the person it's for gets 1, posted or private). Hearts arrive each Monday. Only you see your hearts.</p>
    <p class="credit">Designed by <a href="https://www.freepik.com" target="_blank" rel="noopener">Freepik</a></p>
    <dialog class="dlg pet-dlg" data-dlg></dialog>`;
  const $ = (s) => box.querySelector(s);
  const dlg = $('[data-dlg]');
  const say = (t) => { $('[data-msg]').textContent = t; };
  // Q97: each person sees today's shower once by itself, then can watch it again.
  const SEEN = 'care-pet-shower-seen';
  const seenToday = () => { try { return localStorage.getItem(SEEN) === st.today; } catch { return true; } };
  const markSeen = () => { try { localStorage.setItem(SEEN, st.today); } catch { /* private window */ } };

  // ---- the two places ----
  const S = {};
  const common = {
    still,
    onMsg: say,
    onGo: (k) => go(k),
    onGiftTap: (key) => {
      const g = st.gifts.find((x) => x.key === key);
      if (g) say(`${g.name} · ${g.from ? `a gift from ${g.from}` : 'a gift from the team'} 💝`);
    },
    onTrickTap: (key) => openTricks(key),
    onDecorTap: (f) => say(f === 'newyear' ? `Happy New Year ${newYear(st.today)}! Thank you for everything this year, from all of us at CARE. 🎆` : f === 'xmas_snowman' ? 'A snowman came to visit! ☃️ (Snow in Thailand: only at CARE.)' : 'A Christmas tree for the team. Merry Christmas from all of us at CARE! 🎄✨'),
    comeIn: () => { visit = 'in'; apply(); },
    leftAgain: () => { visit = null; apply(); },
  };
  try {
    S.out = makeScene('out', art, common);
    S.in = makeScene('in', art, common);
  } catch (e) {
    box.querySelector('[data-stage]').innerHTML = `<p class="muted">The pet couldn't be drawn. ${esc(e.message)}</p>`;
    return null;
  }
  const stage = $('[data-stage]');
  stage.prepend(S.out.el, S.in.el);

  const catWhere = () => visit || (env.t === 'night' || env.w === 'rain' ? 'in' : 'out');
  function apply() {
    for (const k of ['out', 'in']) S[k].setEnv(env);
    const c = catWhere();
    S.out.setAway(c !== 'out');
    S.in.setAway(c !== 'in');
    for (const b of box.querySelectorAll('[data-go]')) b.classList.toggle('cat', b.dataset.go === c);
    note();
  }
  // Q97: the shower happens where the pet is, on the screen the person is looking at.
  function playShower() {
    if (env.t === 'night') { say('Shh, the pet is sleeping. Watch the shower again in the morning.'); return; }
    const c = catWhere();
    const wait = c === view ? 0 : 500;
    go(c);
    setTimeout(() => {
      if (S[c].shower()) { markSeen(); say('Shower time! Splish splash… 🚿'); } else say('The pet is busy. Try again in a moment.');
    }, wait);
  }
  function autoShower() {
    if (!st.pet?.bath_today || still || !shown || env.t === 'night' || seenToday() || S[catWhere()].busy) return;
    playShower();
  }
  function note() {
    const c = catWhere();
    const n = $('[data-note]');
    n.hidden = c === view;
    if (c === view) return;
    $('[data-note-t]').textContent = c === 'in'
      ? (visit ? 'Playing inside 🧶' : env.w === 'rain' ? 'Inside, out of the rain 🌧️' : 'Asleep by the fire 🔥')
      : 'Out in the garden ☀️';
    $('[data-note-b]').textContent = c === 'in' ? 'Go inside' : 'Go out';
  }
  function go(k, first = false) {
    if (k === view) return;
    const from = view && S[view];
    const to = S[k];
    if (from) {
      if (!reduce() && !first) {
        from.el.style.transformOrigin = view === 'out' ? '63% 85%' : '30% 40%';
        from.el.style.transform = 'scale(1.25)';
        setTimeout(() => { from.el.style.transform = ''; }, 460);
      }
      from.el.classList.add('off');
      from.pause(true);
    }
    to.el.style.transform = '';
    to.el.classList.remove('off');
    view = k;
    to.pause(!shown);
    for (const b of box.querySelectorAll('[data-go]')) b.setAttribute('aria-selected', String(b.dataset.go === k));
    if (!first) say(k === 'in' ? 'Inside the fireplace room. Tap the window (or the arrow) to go back out.' : 'In the garden. Tap the door to go inside.');
    note();
  }
  S.out.el.classList.add('off');
  S.in.el.classList.add('off');
  for (const b of box.querySelectorAll('[data-go]')) b.addEventListener('click', () => go(b.dataset.go));
  $('[data-note-b]').addEventListener('click', () => go(catWhere()));

  // ---- numbers and labels from the database ----
  function paint() {
    $('[data-name]').textContent = `🐾 ${st.pet?.name || 'Our team pet'}`;
    $('[data-hearts]').textContent = String(st.my_hearts ?? 0);
    const left = st.treats_left ?? 0;
    $('[data-treats]').textContent = left ? `${left} treat${left === 1 ? '' : 's'} left today (whole team).` : 'No treats left today.';
    $('[data-treat]').disabled = !left;
    const chips = [];
    if (left < 2) chips.push('Had a treat today 💗');
    $('[data-chips]').textContent = chips.length ? ` ${chips.join(' · ')}` : '';
    $('[data-fresh]').hidden = !st.pet?.bath_today;
    for (const k of ['out', 'in']) S[k].setFresh(!!st.pet?.bath_today && seenToday());
    $('[data-admin]').hidden = !st.can_manage;
    // The Christmas tree stands in the big plant's corner: only one shows there (Q51).
    const treeUp = (st.decor || []).some((d) => d.key === 'xmas_tree' && d.shown) && !!art.links['decor/xmas_tree.png'];
    S.in.setGifts((st.gifts || []).filter((g) => !(treeUp && g.key === 'room_plant')));
    S.in.setDecor(st.decor || []);
    S.out.setDecor(st.decor || []);
    const ny = newYear(st.today);
    if (ny !== shownNY) { shownNY = ny; S.in.setNewYear?.(ny); S.out.setNewYear?.(ny); }   // ?. : an old saved pet-scene.js has no New Year yet
    S.out.setLearned(st.tricks || []);
    S.in.setLearned(st.tricks || []);
  }
  async function reload() {
    try { st = await petState(); } catch (e) { say(e.message); return; }
    paint();
    const e = envNow(st.pet?.sky);
    if (e.t !== env.t || e.s !== env.s || e.w !== env.w) { env = e; apply(); }
  }

  $('[data-watch]').addEventListener('click', playShower);

  // ---- treat ----
  $('[data-treat]').addEventListener('click', async (e) => {
    if (env.t === 'night') { say('Treats are for daytime. The pet is napping.'); return; }
    if ((st.treats_left ?? 0) < 1) { say('No treats left today. Come back tomorrow!'); return; }
    e.target.disabled = true;
    try { await giveTreat(); } catch (err) { say(err.message); e.target.disabled = false; return; }
    const c = catWhere();
    if (c !== view) { go(c); setTimeout(() => S[c].feed(), 500); } else S[c].feed();
    say('Treat in the bowl! The pet heads over to eat. (No name is shown for treats.)');
    await reload();
  });

  // ---- room gifts ----
  $('[data-shop]').addEventListener('click', () => openShop());
  function giftRow(g) {
    const pic = art.links[`gifts/${g.key}.png`];
    const status = g.bought
      ? `<span class="chip ok">${g.from ? `Gift from ${esc(g.from)}` : 'Gift from the team'}</span>${g.shown ? '' : ' <span class="muted small">(put away for now)</span>'}`
      : `<button type="button" class="small-btn primary" data-buy="${esc(g.key)}">Buy · ${g.price} ♥︎</button>`;
    return `<li class="pet-item">
      <span class="pet-th">${pic ? `<img src="${esc(pic)}" alt="" loading="lazy">` : ''}</span>
      <span><strong>${esc(g.name)}</strong> <span class="muted small">${SIZE[g.size] || ''} · ${g.price} ♥︎</span><br>
        <span class="muted small">Spot: ${esc(g.spot)}</span></span>
      <span class="pet-item-act">${status}</span></li>`;
  }
  function openShop() {
    dlg.innerHTML = `<h2>${icon('gift')} Room gifts</h2>
      <p class="muted small">Gifts for the fireplace room. Each one can be given once, and stays in the room for everyone. You have <strong>${st.my_hearts ?? 0} ♥︎</strong>.</p>
      <ul class="pet-list">${(st.gifts || []).map(giftRow).join('')}</ul>
      <div class="dlg-actions"><button type="button" data-close>Close</button></div>`;
    dlg.querySelector('[data-close]').addEventListener('click', () => dlg.close());
    for (const b of dlg.querySelectorAll('[data-buy]')) b.addEventListener('click', () => askBuy(b.dataset.buy));
    if (!dlg.open) dlg.showModal();
  }
  function askBuy(key) {
    const g = st.gifts.find((x) => x.key === key);
    if (!g) return;
    const enough = (st.my_hearts ?? 0) >= g.price;
    dlg.innerHTML = `<h2>Give the ${esc(g.name.toLowerCase())}?</h2>
      <p>${g.price} hearts. It goes to: ${esc(g.spot)}. You have ${st.my_hearts ?? 0} hearts.</p>
      ${enough ? '' : `<p class="small">${icon('alert-triangle')} Not enough hearts yet: you need ${g.price}. Send a thank-you, idea or concern to earn hearts (they arrive each Monday).</p>`}
      <label class="check"><input type="checkbox" data-show checked> <span>Show my name on this gift</span></label>
      <div class="dlg-actions"><button type="button" class="primary" data-ok ${enough ? '' : 'disabled'}>Give it · ${g.price} ♥︎</button><button type="button" data-back>Back</button></div>
      <p class="error small" data-err></p>`;
    dlg.querySelector('[data-back]').addEventListener('click', openShop);
    dlg.querySelector('[data-ok]').addEventListener('click', async (e) => {
      e.target.disabled = true;
      try { await buyGift(key, dlg.querySelector('[data-show]').checked); } catch (err) { dlg.querySelector('[data-err]').textContent = err.message; e.target.disabled = false; return; }
      dlg.close();
      await reload();
      go('in');
      setTimeout(() => S.in.spot(key), 300);
      say(`The ${g.name.toLowerCase()} is in the room now. Thank you! 💝`);
    });
  }

  // ---- tricks ----
  $('[data-tricks]').addEventListener('click', () => openTricks());
  function openTricks(focus = null) {
    const rows = (st.tricks || []).map((t) => {
      const pct = Math.min(100, Math.round(100 * t.paid / Math.max(1, t.cost)));
      return `<li class="pet-trick${focus === t.key ? ' focus' : ''}">
        <span><strong>${esc(t.name)}</strong> <span class="muted small">(${t.place === 'inside' ? 'inside' : 'garden'})</span>
          ${t.learned ? '<span class="chip ok">learned</span>' : ''}
          <span class="pet-bar"><i style="width:${pct}%"></i></span>
          <span class="muted small">${t.learned ? 'Tap it in the scene any time. Free.' : `${t.paid} of ${t.cost} hearts`}</span></span>
        <span class="pet-item-act">${t.learned ? `<button type="button" class="small-btn" data-show-trick="${esc(t.key)}">Show me</button>`
          : `<button type="button" class="small-btn primary" data-chip="${esc(t.key)}">Chip in 1 ♥︎</button>`}</span></li>`;
    }).join('');
    dlg.innerHTML = `<h2>${icon('sparkles')} Tricks</h2>
      <p class="muted small">The team chips in hearts together. When a trick is paid for, the pet knows it for good: tap its thing in the scene to see it. Nobody's name is shown. You have <strong>${st.my_hearts ?? 0} ♥︎</strong>.</p>
      <ul class="pet-list">${rows}</ul>
      <p class="error small" data-err></p>
      <div class="dlg-actions"><button type="button" data-close>Close</button></div>`;
    dlg.querySelector('[data-close]').addEventListener('click', () => dlg.close());
    for (const b of dlg.querySelectorAll('[data-chip]')) {
      b.addEventListener('click', async () => {
        b.disabled = true;
        let r;
        try { r = await chipIn(b.dataset.chip, 1); } catch (err) { dlg.querySelector('[data-err]').textContent = err.message; b.disabled = false; return; }
        await reload();
        if (r?.learned) {
          dlg.close();
          const t = st.tricks.find((x) => x.key === b.dataset.chip);
          say(`The team taught a new trick: ${t?.name || ''}! 🎉`);
          doTrick(b.dataset.chip);
        } else openTricks(b.dataset.chip);
      });
    }
    for (const b of dlg.querySelectorAll('[data-show-trick]')) b.addEventListener('click', () => { dlg.close(); doTrick(b.dataset.showTrick); });
    if (!dlg.open) dlg.showModal();
  }
  function doTrick(key) {
    const k = S.in.hasTrick(key) ? 'in' : 'out';
    if (k === 'out' && catWhere() !== 'out') {
      say(env.t === 'night' ? 'Shh, the pet is sleeping. Try again in the morning.' : "It's raining, so your pet stays dry inside. Try the garden later. 🌧️");
      return;
    }
    go(k);
    setTimeout(() => S[k].trick(key), 480);
  }

  // ---- Admin + Portal manager ----
  // Seasonal decorations (Q51). Lights: up / down. The tree shares the big plant's corner,
  // so that corner is a choice: the plant (if it was given) or the tree.
  function decorHtml() {
    const ds = (st.decor || []).filter((d) => d.season === 'christmas');
    if (!ds.length) return '';
    const tree = ds.find((d) => d.key === 'xmas_tree');
    const plant = (st.gifts || []).find((g) => g.key === 'room_plant');
    const anyUp = ds.some((d) => d.shown);
    const what = { xmas_room: 'Twinkle lights, stockings and bows', xmas_garden: 'Lights on the roof, wreath, snowman, little trees' };
    const row = (d) => `<li class="pet-item pet-item-2"><span><strong>${esc(d.name)}</strong><br><span class="muted small">${esc(what[d.key] || '')}${what[d.key] ? ' · ' : ''}${d.shown ? 'up' : 'taken down'}</span></span>
      <span class="pet-item-act"><button type="button" class="small-btn" data-decor="${esc(d.key)}" data-to="${d.shown ? '0' : '1'}">${d.shown ? 'Take down' : 'Put up'}</button></span></li>`;
    return `<h3>🎄 Christmas decorations</h3>
      <p class="muted small">Free, for everyone to see.</p>
      <ul class="pet-list">${ds.filter((d) => d !== tree).map(row).join('')}
      ${tree ? `<li class="pet-item pet-item-2"><span><strong>Corner by the armchair</strong><br><span class="muted small">Only one can stand here. The tree comes with presents.${art.links['decor/xmas_tree.png'] ? '' : ' The Christmas pictures aren\'t in the art store yet (decor folder).'}</span></span>
        <span class="pet-item-act pet-pick"><button type="button" class="small-btn${tree.shown ? '' : ' primary'}" data-decor="xmas_tree" data-to="0" aria-pressed="${!tree.shown}">🪴 ${esc(plant?.name || 'Big leafy plant')}${plant?.bought ? '' : ' (not given yet)'}</button>
        <button type="button" class="small-btn${tree.shown ? ' primary' : ''}" data-decor="xmas_tree" data-to="1" aria-pressed="${tree.shown}">🎄 Christmas tree</button></span></li>` : ''}</ul>
      ${anyUp ? `<p><button type="button" class="small-btn" data-decor="${ds.map((d) => esc(d.key)).join(',')}" data-to="0">Put all Christmas away</button></p>` : ''}`;
  }
  $('[data-admin]').addEventListener('click', () => openAdmin());
  const SKY = [['auto', 'Follow the season'], ['rain', '🌧️ Rain'], ['clear', '☀️ No rain']];
  function openAdmin() {
    const sky = st.pet?.sky || 'auto';
    const bought = (st.gifts || []).filter((g) => g.bought);
    dlg.innerHTML = `<h2>${icon('settings')} Pet settings</h2>
      <p class="muted small">Only Admin and the Portal manager see this.</p>
      <form data-name-form class="pet-form"><label>The pet's name
        <input name="name" maxlength="30" value="${esc(st.pet?.name || '')}" placeholder="Leave empty for “Our team pet”"></label>
        <button type="submit" class="small-btn primary">Save name</button></form>
      <h3>Rain</h3>
      <p class="muted small">Everyone sees the same sky. Your choice is for today; tomorrow it follows the season again. When it rains, the pet stays inside. In the cool season (November to February) it snows gently unless you choose rain.</p>
      <p class="pet-sky">${SKY.map(([k, n]) => `<button type="button" class="small-btn${sky === k ? ' primary' : ''}" data-sky="${k}" aria-pressed="${sky === k}">${n}</button>`).join(' ')}</p>
      <h3>Shower time</h3>
      <p class="muted small">Once a day. Everyone who opens the pet today sees the shower.</p>
      <p>${st.pet?.bath_today ? 'The pet had a shower today. ✨' : env.t === 'night' ? 'The pet is sleeping. Showers are from 6:00 to 19:00.' : '<button type="button" class="small-btn" data-bath>' + icon('bath') + ' Give a shower</button>'}</p>
      ${decorHtml()}
      <h3>🎆 New Year</h3>
      <p class="muted small">Fireworks and a “Happy New Year” banner come up by themselves from ${NY_FROM} December to ${NY_TO} January, then go away. Nothing to do.</p>
      <h3>Gifts in the room</h3>
      ${bought.length ? `<ul class="pet-list">${bought.map((g) => `<li class="pet-item pet-item-2"><span><strong>${esc(g.name)}</strong><br><span class="muted small">${g.from ? `From ${esc(g.from)}` : 'From the team'} · ${g.shown ? 'in the room' : 'put away'}</span></span>
        <span class="pet-item-act"><button type="button" class="small-btn" data-show-gift="${esc(g.key)}" data-to="${g.shown ? '0' : '1'}">${g.shown ? 'Put away' : 'Put out'}</button></span></li>`).join('')}</ul>`
        : '<p class="muted small">No gifts given yet.</p>'}
      <h3>Prices (hearts)</h3>
      <div class="pet-prices">
        ${(st.gifts || []).map((g) => `<label>${esc(g.name)} <input type="number" min="1" max="500" data-kind="gift" data-key="${esc(g.key)}" data-was="${g.price}" value="${g.price}"></label>`).join('')}
        ${(st.tricks || []).map((t) => `<label>Trick: ${esc(t.name)} <input type="number" min="1" max="500" data-kind="trick" data-key="${esc(t.key)}" data-was="${t.cost}" value="${t.cost}"></label>`).join('')}
      </div>
      <p class="error small" data-err></p>
      <div class="dlg-actions"><button type="button" class="primary" data-prices>Save prices</button><button type="button" data-close>Close</button></div>`;
    const err = (m) => { dlg.querySelector('[data-err]').textContent = m; };
    dlg.querySelector('[data-close]').addEventListener('click', () => dlg.close());
    dlg.querySelector('[data-name-form]').addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await setName(e.target.name.value.trim()); } catch (x) { err(x.message); return; }
      await reload();
      openAdmin();
      say('Name saved.');
    });
    dlg.querySelector('[data-bath]')?.addEventListener('click', async () => {
      try { await bath(); } catch (x) { err(x.message); return; }
      await reload();
      dlg.close();
      playShower();
    });
    for (const b of dlg.querySelectorAll('[data-sky]')) {
      b.addEventListener('click', async () => {
        try { await setSky(b.dataset.sky); } catch (x) { err(x.message); return; }
        await reload();
        dlg.close();
        if (env.w === 'rain') go('out');
        say(b.dataset.sky === 'rain' ? "It's raining for everyone today. The pet is dry inside. 🌧️" : b.dataset.sky === 'clear' ? 'No rain today. ☀️' : 'The sky follows the season again.');
      });
    }
    for (const b of dlg.querySelectorAll('[data-decor]')) {
      b.addEventListener('click', async () => {
        const keys = b.dataset.decor.split(',');
        try { for (const k of keys) await decorShow(k, b.dataset.to === '1'); } catch (x) { err(x.message); return; }
        await reload();
        openAdmin();
        say(b.dataset.to === '1' ? 'Decoration up. Merry Christmas! 🎄' : 'Decoration put away.');
      });
    }
    for (const b of dlg.querySelectorAll('[data-show-gift]')) {
      b.addEventListener('click', async () => {
        try { await giftShow(b.dataset.showGift, b.dataset.to === '1'); } catch (x) { err(x.message); return; }
        await reload();
        openAdmin();
      });
    }
    dlg.querySelector('[data-prices]').addEventListener('click', async (e) => {
      const changed = [...dlg.querySelectorAll('.pet-prices input')].filter((i) => +i.value !== +i.dataset.was);
      if (!changed.length) { err('No prices changed.'); return; }
      e.target.disabled = true;
      try {
        for (const i of changed) await setPrice(i.dataset.kind, i.dataset.key, Math.round(+i.value));
      } catch (x) { err(x.message); e.target.disabled = false; await reload(); return; }
      await reload();
      openAdmin();
      say('Prices saved.');
    });
    if (!dlg.open) dlg.showModal();
  }

  // ---- start ----
  paint();
  go(catWhere(), true);
  apply();
  say(st.starter_new ? 'Welcome! Here are 3 hearts to start you off. 💝'
    : still ? 'Tap the pet to say hello (free), or tap a gift to see who gave it.' : 'Tap the pet (free), or tap a gift to see who gave it.');

  // Only the place on screen moves, and only while the panel can be seen.
  const setShown = (v) => { shown = v; if (view) S[view].pause(!shown); if (v) setTimeout(autoShower, 1200); };
  let io = null;
  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver((es) => setShown(es.some((x) => x.isIntersecting) && !box.closest('[hidden]')));
    io.observe(stage);
  }
  // The sky changes with the Thailand clock; Admin can also start rain or a shower. Check every
  // 2 minutes, only while the pet is on screen (Q97).
  const timer = setInterval(async () => {
    if (!box.isConnected) { clearInterval(timer); if (io) io.disconnect(); return; }
    if (!shown || document.hidden || dlg.open || S[catWhere()].busy) return;
    await reload();
    autoShower();
  }, 2 * 60000);

  return {
    // phones: the Board | Pet switch hides the panel
    setVisible(v) { setShown(v); },
  };
}
