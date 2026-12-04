// Every pop-up gets an × close button in its top-right corner (Q43), so nobody
// has to scroll to the bottom to find Close. The pop-ups' own Close buttons stay.
// The × works like the Escape key: it sends the pop-up's "cancel" event first,
// so a pop-up that asks "discard changes?" on Escape asks the same on ×.
const ROW = 'dlg-x-row';

function addX(d) {
  if (d.querySelector(`:scope > .${ROW}`)) return;
  const row = document.createElement('div');
  row.className = ROW;
  row.innerHTML = '<button type="button" class="dlg-x" aria-label="Close" title="Close">×</button>';
  row.firstChild.addEventListener('click', () => {
    if (d.dispatchEvent(new Event('cancel', { cancelable: true }))) d.close();
  });
  d.prepend(row);
}

const showModal = HTMLDialogElement.prototype.showModal;
HTMLDialogElement.prototype.showModal = function (...args) {
  addX(this);
  // Many pop-ups redraw themselves while open (innerHTML = …); put the × back.
  if (!this._xWatch) {
    this._xWatch = new MutationObserver(() => { if (this.open) addX(this); });
    this._xWatch.observe(this, { childList: true });
  }
  return showModal.apply(this, args);
};
