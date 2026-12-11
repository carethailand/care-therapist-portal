// ABAT reading list, shown under each course module (Portal 087).
// Citations are public journal references (no people data). Links come from
// training_reading_links(): only people who may open ABAT links get one.
import { esc } from './ui.js';
import { icon } from './icons.js';

export const READING_KINDS = { required: 'Required', text: 'Course text', recommended: 'Recommended' };
const ORDER = ['required', 'text', 'recommended'];

// "Module 3 — Core Principles of ABA" → "Module 3"
export const moduleLabel = (item) => (/^\s*(module\s*\d+)/i.exec(item?.title ?? '') || [])[1] ?? item?.title ?? 'another module';

export const readingsOf = (content, itemId) =>
  (content.readings ?? [])
    .filter((r) => r.item_id === itemId)
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.sort_order - b.sort_order);

function action(r) {
  if (r.kind === 'text' && !r.url && !r.locked) return '';   // the textbook is never online (copyright)
  if (r.locked) return `<span class="muted small nowrap" title="Opens for assigned learners">${icon('lock')} Assigned learners only</span>`;
  if (r.url) return `<a class="small-btn" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${icon('external-link')} Open</a>`;
  return '<span class="muted small nowrap">Link soon</span>';
}

function readingRow(r, content, external) {
  const also = r.also_item_id ? content.items.find((i) => i.id === r.also_item_id) : null;
  return `<li class="reading">
    <span class="reading-tag k-${esc(r.kind)}">${esc(READING_KINDS[r.kind] ?? r.kind)}</span>
    <span class="reading-main">
      <span class="reading-cit">${esc(r.citation)}</span>
      ${r.note ? `<span class="reading-note">${esc(r.note)}</span>` : ''}
      ${r.kind === 'text' ? `<span class="reading-book">${icon('book')} ${external
        ? 'The textbook isn’t in the Portal (copyright) and isn’t included in your course fee. Please get your own copy: a bookshop, a library or an e-book.'
        : 'The textbook isn’t online (copyright). Borrow the CARE copy from Admin.'}</span>` : ''}
      ${also ? `<span class="reading-repeat">${icon('book')} Also in ${esc(moduleLabel(also))}. Skip it if you’ve already read it there.</span>` : ''}
    </span>
    <span class="reading-act">${action(r)}</span>
  </li>`;
}

// Which modules have their reading list open (kept while you stay on the tab).
const openReadings = new Set();

// Headline button on the module row, e.g. "Readings 3". Empty when no readings.
export function readingsButton(item, content) {
  const n = readingsOf(content, item.id).length;
  if (!n) return '';
  const open = openReadings.has(item.id);
  return `<button type="button" class="small-btn readings-btn" data-readings-toggle="${esc(item.id)}" aria-expanded="${open}">${icon('books')} Readings <span class="readings-n">${n}</span></button>`;
}

// The list itself, shown under the row when the headline button is on.
// external = an outside ABAT-only learner (therapists.track 'abat'): they buy or borrow their own textbook.
export function readingsPanel(item, content, { external = false } = {}) {
  const rows = readingsOf(content, item.id);
  if (!rows.length) return '';
  return `<div class="readings" data-readings="${esc(item.id)}"${openReadings.has(item.id) ? '' : ' hidden'}>
    <ul class="reading-list">${rows.map((r) => readingRow(r, content, external)).join('')}</ul>
  </div>`;
}

// Wire the headline buttons inside root (call after each draw).
export function bindReadings(root) {
  for (const b of root.querySelectorAll('[data-readings-toggle]')) {
    b.addEventListener('click', () => {
      const id = b.dataset.readingsToggle;
      const panel = b.closest('.lesson')?.querySelector(`[data-readings="${CSS.escape(id)}"]`);
      if (!panel) return;
      const open = panel.hidden;          // hidden now → opening
      panel.hidden = !open;
      b.setAttribute('aria-expanded', String(open));
      if (open) openReadings.add(id); else openReadings.delete(id);
    });
  }
}
