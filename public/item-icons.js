const PALETTES = {
  wood: { main: "#a96f3d", light: "#e2b875", dark: "#5b3826", accent: "#f1d49a" },
  stone: { main: "#8794a7", light: "#d7e0e8", dark: "#3c4656", accent: "#f3f7fb" },
  iron: { main: "#9aa9bc", light: "#e4edf5", dark: "#445266", accent: "#f9fcff" },
  golden: { main: "#e5a914", light: "#ffe98a", dark: "#86540b", accent: "#fff7c2" },
  diamond: { main: "#42cce2", light: "#b7f6ff", dark: "#176b91", accent: "#e7ffff" },
  mythic: { main: "#a86cf0", light: "#e7c9ff", dark: "#4b267f", accent: "#ffd77a" },
  leather: { main: "#9b633e", light: "#d9a56c", dark: "#4f3025", accent: "#f1c78e" },
  red: { main: "#dc5367", light: "#ff9a9c", dark: "#762c48", accent: "#ffd2b7" },
  green: { main: "#54cf8b", light: "#b9f4a9", dark: "#1d6c5c", accent: "#eaffc8" },
  gold: { main: "#f2bd2d", light: "#fff09a", dark: "#8a5a10", accent: "#fff9d0" },
  cloth: { main: "#a77bf1", light: "#e0c6ff", dark: "#4d347e", accent: "#ffc65a" },
  arcane: { main: "#5aa6ff", light: "#c3e7ff", dark: "#25498d", accent: "#d993ff" },
};

// This registry is the visual half of the canonical item registry in dungeon-quest.js.
// Every supported item ID has its own icon key and category.
export const ITEM_ICON_REGISTRY = Object.freeze({
  "wooden-sword": { icon: "sword-wood", category: "Weapon" },
  "stone-sword": { icon: "sword-stone", category: "Weapon" },
  "iron-sword": { icon: "sword-iron", category: "Weapon" },
  "golden-sword": { icon: "sword-golden", category: "Weapon" },
  "diamond-sword": { icon: "sword-diamond", category: "Weapon" },
  "mythic-sword": { icon: "sword-mythic", category: "Weapon" },
  "leather-helmet": { icon: "armor-helmet-leather", category: "Armor" },
  "leather-chestplate": { icon: "armor-chest-leather", category: "Armor" },
  "leather-leggings": { icon: "armor-legs-leather", category: "Armor" },
  "leather-boots": { icon: "armor-boots-leather", category: "Armor" },
  "iron-helmet": { icon: "armor-helmet-iron", category: "Armor" },
  "iron-chestplate": { icon: "armor-chest-iron", category: "Armor" },
  "iron-leggings": { icon: "armor-legs-iron", category: "Armor" },
  "iron-boots": { icon: "armor-boots-iron", category: "Armor" },
  "golden-helmet": { icon: "armor-helmet-golden", category: "Armor" },
  "golden-chestplate": { icon: "armor-chest-golden", category: "Armor" },
  "golden-leggings": { icon: "armor-legs-golden", category: "Armor" },
  "golden-boots": { icon: "armor-boots-golden", category: "Armor" },
  "diamond-helmet": { icon: "armor-helmet-diamond", category: "Armor" },
  "diamond-chestplate": { icon: "armor-chest-diamond", category: "Armor" },
  "diamond-leggings": { icon: "armor-legs-diamond", category: "Armor" },
  "diamond-boots": { icon: "armor-boots-diamond", category: "Armor" },
  "mythic-helmet": { icon: "armor-helmet-mythic", category: "Armor" },
  "mythic-chestplate": { icon: "armor-chest-mythic", category: "Armor" },
  "mythic-leggings": { icon: "armor-legs-mythic", category: "Armor" },
  "mythic-boots": { icon: "armor-boots-mythic", category: "Armor" },
  "small-potion": { icon: "potion-small", category: "Consumable" },
  "large-potion": { icon: "potion-large", category: "Consumable" },
  "strength-potion": { icon: "potion-strength", category: "Consumable" },
  "speed-potion": { icon: "potion-speed", category: "Consumable" },
  "coin-pouch": { icon: "currency-pouch", category: "Currency" },
  "slime-gel": { icon: "material-gel", category: "Material" },
  bone: { icon: "material-bone", category: "Material" },
  "goblin-cloth": { icon: "material-cloth", category: "Material" },
  "arcane-dust": { icon: "material-dust", category: "Material" },
});

const imageCache = new Map();

function paletteFor(icon) {
  if (icon.includes("wood")) return PALETTES.wood;
  if (icon.includes("stone")) return PALETTES.stone;
  if (icon.includes("iron")) return PALETTES.iron;
  if (icon.includes("golden")) return PALETTES.golden;
  if (icon.includes("diamond")) return PALETTES.diamond;
  if (icon.includes("mythic")) return PALETTES.mythic;
  if (icon.includes("leather")) return PALETTES.leather;
  if (icon.includes("strength") || icon.includes("large")) return { ...PALETTES.red, main: "#b83b65" };
  if (icon.includes("speed")) return PALETTES.arcane;
  if (icon.includes("potion")) return PALETTES.red;
  if (icon.includes("pouch")) return PALETTES.gold;
  if (icon.includes("gel")) return PALETTES.green;
  if (icon.includes("bone")) return PALETTES.stone;
  if (icon.includes("cloth")) return PALETTES.cloth;
  return PALETTES.arcane;
}

