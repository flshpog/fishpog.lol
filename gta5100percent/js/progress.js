// Pure progress maths shared by the sidebar, achievements and 100% tabs.
// `data` is the object built by data.js, `state` the store's state.

export const isTickable = (m) => !m.info;

/** Does this character filter allow the marker? `who` is "any" or a name. */
export function characterMatches(marker, who) {
  if (!who || who === 'any') return true;
  const c = marker.character ?? marker.owner;
  if (c == null || c === '' || c === 'any') return true;
  const list = (Array.isArray(c) ? c : String(c).split(/[,/&]| or | and /)).map((s) => String(s).trim().toLowerCase());
  return list.includes('any') || list.includes('all') || list.includes(who.toLowerCase());
}

/**
 * Counters for one layer.
 * total  = tickable markers we actually have
 * need   = how many matter (layer.need, e.g. 14 of 57), defaults to total
 * needDone = progress toward `need`. If the layer flags some markers
 *            `required`, only those count toward it.
 */
export function layerStats(layer, markers, collected) {
  const list = (markers || []).filter(isTickable);
  const total = list.length;
  let done = 0, requiredTotal = 0, requiredDone = 0, unverified = 0;
  for (const m of list) {
    const got = !!collected[m.id];
    if (got) done += 1;
    if (m.required) { requiredTotal += 1; if (got) requiredDone += 1; }
    if (m.unverified) unverified += 1;
  }
  const infoCount = (markers || []).length - total;
  const declared = typeof layer.total === 'number' ? layer.total : null;
  const need = typeof layer.need === 'number' ? layer.need : total;
  const needDone = Math.min(need, requiredTotal > 0 ? requiredDone : done);
  return {
    hasData: (markers || []).length > 0,
    total, done, need, needDone, unverified, infoCount, requiredTotal, requiredDone,
    declared,
    mismatch: declared !== null && declared !== total && total > 0,
    complete: need > 0 && needDone >= need,
  };
}

/** Progress of a single achievement step. */
export function stepProgress(step, data, state, achState) {
  const layers = step.layers || (step.layer ? [step.layer] : []);
  if (step.type === 'layer' && layers.length) {
    let done = 0, total = 0, known = false;
    for (const id of layers) {
      const list = data.markersByLayer[id];
      if (!list) continue;
      known = true;
      // A layer that flags some markers `required` only counts those.
      const requiredOnly = step.required || list.some((m) => m.required && isTickable(m));
      for (const m of list) {
        if (!isTickable(m)) continue;
        if (requiredOnly && !m.required) continue;
        if (step.subtype && m.subtype !== step.subtype) continue;
        total += 1;
        if (state.collected[m.id]) done += 1;
      }
    }
    const need = typeof step.need === 'number' ? step.need : total;
    // With no marker data yet the step falls back to a hand tick.
    if (!known || total === 0) return { auto: false, done: achState?.steps?.[step.id] ? 1 : 0, need: 1, complete: !!achState?.steps?.[step.id], noData: true, layers };
    return { auto: true, done: Math.min(done, need), need, complete: need > 0 && done >= need, layers };
  }
  const ticked = !!achState?.steps?.[step.id];
  return { auto: false, done: ticked ? 1 : 0, need: 1, complete: ticked, layers };
}

/**
 * done = manual override if the user set one, otherwise "already owned"
 * (the pre-ticked 27) or every step complete.
 */
export function achievementStatus(ach, data, state) {
  const achState = state.achievements[ach.id];
  const steps = (ach.steps || []).map((s) => ({ step: s, ...stepProgress(s, data, state, achState) }));
  const stepsDone = steps.filter((s) => s.complete).length;
  const allSteps = steps.length > 0 && stepsDone === steps.length;
  const manual = typeof achState?.manual === 'boolean' ? achState.manual : null;
  const byDefault = !!ach.owned || allSteps;
  const lockedBy = Array.isArray(ach.lockedByEnding) ? ach.lockedByEnding : [];
  return {
    steps, stepsDone, stepsTotal: steps.length, allSteps,
    manual, byDefault,
    done: manual !== null ? manual : byDefault,
    locked: lockedBy.includes(state.ending),
    mightLock: state.ending === 'unknown' && lockedBy.length > 0,
    lockedBy,
  };
}

export function achievementTotals(data, state) {
  let done = 0;
  for (const a of data.achievements) if (achievementStatus(a, data, state).done) done += 1;
  return { done, total: data.achievements.length };
}

/** 100% checklist: per-group progress and an overall estimate. */
export function completionStatus(data, state) {
  const groups = (data.completion?.groups || []).map((g) => {
    const items = g.items || [];
    const itemsDone = items.filter((it) => state.completion[it.id]).length;
    const links = (g.layerLinks || []).map((l) => {
      const layer = data.layerById[l.layer];
      const st = layer ? layerStats(layer, data.markersByLayer[l.layer], state.collected) : null;
      const need = typeof l.need === 'number' ? l.need : (st ? st.need : 0);
      const raw = st ? (st.requiredTotal > 0 ? st.requiredDone : st.done) : 0;
      return { link: l, layer, need, done: Math.min(raw, need), hasData: !!st?.hasData };
    });
    const declaredNeed = typeof g.need === 'number' ? g.need : (typeof g.total === 'number' ? g.total : null);
    // Two kinds of group. "Lines": each layer link is one checklist line that
    // is done when its layer reaches its target (Miscellaneous: 10 items + 6
    // links = 16 lines). "Units": the link's markers are the lines themselves
    // (Strangers & Freaks: 20 required markers = 20 lines).
    const lineMode = g.linkMode ? g.linkMode === 'lines' : (links.length > 0 && declaredNeed !== null && items.length + links.length >= declaredNeed);
    for (const l of links) l.complete = l.need > 0 && l.done >= l.need;
    const linkDone = lineMode ? links.filter((l) => l.complete).length : links.reduce((n, l) => n + l.done, 0);
    const linkNeed = lineMode ? links.length : links.reduce((n, l) => n + l.need, 0);
    const need = declaredNeed !== null ? declaredNeed : items.length + linkNeed;
    const done = Math.min(need, itemsDone + linkDone);
    return { group: g, items, itemsDone, links, need, done, lineMode, fraction: need > 0 ? done / need : 0, weight: typeof g.weight === 'number' ? g.weight : 0 };
  });
  const weightSum = groups.reduce((n, g) => n + g.weight, 0);
  let percent = 0;
  if (groups.length) {
    percent = weightSum > 0
      ? groups.reduce((n, g) => n + g.fraction * g.weight, 0) / weightSum * 100
      : groups.reduce((n, g) => n + g.fraction, 0) / groups.length * 100;
  }
  return { groups, percent, weighted: weightSum > 0 };
}

// ---- visibility helpers shared by the map and the sidebar ------------------
export const isLayerOn = (layer, settings) => settings.layersOn[layer.id] ?? !!layer.defaultOn;

export function ownersOf(m) {
  if (m.owner == null || m.owner === '') return [];
  return (Array.isArray(m.owner) ? m.owner : String(m.owner).split(/[,/]/)).map((s) => String(s).trim()).filter(Boolean);
}

/** Per-layer sub-filters: required only, owner, subtype. */
export function passesLayerFilter(m, filter) {
  if (!filter) return true;
  if (filter.requiredOnly && !m.required) return false;
  if (filter.owner && !ownersOf(m).some((o) => o.toLowerCase() === filter.owner.toLowerCase() || o.toLowerCase() === 'any')) return false;
  if (filter.subtype && m.subtype !== filter.subtype) return false;
  return true;
}
