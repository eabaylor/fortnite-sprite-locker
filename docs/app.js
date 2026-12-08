import { carryReturningProgress } from './locker-progress.js?v=20261207-3';

const BUNDLE = window.SPRITE_CATALOGS;
const CATALOGS = BUNDLE.seasons;
const RELEASE_VERSION = BUNDLE.assetVersion;
const WHATS_NEW_STORAGE_KEY = "sprite-locker-last-seen-release";
const FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
let season = CATALOGS.find((item) => item.seasonId === BUNDLE.defaultSeasonId)
  || CATALOGS[0];
let filter = "all";
let viewMode = "list";
let lockerTools = null;
let lockerToolsLoading = false;
let requirePlayerName = () => false;
const selectedSprites = new Set();
const selectedVariants = new Set();
let query = "";
let progress = {};
let focusedCode = null;
let codeGuideView = "other";
let redeemedAdminCodes = [];
let whatsNewReturnFocus = null;
let codeGuideReturnFocus = null;

function keepFocusInDialog(event, dialog) {
  if (event.key !== "Tab" || !dialog) return;
  const focusable = [...dialog.querySelectorAll(FOCUSABLE_SELECTOR)].filter((item) => !item.hidden && item.offsetParent !== null);
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

const keyFor = (name, variant) => `${name}::${variant}`;
const compareSpriteNames = (left, right) => {
  const leftIsNumeric = /^\d/.test(left);
  const rightIsNumeric = /^\d/.test(right);
  if (leftIsNumeric !== rightIsNumeric) return leftIsNumeric ? 1 : -1;
  return left.localeCompare(right, "en", { sensitivity: "base", numeric: true });
};
const compareByOrder = (order, left, right) => {
  const leftIndex = order?.indexOf(left) ?? -1;
  const rightIndex = order?.indexOf(right) ?? -1;
  if (leftIndex !== rightIndex) {
    if (leftIndex === -1) return 1;
    if (rightIndex === -1) return -1;
    return leftIndex - rightIndex;
  }
  return compareSpriteNames(left, right);
};
const orderedFamilies = (catalog) => catalog.families.map((family) => ({
  ...family,
  variants: [...family.variants].sort((left, right) => compareByOrder(catalog.variantOrder, left, right)),
})).sort((left, right) => compareByOrder(catalog.familyOrder, left.name, right.name));
const familiesBySeason = new Map(CATALOGS.map((catalog) => [catalog.seasonId, orderedFamilies(catalog)]));
const slugFor = (name) => name.toLowerCase().replace(/\./g, "").replace(/\s+/g, "-");
const variantSlugFor = (variant) => variant.toLowerCase().replace(/\s+/g, "-");
const stateFor = (name, variant) => progress[keyFor(name, variant)] || { acquired: false, mastered: false };
const sprites = () => familiesBySeason.get(season.seasonId) || [];
const unlockCodes = () => season.unlockCodes || [];
const otherAdminCodes = () => season.otherAdminCodes || [];
const unlockFor = (name, variant) => unlockCodes().find((item) => item.rewards.some((reward) => reward.name === name && reward.variant === variant));
const total = () => sprites().reduce((sum, family) => sum + family.variants.length, 0);
// Known unavailable entries stay saved but never appear in cards or totals.
const activeKeys = () => new Set([...sprites(), ...(season.unavailableFamilies || [])].flatMap((family) => family.variants.map((variant) => keyFor(family.name, variant))));

function sanitizeProgress(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const keys = activeKeys();
  const clean = {};
  for (const [key, state] of Object.entries(value)) {
    if (!keys.has(key) || !state || typeof state !== "object" || Array.isArray(state)) continue;
    const mastered = state.mastered === true;
    const acquired = state.acquired === true || mastered;
    if (acquired || mastered) clean[key] = { acquired, mastered };
  }
  return clean;
}

function loadSeasonProgress() {
  for (const key of [season.storageKey, ...(season.legacyStorageKeys || [])]) {
    try {
      const saved = localStorage.getItem(key);
      if (!saved) continue;
      const restored = sanitizeProgress(JSON.parse(saved));
      if (key !== season.storageKey) localStorage.setItem(season.storageKey, JSON.stringify(restored));
      return restored;
    } catch {}
  }
  return {};
}

function loadProgress() {
  return carryReturningProgress(localStorage, season, CATALOGS, loadSeasonProgress());
}

progress = loadProgress();

function adminCodeStorageKey() {
  return `sprite-locker-redeemed-admin-codes-${season.seasonId}`;
}

function loadRedeemedAdminCodes() {
  try {
    const saved = JSON.parse(localStorage.getItem(adminCodeStorageKey()) || "[]");
    return Array.isArray(saved) ? saved.filter((code) => typeof code === "string") : [];
  } catch {
    return [];
  }
}

redeemedAdminCodes = loadRedeemedAdminCodes();

function save() {
  localStorage.setItem(season.storageKey, JSON.stringify(progress));
  window.dispatchEvent(new Event('sprite-locker-progress-changed'));
}

function saveRedeemedAdminCodes() {
  localStorage.setItem(adminCodeStorageKey(), JSON.stringify(redeemedAdminCodes));
}

function updateCounts() {
  let acquired = 0;
  let mastered = 0;
  for (const family of sprites()) {
    for (const variant of family.variants) {
      const state = stateFor(family.name, variant);
      if (state.acquired) acquired += 1;
      if (state.mastered) mastered += 1;
    }
  }
  for (const [type, count] of [["acquired", acquired], ["mastered", mastered]]) {
    const percent = Math.round((count / total()) * 100);
    document.querySelector(`#${type}-count`).textContent = count;
    const ring = document.querySelector(`#${type}-ring`);
    ring.style.setProperty("--progress", `${percent * 3.6}deg`);
    ring.querySelector("span").textContent = `${percent}%`;
  }
  document.querySelectorAll(".total-count").forEach((node) => { node.textContent = total(); });
}

function updateSeasonUi() {
  document.querySelector(".brand-lockup").dataset.seasonId = season.seasonId;
  document.querySelector("#season-select").value = season.seasonId;
  document.querySelector("#season-chapter").textContent = season.chapter;
  document.querySelector("#season-name").textContent = season.season;
  document.querySelector("#season-theme").textContent = season.seasonTheme;
  document.querySelector(".update-stamp").textContent = `UPDATED ${season.updatedDate.toUpperCase()} · PATCH ${season.patch.toUpperCase()}`;
  document.querySelector("#checklist-heading").textContent = `${season.chapter} ${season.season} Sprite checklist`;
  const adminCodeTrigger = document.querySelector("#admin-codes-trigger");
  adminCodeTrigger.hidden = unlockCodes().length + otherAdminCodes().length === 0;
  document.querySelector("#admin-codes-count").textContent = unlockCodes().length + otherAdminCodes().length;
  document.querySelector("#sprite-code-tab-count").textContent = unlockCodes().length;
  document.querySelector("#other-code-tab-count").textContent = otherAdminCodes().length;
}

function render() {
  const list = document.querySelector("#sprite-list");
  const toolsHost = document.querySelector("#locker-tools-host");
  list.hidden = viewMode === "list";
  toolsHost.hidden = viewMode !== "list";
  if (viewMode === "list") {
    if (!lockerTools) {
      if (!lockerToolsLoading) {
        lockerToolsLoading = true;
        toolsHost.textContent = "Loading locker tools…";
        import(`./locker-tools.js?v=${RELEASE_VERSION}`).then(({ createLockerTools, requirePlayerName: playerGuard }) => {
          requirePlayerName = playerGuard;
          lockerTools = createLockerTools(toolsHost);
          render();
        }).catch(() => { lockerToolsLoading = false; toolsHost.textContent = "Locker tools could not load. Select List again to retry."; });
      }
      updateCounts();
      return;
    }
    const families = sprites().map((family) => ({ ...family, variants: family.variants.filter((variant) => {
      if (selectedVariants.size && !selectedVariants.has(variant)) return false;
      const state = stateFor(family.name, variant);
      if (filter === "missing") return !state.acquired;
      if (filter === "not-mastered") return !state.mastered;
      if (filter === "acquired") return state.acquired;
      if (filter === "acquired-unmastered") return state.acquired && !state.mastered;
      if (filter === "mastered") return state.mastered;
      return true;
    }) })).filter((family) => (!selectedSprites.size || selectedSprites.has(family.name)) && family.name.toLowerCase().includes(query.trim().toLowerCase()));
    lockerTools.update({ season, catalogs: CATALOGS, families, progress,
      imageFor: (name, variant) => `${season.imageBase}/${slugFor(name)}-${variantSlugFor(variant)}-256.webp`,
      onToggle: (name, variant, field) => {
        if (!requirePlayerName()) return;
        const key = keyFor(name, variant);
        const next = { ...stateFor(name, variant) };
        next[field] = !next[field];
        if (field === "mastered" && next.mastered) next.acquired = true;
        if (field === "acquired" && !next.acquired) next.mastered = false;
        if (!next.acquired && !next.mastered) delete progress[key]; else progress[key] = next;
        save(); render();
      },
      onSeason: (id) => { seasonSelect.value = id; seasonSelect.dispatchEvent(new Event("change")); },
    });
    updateCounts();
    return;
  }
  list.replaceChildren();
  list.className = `sprite-list ${viewMode === "compact" ? "compact-view" : "classic-view"}`;
  let shown = 0;

  for (const { name, rarity, variants } of sprites()) {
    if (selectedSprites.size && !selectedSprites.has(name)) continue;
    if (!name.toLowerCase().includes(query.trim().toLowerCase())) continue;
    const visibleVariants = variants.filter((variant) => {
      if (selectedVariants.size && !selectedVariants.has(variant)) return false;
      const state = stateFor(name, variant);
      if (filter === "missing") return !state.acquired;
      if (filter === "not-mastered") return !state.mastered;
      if (filter === "acquired") return state.acquired;
      if (filter === "acquired-unmastered") return state.acquired && !state.mastered;
      if (filter === "mastered") return state.mastered;
      return true;
    });
    if (!visibleVariants.length) continue;
    shown += visibleVariants.length;

    const row = document.createElement("section");
    row.className = `sprite-row ${viewMode === "compact" ? "compact-row" : "classic-row"}`;
    row.innerHTML = viewMode === "compact" ? `
      <div class="compact-family-head">
        <div><span class="rarity ${rarity.toLowerCase()}">${rarity}</span><h3>${name}</h3></div>
        <a href="https://fortnite.gg/sprites?search=${encodeURIComponent(name)}" target="_blank" rel="noreferrer">details ↗</a>
      </div>
      <div class="compact-variant-strip"></div>` : `
      <div class="row-label">
        <span class="rarity ${rarity.toLowerCase()}">${rarity}</span>
        <h3>${name}</h3>
        <a href="https://fortnite.gg/sprites?search=${encodeURIComponent(name)}" target="_blank" rel="noreferrer">details ↗</a>
      </div>
      <div class="variant-strip"></div>`;
    const strip = row.querySelector(viewMode === "compact" ? ".compact-variant-strip" : ".variant-strip");

    for (const variant of visibleVariants) {
      const state = stateFor(name, variant);
      const unlock = unlockFor(name, variant);
      const card = document.createElement("article");
      card.className = `sprite-card ${viewMode === "compact" ? "compact-sprite-card" : "classic-sprite-card"} ${state.mastered ? "is-mastered" : state.acquired ? "is-acquired" : ""}`;
      if (viewMode === "compact") {
        const status = state.mastered ? "Mastered" : state.acquired ? "Acquired" : "Missing";
        const nextStatus = !state.acquired ? "Acquired" : !state.mastered ? "Mastered" : "Missing";
        card.innerHTML = `
          <button class="compact-sprite-toggle" type="button" data-name="${name}" data-variant="${variant}" aria-label="${name} ${variant}: ${status}. Mark ${nextStatus}.">
            <span class="compact-sprite-art ${variantSlugFor(variant)}"><img src="${season.imageBase}/${slugFor(name)}-${variantSlugFor(variant)}-256.webp" alt="" width="256" height="256" loading="lazy" decoding="async" /></span>
            <h4>${variant}</h4>
            <span class="compact-status" aria-hidden="true">${state.mastered ? "★" : state.acquired ? "✓" : ""}</span>
          </button>`;
        if (unlock) {
          const badge = document.createElement("button");
          badge.className = "compact-code-badge";
          badge.type = "button";
          badge.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4V6Z"/><path d="m10 9-3 3 3 3m4-6 3 3-3 3"/></svg>';
          badge.title = "Unlock with an Admin Code";
          badge.setAttribute("aria-label", `View unlock code for ${name} ${variant}`);
          badge.addEventListener("click", () => openCodeGuide(unlock.code));
          card.append(badge);
        }
      } else {
        card.innerHTML = `
          <div class="sprite-art ${variantSlugFor(variant)}">
            <img src="${season.imageBase}/${slugFor(name)}-${variantSlugFor(variant)}-256.webp" alt="${variant === "Base" ? "" : `${variant} `}${name} Sprite" width="256" height="256" loading="lazy" decoding="async" />
          </div>
          <h4>${variant}</h4>
          <label class="check acquired-check">
            <input type="checkbox" data-name="${name}" data-variant="${variant}" data-field="acquired" aria-label="${name} ${variant} acquired" ${state.acquired ? "checked" : ""} />
            <span><span class="long-label">Acquired</span><span class="short-label">A</span></span>
          </label>
          <label class="check mastered-check">
            <input type="checkbox" data-name="${name}" data-variant="${variant}" data-field="mastered" aria-label="${name} ${variant} mastered" ${state.mastered ? "checked" : ""} />
            <span><span class="long-label">Mastered</span><span class="short-label">M</span></span>
          </label>`;
        if (unlock) {
          const badge = document.createElement("button");
          badge.className = "code-unlock-badge";
          badge.type = "button";
          badge.textContent = "Code unlock";
          badge.setAttribute("aria-label", `View unlock code for ${name} ${variant}`);
          badge.addEventListener("click", () => openCodeGuide(unlock.code));
          card.querySelector(".sprite-art").append(badge);
        }
      }
      strip.append(card);
    }
    list.append(row);
  }

  if (!shown) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.innerHTML = "<strong>No Sprites here.</strong><span>Try another name or filter.</span>";
    list.append(empty);
  }
  updateCounts();
}

