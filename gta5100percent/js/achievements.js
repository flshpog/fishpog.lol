// Achievements tab and 100% tab.
import { h, keepFocus, fmtPct } from './ui.js';
import { uiIcon, shapeSvg } from './icons.js';
import { achievementStatus, completionStatus } from './progress.js';

const MODES = [
  { id: 'all', name: 'All' }, { id: 'story', name: 'Story' }, { id: 'director', name: 'Director' },
  { id: 'online', name: 'Online' }, { id: 'heists', name: 'Heists' }, { id: 'doomsday', name: 'Doomsday' },
];
const TAG_NAMES = { solo: 'Solo', 'needs-friends': 'Needs friends', 'quick-win': 'Quick win', missable: 'Missable', grind: 'Grind' };
const ENDING_NAMES = { A: 'A', B: 'B', C: 'C', unknown: 'Not sure' };
const ENDING_HINT = {
  A: 'Ending A (Trevor dies) locks anything that needs Trevor.',
  B: 'Ending B (Michael dies) locks anything that needs Michael.',
  C: 'Ending C keeps all three alive, so nothing is locked.',
  unknown: 'Pick your ending to see what it locks. Only ending C keeps everything open.',
};

const unconfirmed = (x) => (x?.unverified ? h('span', { class: 'unconfirmed', title: 'Could not be confirmed from two sources' }, 'unconfirmed') : null);

const bar = (done, need, label) => h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': need, 'aria-valuenow': done, 'aria-label': label },
  h('span', { style: { width: `${need ? Math.min(100, done / need * 100) : 0}%` } }));

