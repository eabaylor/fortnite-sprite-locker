import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { carryReturningProgress } from '../public/locker-progress.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const infinite = read('../data/catalog.json');
const runners = read('../archive/chapter-7-season-3.json');
const treasure = read('../archive/chapter-7-mini-season.json');
const catalogs = [infinite, treasure, runners];
const acquired = { acquired: true, mastered: false };
const mastered = { acquired: true, mastered: true };

test('returning forms inherit matching progress from Runners and Treasure Hunters, including the renamed Peely', () => {
  const previous = {
    'Water::Gold': acquired,
    'Ghost::Galaxy': { acquired: false, mastered: true },
    'Peely::Base': acquired,
    'Peely::Quack': mastered,
    'Nox::Infinite': mastered,
  };
  const existing = { 'Water::Gold': mastered, 'Nox::Base': acquired };
  const values = new Map([
    [runners.legacyStorageKeys[0], JSON.stringify(previous)],
    [treasure.storageKey, JSON.stringify({ "Halfpeel'd::Base": mastered })],
    [infinite.storageKey, JSON.stringify(existing)],
  ]);
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };

  const carried = carryReturningProgress(storage, infinite, catalogs, existing);
  assert.deepEqual(carried, {
    ...existing,
    'Ghost::Galaxy': mastered,
    'Peeky Peely::Base': acquired,
    "Halfpeel'd::Base": mastered,
  });
  assert.deepEqual(JSON.parse(values.get(infinite.storageKey)), carried);
  assert.deepEqual(JSON.parse(values.get(runners.legacyStorageKeys[0])), previous);

  // Clearing an imported checkmark must survive a reload.
  const edited = { ...carried };
  delete edited['Ghost::Galaxy'];
  storage.setItem(infinite.storageKey, JSON.stringify(edited));
  assert.deepEqual(carryReturningProgress(storage, infinite, catalogs, edited), edited);
});