function populateFilter(menuId, labelId, items, selected) {
  const menu = document.querySelector(`#${menuId}`);
  menu.querySelectorAll("label").forEach((label) => label.remove());
  for (const item of items) {
    const option = document.createElement("label");
    option.innerHTML = `<input type="checkbox" value="${item}" /><span>${item}</span>`;
    menu.append(option);
  }
  document.querySelector(`#${labelId}`).textContent = "All";
  selected.clear();
}

function setupMultiFilter(menuId, labelId, selected) {
  const menu = document.querySelector(`#${menuId}`);
  const label = document.querySelector(`#${labelId}`);
  const updateLabel = () => {
    label.textContent = selected.size === 0 ? "All" : selected.size === 1 ? [...selected][0] : `${selected.size} selected`;
  };
  menu.addEventListener("change", (event) => {
    const input = event.target.closest("input[type=checkbox]");
    if (!input) return;
    if (input.checked) selected.add(input.value);
    else selected.delete(input.value);
    updateLabel();
    render();
  });
  menu.querySelector("[data-clear-selection]").addEventListener("click", () => {
    selected.clear();
    menu.querySelectorAll("input[type=checkbox]").forEach((input) => { input.checked = false; });
    updateLabel();
    render();
  });
}

function populateSeasonFilters() {
  populateFilter("sprite-filter-menu", "sprite-filter-label", sprites().map(({ name }) => name), selectedSprites);
  populateFilter("variant-filter-menu", "variant-filter-label", [...new Set(sprites().flatMap(({ variants }) => variants))], selectedVariants);
}