export function initAchievementsTab(ctx, el) {
  const { data, store } = ctx;
  const expanded = new Set();
  let mode = 'all';
  let show = 'all'; // all | todo | done
  let flash = null;

  function setManual(ach, checked) {
    const status = achievementStatus(ach, data, store.get());
    store.commit(`${checked ? 'Ticked' : 'Unticked'} ${ach.name}`, (s) => {
      const a = s.achievements[ach.id] || (s.achievements[ach.id] = { manual: null, steps: {} });
      // Going back to what it would be anyway drops the override, so auto-tick keeps working.
      a.manual = checked === status.byDefault ? null : checked;
    });
  }

  function setStep(ach, step, checked) {
    store.commit(`${checked ? 'Ticked' : 'Unticked'} a step of ${ach.name}`, (s) => {
      const a = s.achievements[ach.id] || (s.achievements[ach.id] = { manual: null, steps: {} });
      if (checked) a.steps[step.id] = true; else delete a.steps[step.id];
    });
  }

  function stepRow(ach, sp) {
    const { step } = sp;
    const fk = `step:${ach.id}:${step.id}`;
    if (sp.auto) {
      return h('li', { class: `step step-auto${sp.complete ? ' is-done' : ''}` },
        h('span', { class: 'step-mark', html: sp.complete ? uiIcon('check', 16) : '' }),
        h('div', { class: 'step-body' },
          h('div', { class: 'step-line' }, h('span', { class: 'step-text' }, step.text || data.layerById[sp.layers[0]]?.name || step.id, unconfirmed(step)), h('span', { class: 'count' }, h('b', null, sp.done), `/${sp.need}`)),
          bar(sp.done, sp.need, step.text || step.id),
          h('span', { class: 'step-hint' }, 'Fills in from the map')));
    }
    return h('li', { class: `step${sp.complete ? ' is-done' : ''}` },
      h('label', { class: 'step-tick' },
        h('input', { type: 'checkbox', checked: sp.complete, dataset: { fk }, onchange: (e) => setStep(ach, step, e.target.checked) }),
        h('span', { class: 'tickbox', html: uiIcon('check', 16) }),
        h('span', { class: 'step-text' }, step.text || step.id, unconfirmed(step), sp.noData ? h('span', { class: 'step-hint' }, ' (no map data yet, tick by hand)') : null)));
  }

  function card(ach, status) {
    const open = expanded.has(ach.id);
    const layerIds = data.layersFor(ach);
    const mappable = layerIds.filter((id) => data.markersByLayer[id]?.length);
    const meta = [h('span', { class: `badge mode-${ach.mode}` }, MODES.find((m) => m.id === ach.mode)?.name || ach.mode || 'Other')];
    for (const t of ach.tags) meta.push(h('span', { class: `badge tag-${t}` }, TAG_NAMES[t] || t));
    if (ach.unverified) meta.push(h('span', { class: 'badge tag-unconfirmed', title: 'Some details of this one could not be confirmed from two sources' }, 'Unconfirmed'));
    if (status.stepsTotal && !status.done) meta.push(h('span', { class: 'ach-steps' }, `${status.stepsDone}/${status.stepsTotal} steps`));

    let lock = null;
    if (status.locked) {
      lock = h('p', { class: 'lock-note' }, h('span', { html: uiIcon('lock', 18) }),
        h('span', null, h('b', null, `Locked by ending ${store.get().ending}. `), 'Needs a separate save with ending C.'));
    } else if (status.mightLock) {
      lock = h('p', { class: 'lock-note lock-maybe' }, h('span', { html: uiIcon('lock', 18) }),
        h('span', null, `Ending ${status.lockedBy.join(' or ')} locks this. If that is your save, it needs a separate save with ending C.`));
    }

    const el2 = h('article', { class: `ach${status.done ? ' is-done' : ''}${status.locked ? ' is-locked' : ''}${open ? ' is-open' : ''}${flash === ach.id ? ' flash' : ''}`, id: `ach-${ach.id}` },
      h('label', { class: 'ach-tick', title: status.done ? 'Untick' : 'Tick as done' },
        h('input', { type: 'checkbox', checked: status.done, 'aria-label': `${ach.name} done`, dataset: { fk: `ach:${ach.id}` }, onchange: (e) => setManual(ach, e.target.checked) }),
        h('span', { class: 'tickbox tickbox-big', html: uiIcon('check', 24) })),
      h('button', { class: 'ach-main', type: 'button', 'aria-expanded': String(open), dataset: { fk: `achx:${ach.id}` },
        onclick: () => { if (open) expanded.delete(ach.id); else expanded.add(ach.id); render(); } },
        h('span', { class: 'ach-name' }, ach.name),
        ach.description ? h('span', { class: 'ach-desc' }, ach.description) : null,
        h('span', { class: 'ach-meta' }, meta)),
      lock);

    if (open) {
      el2.append(h('div', { class: 'ach-detail' },
        status.steps.length ? h('ol', { class: 'steps' }, status.steps.map((sp) => stepRow(ach, sp))) : h('p', { class: 'facts' }, 'No sub-steps: tick it when the game pops it.'),
        ach.notes ? h('p', { class: 'note' }, ach.notes) : null,
        status.manual !== null ? h('p', { class: 'facts' }, status.manual ? 'Ticked by hand. ' : 'Unticked by hand. ',
          h('button', { class: 'link', type: 'button', dataset: { fk: `auto:${ach.id}` }, onclick: () => store.commit(`Reset ${ach.name} to automatic`, (s) => { s.achievements[ach.id].manual = null; }) },
            ach.owned ? 'Back to "already owned"' : 'Back to automatic')) : (ach.owned ? h('p', { class: 'facts' }, 'Pre-ticked: you said you already have this one.') : null),
        layerIds.length ? h('div', { class: 'ach-layers' }, layerIds.map((id) => {
          const l = data.layerById[id];
          return h('span', { class: 'layer-chip' }, h('span', { html: shapeSvg(l.shape, l.colour, { size: 18 }) }), l.name);
        })) : null,
        mappable.length ? h('button', { class: 'btn btn-primary', type: 'button', dataset: { fk: `map:${ach.id}` }, html: `${uiIcon('map', 18)}<span>Show on map</span>`,
          onclick: () => ctx.actions.showOnly(mappable, { label: ach.name }) }) : null,
      ));
    }
    return el2;
  }

  function render() {
    keepFocus(el, () => {
      const state = store.get();
      if (!data.achievements.length) {
        el.replaceChildren(h('p', { class: 'empty' }, 'No achievement data yet. It appears here as soon as data/achievements.json exists.'));
        return;
      }
      const all = data.achievements.map((a) => ({ a, s: achievementStatus(a, data, state) }));
      const counts = {};
      for (const { a, s } of all) {
        for (const k of ['all', a.mode]) { counts[k] = counts[k] || { done: 0, total: 0 }; counts[k].total += 1; if (s.done) counts[k].done += 1; }
      }
      const list = all.filter(({ a, s }) => (mode === 'all' || a.mode === mode) && (show === 'all' || (show === 'done') === s.done));
      // Still-to-do first, locked ones after them, done at the bottom.
      const rank = ({ s }) => (s.done ? 2 : s.locked ? 1 : 0);
      list.sort((x, y) => rank(x) - rank(y));

      el.replaceChildren(
        h('div', { class: 'ctl ending' },
          h('div', { class: 'ctl-label' }, 'Story ending on this save'),
          h('div', { class: 'segmented', role: 'group', 'aria-label': 'Story ending' },
            ['A', 'B', 'C', 'unknown'].map((e) => h('button', { class: 'seg', type: 'button', 'aria-pressed': String(state.ending === e), dataset: { fk: `end:${e}` },
              onclick: () => { if (state.ending !== e) store.commit(`Ending set to ${ENDING_NAMES[e]}`, (s) => { s.ending = e; }); } }, ENDING_NAMES[e]))),
          h('p', { class: `facts${state.ending === 'A' || state.ending === 'B' ? ' warn' : ''}` }, ENDING_HINT[state.ending])),
        h('div', { class: 'ctl' },
          h('div', { class: 'chips-row' }, MODES.filter((m) => counts[m.id]).map((m) => h('button', { class: 'chip-btn', type: 'button', 'aria-pressed': String(mode === m.id), dataset: { fk: `mode:${m.id}` },
            onclick: () => { mode = m.id; render(); } }, m.name, h('span', { class: 'chip-count' }, `${counts[m.id].done}/${counts[m.id].total}`)))),
          h('div', { class: 'segmented segmented-small', role: 'group', 'aria-label': 'Show' },
            [['all', 'All'], ['todo', 'To do'], ['done', 'Done']].map(([id, name]) => h('button', { class: 'seg', type: 'button', 'aria-pressed': String(show === id), dataset: { fk: `show:${id}` }, onclick: () => { show = id; render(); } }, name)))),
        list.length ? h('div', { class: 'ach-list' }, list.map(({ a, s }) => card(a, s))) : h('p', { class: 'empty' }, show === 'todo' ? 'Nothing left here.' : 'Nothing here yet.'),
      );
    });
  }

  return {
    render,
    open(id) {
      if (!data.achById[id]) return false;
      mode = 'all'; show = 'all';
      expanded.add(id);
      flash = id;
      render();
      const node = el.querySelector(`#ach-${CSS.escape(id)}`);
      node?.scrollIntoView({ block: 'start', behavior: 'auto' });
      node?.querySelector('.ach-main')?.focus({ preventScroll: true });
      setTimeout(() => { flash = null; node?.classList.remove('flash'); }, 1600);
      return true;
    },
  };
}

