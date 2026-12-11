// Small DOM helpers, custom dialogs (never alert/confirm/prompt) and toasts.
import { uiIcon } from './icons.js';

/** h('button', { class: 'x', onclick: fn, html: '<svg..>' }, 'text', node) */
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'style' && typeof v === 'object') for (const [p, val] of Object.entries(v)) el.style.setProperty(p, val);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export const icon = (name, size) => h('span', { class: 'ico-wrap', html: uiIcon(name, size) });

export const fmtNum = (n) => Number(n).toLocaleString('en-US');
export const fmtPct = (n) => `${(Math.round(n * 10) / 10).toFixed(1)}%`;

/** Re-render `container` with `render()` and put keyboard focus back where it was. */
export function keepFocus(container, render) {
  const active = document.activeElement;
  const key = active && container.contains(active) ? active.dataset.fk : null;
  const scroll = container.scrollTop;
  render();
  container.scrollTop = scroll;
  if (key) {
    const again = container.querySelector(`[data-fk="${CSS.escape(key)}"]`);
    if (again) again.focus({ preventScroll: true });
  }
}

// ---- toasts ---------------------------------------------------------------
let toastHost;
function host() {
  if (!toastHost) {
    toastHost = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
    document.body.append(toastHost);
  }
  return toastHost;
}

/** Show a toast. `slot` replaces any earlier toast in the same slot. */
export function toast(message, { actionLabel, onAction, timeout = 6000, kind = '', slot = null } = {}) {
  if (slot) host().querySelectorAll(`[data-slot="${slot}"]`).forEach((n) => n.remove());
  const el = h('div', { class: `toast ${kind}`, dataset: slot ? { slot } : {} }, h('span', { class: 'toast-msg' }, message));
  const close = () => el.remove();
  if (actionLabel) {
    el.append(h('button', { class: 'btn btn-toast', type: 'button', onclick: () => { close(); onAction?.(); } }, actionLabel));
  }
  el.append(h('button', { class: 'icon-btn toast-x', type: 'button', 'aria-label': 'Dismiss', onclick: close, html: uiIcon('close', 16) }));
  host().append(el);
  if (timeout) setTimeout(close, timeout);
  return close;
}

// ---- dialogs --------------------------------------------------------------
/**
 * Modal built on <dialog>. actions: [{ label, kind: 'primary'|'danger'|'',
 * onClick(close), disabled, keepOpen }]. Returns { el, close, buttons }.
 */
export function openDialog({ title, content, actions = [], wide = false, onClose } = {}) {
  const dlg = h('dialog', { class: `dlg${wide ? ' dlg-wide' : ''}` });
  const close = () => { if (dlg.open) dlg.close(); };
  const buttons = actions.map((a) => {
    const b = h('button', { class: `btn ${a.kind ? `btn-${a.kind}` : ''}`, type: 'button', disabled: !!a.disabled }, a.label);
    b.addEventListener('click', () => { a.onClick?.(close); if (!a.keepOpen) close(); });
    return b;
  });
  dlg.append(
    h('header', { class: 'dlg-head' },
      h('h2', null, title),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', onclick: close, html: uiIcon('close') })),
    h('div', { class: 'dlg-body' }, content),
    buttons.length ? h('footer', { class: 'dlg-foot' }, buttons) : null,
  );
  dlg.addEventListener('close', () => { dlg.remove(); onClose?.(); });
  // Click on the backdrop closes it.
  dlg.addEventListener('mousedown', (e) => { if (e.target === dlg) close(); });
  document.body.append(dlg);
  if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
  return { el: dlg, close, buttons };
}

// ---- clipboard / files ----------------------------------------------------
export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fall through to the old way */ }
  // Plain http over the LAN is not a secure context, so keep a fallback.
  const ta = h('textarea', { class: 'offscreen', readonly: true });
  ta.value = text;
  (document.querySelector('dialog[open]') || document.body).append(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}

export function downloadText(filename, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function debounce(fn, ms) {
  let t;
  const wrapped = (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  wrapped.flush = (...args) => { clearTimeout(t); fn(...args); };
  return wrapped;
}