const whatsNew = CATALOGS.find((item) => item.seasonId === BUNDLE.defaultSeasonId)?.whatsNew || {
  title: "Sprite catalog updated",
  intro: "The tracker has been refreshed with the latest released Sprites.",
  items: [],
};
const whatsNewBackdrop = document.querySelector("#whats-new-backdrop");
const whatsNewClose = document.querySelector("#whats-new-close");
document.querySelector("#whats-new-title").textContent = whatsNew.title;
document.querySelector("#whats-new-intro").textContent = whatsNew.intro || "";
document.querySelector("#whats-new-kicker").textContent = `Tracker update · ${season.updatedDate}`;
document.querySelector("#whats-new-items").replaceChildren(...whatsNew.items.map((item) => {
  const entry = document.createElement("li");
  entry.textContent = item;
  return entry;
}));

function openWhatsNew() {
  whatsNewReturnFocus = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
  whatsNewBackdrop.hidden = false;
  document.body.classList.add("modal-open");
  queueMicrotask(() => whatsNewClose.focus());
}

function closeWhatsNew() {
  whatsNewBackdrop.hidden = true;
  document.body.classList.remove("modal-open");
  try { localStorage.setItem(WHATS_NEW_STORAGE_KEY, RELEASE_VERSION); } catch {}
  const returnTarget = whatsNewReturnFocus;
  whatsNewReturnFocus = null;
  queueMicrotask(() => returnTarget?.focus());
}

