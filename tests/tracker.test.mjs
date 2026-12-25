import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const catalog = JSON.parse(await readFile(new URL("data/catalog.json", root), "utf8"));
const previousCatalog = JSON.parse(await readFile(new URL("archive/chapter-7-season-3.json", root), "utf8"));
const overrideCatalog = JSON.parse(await readFile(new URL("archive/chapter-7-season-4.json", root), "utf8"));
const treasureHunters = JSON.parse(await readFile(new URL("archive/chapter-7-mini-season.json", root), "utf8"));
const entries = catalog.families.flatMap((family) => family.variants.map((variant) => ({ family, variant })));
const bundle = {
  schemaVersion: 1,
  defaultSeasonId: catalog.seasonId,
  assetVersion: catalog.assetVersion,
  seasons: [catalog, treasureHunters, overrideCatalog, previousCatalog],
};

const slug = (value) => value.toLowerCase().replaceAll(".", "").replaceAll(" ", "-");
const compareSpriteNames = (left, right) => {
  const leftIsNumeric = /^\d/.test(left);
  const rightIsNumeric = /^\d/.test(right);
  if (leftIsNumeric !== rightIsNumeric) return leftIsNumeric ? 1 : -1;
  return left.localeCompare(right, "en", { sensitivity: "base", numeric: true });
};

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);
  return worker.fetch(
    new Request("http://localhost/", { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("catalog has unique active entries and matching artwork", async () => {
  assert.equal(catalog.seasonId, "fortnite-infinite-season-1");
  assert.equal(catalog.storageKey, "sprite-locker-progress-fortnite-infinite-season-1");
  assert.deepEqual(catalog.legacyStorageKeys, []);
  assert.equal(entries.length, 101);
  assert.equal(entries.filter(({ variant }) => variant === "Infinite").length, 14);
  assert.equal(entries.filter(({ variant }) => variant === "Frozen").length, 14);
  assert.deepEqual(entries.filter(({ variant }) => variant === "Frozen").map(({ family }) => family.name), ["Nox", "Specks", "Stitchup", "Fixem", "Burdie", "Durrry", "Maddival", "Cammo", "Dirk", "Fin", "Pepp", "Chiri", "Snowbud", "Glitch"]);
  assert.deepEqual(catalog.families.find(f => f.name === "Nox")?.variants, ["Base", "Out of Time", "Infinite", "Frozen"]);
  assert.deepEqual(catalog.families.find(f => f.name === "Water")?.variants, ["Base", "Gold", "Quack", "Gummy", "Galaxy", "Gem", "Holofoil"]);
  assert.deepEqual(catalog.families.find(f => f.name === "Ghost")?.variants, ["Base", "Gold", "Gummy", "Galaxy", "Holofoil"]);
  assert.deepEqual(catalog.families.find(f => f.name === "Peeky Peely")?.variants, ["Base", "Gold", "Gummy", "Galaxy", "Holofoil"]);
  assert.ok(!catalog.familyOrder.includes("Sir Oscar the Second"));
  assert.equal(catalog.unavailableFamilies.length, 0);
  assert.equal(treasureHunters.storageKey, "sprite-locker-progress-chapter-7-mini-season");
  assert.equal(treasureHunters.families.flatMap(f => f.variants).length, 59);
  assert.ok(catalog.whatsNew.items.length >= 1 && catalog.whatsNew.items.length <= 4);
  assert.deepEqual(catalog.familyOrder, ["Nox","Specks","Stitchup","Fixem","Burdie","Durrry","Maddival","Cammo","Dirk","Fin","Water","Ghost","Peeky Peely","Air","Seven","Aura","Zero Point","Pepp","Chiri","Snowbud","Glitch","Halfpeel'd","Barry O'Fish","Chester","Lil' Squibbly","Sweet Dreams","Zee"]);
  assert.deepEqual(catalog.variantOrder, ["Base", "Infinite", "Out of Time", "Gold", "Quack", "Gummy", "Galaxy", "Gem", "Holofoil", "Cube", "Fortune", "Cursed", "Frozen"]);
  assert.deepEqual(new Set(catalog.familyOrder), new Set(catalog.families.map(({ name }) => name)));
  assert.deepEqual(new Set(catalog.variantOrder), new Set(catalog.families.flatMap(({ variants }) => variants)));

  const keys = entries.map(({ family, variant }) => `${family.name}::${variant}`);
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(catalog.unlockCodes.length, 0);
  assert.equal(new Set(catalog.unlockCodes.map(({ code }) => code.toLowerCase())).size, catalog.unlockCodes.length);
  for (const unlock of catalog.unlockCodes) {
    assert.equal(unlock.useType, "one-time");
    assert.ok(unlock.verifiedDate);
    assert.match(unlock.sourceUrl, /^https:\/\//);
    assert.ok(unlock.rewards.length > 0);
    for (const reward of unlock.rewards) assert.ok(keys.includes(`${reward.name}::${reward.variant}`), `${unlock.code} has an unknown reward`);
  }
  assert.equal(catalog.otherAdminCodes.length, 0);
  const allAdminCodes = [...catalog.unlockCodes, ...catalog.otherAdminCodes];
  assert.equal(allAdminCodes.length, 0);
  assert.equal(new Set(allAdminCodes.map(({ code }) => code.toLowerCase())).size, allAdminCodes.length);
  assert.equal(overrideCatalog.otherAdminCodes.filter(({ useType }) => useType === "reusable").length, 10);
  assert.deepEqual(catalog.otherAdminCodes.filter(({ useType }) => useType === "unverified").map(({ code }) => code), []);
  assert.equal(overrideCatalog.otherAdminCodes.find(({ code }) => code === 'SuppliesForTheHunt').useType, 'one-time');
  for (const item of catalog.otherAdminCodes) {
    assert.ok(item.reward);
    assert.ok(item.category);
    assert.ok(["one-time", "reusable", "unverified"].includes(item.useType));
    assert.ok(item.verifiedDate);
    assert.match(item.sourceUrl, /^https:\/\//);
  }

  const expected = entries.map(({ family, variant }) => `${slug(family.name)}-${slug(variant)}-256.webp`).sort();
  const [publicFiles, docsFiles] = await Promise.all([
    readdir(new URL(`public/${catalog.imageBase}/`, root)),
    readdir(new URL(`docs/${catalog.imageBase}/`, root)),
  ]);
  assert.ok(expected.every((filename) => publicFiles.includes(filename)));
  assert.ok(expected.every((filename) => docsFiles.includes(filename)));

  for (const filename of expected) {
    const [publicInfo, docsInfo] = await Promise.all([
      stat(new URL(`public/${catalog.imageBase}/${filename}`, root)),
      stat(new URL(`docs/${catalog.imageBase}/${filename}`, root)),
    ]);
    assert.ok(publicInfo.size > 500, `${filename} is unexpectedly small`);
    assert.equal(publicInfo.size, docsInfo.size, `${filename} differs between builds`);
  }
});

test("previous season has a separate progress key and complete deployable artwork", async () => {
  const previousEntries = previousCatalog.families.flatMap((family) => family.variants.map((variant) => ({ family, variant })));
  assert.equal(previousCatalog.seasonId, "chapter-7-season-3");
  assert.equal(previousCatalog.storageKey, "sprite-locker-progress-chapter-7-season-3");
  assert.deepEqual(previousCatalog.legacyStorageKeys, ["sprite-locker-progress"]);
  assert.notEqual(previousCatalog.storageKey, catalog.storageKey);
  assert.equal(previousEntries.length, 117);

  const expected = previousEntries.map(({ family, variant }) => `${slug(family.name)}-${slug(variant)}-256.webp`).sort();
  const [publicFiles, docsFiles] = await Promise.all([
    readdir(new URL("public/seasons/chapter-7-season-3/sprites/", root)),
    readdir(new URL("docs/seasons/chapter-7-season-3/sprites/", root)),
  ]);
  assert.deepEqual(publicFiles.sort(), expected);
  assert.deepEqual(docsFiles.sort(), expected);
});

test("server renders the real tracker with current season and all cards", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);
  const html = await response.text();
  assert.match(html, /<title>Fortnite Sprite Locker/);
  assert.match(html, /Fortnite Infinite/);
  assert.match(html, /Season 1/);
  assert.match(html, /Chapter 7/);
  assert.match(html, /Mini Season/);
  assert.match(html, /Treasure Hunters/);
  assert.match(html, /Season 4/);
  assert.match(html, /Season 3/);
  assert.match(html, /Override/);
  assert.match(html, /Runners/);
  assert.match(html, /Select Fortnite chapter and season/);
  assert.match(html, /Choose season/);
  assert.match(html, /Clear filters/);
  assert.match(html, /Backup/);
  assert.match(html, /Restore/);
  assert.match(html, /Open checklist options/);
  assert.match(html, /What’s New/);
  assert.doesNotMatch(html, /class="admin-codes-trigger"/);
  assert.match(html, /class="view-switch"/);
  assert.match(html, /aria-pressed="true"[^>]*>Compare Lockers/);
  assert.doesNotMatch(html, /Sprite Codes/);
  assert.doesNotMatch(html, /Other Codes/);
  assert.doesNotMatch(html, /class="whats-new-trigger"/);
  assert.equal((html.match(/class="sprite-card /g) ?? []).length, 101);
  const familyNames = [...html.matchAll(/<h3>([^<]+)<\/h3>/g)].map((match) => match[1].replaceAll('&#x27;', "'"));
  assert.deepEqual(familyNames, catalog.familyOrder);
  assert.doesNotMatch(html, /Your site is taking shape|Building your site/);
});

test("static build is generated from the shared catalog", async () => {
  const [generated, index, app, page, manifest, serviceWorker, staticVersion, hostedVersion, appCss, staticCss] = await Promise.all([
    readFile(new URL("docs/catalog.js", root), "utf8"),
    readFile(new URL("docs/index.html", root), "utf8"),
    readFile(new URL("docs/app.js", root), "utf8"),
    readFile(new URL("app/page.tsx", root), "utf8"),
    readFile(new URL("docs/manifest.webmanifest", root), "utf8"),
    readFile(new URL("docs/sw.js", root), "utf8"),
    readFile(new URL("docs/version.json", root), "utf8"),
    readFile(new URL("public/version.json", root), "utf8"),
    readFile(new URL("app/globals.css", root), "utf8"),
    readFile(new URL("docs/styles.css", root), "utf8"),
  ]);

  assert.equal(generated, `window.SPRITE_CATALOGS = ${JSON.stringify(bundle, null, 2)};\n`);
  assert.match(index, new RegExp(`catalog\\.js\\?v=${catalog.assetVersion}`));
  assert.match(index, new RegExp(`app\\.js\\?v=${catalog.assetVersion}`));
  assert.match(index, /manifest\.webmanifest/);
  assert.match(app, /const BUNDLE = window\.SPRITE_CATALOGS/);
  assert.doesNotMatch(app, /\["Jackrabbit", "Legendary"/);
  assert.match(page, /import currentCatalog from "@\/data\/catalog\.json"/);
  assert.match(page, /import previousCatalog from "@\/archive\/chapter-7-season-3\.json"/);
  assert.match(app, /legacyStorageKeys/);
  assert.match(page, /legacyStorageKeys/);
  assert.match(app, /seasonId === BUNDLE\.defaultSeasonId/);
  assert.match(page, /const initialSeason = CATALOGS\[0\]/);
  assert.match(app, /sprite-locker-last-seen-release/);
  assert.match(page, /sprite-locker-last-seen-release/);
  assert.match(index, /id="whats-new-backdrop"/);
  assert.match(index, /id="brand-whats-new"/);
  assert.doesNotMatch(index, /id="whats-new-trigger"/);
  assert.match(index, /id="code-guide-backdrop"/);
  assert.match(index, /id="admin-codes-trigger"/);
  assert.match(index, /id="data-menu"/);
  assert.match(index, /class="source-tools"/);
  assert.doesNotMatch(index, /class="data-actions"/);
  assert.doesNotMatch(index, /id="code-guide-trigger"/);
  assert.doesNotMatch(index, /id="other-codes-trigger"/);
  assert.match(app, /navigator\.clipboard/);
  assert.match(app, /data-redeem-code/);
  assert.match(app, /data-mark-admin-code/);
  assert.match(app, /item\.requirement/);
  assert.match(app, /sprite-locker-redeemed-admin-codes-/);
  assert.match(app, /syncProgressFromStorage/);
  assert.match(app, /menu\.open && !menu\.contains\(event\.target\)/);
  assert.match(app, /window\.addEventListener\("focus", \(\) =>/);
  assert.match(app, /progress = loadProgress\(\);\s*filter = event\.target\.value/s);
  assert.match(app, /Number\(leftUsed\) - Number\(rightUsed\)/);
  assert.match(app, /entry\.className = `code-entry \$\{used && item\.useType === "one-time" \? "is-used"/);
  assert.match(page, /Mark redeemed/);
  assert.match(page, /Mark used/);
  assert.match(page, /item\.requirement/);
  assert.match(page, /window\.addEventListener\("focus", syncProgress\)/);
  assert.match(page, /setProgress\(\(current\) => sanitizeProgress\(current, activeSeason\)\)/);
  assert.match(page, /disabled=\{used && item\.useType === "one-time"\}/);
  assert.doesNotMatch(app, /sprite-locker-selected-season/);
  assert.doesNotMatch(page, /sprite-locker-selected-season/);
  assert.match(app, /field === "mastered" && next\.mastered\) next\.acquired = true/);
  assert.match(page, /field === "mastered" && next\.mastered\) next\.acquired = true/);
  assert.equal(JSON.parse(manifest).start_url, "./");
  assert.match(serviceWorker, /caches\.open/);
  assert.match(serviceWorker, /version\.json/);
  assert.deepEqual(JSON.parse(staticVersion), { assetVersion: catalog.assetVersion, updatedDate: catalog.updatedDate });
  assert.equal(hostedVersion, staticVersion);
  assert.equal(staticCss, appCss
    .replace(/^@import "tailwindcss";\r?\n\r?\n/, "")
    .replaceAll("var(--font-body), sans-serif", '"Segoe UI", Arial, sans-serif')
    .replaceAll("var(--font-display), Impact, sans-serif", 'Impact, "Arial Black", sans-serif')
    .replaceAll("var(--font-display), sans-serif", 'Impact, "Arial Black", sans-serif'));
  assert.match(index, /class="skip-link"/);
  assert.match(index, /<h1 class="visually-hidden">/);
  assert.match(index, /id="update-notice"/);
  assert.match(app, /checkForUpdate/);
  assert.match(app, /keepFocusInDialog/);
  assert.match(page, /keepFocusInDialog/);
  assert.match(page, /updateAvailable/);
});

test("mobile layout supports compact and classic views without horizontal scrolling", async () => {
  const [appCss, staticCss] = await Promise.all([
    readFile(new URL("app/globals.css", root), "utf8"),
    readFile(new URL("docs/styles.css", root), "utf8"),
  ]);
  for (const css of [appCss, staticCss]) {
    assert.match(css, /grid-template-columns:\s*repeat\(3, minmax\(0, 1fr\)\)/);
    assert.match(css, /\.compact-variant-strip[^}]+grid-template-columns:\s*repeat\(6, minmax\(0, 1fr\)\)/s);
    assert.match(css, /\.sprite-art img[^}]+object-fit:\s*contain/s);
    assert.match(css, /\.compact-sprite-art img[^}]+object-fit:\s*contain/s);
    assert.match(css, /\.sticky-controls\s*\{[^}]*position:\s*sticky/s);
    assert.match(css, /\.view-switch/);
    assert.match(css, /\.hero\s*\{[^}]*overflow:\s*visible/s);
    assert.match(css, /\.hero\s*\{[^}]*z-index:\s*10/s);
    assert.match(css, /\.tracker\s*\{[^}]*z-index:\s*1/s);
    assert.match(css, /@media \(max-width: 760px\)/);
    assert.doesNotMatch(css, /\.variant-strip[^}]+overflow-x:\s*(auto|scroll)/s);
    assert.match(css, /\.whats-new-card/);
    assert.match(css, /\.code-guide-card/);
    assert.match(css, /\.code-entry\.is-used/);
    assert.match(css, /\.code-value-row button:disabled/);
    assert.match(css, /\.check \{[^}]*min-height:\s*40px/s);
    assert.match(css, /\.search input \{[^}]*font-size:\s*16px/s);
    assert.match(css, /\.update-notice/);
    assert.match(css, /\.skip-link/);
    assert.match(css, /@media \(max-width: 760px\)[\s\S]+\.code-entry \{[^}]+grid-template-columns:\s*minmax\(0, 1fr\)/);
  }
});
