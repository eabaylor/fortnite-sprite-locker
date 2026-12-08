import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from 'node:crypto';
import './social-preview.mjs';

const root = new URL("../", import.meta.url);
const current = JSON.parse(await readFile(new URL("data/catalog.json", root), "utf8"));
const previous = JSON.parse(await readFile(new URL("archive/chapter-7-season-3.json", root), "utf8"));
const override = JSON.parse(await readFile(new URL("archive/chapter-7-season-4.json", root), "utf8"));
const treasureHunters = JSON.parse(await readFile(new URL("archive/chapter-7-mini-season.json", root), "utf8"));
const bundle = {
  schemaVersion: 1,
  defaultSeasonId: current.seasonId,
  assetVersion: current.assetVersion,
  seasons: [current, treasureHunters, override, previous],
};
const total = current.families.reduce((sum, family) => sum + family.variants.length, 0);

await mkdir(new URL("docs/", root), { recursive: true });
// Never remove dictionary versions: previously shared links must keep their original mapping.
const dictionaries = (await import(new URL('public/locker-catalogs.js', root))).default;
for (const season of bundle.seasons) {
  const item = { season: season.seasonId, families: season.families.map(({ name, variants }) => [name, variants]) };
  const id = createHash('sha256').update(JSON.stringify(item)).digest('hex').slice(0, 16);
  if (dictionaries[id] && JSON.stringify(dictionaries[id]) !== JSON.stringify(item)) throw new Error('Snapshot dictionary collision');
  dictionaries[id] = item;
}
const dictionaryModule = `export default ${JSON.stringify(dictionaries, null, 2)};\n`;
await writeFile(new URL('public/locker-catalogs.js', root), dictionaryModule);
await writeFile(new URL('docs/locker-catalogs.js', root), dictionaryModule);
const toolUrl = new URL('public/locker-tools.js', root);
const tools = (await readFile(toolUrl, 'utf8')).replace(/(locker-(?:catalogs|sharing|state)\.js)(?:\?v=[^']+)?'/g, `$1?v=${current.assetVersion}'`);
await writeFile(toolUrl, tools);
await writeFile(new URL('docs/locker-tools.js', root), tools);
await writeFile(new URL('docs/locker-sharing.js', root), await readFile(new URL('public/locker-sharing.js', root)));
await writeFile(new URL('docs/locker-progress.js', root), await readFile(new URL('public/locker-progress.js', root)));
const appUrl = new URL('docs/app.js', root);
const app = (await readFile(appUrl, 'utf8')).replace(/locker-progress\.js(?:\?v=[^']+)?'/g, `locker-progress.js?v=${current.assetVersion}'`);
await writeFile(appUrl, app);
const stateUrl = new URL('public/locker-state.js', root);
const state = (await readFile(stateUrl, 'utf8')).replace(/locker-sharing\.js(?:\?v=[^']+)?'/g, `locker-sharing.js?v=${current.assetVersion}'`);
await writeFile(stateUrl, state); await writeFile(new URL('docs/locker-state.js', root), state);
await writeFile(new URL("docs/catalog.js", root), `window.SPRITE_CATALOGS = ${JSON.stringify(bundle, null, 2)};\n`);
await writeFile(new URL("public/catalog.json", root), `${JSON.stringify(bundle, null, 2)}\n`);
const version = `${JSON.stringify({ assetVersion: current.assetVersion, updatedDate: current.updatedDate }, null, 2)}\n`;
await writeFile(new URL("docs/version.json", root), version);
await writeFile(new URL("public/version.json", root), version);

const appCss = await readFile(new URL("app/globals.css", root), "utf8");
const staticCss = appCss
  .replace(/^@import "tailwindcss";\r?\n\r?\n/, "")
  .replaceAll("var(--font-body), sans-serif", '"Segoe UI", Arial, sans-serif')
  .replaceAll("var(--font-display), Impact, sans-serif", 'Impact, "Arial Black", sans-serif')
  .replaceAll("var(--font-display), sans-serif", 'Impact, "Arial Black", sans-serif');
await writeFile(new URL("docs/styles.css", root), staticCss);

const indexUrl = new URL("docs/index.html", root);
let index = await readFile(indexUrl, "utf8");
index = index
  .replace(/(<strong id="season-name">)[^<]+/, `$1${current.season}`)
  .replace(/(<span class="season-theme" id="season-theme">)[^<]+/, `$1${current.seasonTheme}`)
  .replace(/all \d+ (?:currently available Fortnite Sprite variants|Fortnite Sprite catalog entries)/g, `all ${total} Fortnite Sprite catalog entries`)
  .replace(/Track all \d+ available Sprite variants/g, `Track all ${total} available Sprite variants`)
  .replace(/<span class="total-count">\d+<\/span>/g, `<span class="total-count">${total}</span>`)
  .replace(/UPDATED [^<]+ · PATCH [^<]+/g, `UPDATED ${current.updatedDate.toUpperCase()} · PATCH ${current.patch.toUpperCase()}`)
  .replace(/data-season-id="[^"]+"/g, `data-season-id="${current.seasonId}"`)
  .replace(/styles\.css\?v=[^"]+/g, `styles.css?v=${current.assetVersion}`)
  .replace(/catalog\.js\?v=[^"]+/g, `catalog.js?v=${current.assetVersion}`)
  .replace(/app\.js\?v=[^"]+/g, `app.js?v=${current.assetVersion}`);
index = index.replace(/sprite-locker-share-v2\.png\?v=[^"]+/g, `sprite-locker-share-v2.png?v=${current.assetVersion}`);
await writeFile(indexUrl, index);

for (const path of ["public/sw.js", "docs/sw.js"]) {
  const serviceWorkerUrl = new URL(path, root);
  const serviceWorker = (await readFile(serviceWorkerUrl, "utf8"))
    .replace(/const CACHE = "sprite-locker-[^"]+";/, `const CACHE = "sprite-locker-${current.assetVersion}";`);
  await writeFile(serviceWorkerUrl, serviceWorker);
}

console.log(`Synced ${bundle.seasons.length} seasons; ${total} current Sprite variants.`);