document.querySelector("#brand-whats-new").addEventListener("click", openWhatsNew);
whatsNewClose.addEventListener("click", closeWhatsNew);
whatsNewBackdrop.addEventListener("click", (event) => {
  if (event.target === whatsNewBackdrop) closeWhatsNew();
});
document.addEventListener("keydown", (event) => {
  if (whatsNewBackdrop.hidden) return;
  if (event.key === "Escape") closeWhatsNew();
  else keepFocusInDialog(event, whatsNewBackdrop.querySelector('[role="dialog"]'));
});

const codeGuideBackdrop = document.querySelector("#code-guide-backdrop");
const codeGuideClose = document.querySelector("#code-guide-close");
const codeGuideList = document.querySelector("#code-guide-list");

function renderCodeGuide() {
  document.querySelector("#code-guide-season").textContent = `${season.chapter} · ${season.season}`;
  document.querySelectorAll("[data-code-view]").forEach((button) => {
    const active = button.dataset.codeView === codeGuideView;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  });
  codeGuideList.replaceChildren();
  if (codeGuideView === "sprites") for (const unlock of [...unlockCodes()].sort((left, right) => {
    const leftUsed = left.useType === "one-time" && left.rewards.every((reward) => stateFor(reward.name, reward.variant).acquired);
    const rightUsed = right.useType === "one-time" && right.rewards.every((reward) => stateFor(reward.name, reward.variant).acquired);
    return Number(leftUsed) - Number(rightUsed);
  })) {
    const redeemed = unlock.rewards.every((reward) => stateFor(reward.name, reward.variant).acquired);
    const entry = document.createElement("article");
    entry.className = `code-entry ${redeemed && unlock.useType === "one-time" ? "is-used" : ""} ${focusedCode === unlock.code ? "is-focused" : ""}`;

    const rewards = document.createElement("div");
    rewards.className = "code-rewards";
    for (const reward of unlock.rewards) {
      const item = document.createElement("div");
      item.className = "code-reward";
      item.innerHTML = `
        <span class="code-reward-art"><img src="${season.imageBase}/${slugFor(reward.name)}-${variantSlugFor(reward.variant)}-256.webp" alt="" width="56" height="56" /></span>
        <span><strong>${reward.variant} ${reward.name}</strong><small>Sprite</small></span>`;
      rewards.append(item);
    }

    const codeRow = document.createElement("div");
    codeRow.className = "code-value-row";
    const code = document.createElement("code");
    code.textContent = unlock.code;
    const copy = document.createElement("button");
    copy.type = "button";
    copy.dataset.copyCode = unlock.code;
    copy.disabled = redeemed && unlock.useType === "one-time";
    copy.textContent = copy.disabled ? "Used" : "Copy";
    codeRow.append(code, copy);

    entry.append(rewards, codeRow);
    if (unlock.requirement) {
      const requirement = document.createElement("p");
      requirement.className = "code-requirement";
      requirement.innerHTML = `<strong>Requirement:</strong> ${unlock.requirement}`;
      entry.append(requirement);
    }

    const footer = document.createElement("div");
    footer.className = "code-entry-footer";
    const useType = document.createElement("strong");
    useType.className = `code-use-type ${unlock.useType}`;
    useType.textContent = unlock.useType === "reusable" ? "Reusable" : "One-time per account";
    const verified = document.createElement("span");
    verified.textContent = `Verified ${unlock.verifiedDate}`;
    const source = document.createElement("a");
    source.href = unlock.sourceUrl;
    source.target = "_blank";
    source.rel = "noreferrer";
    source.textContent = "source ↗";
    const redeem = document.createElement("button");
    redeem.className = "redeem-code";
    redeem.type = "button";
    redeem.dataset.redeemCode = unlock.code;
    redeem.disabled = redeemed;
    redeem.textContent = redeemed ? "✓ Acquired" : "Mark redeemed";
    footer.append(useType, verified, source, redeem);
    entry.append(footer);
    codeGuideList.append(entry);
  }
  if (codeGuideView === "other") for (const item of [...otherAdminCodes()].sort((left, right) => {
    const leftUsed = left.useType === "one-time" && redeemedAdminCodes.includes(left.code);
    const rightUsed = right.useType === "one-time" && redeemedAdminCodes.includes(right.code);
    return Number(leftUsed) - Number(rightUsed);
  })) {
    const used = redeemedAdminCodes.includes(item.code);
    const entry = document.createElement("article");
    entry.className = `code-entry ${used && item.useType === "one-time" ? "is-used" : ""}`;

    const rewards = document.createElement("div");
    rewards.className = "code-rewards";
    const reward = document.createElement("div");
    reward.className = "code-reward code-reward-generic";
    const icon = document.createElement("span");
    icon.className = "code-reward-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = item.category === "XP" ? "XP" : item.category === "Sprite Dust" ? "✦" : item.category === "Loading Screen" ? "▣" : item.category === "Lobby Effect" ? "↻" : "⌁";
    const description = document.createElement("span");
    const rewardName = document.createElement("strong");
    rewardName.textContent = item.reward;
    const category = document.createElement("small");
    category.textContent = item.category;
    description.append(rewardName, category);
    reward.append(icon, description);
    rewards.append(reward);

    const codeRow = document.createElement("div");
    codeRow.className = "code-value-row";
    const code = document.createElement("code");
    code.textContent = item.code;
    const copy = document.createElement("button");
    copy.type = "button";
    copy.dataset.copyCode = item.code;
    copy.disabled = used && item.useType === "one-time";
    copy.textContent = copy.disabled ? "Used" : "Copy";
    codeRow.append(code, copy);

    let requirement = null;
    if (item.requirement) {
      requirement = document.createElement("p");
      requirement.className = "code-requirement";
      requirement.innerHTML = `<strong>Requirement:</strong> ${item.requirement}`;
    }

    const footer = document.createElement("div");
    footer.className = "code-entry-footer";
    const useType = document.createElement("strong");
    useType.className = `code-use-type ${item.useType}`;
    useType.textContent = item.useType === "unverified" ? "Reuse limit unverified" : item.useType === "reusable" ? "Reusable" : "One-time per account";
    const verified = document.createElement("span");
    verified.textContent = `Verified ${item.verifiedDate}`;
    const source = document.createElement("a");
    source.href = item.sourceUrl;
    source.target = "_blank";
    source.rel = "noreferrer";
    source.textContent = "source ↗";
    footer.append(useType, verified, source);
    if (item.useType === "one-time") {
      const markUsed = document.createElement("button");
      markUsed.className = "redeem-code";
      markUsed.type = "button";
      markUsed.dataset.markAdminCode = item.code;
      markUsed.disabled = used;
      markUsed.textContent = used ? "✓ Used" : "Mark used";
      footer.append(markUsed);
    }
    entry.append(rewards, codeRow);
    if (requirement) entry.append(requirement);
    entry.append(footer);
    codeGuideList.append(entry);
  }
}

