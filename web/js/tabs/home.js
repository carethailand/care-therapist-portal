// Home: greeting, level card with rank badge, training progress, shortcuts.
// Levels follow the real journey (plan §11.2); badges are Songg's artwork
// (game-icons.net by Lorc, CC BY 3.0 — the credit line below is required).
import { esc, fmtDate, todayLocal } from '../ui.js';
import { rankOf, RANK_LABEL, OFFICE_ROLES, roleLabel, BADGE_FILE } from '../labels.js';
import { icon } from '../icons.js';
import { milestones, showcase, isLongest, milestoneEligible, cardBadges } from '../milestones.js';
import { ART_CREDIT } from '../stickers.js';
import { festivalBanner } from '../festival.js';

const LEVELS = {
  care_hire: [
    ['interview', 'Candidate'],
    ['online_course', 'Learner'],
    ['roleplay_orientation', 'Trainee'],
    ['field_overlap', 'Field trainee'],
    ['probation', 'Probation'],
    ['active', 'Thriving'],
  ],
  abat: [
    ['online_course', 'Learner'],
    ['certified', 'Certified'],
  ],
};
const TAB_ICON = {
  journey: 'route', team: 'users', training: 'school', connect: 'message-heart', learning: 'book', resources: 'link', journals: 'books',
  leave: 'beach', hours: 'clock', supervision: 'user-check', documents: 'file-text',
};

function greeting() {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Asia/Bangkok' }).format(new Date()));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export async function render(panel, { me, roles, visible = [], canAdmin = false }) {
  const name = me.nickname || me.full_name.split(' ')[0];
  const today = new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Bangkok', weekday: 'long', day: 'numeric', month: 'long' });
  const track = me.track === 'abat' ? 'abat' : 'care_hire';
  const levels = LEVELS[track];
  const idx = levels.findIndex(([k]) => k === me.stage);
  const rank = rankOf(roles);
  const office = OFFICE_ROLES.filter((r) => roles.includes(r));
  const badgeRoles = [...(rank ? [rank] : []), ...office.filter((r) => r !== 'manager').slice(0, 1)];  // Portal manager = small GM tag
  const tiles = visible.filter((m) => m.enabled);

  panel.innerHTML = `
    <section class="home">
      <p class="home-kicker">สวัสดี · ${esc(today)}</p>
      <h1 class="home-hello">${esc(greeting())}, ${esc(name)}</h1>

      ${festivalBanner()}

      <div class="home-grid">
        <article class="card level-card">
          <div class="level-top">
            <div>
              ${me.stage === 'exited'
                ? '<p class="level-kicker">Alumni</p><h2>Thank you for being part of CARE</h2>'
                : !rank && office.length
                  ? `<p class="level-kicker">Your role</p><h2>${esc(office.map(roleLabel).join(' · '))}</h2>`
                : idx >= 0
                  ? `<p class="level-kicker">Level ${idx + 1} of ${levels.length}</p><h2>${esc(levels[idx][1])}</h2>`
                  : `<p class="level-kicker">Your journey</p><h2>${esc(rank ? RANK_LABEL[rank] : 'Welcome')}</h2>`}
              ${rank ? `<p class="muted small">${esc(RANK_LABEL[rank])}${office.length ? ` · ${office.map(roleLabel).join(' · ')}` : ''}</p>` : ''}
            </div>
            ${badgeRoles.length ? `<div class="badge-stack">${badgeRoles.map((r) => `
              <img class="badge rim-${esc(r)}" src="assets/badges/${BADGE_FILE[r]}" alt="${esc(OFFICE_ROLES.includes(r) ? roleLabel(r) : RANK_LABEL[r])} badge">`).join('')}${office.includes('manager') ? '<span class="tm-gm home-gm" title="Portal manager">GM</span>' : ''}</div>` : ''}
          </div>
          ${idx >= 0 && rank && me.stage !== 'exited' ? `
            <ol class="level-track" aria-label="Journey progress">
              ${levels.map(([k, label], i) => `<li class="${i < idx ? 'done' : i === idx ? 'current' : ''}" title="${esc(label)}"${i === idx ? ' aria-current="step"' : ''}><span class="sr-only">${esc(label)}</span></li>`).join('')}
            </ol>
            <p class="muted small">${idx < levels.length - 1 ? `Next: ${esc(levels[idx + 1][1])}` : 'You have reached the top of the journey ' + icon('leaf') + ''}</p>` : ''}
          <div class="ms-row" id="home-ms" hidden></div>
          <a class="text-link" href="#/journey">See my journey ${icon('arrow-right')}</a>
        </article>

        <article class="card training-card home-ss" id="home-ss" hidden></article>
        <article class="card training-card" id="home-onb" hidden></article>
        <article class="card training-card" id="home-training" hidden></article>
        <article class="card kudos-home" id="home-kudos" hidden></article>
      </div>

      ${tiles.length || canAdmin ? `
        <h2 class="home-h2">Shortcuts</h2>
        <nav class="tiles" aria-label="Shortcuts">
          ${tiles.map((m) => `<a class="tile" href="#/${esc(m.key)}">${icon(TAB_ICON[m.key] ?? 'sparkles')}<span>${esc(m.label)}</span></a>`).join('')}
          ${canAdmin ? `<a class="tile" href="#/admin/staff">${icon('settings')}<span>Admin</span></a>` : ''}
        </nav>` : ''}

      ${badgeRoles.length ? `<p class="credit">Badge art: Lorc, game-icons.net (CC BY 3.0)</p>` : ''}
      <p class="credit" id="home-credit2" hidden>${ART_CREDIT}</p>
    </section>`;

  // Training progress (only when the Training tab is open for this person).
  if (visible.some((m) => m.key === 'training')) {
    drawTraining(panel.querySelector('#home-training'), me);
    drawOnboarding(panel.querySelector('#home-onb'), me);
  }
  // Latest kudos (CARE staff, when CARE Connect is open).
  if (visible.some((m) => m.key === 'connect') && me.track !== 'abat' && rank !== 'applicant') drawKudos(panel.querySelector('#home-kudos'));
  // Special Sat reminder (Senior / QCD / Supervisor, Portal 067).
  if (visible.some((m) => m.key === 'leave') && ['senior', 'qcd', 'supervisor'].includes(rank)) drawSpecialSat(panel.querySelector('#home-ss'), me);
  // Milestone badges (CARE staff).
  if (milestoneEligible(me, roles) && me.stage !== 'exited') drawMilestones(panel, me, roles);
}