function materialTexture(icon, palette) {
  if (icon.includes("wood")) return `<path d="M14 15h12M19 20h11M16 26h10" stroke="${palette.accent}" stroke-width="2" opacity=".72"/>`;
  if (icon.includes("stone")) return `<path d="M14 17l5-3 5 4-4 4-6-1M25 25l6-2 3 4-5 3" fill="${palette.light}" opacity=".48"/>`;
  if (icon.includes("iron")) return `<path d="M14 14h19M13 20h18M16 27h14" stroke="${palette.light}" stroke-width="2" opacity=".62"/>`;
  if (icon.includes("golden")) return `<path d="M16 13l4 5-4 5 5 5M28 13l-4 5 4 5-5 5" fill="none" stroke="${palette.light}" stroke-width="2"/>`;
  if (icon.includes("diamond")) return `<path d="M15 20l5-6 4 5 4-4 5 6-6 6-5-3-4 4z" fill="${palette.light}" opacity=".75"/>`;
  return `<path d="M15 14l5 5-5 5M28 14l-5 5 5 5" fill="none" stroke="${palette.accent}" stroke-width="2"/><circle cx="36" cy="12" r="2" fill="${palette.accent}"/>`;
}

function swordArt(palette, icon) {
  return `<path d="M9 8l6-3 22 22-5 5L10 12z" fill="${palette.main}" stroke="${palette.dark}" stroke-width="2.5"/><path d="M14 7l3-1 18 20-2 2z" fill="${palette.light}" opacity=".85"/><path d="M11 12l5-5M29 29l8 8" stroke="${palette.dark}" stroke-width="4"/><path d="M26 25l7 7M23 29l7 7" stroke="${palette.accent}" stroke-width="2"/><path d="M35 34l4 4-3 3-5-5z" fill="${palette.main}" stroke="${palette.dark}" stroke-width="2"/>${materialTexture(icon, palette)}${icon.includes("mythic") ? `<path d="M12 5l2-3 2 3-2 3zM38 14l2-3 2 3-2 3z" fill="${palette.accent}"/>` : ""}`;
}

function armorArt(palette, icon) {
  const piece = icon.split("-")[1];
  if (piece === "helmet") return `<path d="M12 25V18c0-8 5-13 12-13s12 5 12 13v7l-5 4H17z" fill="${palette.main}" stroke="${palette.dark}" stroke-width="2.5"/><path d="M13 20h22v7H13z" fill="${palette.dark}"/><path d="M17 21h4M25 21h4" stroke="${palette.light}" stroke-width="2.5"/>${materialTexture(icon, palette)}${icon.includes("golden") ? `<path d="M24 5v8M20 8h8" stroke="${palette.light}" stroke-width="2"/>` : ""}${icon.includes("diamond") ? `<path d="M24 5l4 7-4 5-4-5z" fill="${palette.light}"/>` : ""}${icon.includes("mythic") ? `<path d="M24 2l3 7-3 5-3-5z" fill="${palette.accent}"/>` : ""}`;
  if (piece === "chest") return `<path d="M17 8l7-3 7 3 6 7-4 6-3-2v18H18V19l-3 2-4-6z" fill="${palette.main}" stroke="${palette.dark}" stroke-width="2.5"/><path d="M24 7v27M15 14l9 5 9-5" fill="none" stroke="${palette.light}" stroke-width="2"/><path d="M20 20h8v7h-8z" fill="${palette.dark}" opacity=".65"/>${materialTexture(icon, palette)}${icon.includes("golden") ? `<path d="M12 16h6M30 16h6" stroke="${palette.accent}" stroke-width="2"/>` : ""}${icon.includes("diamond") ? `<path d="M24 10l5 7-5 5-5-5z" fill="${palette.light}" opacity=".8"/>` : ""}${icon.includes("mythic") ? `<path d="M24 11l3 6-3 7-3-7z" fill="${palette.accent}"/>` : ""}`;
  if (piece === "legs") return `<path d="M13 8h22l-2 13-3 21h-9l-1-14-2 14h-9l3-21z" fill="${palette.main}" stroke="${palette.dark}" stroke-width="2.5"/><path d="M15 14h18M23 9v12" stroke="${palette.light}" stroke-width="2"/>${materialTexture(icon, palette)}${icon.includes("golden") ? `<path d="M12 11h24" stroke="${palette.accent}" stroke-width="3"/>` : ""}${icon.includes("diamond") ? `<path d="M18 19l5 5-3 6-4-6zM30 19l-5 5 3 6 4-6z" fill="${palette.light}"/>` : ""}`;
  return `<path d="M12 8h11v19l5 4h9v9H23l-5-6-7-3z" fill="${palette.main}" stroke="${palette.dark}" stroke-width="2.5"/><path d="M14 12h8M27 31h8" stroke="${palette.light}" stroke-width="2.5"/>${materialTexture(icon, palette)}${icon.includes("golden") ? `<path d="M14 9h7v6h-7z" fill="${palette.accent}"/>` : ""}${icon.includes("diamond") ? `<path d="M27 32l5 3-4 3-5-3z" fill="${palette.light}"/>` : ""}`;
}