function openCodeGuide(code = null, view = code ? "sprites" : "other") {
  codeGuideReturnFocus = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
  focusedCode = code;
  codeGuideView = view;
  renderCodeGuide();
  codeGuideBackdrop.hidden = false;
  document.body.classList.add("modal-open");
  queueMicrotask(() => codeGuideClose.focus());
}

function closeCodeGuide(restoreFocus = true) {
  codeGuideBackdrop.hidden = true;
  focusedCode = null;
  document.body.classList.remove("modal-open");
  const returnTarget = codeGuideReturnFocus;
  codeGuideReturnFocus = null;
  if (restoreFocus) queueMicrotask(() => returnTarget?.focus());
}

async function copyCodeText(value) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(value);
  const field = document.createElement("textarea");
  field.value = value;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.append(field);
  field.select();
  document.execCommand("copy");
  field.remove();
}

document.querySelector("#admin-codes-trigger").addEventListener("click", () => openCodeGuide());
document.querySelector(".code-guide-tabs").addEventListener("click", (event) => {
  const tab = event.target.closest("[data-code-view]");
  if (!tab) return;
  codeGuideView = tab.dataset.codeView;
  focusedCode = null;
  renderCodeGuide();
});
codeGuideClose.addEventListener("click", closeCodeGuide);
codeGuideBackdrop.addEventListener("click", (event) => {
  if (event.target === codeGuideBackdrop) closeCodeGuide();
});
codeGuideList.addEventListener("click", async (event) => {
  const copy = event.target.closest("[data-copy-code]");
  if (copy) {
    try {
      await copyCodeText(copy.dataset.copyCode);
      copy.textContent = "Copied!";
      setTimeout(() => { copy.textContent = "Copy"; }, 1800);
    } catch {
      copy.textContent = "Copy failed";
    }
    return;
  }
  const redeem = event.target.closest("[data-redeem-code]");
  if (redeem) {
    if (!requirePlayerName()) { closeCodeGuide(false); return; }
    const unlock = unlockCodes().find((item) => item.code === redeem.dataset.redeemCode);
    if (!unlock) return;
    for (const reward of unlock.rewards) {
      const key = keyFor(reward.name, reward.variant);
      progress[key] = { ...stateFor(reward.name, reward.variant), acquired: true };
    }
    save();
    render();
    renderCodeGuide();
    return;
  }
  const markUsed = event.target.closest("[data-mark-admin-code]");
  if (!markUsed || redeemedAdminCodes.includes(markUsed.dataset.markAdminCode)) return;
  redeemedAdminCodes.push(markUsed.dataset.markAdminCode);
  saveRedeemedAdminCodes();
  renderCodeGuide();
});
document.addEventListener("keydown", (event) => {
  if (codeGuideBackdrop.hidden) return;
  if (event.key === "Escape") closeCodeGuide();
  else keepFocusInDialog(event, codeGuideBackdrop.querySelector('[role="dialog"]'));
});