async function drawMilestones(panel, me, roles) {
  const el = panel.querySelector('#home-ms');
  const [longest, chosen] = await Promise.all([isLongest(me), chosenBadges(me)]);
  const auto = showcase(milestones(me, roles, longest));
  const next = auto.next;
  // The badges picked on My Journey for the team card; if none, the usual set.
  const shown = chosen.length ? chosen : auto.shown;
  if (!shown.length && !next) return;
  el.innerHTML = `
    ${shown.map((m) => `<img class="ms-badge" src="${esc(m.img)}" alt="${esc(m.label)}" title="${esc(m.label)}${m.word ? ` · ${esc(m.word)}` : ''}" width="64" height="64">`).join('')}
    <span class="ms-next muted small">${shown.length ? '' : 'Milestones: '}${next ? `Next: ${esc(next.label)} on ${esc(fmtDate(next.on))}` : 'All year badges collected 👑'}</span>`;
  el.hidden = false;
  if (shown.length) panel.querySelector('#home-credit2').hidden = false;
}

// Badges this person chose to show on their Our Team card (My Journey → My
// badges), in their order. Empty if none chosen or Our Team can't load.
async function chosenBadges(me) {
  try {
    const { directory, badges } = await import('../team-data.js');
    const [people, all] = await Promise.all([directory(), badges()]);
    const row = people.find((p) => p.id === me.id);
    const badge = all.find((b) => b.id === me.id) || {};
    if (!row || !(badge.showcase || []).length) return [];
    return cardBadges(row, badge).shown.filter((b) => badge.showcase.includes(b.key)
      || (b.key.startsWith('hours-') && badge.showcase.some((k) => k.startsWith('hours-'))));
  } catch {
    return [];
  }
}

async function drawKudos(el) {
  let list = [];
  let card;
  try {
    const [data, tab] = await Promise.all([import('../connect-data.js'), import('./connect.js')]);
    list = await data.kudosBoard(12);
    card = tab.kudosCardHtml;
  } catch {
    return;
  }
  if (!list.length) return;
  const credit = el.closest('.home')?.querySelector('#home-credit2');
  if (credit && list.some((k) => k.sticker)) credit.hidden = false;
  el.innerHTML = `<p class="level-kicker">Kudos</p><h2>Thank-yous around CARE</h2>
    <ul class="kudos-list compact scrollbox sb-home" aria-label="Latest thank-yous">${list.map(card).join('')}</ul>
    <a class="text-link" href="#/connect">See the CARE board ${icon('arrow-right')}</a>`;
  el.hidden = false;
}

