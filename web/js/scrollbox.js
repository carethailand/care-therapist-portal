// Long lists that keep growing get a limited height and scroll inside their card (Q81).
// Put class "scrollbox" (+ sb-s / sb-m / sb-l for the height) on a list; this wires the
// "more below" fade and the small "Scroll for more" pill. Lists drawn later are found automatically.
export function scrollBox(el, label = 'Scrollable list') {
  if (!el || el.dataset.sb) return el;
  el.dataset.sb = '1';
  const wrap = document.createElement('div');
  wrap.className = 'sb-wrap';
  el.before(wrap);
  wrap.append(el);
  const hint = document.createElement('span');
  hint.className = 'sb-hint';
  hint.setAttribute('aria-hidden', 'true');
  hint.textContent = 'Scroll for more';
  wrap.append(hint);
  // Keyboard users can reach it and scroll with the arrow keys.
  el.tabIndex = 0;
  el.setAttribute('role', 'region');
  if (!el.getAttribute('aria-label')) el.setAttribute('aria-label', label);
  const check = () => wrap.classList.toggle('more', el.scrollHeight - el.scrollTop - el.clientHeight > 4);
  el.addEventListener('scroll', check, { passive: true });
  if (window.ResizeObserver) new ResizeObserver(check).observe(el);
  new MutationObserver(check).observe(el, { childList: true, subtree: true, attributes: true });
  window.addEventListener('resize', check);
  check();
  return el;
}

function sweep(root) {
  if (root.nodeType !== 1) return;
  if (root.matches?.('.scrollbox')) scrollBox(root);
  for (const el of root.querySelectorAll?.('.scrollbox') || []) scrollBox(el);
}

new MutationObserver((muts) => { for (const m of muts) for (const n of m.addedNodes) sweep(n); })
  .observe(document.documentElement, { childList: true, subtree: true });
sweep(document.documentElement);