const seasonSelect = document.querySelector("#season-select");
for (const catalog of CATALOGS) {
  const option = document.createElement("option");
  option.value = catalog.seasonId;
  option.textContent = `${catalog.chapter} · ${catalog.season} — ${catalog.seasonTheme}`;
  seasonSelect.append(option);
}
seasonSelect.addEventListener("change", () => {
  const nextSeason = CATALOGS.find((item) => item.seasonId === seasonSelect.value);
  if (!nextSeason) return;
  season = nextSeason;
  progress = loadProgress();
  redeemedAdminCodes = loadRedeemedAdminCodes();
  filter = "all";
  query = "";
  closeCodeGuide();
  document.querySelector("#status-filter").value = filter;
  document.querySelector("#search").value = "";
  populateSeasonFilters();
  updateSeasonUi();
  render();
});

document.querySelector("#status-filter").addEventListener("change", (event) => {
  progress = loadProgress();
  filter = event.target.value;
  render();
});

document.querySelector("#search").addEventListener("input", (event) => {
  query = event.target.value;
  render();
});

setupMultiFilter("sprite-filter-menu", "sprite-filter-label", selectedSprites);
setupMultiFilter("variant-filter-menu", "variant-filter-label", selectedVariants);
populateSeasonFilters();

document.querySelector("#clear-filters").addEventListener("click", () => {
  filter = "all";
  query = "";
  selectedSprites.clear();
  selectedVariants.clear();
  document.querySelector("#status-filter").value = filter;
  document.querySelector("#search").value = "";
  document.querySelectorAll(".filter-menu input[type=checkbox]").forEach((input) => { input.checked = false; });
  document.querySelector("#sprite-filter-label").textContent = "All";
  document.querySelector("#variant-filter-label").textContent = "All";
  render();
});

