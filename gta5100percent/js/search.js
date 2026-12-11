// Search across markers, achievements, their steps and the 100% checklist.
import { h } from './ui.js';
import { shapeSvg, uiIcon } from './icons.js';

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9$%]+/g, ' ').trim();

export function initSearch(ctx, input, box) {
  const { data } = ctx;
  let index = null;
  let results = [];
  let active = -1;

  function build() {
    index = [];
    for (const layer of data.layers) {
      for (const m of data.markersByLayer[layer.id] || []) {
        index.push({ kind: 'marker', id: m.id, title: m.name || m.id, sub: [layer.name, m.region].filter(Boolean).join(' · '), layer,
          name: norm(m.name), hay: norm(`${m.name} ${m.region} ${layer.name} ${m.id} ${m.subtype || ''} ${m.tip || ''}`) });
      }
    }
    for (const a of data.achievements) {
      index.push({ kind: 'achievement', id: a.id, title: a.name, sub: `Achievement · ${a.mode || ''}`, name: norm(a.name), hay: norm(`${a.name} ${a.description} ${a.mode} ${(a.tags || []).join(' ')}`) });
      for (const s of a.steps) {
        if (!s.text) continue;
        index.push({ kind: 'step', id: a.id, title: s.text, sub: `Step of ${a.name}`, name: norm(s.text), hay: norm(s.text) });
      }
    }
    for (const g of data.completion?.groups || []) {
      for (const it of g.items || []) {
        const text = it.text || it.name || it.id;
        index.push({ kind: 'item', id: it.id, group: g.id, title: text, sub: `100% · ${g.name || g.id}`, name: norm(text), hay: norm(`${text} ${g.name}`) });
      }
    }
  }

  function query(q) {
    if (!index) build();
    const words = norm(q).split(' ').filter(Boolean);
    if (!words.length) return [];
    const full = words.join(' ');
    const scored = [];
    for (const it of index) {
      if (!words.every((w) => it.hay.includes(w))) continue;
      let score = it.kind === 'achievement' ? 1 : it.kind === 'marker' ? 2 : 3;
      if (it.name === full) score -= 3;
      else if (it.name.startsWith(full)) score -= 2;
      else if (it.name.includes(full)) score -= 1;
      scored.push([score, it]);
    }
    scored.sort((a, b) => a[0] - b[0] || a[1].title.localeCompare(b[1].title, 'en', { numeric: true }));
    return scored.slice(0, 40).map((s) => s[1]);
  }

  function choose(it) {
    close();
    input.blur();
    if (it.kind === 'marker') ctx.actions.focusMarker(it.id);
    else if (it.kind === 'item') ctx.actions.openCompletionItem(it.group, it.id);
    else ctx.actions.openAchievement(it.id);
  }

  function glyph(it) {
    if (it.kind === 'marker') return shapeSvg(it.layer.shape, it.layer.colour, { size: 22 });
    return uiIcon(it.kind === 'item' ? 'check' : 'target', 18);
  }

  function render() {
    const q = input.value.trim();
    if (!q) return close();
    results = query(q);
    active = results.length ? 0 : -1;
    box.hidden = false;
    box.replaceChildren(...(results.length
      ? results.map((it, i) => h('button', { class: `sr${i === active ? ' is-active' : ''}`, type: 'button', role: 'option', 'aria-selected': String(i === active), tabindex: '-1',
        onmousedown: (e) => e.preventDefault(), onclick: () => choose(it) },
        h('span', { class: 'sr-glyph', html: glyph(it) }),
        h('span', { class: 'sr-text' }, h('span', { class: 'sr-title' }, it.title), h('span', { class: 'sr-sub' }, it.sub))))
      : [h('p', { class: 'empty' }, `Nothing matches "${q}".`)]));
  }

  function mark() {
    [...box.children].forEach((n, i) => { n.classList.toggle('is-active', i === active); n.setAttribute?.('aria-selected', String(i === active)); });
    box.children[active]?.scrollIntoView({ block: 'nearest' });
  }

  function close() { box.hidden = true; box.replaceChildren(); results = []; active = -1; }

  input.addEventListener('input', render);
  input.addEventListener('focus', () => { if (input.value.trim()) render(); ctx.actions.searchFocused?.(); });
  input.addEventListener('blur', () => setTimeout(close, 120));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && results.length) { e.preventDefault(); active = (active + 1) % results.length; mark(); }
    else if (e.key === 'ArrowUp' && results.length) { e.preventDefault(); active = (active - 1 + results.length) % results.length; mark(); }
    else if (e.key === 'Enter' && results[active]) { e.preventDefault(); choose(results[active]); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (input.value) { input.value = ''; close(); } else input.blur(); }
  });

  return { focus() { input.focus(); input.select(); }, close, isOpen: () => !box.hidden };
}
