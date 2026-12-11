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
  if (r.locked) return `<span class="muted small nowrap" title="Opens for assigned learners">${icon('lock')} Assigned learners only</span>`;
  if (r.url) return `<a class="small-btn" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${icon('external-link')} Open</a>`;
  return '<span class="muted small nowrap">Link soon</span>';
}

function readingRow(r, content) {
  const also = r.also_item_id ? content.items.find((i) => i.id === r.also_item_id) : null;
  return `<li class="reading">
    <span class="reading-tag k-${esc(r.kind)}">${esc(READING_KINDS[r.kind] ?? r.kind)}</span>
    <span class="reading-main">
      <span class="reading-cit">${esc(r.citation)}</span>
      ${r.note ? `<span class="reading-note">${esc(r.note)}</span>` : ''}
      ${also ? `<span class="reading-repeat">${icon('book')} Also in ${esc(moduleLabel(also))}. Skip it if you’ve already read it there.</span>` : ''}
    </span>
    <span class="reading-act">${action(r)}</span>
  </li>`;
}

// A fold-out under a module row. Empty string when the module has no readings.
export function readingsHtml(item, content) {
  const rows = readingsOf(content, item.id);
  if (!rows.length) return '';
  const req = rows.filter((r) => r.kind === 'required').length;
  return `<details class="readings">
    <summary>${icon('books')} Readings <span class="muted small">${rows.length}${req ? ` · ${req} required` : ''}</span></summary>
    <ul class="reading-list">${rows.map((r) => readingRow(r, content)).join('')}</ul>
  </details>`;
}