document.querySelector("#reset").addEventListener("click", () => {
  document.querySelector("#data-menu").removeAttribute("open");
  if (!requirePlayerName()) return;
  if (!confirm(`Clear every ${season.season} checkmark?`)) return;
  progress = {};
  save();
  render();
});

document.querySelector("#backup").addEventListener("click", () => {
  const backup = { schemaVersion: 1, seasonId: season.seasonId, exportedAt: new Date().toISOString(), progress: sanitizeProgress(progress) };
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `fortnite-sprite-locker-${season.seasonId}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  document.querySelector("#data-menu").removeAttribute("open");
});

const restoreInput = document.querySelector("#restore-input");
document.querySelector("#restore").addEventListener("click", () => {
  document.querySelector("#data-menu").removeAttribute("open");
  if (!requirePlayerName()) return;
  restoreInput.click();
});
restoreInput.addEventListener("change", async () => {
  const file = restoreInput.files?.[0];
  if (!file) return;
  if (!requirePlayerName()) { restoreInput.value = ''; return; }
  try {
    const backup = JSON.parse(await file.text());
    if (backup.seasonId !== season.seasonId) throw new Error(`Select ${backup.seasonId || "the matching season"} before restoring this backup.`);
    if (!requirePlayerName()) return;
    progress = sanitizeProgress(backup.progress);
    save();
    render();
    alert(`Restored ${Object.keys(progress).length} saved Sprite entries.`);
  } catch (error) {
    alert(error instanceof Error ? error.message : "That backup file could not be restored.");
  } finally {
    restoreInput.value = "";
  }
});

document.addEventListener("pointerdown", (event) => {
  const menu = document.querySelector("#data-menu");
  if (menu.open && !menu.contains(event.target)) menu.removeAttribute("open");
});

document.querySelector("#sprite-list").addEventListener("change", (event) => {
  const input = event.target.closest("input[type=checkbox]");
  if (!input) return;
  if (!requirePlayerName()) { render(); return; }
  const { name, variant, field } = input.dataset;
  const key = keyFor(name, variant);
  const next = { ...stateFor(name, variant), [field]: input.checked };
  if (field === "mastered" && next.mastered) next.acquired = true;
  if (field === "acquired" && !next.acquired) next.mastered = false;
  if (!next.acquired && !next.mastered) delete progress[key];
  else progress[key] = next;
  save();
  render();
});

document.querySelector("#sprite-list").addEventListener("click", (event) => {
  const button = event.target.closest(".compact-sprite-toggle");
  if (!button) return;
  if (!requirePlayerName()) return;
  const { name, variant } = button.dataset;
  const key = keyFor(name, variant);
  const old = stateFor(name, variant);
  if (!old.acquired) progress[key] = { acquired: true, mastered: false };
  else if (!old.mastered) progress[key] = { acquired: true, mastered: true };
  else delete progress[key];
  save();
  render();
});

const viewButtons = document.querySelectorAll("[data-locker-view]");
for (const button of viewButtons) button.addEventListener("click", () => {
  viewMode = button.dataset.lockerView;
  for (const option of viewButtons) {
    const selected = option === button;
    option.classList.toggle("active", selected);
    option.setAttribute("aria-pressed", String(selected));
  }
  render();
});

function syncProgressFromStorage() {
  const latest = loadProgress();
  if (JSON.stringify(latest) === JSON.stringify(progress)) return;
  progress = latest;
  render();
}

const updateNotice = document.querySelector("#update-notice");
async function checkForUpdate() {
  try {
    const versionUrl = new URL("./version.json", document.baseURI);
    versionUrl.searchParams.set("check", String(Date.now()));
    const response = await fetch(versionUrl, { cache: "no-store" });
    if (!response.ok) return;
    const latest = await response.json();
    if (latest.assetVersion && latest.assetVersion !== RELEASE_VERSION) updateNotice.hidden = false;
  } catch {}
}

document.querySelector("#reload-latest").addEventListener("click", () => window.location.reload());
window.setInterval(checkForUpdate, 15 * 60 * 1000);

window.addEventListener("focus", () => {
  syncProgressFromStorage();
  void checkForUpdate();
});
window.addEventListener("pageshow", () => {
  syncProgressFromStorage();
  void checkForUpdate();
});
window.addEventListener("storage", (event) => {
  if ([season.storageKey, ...(season.legacyStorageKeys || [])].includes(event.key)) syncProgressFromStorage();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    syncProgressFromStorage();
    void checkForUpdate();
  }
});

updateSeasonUi();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});
render();
void checkForUpdate();
void import(`./locker-tools.js?v=${RELEASE_VERSION}`).then(({ startLockerBackground }) => startLockerBackground(CATALOGS)).catch(() => {});
try {
  if (localStorage.getItem(WHATS_NEW_STORAGE_KEY) !== RELEASE_VERSION) openWhatsNew();
} catch {
  openWhatsNew();
}