export function initCompletionTab(ctx, el) {
  const { data, store } = ctx;
  const open = new Set();
  let flash = null;

  function render() {
    keepFocus(el, () => {
      const state = store.get();
      const source = h('p', { class: 'note' }, data.completion?.note && /social club/i.test(data.completion.note) ? `This is an estimate. ${data.completion.note}`
        : 'This is an estimate. If the numbers ever disagree, the checklist on the Rockstar Social Club site (and the in-game stats page) is the source of truth.');
      if (!data.completion) {
        el.replaceChildren(h('p', { class: 'empty' }, 'No 100% checklist data yet. It appears here as soon as data/completion.json exists.'), source);
        return;
      }
      const c = completionStatus(data, state);
      const kids = [
        h('div', { class: 'pct-hero' },
          h('div', { class: 'pct-num' }, fmtPct(c.percent)),
          h('div', { class: 'pct-side' }, h('div', { class: 'pct-label' }, 'Estimated 100% completion'), bar(c.percent, 100, 'Estimated completion'))),
        source,
        data.completion.note && !/social club/i.test(data.completion.note) ? h('p', { class: 'facts' }, data.completion.note) : null,
      ];
      for (const g of c.groups) {
        const { group } = g;
        const isOpen = open.has(group.id);
        const complete = g.need > 0 && g.done >= g.need;
        const allTicked = g.items.length > 0 && g.itemsDone === g.items.length;
        kids.push(h('section', { class: `cgroup${complete ? ' is-complete' : ''}${isOpen ? ' is-open' : ''}` },
          h('button', { class: 'cgroup-head', type: 'button', 'aria-expanded': String(isOpen), dataset: { fk: `cg:${group.id}` },
            onclick: () => { if (isOpen) open.delete(group.id); else open.add(group.id); render(); } },
            h('span', { class: 'chev', html: uiIcon('chevron', 18) }),
            h('span', { class: 'group-name' }, group.name || group.id),
            h('span', { class: `count${complete ? ' count-done' : ''}` }, h('b', null, g.done), `/${g.need}`),
            bar(g.done, g.need, group.name || group.id)),
          isOpen ? h('div', { class: 'cgroup-body' },
            group.note ? h('p', { class: 'facts' }, group.note) : null,
            group.totalUnverified ? h('p', { class: 'facts' }, h('span', { class: 'unconfirmed' }, 'unconfirmed'), ' The total for this group could not be confirmed.') : null,
            g.items.length > g.need ? h('p', { class: 'facts' }, `Any ${g.need} of these ${g.items.length} are enough.`) : null,
            g.links.map((l) => h('div', { class: `step step-auto${l.complete ? ' is-done' : ''}` },
              h('span', { class: 'step-mark', html: l.complete ? uiIcon('check', 16) : '' }),
              h('div', { class: 'step-body' },
                h('div', { class: 'step-line' }, h('span', { class: 'step-text' }, l.link.text || (l.layer ? (g.lineMode ? `${l.need} ${l.layer.name.toLowerCase()}` : l.layer.name) : l.link.layer)), h('span', { class: 'count' }, h('b', null, l.done), `/${l.need}`)),
                bar(l.done, l.need, l.layer?.name || l.link.layer),
                l.hasData ? h('button', { class: 'link', type: 'button', dataset: { fk: `cl:${group.id}:${l.link.layer}` }, onclick: () => ctx.actions.showOnly([l.link.layer], { label: l.layer.name }) }, 'Show on map')
                  : h('span', { class: 'step-hint' }, 'No map data for this layer yet')))),
            g.items.length ? h('ul', { class: 'citems' }, g.items.map((it) => {
              const done = !!state.completion[it.id];
              return h('li', { class: `citem${done ? ' is-done' : ''}${flash === it.id ? ' flash' : ''}`, id: `ci-${it.id}` }, h('label', { class: 'step-tick' },
                h('input', { type: 'checkbox', checked: done, dataset: { fk: `ci:${it.id}` },
                  onchange: (e) => { const on = e.target.checked; store.commit(`${on ? 'Ticked' : 'Unticked'} ${it.text || it.id}`, (s) => { if (on) s.completion[it.id] = true; else delete s.completion[it.id]; }); } }),
                h('span', { class: 'tickbox', html: uiIcon('check', 16) }),
                h('span', { class: 'step-text' }, it.text || it.name || it.id,
                  unconfirmed(it),
                  it.character ? h('span', { class: 'step-hint' }, ` ${Array.isArray(it.character) ? it.character.join(', ') : it.character}`) : null,
                  it.dependsOn ? h('span', { class: 'item-note' }, `Depends on your ${it.dependsOn}. ${it.note || ''}`) : (it.note ? h('span', { class: 'item-note' }, it.note) : null))),
                it.layerHint && data.markersByLayer[it.layerHint]?.length ? h('button', { class: 'link item-map', type: 'button', dataset: { fk: `cim:${it.id}` }, onclick: () => ctx.actions.showOnly([it.layerHint], { label: data.layerById[it.layerHint].name }) }, 'Map') : null);
            })) : null,
            g.items.length > 1 ? h('div', { class: 'btn-row' },
              h('button', { class: 'btn btn-small', type: 'button', dataset: { fk: `call:${group.id}` },
                onclick: () => store.commit(`${allTicked ? 'Cleared' : 'Ticked'} all of ${group.name}`, (s) => { for (const it of g.items) { if (allTicked) delete s.completion[it.id]; else s.completion[it.id] = true; } }) },
                allTicked ? 'Untick all' : `Tick all ${g.items.length}`)) : null,
          ) : null));
      }
      el.replaceChildren(...kids.filter(Boolean));
    });
  }

  return {
    render,
    open(groupId, itemId) {
      open.add(groupId);
      flash = itemId || null;
      render();
      const node = itemId ? el.querySelector(`#ci-${CSS.escape(itemId)}`) : null;
      node?.scrollIntoView({ block: 'center' });
      setTimeout(() => { flash = null; node?.classList.remove('flash'); }, 1600);
    },
  };
}