function consumableArt(palette, icon) {
  if (icon.includes("potion")) return `<path d="M19 7h10v6l5 6v17H14V19l5-6z" fill="${palette.main}" stroke="${palette.dark}" stroke-width="2.5"/><path d="M19 7h10M18 16h12" stroke="${palette.light}" stroke-width="3"/><path d="M17 25h14v8H17z" fill="${palette.light}" opacity=".48"/>${icon.includes("speed") ? `<path d="M20 23l8 5-8 5z" fill="${PALETTES.arcane.accent}"/>` : icon.includes("strength") ? `<path d="M20 29l4-8 4 8-4 5z" fill="${palette.accent}"/>` : `<circle cx="21" cy="25" r="2" fill="${palette.accent}"/><circle cx="28" cy="29" r="2" fill="${palette.accent}"/>`}`;
  if (icon.includes("pouch")) return `<path d="M14 15l5-5h10l5 5-3 23H17z" fill="${palette.main}" stroke="${palette.dark}" stroke-width="2.5"/><path d="M18 14h12M20 19h8" stroke="${palette.light}" stroke-width="2.5"/><circle cx="25" cy="28" r="5" fill="${palette.light}" stroke="${palette.dark}" stroke-width="2"/><path d="M25 24v8M21 28h8" stroke="${palette.dark}" stroke-width="1.5"/>`;
  return `<path d="M12 30c0-8 5-16 13-16s12 8 11 16c-1 7-8 11-15 8-5-2-9-4-9-8z" fill="${palette.main}" stroke="${palette.dark}" stroke-width="2.5"/><path d="M16 20c5 4 11 4 17 0M15 27c5 3 12 3 20 0" fill="none" stroke="${palette.light}" stroke-width="2"/><circle cx="21" cy="24" r="2" fill="${palette.accent}"/>`;
}

function materialArt(palette, icon) {
  if (icon.includes("bone")) return `<path d="M12 13c2-3 6-2 7 1l10 15c1 3-2 6-5 5L14 20c-3 1-6-1-5-4 0-2 1-3 3-3z" fill="${palette.light}" stroke="${palette.dark}" stroke-width="2.5"/><circle cx="13" cy="16" r="4" fill="${palette.main}"/><circle cx="34" cy="31" r="4" fill="${palette.main}"/>`;
  if (icon.includes("cloth")) return `<path d="M10 12l10-6 18 9-8 25-20-7z" fill="${palette.main}" stroke="${palette.dark}" stroke-width="2.5"/><path d="M15 13l19 12M12 20l18 11M20 8l-5 25" stroke="${palette.light}" stroke-width="2"/><path d="M29 12l6 3-3 5-6-3z" fill="${palette.accent}"/>`;
  if (icon.includes("dust")) return `<path d="M24 5l5 11 10 3-9 6-1 13-5-8-8 4 3-10-8-7 11 1z" fill="${palette.main}" stroke="${palette.dark}" stroke-width="2.5"/><path d="M24 10l3 8-5 8-3-8z" fill="${palette.light}"/>${[14, 34, 20, 31].map((x, i) => `<rect x="${x}" y="${i % 2 ? 13 : 31}" width="3" height="3" fill="${palette.accent}"/>`).join("")}`;
  return consumableArt(palette, icon);
}

export function itemIconMarkup(item, size = 40) {
  const visual = ITEM_ICON_REGISTRY[item?.id] || ITEM_ICON_REGISTRY["arcane-dust"];
  const palette = paletteFor(visual.icon);
  let art = visual.icon.startsWith("sword-") ? swordArt(palette, visual.icon) : visual.icon.startsWith("armor-") ? armorArt(palette, visual.icon) : visual.icon.startsWith("potion-") || visual.icon === "currency-pouch" ? consumableArt(palette, visual.icon) : materialArt(palette, visual.icon);
  return `<svg class="item-icon-svg" width="${size}" height="${size}" viewBox="0 0 48 48" role="img" aria-hidden="true" focusable="false" shape-rendering="crispEdges"><g>${art}</g></svg>`;
}

export function drawItemIcon(ctx, item, x, y, size = 24) {
  const id = item?.id || "arcane-dust";
  let image = imageCache.get(id);
  if (!image) {
    image = new window.Image();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(itemIconMarkup(item, 48))}`;
    imageCache.set(id, image);
  }
  if (image.complete && image.naturalWidth) {
    ctx.drawImage(image, x - size / 2, y - size / 2, size, size);
    return true;
  }
  return false;
}