// New therapists: the next onboarding step.
// "You have a Special Sat to use by 31 May" until it's requested.
async function drawSpecialSat(el, me) {
  try {
    const l = await import('../leave-data.js');
    const today = todayLocal();
    const [holidays, reqs] = await Promise.all([l.loadHolidays(), l.loadMyMonthLeave(me.id, today)]);
    const due = l.specialSatDue(holidays, reqs, today);
    if (!due) return;
    el.innerHTML = `<p class="level-kicker">Special Sat ${icon('confetti')}</p>
      <h2>${due.left === 1 ? 'You have a free day off' : `You have ${due.left} free days off`} to use by ${esc(fmtDate(due.by))}</h2>
      <p>${due.sats.map((h) => `${esc(h.label)} falls on Saturday ${esc(fmtDate(h.day))}`).join('; ')}. Pick your day in the leave form (type “Special Sat”). It doesn’t use any other leave.</p>
      <a class="btn-clay" href="#/leave">Request my Special Sat ${icon('arrow-right')}</a>`;
    el.hidden = false;
  } catch { /* Home still works without it */ }
}

async function drawOnboarding(el, me) {
  try {
    const o = await import('../onboarding.js');
    if (!o.inOnboarding(me)) return;
    const t = await import('../training-data.js');
    const [content, mine, items] = await Promise.all([t.loadContent(), t.loadMyTraining(me.id), o.loadItems()]);
    const st = (k) => { const r = mine.enrollments.filter((e) => e.program_key === k && e.status !== 'withdrawn'); return r.some((e) => e.status === 'passed') ? 'passed' : r.length ? 'active' : null; };
    const online = { abat: st('abat'), careway: st(o.CAREWAY_KEY), carewayReady: content.programs.some((p) => p.key === o.CAREWAY_KEY && p.enabled && !p.coming_soon) };
    const next = o.nextUp(me, items, online);
    if (!next) return;
    el.innerHTML = `<p class="level-kicker">Your onboarding</p><h2>Next: ${esc(next.label)}</h2>
      <p>${esc(next.text)}</p>
      <a class="btn-clay" href="#/training">See all my steps ${icon('arrow-right')}</a>`;
    el.hidden = false;
  } catch { /* Home still works without it */ }
}

async function drawTraining(el, me) {
  let content;
  let mine;
  try {
    const t = await import('../training-data.js');
    [content, mine] = await Promise.all([t.loadContent(), t.loadMyTraining(me.id)]);
  } catch {
    return; // Home still works without it.
  }
  const enr = mine.enrollments.find((e) => e.status === 'active') || mine.enrollments.find((e) => e.status === 'passed');
  if (!enr) return;
  const prog = content.programs.find((p) => p.key === enr.program_key);
  const learnSteps = content.steps.filter((s) => s.program_key === enr.program_key && s.kind === 'learn');
  const items = content.items.filter((i) => learnSteps.some((s) => s.id === i.step_id));
  const done = items.filter((i) => mine.done.some((d) => d.enrollment_id === enr.id && d.item_id === i.id)).length;
  const pct = items.length ? Math.round((done / items.length) * 100) : 0;
  const overdue = enr.status === 'active' && enr.due_on && enr.due_on < todayLocal();

  el.innerHTML = enr.status === 'passed'
    ? `<p class="level-kicker">Training</p><h2>${esc(prog?.title ?? 'Training')}</h2>
       <p>Completed ${icon('school')} Well done.</p>
       <a class="btn-clay" href="#/training">View certificate ${icon('arrow-right')}</a>`
    : `<p class="level-kicker">Training</p><h2>${esc(prog?.title ?? 'Training')}</h2>
       <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>
       <p class="muted small">${done} of ${items.length} lessons${enr.due_on ? ` · ${overdue ? '<span class="error">finish date passed</span>' : `finish by ${esc(fmtDate(enr.due_on))}`}` : ''}</p>
       <a class="btn-clay" href="#/training">Continue training ${icon('arrow-right')}</a>`;
  el.hidden = false;
}
