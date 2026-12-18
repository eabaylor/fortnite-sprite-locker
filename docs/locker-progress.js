/**
 * Import a saved status once per returning form. Keep the prior checklist
 * intact and let later edits to an imported form persist in this season.
 */
export function carryReturningProgress(storage, season, catalogs, progress) {
  const links = season.returningProgress;
  if (!links) return progress;

  const markerKey = `${season.storageKey}-returning-imports`;
  const savedImports = readProgress(storage, [markerKey]);
  const imported = new Set(Array.isArray(savedImports) ? savedImports : []);
  const next = { ...progress };
  let changed = false;

  for (const link of Array.isArray(links) ? links : [links]) {
    const source = catalogs.find((catalog) => catalog.seasonId === link.seasonId);
    if (!source) continue;

    const sourceProgress = readProgress(storage, [source.storageKey, ...(source.legacyStorageKeys ?? [])]);
    if (!sourceProgress) continue;

    for (const family of season.families) {
      if (!Object.hasOwn(link.sourceFamilies, family.name)) continue;
      const sourceName = link.sourceFamilies[family.name];
      const sourceFamily = source.families.find(({ name }) => name === sourceName);
      for (const variant of family.variants) {
        const key = `${family.name}::${variant}`;
        if (!sourceFamily?.variants.includes(variant) || imported.has(key)) continue;

        const saved = sourceProgress[`${sourceName}::${variant}`];
        if (saved?.acquired !== true && saved?.mastered !== true) continue;

        next[key] = { acquired: true, mastered: saved.mastered === true || progress[key]?.mastered === true };
        imported.add(key);
        changed = true;
      }
    }
  }

  if (!changed) return progress;
  storage.setItem(season.storageKey, JSON.stringify(next));
  storage.setItem(markerKey, JSON.stringify([...imported]));
  return next;
}

function readProgress(storage, keys) {
  for (const key of keys) {
    try {
      const value = JSON.parse(storage.getItem(key));
      if (value && typeof value === 'object') return value;
    } catch {}
  }
  return null;
}
