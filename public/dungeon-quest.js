import { getProgress, getStudySets, recordCorrectAnswer, recordGamePlayed } from "./storage.js";
import { ITEM_ICON_REGISTRY, drawItemIcon, itemIconMarkup } from "./item-icons.js";

const SAVE_KEY = "quibly.dungeonQuest.v1";
const SAVE_VERSION = 2;
const TILE = 48;
const WORLD_COLS = 32;
const WORLD_ROWS = 22;
const CHEST_INTERACTION_RADIUS = 72;
const XP_EVENT = "quibly:progress-changed";

const RARITY = {
  Common: { color: "#a8bfd3", score: 1 },
  Uncommon: { color: "#54cf8b", score: 2 },
  Rare: { color: "#5aa6ff", score: 3 },
  Epic: { color: "#ad7af5", score: 4 },
  Legendary: { color: "#ffc94e", score: 5 },
};

const DEFAULT_WEAPON = {
  id: "wooden-sword",
  name: "Wooden Sword",
  type: "weapon",
  rarity: "Common",
  damage: 10,
  description: "A dependable starter blade.",
};

const DEFAULT_SAVE = {
  version: SAVE_VERSION,
  highestFloor: 1,
  coins: 0,
  potions: 1,
  unlockedEquipment: [DEFAULT_WEAPON],
  equipped: { weapon: DEFAULT_WEAPON.id, armor: null },
  inventory: null,
  chestStates: {},
  achievements: [],
  clearedRooms: [],
  upgrades: {},
  settings: { muted: false },
  tutorialComplete: false,
};

const ENEMY_DATA = {
  slime: { name: "Slime", hp: 32, speed: 42, damage: 7, radius: 17 },
  skeleton: { name: "Skeleton", hp: 58, speed: 61, damage: 12, radius: 17 },
  goblin: { name: "Goblin", hp: 46, speed: 94, damage: 10, radius: 16 },
  mage: { name: "Dark Mage", hp: 52, speed: 48, damage: 14, radius: 17 },
};

const CHARACTER_ASSET_CONFIG = {
  player: { file: "player.png", height: 70, scale: 1 },
  slime: { file: "slime.png", height: 60, scale: 0.85 },
  skeleton: { file: "skeleton.png", height: 70, scale: 1 },
  goblin: { file: "goblin.png", height: 70, scale: 0.95 },
  mage: { file: "dark_mage.png", height: 70, scale: 1.1 },
  boss: { file: "stone_guardian.png", height: 140, scale: 2 },
};

const ATTACK_TOTAL_DURATION = 0.3;
const ATTACK_WINDUP_DURATION = 0.08;
const ATTACK_SLASH_DURATION = 0.14;
const ATTACK_SLASH_ANGLE = 2.2;
const SWORD_ICON_SIZE = 54;
const SWORD_ICON_HAND_CENTER = { x: -13.5, y: -13.5 };
const SWORD_HAND_ANCHORS = Object.freeze({
  right: { x: 16, y: 15 },
  left: { x: -16, y: 15 },
  up: { x: 13, y: 10 },
  down: { x: 15, y: 17 },
  "up-right": { x: 15, y: 11 },
  "up-left": { x: -15, y: 11 },
  "down-right": { x: 16, y: 17 },
  "down-left": { x: -16, y: 17 },
});

function easeOutCubic(value) {
  return 1 - ((1 - value) ** 3);
}

function easeInOutCubic(value) {
  return value < 0.5 ? 4 * value ** 3 : 1 - ((-2 * value + 2) ** 3) / 2;
}

function findCharacterImageBounds(image) {
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  let minX = canvas.width;
  let minY = canvas.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < canvas.height; y += 1) {
    for (let x = 0; x < canvas.width; x += 1) {
      if (pixels[(y * canvas.width + x) * 4 + 3] < 8) continue;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  if (maxX < 0 || maxY < 0) return { sx: 0, sy: 0, sw: image.naturalWidth, sh: image.naturalHeight };
  return { sx: minX, sy: minY, sw: maxX - minX + 1, sh: maxY - minY + 1 };
}

function preloadCharacterAssets() {
  return Object.fromEntries(Object.entries(CHARACTER_ASSET_CONFIG).map(([key, config]) => {
    const image = new Image();
    const asset = { ...config, image, ready: false, crop: null };
    image.decoding = "async";
    image.addEventListener("load", () => {
      try {
        asset.crop = findCharacterImageBounds(image);
      } catch {
        asset.crop = { sx: 0, sy: 0, sw: image.naturalWidth, sh: image.naturalHeight };
      }
      asset.ready = true;
    });
    image.src = new URL(`./assets/characters/${config.file}`, import.meta.url).href;
    return [key, asset];
  }));
}

const THEMES = [
  { floor: "#27385b", tile: "#34476b", tileAlt: "#304264", wall: "#17243f", edge: "#52688e", glow: "#80c8ff", accent: "#ffd267" },
  { floor: "#3c345d", tile: "#50436f", tileAlt: "#483d69", wall: "#282242", edge: "#7666a1", glow: "#d48bff", accent: "#ffb36a" },
  { floor: "#244e55", tile: "#32636a", tileAlt: "#2e5a64", wall: "#183b45", edge: "#5e9392", glow: "#76e6d0", accent: "#ffde73" },
];

const ROOM_TEMPLATES = [
  { title: "Moonlit Entry", objective: "Defeat two training slimes and open the study chest.", width: 16, height: 9, requiredChest: true, waves: [["slime", "slime"]], obstacles: "pillars" },
  { title: "Lantern Hall", objective: "Clear the combat arena to unlock the exit.", width: 19, height: 10, requiredChest: false, waves: [["slime", "slime", "slime"], ["skeleton"]], obstacles: "lanterns" },
  { title: "Mossbound Gallery", objective: "Defeat mixed enemies and claim the study reward.", width: 21, height: 11, requiredChest: true, waves: [["skeleton", "goblin"], ["slime", "skeleton", "goblin"]], obstacles: "cross" },
  { title: "Ember Gauntlet", objective: "Survive every enemy wave and reach the healing shrine.", width: 23, height: 12, requiredChest: false, waves: [["slime", "slime", "goblin"], ["skeleton", "goblin"], ["mage"]], obstacles: "cover" },
  { title: "Guardian's Vault", objective: "Defeat the Stone Guardian to open the next stage.", width: 25, height: 14, requiredChest: true, waves: [["skeleton", "goblin"], ["boss"]], obstacles: "boss" },
];

const MOVEMENT_CODES = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "KeyA", "KeyD", "KeyW", "KeyS"]);
const INVENTORY_SIZE = 27;
const HOTBAR_SIZE = 9;
const STACK_LIMIT = 64;
const EQUIPMENT_SLOTS = ["helmet", "chestplate", "leggings", "boots", "weapon"];

const ITEM_DEFINITIONS = {
  "wooden-sword": { name: "Wooden Sword", kind: "equipment", slot: "weapon", rarity: "Common", damage: 10, minRoom: 1, description: "A dependable starter blade." },
  "stone-sword": { name: "Stone Sword", kind: "equipment", slot: "weapon", rarity: "Common", damage: 15, minRoom: 2, description: "A heavier blade with a solid edge." },
  "iron-sword": { name: "Iron Sword", kind: "equipment", slot: "weapon", rarity: "Uncommon", damage: 22, minRoom: 6, description: "Reliable forged steel for deeper rooms." },
  "golden-sword": { name: "Golden Sword", kind: "equipment", slot: "weapon", rarity: "Rare", damage: 28, minRoom: 11, description: "A bright blade that rewards confident swings." },
  "diamond-sword": { name: "Diamond Sword", kind: "equipment", slot: "weapon", rarity: "Epic", damage: 36, minRoom: 16, description: "A crystalline edge built for elite foes." },
  "mythic-sword": { name: "Mythic Sword", kind: "equipment", slot: "weapon", rarity: "Legendary", damage: 50, minRoom: 21, description: "A story-worthy weapon with a radiant core." },
  "leather-helmet": { name: "Leather Helmet", kind: "equipment", slot: "helmet", rarity: "Common", defense: 3, minRoom: 1, description: "Light protection for the first expedition." },
  "leather-chestplate": { name: "Leather Chestplate", kind: "equipment", slot: "chestplate", rarity: "Common", defense: 4, minRoom: 1, description: "Flexible armor that keeps you moving." },
  "leather-leggings": { name: "Leather Leggings", kind: "equipment", slot: "leggings", rarity: "Common", defense: 3, minRoom: 1, description: "Simple protection for long dungeon runs." },
  "leather-boots": { name: "Leather Boots", kind: "equipment", slot: "boots", rarity: "Common", defense: 2, speedBonus: 0.04, minRoom: 1, description: "Soft boots with a little extra spring." },
  "iron-helmet": { name: "Iron Helmet", kind: "equipment", slot: "helmet", rarity: "Uncommon", defense: 6, minRoom: 6, description: "A sturdy helmet for aggressive rooms." },
  "iron-chestplate": { name: "Iron Chestplate", kind: "equipment", slot: "chestplate", rarity: "Uncommon", defense: 8, minRoom: 6, description: "Strong forged plates reduce incoming damage." },
  "iron-leggings": { name: "Iron Leggings", kind: "equipment", slot: "leggings", rarity: "Uncommon", defense: 6, minRoom: 6, description: "Balanced protection for the lower body." },
  "iron-boots": { name: "Iron Boots", kind: "equipment", slot: "boots", rarity: "Uncommon", defense: 5, speedBonus: 0.06, minRoom: 6, description: "Heavy boots that still keep a steady pace." },
  "golden-helmet": { name: "Golden Helmet", kind: "equipment", slot: "helmet", rarity: "Rare", defense: 8, minRoom: 11, description: "A warm glow and serious protection." },
  "golden-chestplate": { name: "Golden Chestplate", kind: "equipment", slot: "chestplate", rarity: "Rare", defense: 11, minRoom: 11, description: "A bright, resilient chest guard." },
  "golden-leggings": { name: "Golden Leggings", kind: "equipment", slot: "leggings", rarity: "Rare", defense: 8, minRoom: 11, description: "Rare armor with a polished finish." },
  "golden-boots": { name: "Golden Boots", kind: "equipment", slot: "boots", rarity: "Rare", defense: 7, speedBonus: 0.08, minRoom: 11, description: "Quick-footed boots for dangerous arenas." },
  "diamond-helmet": { name: "Diamond Helmet", kind: "equipment", slot: "helmet", rarity: "Epic", defense: 11, minRoom: 16, description: "Faceted armor that turns aside heavy blows." },
  "diamond-chestplate": { name: "Diamond Chestplate", kind: "equipment", slot: "chestplate", rarity: "Epic", defense: 14, minRoom: 16, description: "Exceptional protection for elite rooms." },
  "diamond-leggings": { name: "Diamond Leggings", kind: "equipment", slot: "leggings", rarity: "Epic", defense: 11, minRoom: 16, description: "Strong, light, and made for a champion." },
  "diamond-boots": { name: "Diamond Boots", kind: "equipment", slot: "boots", rarity: "Epic", defense: 9, speedBonus: 0.1, minRoom: 16, description: "Fast boots with a brilliant edge." },
  "mythic-helmet": { name: "Mythic Helmet", kind: "equipment", slot: "helmet", rarity: "Legendary", defense: 15, minRoom: 21, description: "A legendary crown of dungeon light." },
  "mythic-chestplate": { name: "Mythic Chestplate", kind: "equipment", slot: "chestplate", rarity: "Legendary", defense: 19, minRoom: 21, description: "The strongest protection Quibly has forged." },
  "mythic-leggings": { name: "Mythic Leggings", kind: "equipment", slot: "leggings", rarity: "Legendary", defense: 15, minRoom: 21, description: "Armor for the final chapters of the quest." },
  "mythic-boots": { name: "Mythic Boots", kind: "equipment", slot: "boots", rarity: "Legendary", defense: 12, speedBonus: 0.12, minRoom: 21, description: "Legendary boots that make every step count." },
  "small-potion": { name: "Small Health Potion", kind: "consumable", slot: "potion", rarity: "Common", heal: 25, maxStack: 8, description: "Restores 25 HP." },
  "large-potion": { name: "Large Health Potion", kind: "consumable", slot: "potion", rarity: "Rare", heal: 60, maxStack: 4, description: "Restores 60 HP." },
  "strength-potion": { name: "Strength Potion", kind: "consumable", slot: "potion", rarity: "Uncommon", strength: 8, duration: 12, maxStack: 4, description: "Adds 8 attack damage for 12 seconds." },
  "speed-potion": { name: "Speed Potion", kind: "consumable", slot: "potion", rarity: "Uncommon", speedBonus: 0.28, duration: 12, maxStack: 4, description: "Increases movement speed for 12 seconds." },
  "coin-pouch": { name: "Coin Pouch", kind: "currency", rarity: "Common", maxStack: 999, description: "Open it to add coins to your Quibly stash." },
  "slime-gel": { name: "Slime Gel", kind: "material", rarity: "Common", maxStack: STACK_LIMIT, description: "A bouncy crafting material." },
  bone: { name: "Polished Bone", kind: "material", rarity: "Common", maxStack: STACK_LIMIT, description: "A useful skeleton drop." },
  "goblin-cloth": { name: "Goblin Cloth", kind: "material", rarity: "Uncommon", maxStack: STACK_LIMIT, description: "Woven with surprisingly strong thread." },
  "arcane-dust": { name: "Arcane Dust", kind: "material", rarity: "Rare", maxStack: STACK_LIMIT, description: "A magic material from dark mages." },
};

let itemSerial = 0;

function makeItem(id, quantity = 1) {
  const definition = ITEM_DEFINITIONS[id];
  const visual = ITEM_ICON_REGISTRY[id] || {};
  if (!definition) return null;
  return { uid: `${id}-${Date.now()}-${itemSerial += 1}`, id, name: definition.name, kind: definition.kind, category: visual.category || "Reward", icon: visual.icon || "material-dust", slot: definition.slot || null, rarity: definition.rarity, quantity: clamp(integer(quantity, 1), 1, definition.maxStack || 1), maxStack: definition.maxStack || 1, damage: definition.damage || 0, defense: definition.defense || 0, speedBonus: definition.speedBonus || 0, strength: definition.strength || 0, heal: definition.heal || 0, duration: definition.duration || 0, description: definition.description };
}

function normalizeItem(value) {
  if (!value || typeof value !== "object" || !ITEM_DEFINITIONS[value.id]) return null;
  const item = makeItem(value.id, integer(value.quantity, 1));
  if (value.uid) item.uid = String(value.uid);
  return item;
}

function emptyInventory() {
  return { main: Array(INVENTORY_SIZE).fill(null), hotbar: Array(HOTBAR_SIZE).fill(null), equipment: { helmet: null, chestplate: null, leggings: null, boots: null, weapon: null }, selectedHotbar: 0, quickUsePotionUid: null };
}

function createDefaultInventory(value) {
  const inventory = emptyInventory();
  const legacyEquipment = Array.isArray(value?.unlockedEquipment) ? value.unlockedEquipment : [];
  const legacyWeapon = value?.equipped?.weapon || "";
  const legacyWeaponItem = legacyEquipment.find((item) => item?.id === legacyWeapon);
  const starterId = legacyWeaponItem?.id === "rusty-sword" ? "wooden-sword" : ITEM_DEFINITIONS[legacyWeaponItem?.id] ? legacyWeaponItem.id : "wooden-sword";
  inventory.equipment.weapon = makeItem(starterId);
  const legacyPotions = integer(value?.potions, 0);
  if (legacyPotions) inventory.hotbar[0] = makeItem("small-potion", Math.min(legacyPotions, 8));
  return inventory;
}

function normalizeInventory(value, legacyValue) {
  const source = value && typeof value === "object" ? value : createDefaultInventory(legacyValue);
  const inventory = emptyInventory();
  ["main", "hotbar"].forEach((container) => {
    const sourceSlots = Array.isArray(source[container]) ? source[container] : [];
    inventory[container] = sourceSlots.slice(0, container === "main" ? INVENTORY_SIZE : HOTBAR_SIZE).map(normalizeItem);
    while (inventory[container].length < (container === "main" ? INVENTORY_SIZE : HOTBAR_SIZE)) inventory[container].push(null);
  });
  EQUIPMENT_SLOTS.forEach((slot) => {
    const item = normalizeItem(source.equipment?.[slot]);
    inventory.equipment[slot] = item && ((slot === "weapon" && item.slot === "weapon") || (slot !== "weapon" && item.slot === slot)) ? item : null;
  });
  if (!inventory.equipment.weapon && !inventory.main.some((item) => item?.id === "wooden-sword") && !inventory.hotbar.some((item) => item?.id === "wooden-sword")) inventory.equipment.weapon = makeItem("wooden-sword");
  inventory.selectedHotbar = clamp(integer(source.selectedHotbar), 0, HOTBAR_SIZE - 1);
  const potionItems = [...inventory.main, ...inventory.hotbar].filter((item) => item?.kind === "consumable" && item.slot === "potion" && item.quantity > 0);
  const healthPotionItems = potionItems.filter((item) => item.heal > 0);
  const preferredHealthPotion = healthPotionItems.find((item) => item.id === "small-potion") || healthPotionItems.find((item) => item.id === "large-potion") || healthPotionItems[0] || null;
  inventory.quickUsePotionUid = preferredHealthPotion?.uid || null;
  return inventory;
}

function normalizeChestState(value) {
  if (!value || typeof value !== "object") return { opened: false, contents: Array(9).fill(null) };
  const sourceContents = Array.isArray(value.contents) ? value.contents : [];
  return { opened: Boolean(value.opened), contents: Array.from({ length: 9 }, (_, index) => normalizeItem(sourceContents[index])) };
}

function integer(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.floor(number) : fallback;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function angleBetween(a, b) {
  return Math.atan2(b.y - a.y, b.x - a.x);
}

function fisherYates(items) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

function normalizeSave(value) {
  if (!value || typeof value !== "object") value = {};
  const equipment = Array.isArray(value.unlockedEquipment) ? value.unlockedEquipment.filter((item) => item && typeof item === "object" && item.id && item.name) : [];
  const mergedEquipment = equipment.some((item) => item.id === DEFAULT_WEAPON.id) ? equipment : [DEFAULT_WEAPON, ...equipment];
  const equipped = value.equipped && typeof value.equipped === "object" ? value.equipped : {};
  return {
    version: SAVE_VERSION,
    highestFloor: clamp(integer(value.highestFloor, 1), 1, 999),
    coins: integer(value.coins),
    potions: clamp(integer(value.potions), 0, 99),
    unlockedEquipment: mergedEquipment.map((item) => ({
      id: String(item.id), name: String(item.name), type: item.type === "armor" ? "armor" : "weapon",
      rarity: RARITY[item.rarity] ? item.rarity : "Common", damage: integer(item.damage), armor: integer(item.armor), description: String(item.description || "A useful dungeon find."),
    })),
    equipped: { weapon: String(equipped.weapon || DEFAULT_WEAPON.id), armor: equipped.armor ? String(equipped.armor) : null },
    achievements: Array.isArray(value.achievements) ? [...new Set(value.achievements.map(String))] : [],
    clearedRooms: Array.isArray(value.clearedRooms) ? [...new Set(value.clearedRooms.map((room) => integer(room)).filter((room) => room > 0))] : [],
    upgrades: value.upgrades && typeof value.upgrades === "object" ? { ...value.upgrades } : {},
    inventory: normalizeInventory(value.inventory, value),
    chestStates: value.chestStates && typeof value.chestStates === "object" ? Object.fromEntries(Object.entries(value.chestStates).slice(0, 100).map(([key, chest]) => [String(key), normalizeChestState(chest)])) : {},
    settings: { muted: Boolean(value.settings?.muted) },
    tutorialComplete: Boolean(value.tutorialComplete),
  };
}

function loadSave() {
  try {
    const parsed = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
    const save = normalizeSave(parsed);
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    return save;
  } catch {
    return normalizeSave(null);
  }
}

function questionChoiceText(choice) {
  if (choice && typeof choice === "object") return String(choice.text ?? choice.answer ?? choice.value ?? "");
  return String(choice ?? "");
}

function makeQuestionRecord(item, index) {
  const id = `question-${index}`;
  const answer = String(item.answer);
  const rawChoices = Array.isArray(item.options) ? item.options : [];
  const choices = [];
  const seen = new Set();
  let correctAnswerId = "";
  rawChoices.forEach((rawChoice) => {
    const text = questionChoiceText(rawChoice);
    const normalizedText = text.trim().toLowerCase();
    if (!text || seen.has(normalizedText)) return;
    seen.add(normalizedText);
    const isCorrect = !correctAnswerId && normalizedText === answer.trim().toLowerCase();
    const choice = { id: isCorrect ? `${id}-correct` : `${id}-choice-${choices.length}`, text };
    choices.push(choice);
    if (isCorrect) correctAnswerId = choice.id;
  });
  if (!correctAnswerId) {
    correctAnswerId = `${id}-correct`;
    choices.push({ id: correctAnswerId, text: answer });
  }
  return { id, question: String(item.question), answer, explanation: String(item.explanation || "That answer is supported by your notes."), choices, correctAnswerId };
}

function readQuestions(studySet) {
  const generated = studySet?.game?.questions;
  if (Array.isArray(generated) && generated.length) return generated.filter((item) => item && item.question && item.answer).map(makeQuestionRecord);

  const sentences = String(studySet?.notes || "").split(/(?<=[.!?])\s+/).map((sentence) => sentence.trim()).filter((sentence) => sentence.length > 18);
  const facts = sentences.length ? sentences : [String(studySet?.notes || "Review the key ideas in this study set.")];
  return facts.slice(0, 6).map((fact, index) => {
    const distractors = facts.filter((_, factIndex) => factIndex !== index).slice(0, 2);
    while (distractors.length < 2) distractors.push("That idea is not in this study set.");
    return makeQuestionRecord({ question: "Which statement is found in your notes?", answer: fact, explanation: "That sentence comes directly from the selected study set.", options: [fact, ...distractors] }, index);
  });
}

export class DungeonQuest {
  constructor(elements) {
    Object.assign(this, elements);
    this.canvas.width = 960;
    this.canvas.height = 540;
    this.ctx = this.canvas.getContext("2d");
    this.save = loadSave();
    this.state = "menu";
    this.animationFrame = 0;
    this.lastTime = 0;
    this.animationTime = 0;
    this.characterAssets = preloadCharacterAssets();
    this.keys = new Set();
    this.mouseDown = false;
    this.currentSet = null;
    this.questions = [];
    this.questionCursor = 0;
    this.questionDeck = [];
    this.questionSession = null;
    this.pendingResultAction = null;
    this.floor = 1;
    this.transition = null;
    this.level = 1;
    this.world = [];
    this.rooms = [];
    this.activeRoom = null;
    this.roomSpec = null;
    this.roomWaves = [];
    this.currentWave = 0;
    this.waveDelay = 0;
    this.roomCleared = false;
    this.roomReward = 0;
    this.roomClearFlash = 0;
    this.requiredChestHinted = false;
    this.obstacles = [];
    this.spawnPoints = [];
    this.hazards = [];
    this.entrance = null;
    this.transition = null;
    this.enemies = [];
    this.projectiles = [];
    this.loot = [];
    this.particles = [];
    this.floaters = [];
    this.telegraphs = [];
    this.shake = 0;
    this.camera = { x: 0, y: 0 };
    this.rngSeed = 1;
    this.tutorialStep = 0;
    this.nearbyChest = null;
    this.nearbyInteraction = null;
    this.activeChest = null;
    this.dragSlot = null;
    this.selectedInventorySlot = null;
    this.rewardEventSerial = 0;
    this.recentRewardEvents = new Set();
    this.itemTooltipTimer = null;
    this.potionEffects = { strength: 0, speed: 0 };
    this.audioContext = null;
    this.bindEvents();
    this.populateStudySets();
    this.renderInventory();
    this.updateSettingsUI();
    this.drawMenuBackdrop();
  }

  bindEvents() {
    window.addEventListener("keydown", (event) => this.handleKeyDown(event), true);
    window.addEventListener("keyup", (event) => this.handleKeyUp(event), true);
    this.canvas.addEventListener("blur", () => this.resetGameplayInput());
    this.canvas.addEventListener("mousedown", (event) => {
      if (event.button !== 0 || this.state !== "playing") return;
      event.preventDefault();
      this.canvas.focus();
      this.mouseDown = true;
      this.attack();
    });
    this.canvas.addEventListener("mouseup", (event) => {
      if (event.button === 0) this.mouseDown = false;
    });
    this.canvas.addEventListener("mouseleave", () => { this.mouseDown = false; });
    this.canvas.addEventListener("contextmenu", (event) => event.preventDefault());
    this.interactPrompt?.addEventListener("click", () => { if (this.state === "playing") this.interact(); });
    this.startButton.addEventListener("click", () => this.startQuest());
    this.tutorialButton.addEventListener("click", () => this.showTutorial());
    this.pauseButton.addEventListener("click", () => this.togglePause());
    this.resumeButton.addEventListener("click", () => this.resumeQuest());
    this.quitButton.addEventListener("click", () => this.quitToMenu());
    this.inventoryButton.addEventListener("click", () => this.openInventory());
    this.inventoryClose.addEventListener("click", () => this.closeModal());
    this.chestClose?.addEventListener("click", () => this.closeChest());
    this.chestDone?.addEventListener("click", () => this.closeChest());
    this.takeAllButton?.addEventListener("click", () => this.takeAllFromChest());
    this.quickEquipButton?.addEventListener("click", () => this.quickEquipSelected());
    this.sortInventoryButton?.addEventListener("click", () => this.sortInventory());
    this.discardItemButton?.addEventListener("click", () => this.discardSelectedItem());
    this.settingsButton.addEventListener("click", () => { this.stateBeforeModal = "paused"; this.state = "settings"; this.updateSettingsUI(); this.showOnly("settings"); });
    this.settingsClose.addEventListener("click", () => this.closeModal());
    this.resultButton.addEventListener("click", () => this.continueResult());
    this.backButton.addEventListener("click", () => this.close());
    this.soundToggle.addEventListener("change", () => { this.save.settings.muted = !this.soundToggle.checked; this.persist(); });
    this.options.addEventListener("click", (event) => {
      const option = event.target.closest("button[data-answer]");
      if (option) this.answerQuestion(option.dataset.answer, option);
    });
    this.questionContinue.addEventListener("click", () => this.continueQuestion());
    window.addEventListener("mouseup", () => { this.mouseDown = false; });
    this.canvas.addEventListener("wheel", (event) => {
      if (this.state !== "playing") return;
      event.preventDefault();
      this.selectHotbar(this.save.inventory.selectedHotbar + (event.deltaY > 0 ? 1 : -1));
    }, { passive: false });
    window.addEventListener("blur", () => {
      this.resetGameplayInput();
      if (this.state === "playing") this.togglePause(true);
    });
  }

  populateStudySets() {
    this.studySetSelect.innerHTML = "";
    const sets = getStudySets();
    sets.forEach((set) => {
      const option = document.createElement("option");
      option.value = set.id;
      option.textContent = set.title || "Study set";
      this.studySetSelect.appendChild(option);
    });
    if (!sets.length) {
      const option = document.createElement("option");
      option.textContent = "Create a study set first";
      option.value = "";
      this.studySetSelect.appendChild(option);
    }
  }

  open() {
    this.populateStudySets();
    this.shell.hidden = false;
    this.resultsPanel?.setAttribute("hidden", "true");
    this.showOnly("start");
    this.state = "menu";
    this.drawMenuBackdrop();
    this.shell.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  close() {
    this.resetGameplayInput();
    this.state = "menu";
    this.shell.hidden = true;
    this.hideHud();
    this.drawMenuBackdrop();
    document.querySelector("#play-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  startQuest() {
    const sets = getStudySets();
    this.currentSet = sets.find((set) => set.id === this.studySetSelect.value) || sets[0];
    if (!this.currentSet) {
      this.setTip("Create a study set first, then return here to begin your quest.");
      return;
    }
    this.questions = readQuestions(this.currentSet);
    if (!this.questions.length) {
      this.setTip("That study set needs a little more text before the dungeon can build questions.");
      return;
    }
    this.save = loadSave();
    this.floor = 1;
    this.level = getProgress().level;
    this.resetQuestionDeck();
    this.tutorialStep = this.save.tutorialComplete ? 5 : 0;
    recordGamePlayed();
    this.dispatchProgress();
    this.generateFloor();
    this.state = "playing";
    this.showOnly(null);
    this.showHud();
    this.canvas.focus();
    this.setTip(this.save.tutorialComplete ? "Clear each room, then press E at the blue exit." : "Room 1 tutorial: move with WASD or the arrow keys.");
    this.playSound(420, 0.08);
    if (!this.animationFrame) {
      this.lastTime = performance.now();
      this.animationFrame = requestAnimationFrame((time) => this.loop(time));
    }
  }

  showTutorial() {
    this.setTip("Move with WASD · Space attacks · E interacts · Q charges a study spell · Esc pauses.");
  }

  generateFloor() {
    this.rngSeed = Math.floor(Math.random() * 100000) + this.floor * 17;
    this.world = Array.from({ length: WORLD_ROWS }, () => Array(WORLD_COLS).fill(1));
    const template = ROOM_TEMPLATES[(this.floor - 1) % ROOM_TEMPLATES.length];
    const difficultyStage = Math.floor((this.floor - 1) / ROOM_TEMPLATES.length);
    const width = Math.min(27, template.width + difficultyStage * 2);
    const height = Math.min(17, template.height + difficultyStage);
    const room = { x: Math.floor((WORLD_COLS - width) / 2), y: Math.floor((WORLD_ROWS - height) / 2), width, height, cx: (WORLD_COLS - width) / 2 + width / 2, cy: (WORLD_ROWS - height) / 2 + height / 2 };
    this.rooms = [room];
    this.activeRoom = room;
    this.roomSpec = { ...template, width, height, difficultyStage };
    this.carveRoom(room);
    this.obstacles = this.buildRoomObstacles(room, template.obstacles);
    this.spawnPoints = this.buildSpawnPoints(room);
    this.hazards = this.buildHazards(room);
    this.entrance = { x: (room.x + 1) * TILE, y: room.cy * TILE };
    this.exit = { x: (room.x + room.width - 1) * TILE, y: room.cy * TILE, active: true, unlocked: false };
    this.player = { x: (room.x + 2) * TILE, y: room.cy * TILE, radius: 14, hp: 100, maxHp: 100, speed: 184, baseSpeed: 184, damage: 10, baseDamage: 10, damageReduction: 0, attackCooldown: 0, attackTimer: 0, attackElapsed: 0, attackDamageApplied: true, attackHitIds: new Set(), visualFacing: "right", rotation: 0, attackDirection: "right", attackVector: { x: 1, y: 0 }, attackSwingVector: { x: 1, y: 0 }, movementVector: null, velocity: { x: 0, y: 0 }, invulnerable: 0, energy: 0, potionCooldown: 0 };
    const chestId = `room-${this.floor}-chest-0`;
    const savedChest = normalizeChestState(this.save.chestStates[chestId]);
    const studyChest = { id: chestId, x: (room.x + room.width - 4) * TILE, y: (room.y + 2) * TILE, opened: savedChest.opened, contents: savedChest.contents, index: 0, required: Boolean(template.requiredChest) };
    this.chests = [studyChest];
    if (this.floor >= 3 && this.floor % 5 !== 0) {
      const bonusChestId = `room-${this.floor}-chest-1`;
      const savedBonusChest = normalizeChestState(this.save.chestStates[bonusChestId]);
      this.chests.push({ id: bonusChestId, x: (room.x + 3) * TILE, y: (room.y + room.height - 3) * TILE, opened: savedBonusChest.opened, contents: savedBonusChest.contents, index: 1, required: false });
    }
    this.shrines = this.floor >= 4 ? [{ x: (room.x + 3) * TILE, y: room.cy * TILE, used: false, index: 0 }] : [];
    this.enemies = [];
    this.projectiles = [];
    this.loot = [];
    this.particles = [];
    this.floaters = [];
    this.telegraphs = [];
    this.roomWaves = this.buildRoomWaves(template, difficultyStage);
    this.currentWave = 0;
    this.waveDelay = 0;
    this.roomCleared = false;
    this.roomReward = 14 + this.floor * 6;
    this.requiredChestHinted = false;
    this.nearbyChest = null;
    this.nearbyInteraction = null;
    this.spawnRoomWave();
    this.applyEquipment();
    this.updateHud();
    this.camera.x = this.roomPixelWidth() <= this.canvas.width ? this.activeRoom.cx * TILE - this.canvas.width / 2 : clamp(this.player.x - this.canvas.width / 2, this.activeRoom.x * TILE, (this.activeRoom.x + this.activeRoom.width) * TILE - this.canvas.width);
    this.camera.y = this.roomPixelHeight() <= this.canvas.height ? this.activeRoom.cy * TILE - this.canvas.height / 2 : clamp(this.player.y - this.canvas.height / 2, this.activeRoom.y * TILE, (this.activeRoom.y + this.activeRoom.height) * TILE - this.canvas.height);
    this.setTip(this.floor % 5 === 0 ? "The Stone Guardian awaits. Watch for telegraphed attacks." : `Room ${this.floor}: ${this.roomSpec.objective}`);
    this.persist();
  }

  buildRoomObstacles(room, pattern) {
    const spots = {
      pillars: [[5, 3, 1, 1], [10, 3, 1, 1], [5, 6, 1, 1], [10, 6, 1, 1]],
      lanterns: [[5, 3, 1, 2], [13, 3, 1, 2], [5, 7, 1, 1], [13, 7, 1, 1]],
      cross: [[Math.floor(room.width / 2) - 1, 3, 2, 1], [Math.floor(room.width / 2) - 1, room.height - 4, 2, 1], [5, Math.floor(room.height / 2) - 1, 1, 2], [room.width - 6, Math.floor(room.height / 2) - 1, 1, 2]],
      cover: [[5, 3, 2, 1], [room.width - 7, 3, 2, 1], [5, room.height - 4, 2, 1], [room.width - 7, room.height - 4, 2, 1], [Math.floor(room.width / 2) - 1, Math.floor(room.height / 2) - 1, 2, 2]],
      boss: [[5, 3, 2, 1], [room.width - 7, 3, 2, 1], [5, room.height - 4, 2, 1], [room.width - 7, room.height - 4, 2, 1]],
    }[pattern] || [];
    return spots.map(([x, y, width, height]) => ({ x: (room.x + x) * TILE, y: (room.y + y) * TILE, width: width * TILE - 8, height: height * TILE - 8 }));
  }

  buildSpawnPoints(room) {
    const points = [[4, 3], [room.width - 5, 3], [4, room.height - 4], [room.width - 5, room.height - 4], [Math.floor(room.width / 2), 3], [Math.floor(room.width / 2), room.height - 3]];
    return points.map(([x, y]) => ({ x: (room.x + x) * TILE, y: (room.y + y) * TILE })).filter((point) => this.isWalkable(point.x, point.y, 18));
  }

  buildHazards(room) {
    if (this.floor < 4 || this.floor % 5 === 0) return [];
    const points = [[Math.floor(room.width / 2), 3], [Math.floor(room.width / 2), room.height - 3]];
    return points.map(([x, y]) => ({ x: (room.x + x) * TILE, y: (room.y + y) * TILE, radius: 25, damage: 8 + Math.floor(this.floor / 2), cooldown: 0 })).filter((hazard) => this.isWalkable(hazard.x, hazard.y, hazard.radius));
  }

  buildRoomWaves(template, difficultyStage) {
    const waves = template.waves.map((types) => [...types]);
    if (difficultyStage > 0 && this.floor % 5 !== 0) waves.push(this.floor >= 8 ? ["mage", "goblin"] : ["skeleton", "slime"]);
    return waves;
  }

  carveRoom(room) {
    for (let y = Math.floor(room.y); y < room.y + room.height; y += 1) for (let x = Math.floor(room.x); x < room.x + room.width; x += 1) this.world[y][x] = 0;
  }

  random() {
    this.rngSeed = (this.rngSeed * 1664525 + 1013904223) % 4294967296;
    return this.rngSeed / 4294967296;
  }

  randomInt(max) { return Math.floor(this.random() * Math.max(1, max)); }

  spawnEnemy(type, room, spawnPoint) {
    const data = ENEMY_DATA[type];
    const fallback = this.spawnPoints[this.enemies.length % Math.max(1, this.spawnPoints.length)] || { x: room.cx * TILE, y: room.cy * TILE };
    const point = spawnPoint || fallback;
    const difficulty = Math.max(0, this.floor - 1) * 7;
    const enemy = { id: `${type}-${Math.random()}`, type, name: data.name, x: point.x, y: point.y, radius: data.radius, maxHp: data.hp + difficulty, hp: data.hp + difficulty, speed: data.speed + Math.min(32, this.floor * 2), damage: data.damage + Math.floor(this.floor / 3), cooldown: this.random(), hitFlash: 0, dead: false, phase: this.random() * 5, dash: 0 };
    if (distance(enemy, this.player) < 170) {
      const alternate = this.spawnPoints.find((candidate) => distance(candidate, this.player) > 190 && !this.obstacles.some((obstacle) => this.pointInsideObstacle(candidate.x, candidate.y, 18, obstacle)));
      if (alternate) { enemy.x = alternate.x; enemy.y = alternate.y; }
    }
    this.enemies.push(enemy);
  }

  spawnBoss(room, spawnPoint) {
    const hp = 420 + this.floor * 24;
    const point = spawnPoint || { x: room.cx * TILE, y: room.cy * TILE };
    this.enemies.push({ id: `stone-guardian-${this.floor}`, type: "boss", name: "The Stone Guardian", x: point.x, y: point.y, radius: 32, maxHp: hp, hp, speed: 40 + Math.min(18, this.floor), damage: 20 + this.floor, cooldown: 1.3, hitFlash: 0, phase: 0, dead: false, dash: 0, boss: true });
  }

  spawnRoomWave() {
    const wave = this.roomWaves[this.currentWave];
    if (!wave) return;
    this.currentWave += 1;
    const spawnPoints = [...this.spawnPoints].sort(() => this.random() - 0.5);
    wave.forEach((type, index) => {
      if (type === "boss") this.spawnBoss(this.activeRoom, { x: this.activeRoom.cx * TILE, y: this.activeRoom.cy * TILE });
      else this.spawnEnemy(type, this.activeRoom, spawnPoints[index % Math.max(1, spawnPoints.length)]);
    });
    this.burst(this.activeRoom.cx * TILE, this.activeRoom.cy * TILE, this.theme().glow, 14);
    this.setTip(`Wave ${this.currentWave} begins: ${wave.map((type) => type === "boss" ? "Stone Guardian" : ENEMY_DATA[type].name).join(", ")}.`);
  }

  loop(time) {
    const delta = Math.min(0.033, (time - this.lastTime) / 1000 || 0);
    this.lastTime = time;
    if (this.state === "playing") this.update(delta);
    if (this.state === "transitioning") this.updateTransition(delta);
    if (this.state !== "menu" || !this.shell.hidden) this.draw();
    this.animationFrame = requestAnimationFrame((nextTime) => this.loop(nextTime));
  }

  getMovementVector() {
    let x = 0;
    let y = 0;
    if (this.keys.has("ArrowLeft") || this.keys.has("KeyA")) x -= 1;
    if (this.keys.has("ArrowRight") || this.keys.has("KeyD")) x += 1;
    if (this.keys.has("ArrowUp") || this.keys.has("KeyW")) y -= 1;
    if (this.keys.has("ArrowDown") || this.keys.has("KeyS")) y += 1;
    if (!x && !y) return null;
    const length = Math.hypot(x, y);
    return { x: x / length, y: y / length };
  }

  updateMovementIntent() {
    if (!this.player) return null;
    const movement = this.getMovementVector();
    this.player.rotation = 0;
    this.player.movementVector = movement ? { x: movement.x, y: movement.y } : null;
    this.player.velocity = movement ? { x: movement.x * this.player.speed, y: movement.y * this.player.speed } : { x: 0, y: 0 };
    if (!movement) return null;
    if (movement.x > 0) this.player.visualFacing = "right";
    if (movement.x < 0) this.player.visualFacing = "left";
    const horizontal = movement.x > 0 ? "right" : movement.x < 0 ? "left" : "";
    const vertical = movement.y < 0 ? "up" : movement.y > 0 ? "down" : "";
    this.player.attackDirection = vertical && horizontal ? `${vertical}-${horizontal}` : vertical || horizontal;
    this.player.attackVector = { x: movement.x, y: movement.y };
    return movement;
  }

  update(delta) {
    if (!this.player) return;
    this.animationTime += delta;
    this.player.attackCooldown = Math.max(0, this.player.attackCooldown - delta);
    if (this.player.attackTimer > 0) this.player.attackElapsed += delta;
    this.player.attackTimer = Math.max(0, ATTACK_TOTAL_DURATION - this.player.attackElapsed);
    if (!this.player.attackDamageApplied && this.player.attackElapsed >= ATTACK_WINDUP_DURATION) {
      this.player.attackDamageApplied = true;
      this.applyAttackDamage();
    }
    this.player.invulnerable = Math.max(0, this.player.invulnerable - delta);
    this.player.potionCooldown = Math.max(0, this.player.potionCooldown - delta);
    this.shake = Math.max(0, this.shake - delta * 2.7);
    if (this.mouseDown) this.attack();
    const movement = this.updateMovementIntent();
    if (movement) {
      this.moveEntity(this.player, this.player.velocity.x * delta, this.player.velocity.y * delta);
      if (this.tutorialStep === 0) { this.tutorialStep = 1; this.setTip("Good! Press Space to swing your sword at a nearby monster."); }
    }
    this.updateEnemies(delta);
    this.updateRoomProgression(delta);
    this.updateHazards(delta);
    this.updateProjectiles(delta);
    this.updateGroundLoot(delta);
    this.updatePotionEffects(delta);
    this.updateEffects(delta);
    this.updateCamera(delta);
    this.updateInteractionPrompt();
    this.updateHud();
  }

  updateEnemies(delta) {
    for (const enemy of this.enemies) {
      if (enemy.dead) continue;
      enemy.cooldown = Math.max(0, enemy.cooldown - delta);
      enemy.hitFlash = Math.max(0, enemy.hitFlash - delta);
      enemy.phase += delta;
      const distanceToPlayer = distance(enemy, this.player);
      const direction = angleBetween(enemy, this.player);
      if (enemy.type === "mage") {
        if (distanceToPlayer < 200) this.moveEntity(enemy, -Math.cos(direction) * enemy.speed * delta, -Math.sin(direction) * enemy.speed * delta);
        else if (distanceToPlayer > 285) this.moveEntity(enemy, Math.cos(direction) * enemy.speed * delta, Math.sin(direction) * enemy.speed * delta);
        if (enemy.cooldown <= 0 && distanceToPlayer < 390) { enemy.cooldown = 2.2; this.projectiles.push({ x: enemy.x, y: enemy.y, vx: Math.cos(direction) * 210, vy: Math.sin(direction) * 210, radius: 7, damage: enemy.damage, life: 3, color: "#f080bc" }); this.playSound(260, 0.06); }
      } else if (enemy.type === "boss") {
        if (distanceToPlayer > 86) this.moveEntity(enemy, Math.cos(direction) * enemy.speed * delta, Math.sin(direction) * enemy.speed * delta);
        if (enemy.cooldown <= 0) {
          enemy.cooldown = enemy.hp / enemy.maxHp < 0.48 ? 1.55 : 2.25;
          this.telegraphs.push({ x: this.player.x, y: this.player.y, radius: enemy.hp / enemy.maxHp < 0.48 ? 100 : 77, life: 0.85, damage: enemy.damage + 8 });
        }
      } else {
        const shouldRush = enemy.type === "goblin" && distanceToPlayer < 230;
        const contactRange = enemy.radius + this.player.radius + 9;
        if (distanceToPlayer > contactRange || shouldRush) {
          const speed = shouldRush && enemy.dash <= 0 ? enemy.speed * 1.45 : enemy.speed;
          this.moveEntity(enemy, Math.cos(direction) * speed * delta, Math.sin(direction) * speed * delta);
          if (shouldRush && enemy.dash <= 0) enemy.dash = 1.1;
        }
        enemy.dash = Math.max(0, enemy.dash - delta);
        const contactDistance = distance(enemy, this.player);
        if (contactDistance <= contactRange && enemy.cooldown <= 0) { enemy.cooldown = enemy.type === "slime" ? 1.2 : 0.92; this.damagePlayer(enemy.damage); }
      }
    }
    for (const telegraph of this.telegraphs) {
      telegraph.life -= delta;
      if (telegraph.life <= 0) {
        if (distance(telegraph, this.player) < telegraph.radius) this.damagePlayer(telegraph.damage);
        this.burst(telegraph.x, telegraph.y, "#ffbe67", 18);
      }
    }
    this.telegraphs = this.telegraphs.filter((telegraph) => telegraph.life > 0);
  }

  updateRoomProgression(delta) {
    const livingEnemies = this.enemies.some((enemy) => !enemy.dead);
    if (livingEnemies || this.roomCleared) return;
    if (this.currentWave < this.roomWaves.length) {
      if (!this.waveDelay) {
        this.waveDelay = 0.9;
        this.setTip(`Wave ${this.currentWave} cleared. Prepare for wave ${this.currentWave + 1}.`);
      } else if (this.waveDelay <= delta) {
        this.waveDelay = 0;
        this.spawnRoomWave();
      } else this.waveDelay -= delta;
      return;
    }
    const requiredChest = this.chests.find((chest) => chest.required && !chest.opened);
    if (requiredChest) {
      if (!this.requiredChestHinted) {
        this.requiredChestHinted = true;
        this.setTip("The exit is sealed. Open the glowing study chest to complete the room.");
      }
      return;
    }
    this.clearRoom();
  }

  updateHazards(delta) {
    for (const hazard of this.hazards) {
      hazard.cooldown = Math.max(0, hazard.cooldown - delta);
      if (hazard.cooldown <= 0 && distance(hazard, this.player) < hazard.radius + this.player.radius) {
        hazard.cooldown = 1.1;
        this.damagePlayer(hazard.damage);
      }
    }
  }

  updateGroundLoot(delta) {
    for (const drop of this.loot) {
      if ((drop.type !== "item" && drop.type !== "coin") || drop.pickedUp) continue;
      drop.age += delta;
      if (distance(drop, this.player) > 34) continue;
      if (drop.type === "coin") {
        drop.pickedUp = true;
        this.save.coins += drop.amount;
        this.notifyRewardAdded(makeItem("coin-pouch", drop.amount), drop.amount, { key: `drop:${drop.id}:coin` });
        this.setTip(`+${drop.amount} coins picked up.`);
        this.persist();
        continue;
      }
      const remaining = this.addItem(drop.item, false, { key: `drop:${drop.id}:${this.rewardEventSerial += 1}` });
      if (remaining) {
        drop.item = remaining;
        if (!drop.warned) { drop.warned = true; this.setTip("Your inventory is full. The loot will stay on the ground."); }
        continue;
      }
      drop.pickedUp = true;
      this.burst(drop.x, drop.y, RARITY[drop.item.rarity]?.color || "#fff", 10);
      this.setTip(`${drop.item.name}${drop.item.quantity > 1 ? ` ×${drop.item.quantity}` : ""} picked up.`);
      this.persist();
    }
    this.loot = this.loot.filter((drop) => !drop.pickedUp);
  }

  updatePotionEffects(delta) {
    const beforeStrength = this.potionEffects.strength;
    const beforeSpeed = this.potionEffects.speed;
    this.potionEffects.strength = Math.max(0, this.potionEffects.strength - delta);
    this.potionEffects.speed = Math.max(0, this.potionEffects.speed - delta);
    if (beforeStrength > 0 && this.potionEffects.strength <= 0 || beforeSpeed > 0 && this.potionEffects.speed <= 0) this.applyEquipment();
  }

  dropItem(x, y, item) {
    if (!item) return;
    this.loot.push({ id: `drop-${Date.now()}-${itemSerial += 1}`, x, y, type: "item", item, age: 0, warned: false, pickedUp: false });
  }

  dropCoin(x, y, amount) {
    this.loot.push({ id: `drop-${Date.now()}-${itemSerial += 1}`, x, y, type: "coin", amount, age: 0, pickedUp: false });
  }

  dropEnemyLoot(enemy) {
    const room = this.floor;
    const dropChance = (chance) => this.random() < chance;
    const material = enemy.boss ? "arcane-dust" : enemy.type === "slime" ? "slime-gel" : enemy.type === "skeleton" ? "bone" : enemy.type === "goblin" ? "goblin-cloth" : "arcane-dust";
    if (enemy.boss) {
      this.dropCoin(enemy.x, enemy.y, 75 + room * 8);
      this.dropItem(enemy.x - 18, enemy.y, this.makeEquipmentForTier(this.getGearTier(room), this.random() < 0.5 ? "weapon" : "armor"));
      this.dropItem(enemy.x + 18, enemy.y, makeItem(room >= 11 ? "large-potion" : "small-potion"));
      this.dropItem(enemy.x, enemy.y - 18, makeItem(material, 3 + room));
      return;
    }
    if (dropChance(0.7)) this.dropCoin(enemy.x, enemy.y, 2 + Math.floor(room * 0.8));
    if (dropChance(0.35)) this.dropItem(enemy.x + (this.random() - 0.5) * 16, enemy.y + (this.random() - 0.5) * 16, makeItem(material, 1 + this.randomInt(enemy.type === "mage" ? 3 : 2)));
    if (dropChance(0.15)) this.dropItem(enemy.x, enemy.y + 16, makeItem(room >= 11 ? "large-potion" : "small-potion"));
    if (dropChance(enemy.type === "skeleton" ? 0.08 : enemy.type === "goblin" ? 0.06 : 0.025)) this.dropItem(enemy.x - 12, enemy.y, this.makeEquipmentForTier(this.getGearTier(room), "weapon"));
    if (dropChance(enemy.type === "skeleton" ? 0.05 : enemy.type === "goblin" ? 0.04 : 0.012)) this.dropItem(enemy.x + 12, enemy.y, this.makeEquipmentForTier(this.getGearTier(room), "armor"));
    if (enemy.type === "mage" && dropChance(0.08)) this.dropItem(enemy.x, enemy.y - 14, makeItem("arcane-dust", 2));
  }

  clearRoom() {
    if (this.roomCleared) return;
    this.roomCleared = true;
    this.exit.unlocked = true;
    this.exit.active = true;
    this.roomClearFlash = 2.2;
    this.save.highestFloor = Math.max(this.save.highestFloor, this.floor + 1);
    const firstClear = !this.save.clearedRooms.includes(this.floor);
    if (firstClear) {
      this.save.clearedRooms.push(this.floor);
      this.save.coins += this.roomReward;
      if (this.floor === 1) this.addAchievement("first-room");
      if (this.floor % 5 === 0) this.addAchievement("guardian");
    }
    this.loot.push({ x: this.activeRoom.cx * TILE, y: this.activeRoom.cy * TILE, type: "room-reward", amount: this.roomReward, claimed: false });
    this.burst(this.exit.x, this.exit.y, "#ffd45e", 30);
    this.persist();
    this.setTip(firstClear ? `ROOM ${this.floor} CLEARED! +${this.roomReward} coins. Press E at the blue exit.` : `ROOM ${this.floor} CLEARED! Press E at the blue exit.`);
    this.playSound(640, 0.16);
  }

  updateTransition(delta) {
    if (!this.transition) return;
    const speed = delta / 0.42;
    if (this.transition.phase === "out") {
      this.transition.progress = Math.min(1, this.transition.progress + speed);
      if (this.transition.progress >= 1) {
        this.floor = this.transition.targetFloor;
        this.generateFloor();
        this.transition.phase = "in";
        this.transition.progress = 1;
      }
      return;
    }
    this.transition.progress = Math.max(0, this.transition.progress - speed);
    if (this.transition.progress <= 0) {
      this.transition = null;
      this.state = "playing";
      this.showOnly(null);
      this.canvas.focus();
      this.setTip(`Room ${this.floor} begins. Defeat every wave to unlock the exit.`);
    }
  }

  updateProjectiles(delta) {
    for (const projectile of this.projectiles) {
      projectile.x += projectile.vx * delta; projectile.y += projectile.vy * delta; projectile.life -= delta;
      if (distance(projectile, this.player) < projectile.radius + this.player.radius) { this.damagePlayer(projectile.damage); projectile.life = 0; }
      if (!this.isWalkable(projectile.x, projectile.y)) projectile.life = 0;
    }
    this.projectiles = this.projectiles.filter((projectile) => projectile.life > 0);
  }

  updateEffects(delta) {
    this.roomClearFlash = Math.max(0, this.roomClearFlash - delta);
    for (const particle of this.particles) { particle.x += particle.vx * delta; particle.y += particle.vy * delta; particle.vy += 90 * delta; particle.life -= delta; }
    this.particles = this.particles.filter((particle) => particle.life > 0);
    for (const floater of this.floaters) { floater.y -= 24 * delta; floater.life -= delta; }
    this.floaters = this.floaters.filter((floater) => floater.life > 0);
  }

  updateCamera(delta) {
    const targetX = this.roomPixelWidth() <= this.canvas.width ? this.activeRoom.cx * TILE - this.canvas.width / 2 : clamp(this.player.x - this.canvas.width / 2, this.activeRoom.x * TILE, (this.activeRoom.x + this.activeRoom.width) * TILE - this.canvas.width);
    const targetY = this.roomPixelHeight() <= this.canvas.height ? this.activeRoom.cy * TILE - this.canvas.height / 2 : clamp(this.player.y - this.canvas.height / 2, this.activeRoom.y * TILE, (this.activeRoom.y + this.activeRoom.height) * TILE - this.canvas.height);
    this.camera.x += (targetX - this.camera.x) * Math.min(1, delta * 7);
    this.camera.y += (targetY - this.camera.y) * Math.min(1, delta * 7);
  }

  roomPixelWidth() { return (this.activeRoom?.width || WORLD_COLS) * TILE; }
  roomPixelHeight() { return (this.activeRoom?.height || WORLD_ROWS) * TILE; }

  getNearestInteractableChest() {
    if (!this.player || !Array.isArray(this.chests)) return null;
    const currentChest = this.nearbyChest;
    const candidates = this.chests
      .filter((chest) => {
        const hasRemainingLoot = Array.isArray(chest.contents) && chest.contents.some(Boolean);
        if (chest.opened && !hasRemainingLoot) return false;
        const radius = chest === currentChest ? CHEST_INTERACTION_RADIUS + 8 : CHEST_INTERACTION_RADIUS;
        return distance(chest, this.player) <= radius;
      })
      .sort((first, second) => distance(first, this.player) - distance(second, this.player));
    return candidates[0] || null;
  }

  getNearestInteraction() {
    const chest = this.getNearestInteractableChest();
    if (chest) return { type: "chest", target: chest, label: "to open" };
    const shrine = this.shrines?.find((item) => !item.used && distance(item, this.player) < 68);
    if (shrine) return { type: "shrine", target: shrine, label: "to use" };
    if (this.exit && this.exit.unlocked && distance(this.exit, this.player) < 78) return { type: "exit", target: this.exit, label: "to enter" };
    return null;
  }

  hideInteractionPrompt() {
    this.nearbyChest = null;
    this.nearbyInteraction = null;
    if (!this.interactPrompt) return;
    this.interactPrompt.classList.remove("is-visible");
    this.interactPrompt.setAttribute("aria-hidden", "true");
  }

  updateInteractionPrompt() {
    if (this.state !== "playing" || !this.player || !this.interactPrompt || !this.stage) {
      this.hideInteractionPrompt();
      return;
    }
    const interaction = this.getNearestInteraction();
    if (!interaction) {
      this.hideInteractionPrompt();
      return;
    }

    this.nearbyInteraction = interaction;
    this.nearbyChest = interaction.type === "chest" ? interaction.target : null;
    this.interactPrompt.querySelector(".interaction-copy").textContent = interaction.label;
    this.interactPrompt.setAttribute("aria-label", `Press E ${interaction.label}`);
    this.interactPrompt.setAttribute("aria-hidden", "false");
    this.interactPrompt.classList.add("is-visible");

    const canvasRect = this.canvas.getBoundingClientRect();
    const stageRect = this.stage.getBoundingClientRect();
    const scaleX = canvasRect.width / this.canvas.width;
    const scaleY = canvasRect.height / this.canvas.height;
    const anchorX = canvasRect.left - stageRect.left + (interaction.target.x - this.camera.x) * scaleX;
    const anchorY = canvasRect.top - stageRect.top + (interaction.target.y - this.camera.y) * scaleY;
    this.interactPrompt.style.left = `${anchorX}px`;
    this.interactPrompt.style.top = `${anchorY}px`;
  }

  resetGameplayInput() {
    this.keys.clear();
    this.mouseDown = false;
    if (!this.player) return;
    this.player.movementVector = null;
    this.player.velocity = { x: 0, y: 0 };
  }

  moveEntity(entity, dx, dy) {
    if (this.isWalkable(entity.x + dx, entity.y, entity.radius)) entity.x += dx;
    if (this.isWalkable(entity.x, entity.y + dy, entity.radius)) entity.y += dy;
  }

  pointInsideObstacle(x, y, radius, obstacle) {
    return x + radius > obstacle.x && x - radius < obstacle.x + obstacle.width && y + radius > obstacle.y && y - radius < obstacle.y + obstacle.height;
  }

  isWalkable(x, y, radius = 0) {
    if (this.activeRoom) {
      const left = this.activeRoom.x * TILE + radius;
      const top = this.activeRoom.y * TILE + radius;
      const right = (this.activeRoom.x + this.activeRoom.width) * TILE - radius;
      const bottom = (this.activeRoom.y + this.activeRoom.height) * TILE - radius;
      if (x < left || x > right || y < top || y > bottom) return false;
    }
    const points = [[x - radius, y - radius], [x + radius, y - radius], [x - radius, y + radius], [x + radius, y + radius]];
    return points.every(([pointX, pointY]) => {
      const tileX = Math.floor(pointX / TILE); const tileY = Math.floor(pointY / TILE);
      return tileX >= 0 && tileX < WORLD_COLS && tileY >= 0 && tileY < WORLD_ROWS && this.world[tileY]?.[tileX] === 0 && !this.obstacles.some((obstacle) => this.pointInsideObstacle(pointX, pointY, 0, obstacle));
    }) && !this.obstacles.some((obstacle) => this.pointInsideObstacle(x, y, radius, obstacle));
  }

  attack() {
    if (this.state !== "playing" || this.player.attackCooldown > 0) return;
    const direction = this.player.attackVector || { x: 1, y: 0 };
    this.player.attackDirection = this.player.attackDirection || "right";
    this.player.attackVector = { x: direction.x, y: direction.y };
    this.player.attackSwingVector = { x: direction.x, y: direction.y };
    this.player.attackCooldown = 0.42;
    this.player.attackTimer = ATTACK_TOTAL_DURATION;
    this.player.attackElapsed = 0;
    this.player.attackDamageApplied = false;
    this.player.rotation = 0;
    this.player.attackHitIds = new Set();
    this.tutorialStep = Math.max(this.tutorialStep, 2);
    this.setTip(this.tutorialStep === 2 ? "Nice hit! Press E near a glowing chest to face a study challenge." : "Keep moving while you attack to dodge danger.");
    this.playSound(180, 0.06);
    this.burst(this.player.x + direction.x * 34, this.player.y + direction.y * 34, "#ffe16b", 8);
  }

  applyAttackDamage() {
    if (!(this.player.attackHitIds instanceof Set)) this.player.attackHitIds = new Set();
    const direction = this.player.attackSwingVector || this.player.attackVector || { x: 1, y: 0 };
    for (const enemy of this.enemies) {
      if (enemy.dead || this.player.attackHitIds.has(enemy.id)) continue;
      const offsetX = enemy.x - this.player.x;
      const offsetY = enemy.y - this.player.y;
      const forward = offsetX * direction.x + offsetY * direction.y;
      const lateral = Math.abs(offsetX * direction.y - offsetY * direction.x);
      const reach = 98 + enemy.radius;
      const lateralReach = 25 + Math.max(0, forward) * 0.48 + enemy.radius * 0.35;
      if (forward < -10 || forward > reach || lateral > lateralReach) continue;
      this.player.attackHitIds.add(enemy.id);
      this.damageEnemy(enemy, this.player.damage);
      this.moveEntity(enemy, direction.x * 17, direction.y * 17);
    }
  }

  damageEnemy(enemy, amount) {
    if (enemy.dead) return;
    enemy.hp -= amount; enemy.hitFlash = 0.16; this.shake = Math.max(this.shake, 0.12); this.floaters.push({ x: enemy.x, y: enemy.y - enemy.radius - 8, text: `-${amount}`, color: "#fff0a5", life: 0.9 }); this.burst(enemy.x, enemy.y, enemy.boss ? "#ffcf6b" : "#f5f7ff", 5);
    if (enemy.hp <= 0) this.killEnemy(enemy);
  }

  killEnemy(enemy) {
    if (enemy.dead) return;
    enemy.dead = true;
    this.burst(enemy.x, enemy.y, enemy.boss ? "#ffd15f" : "#88e5cb", enemy.boss ? 35 : 15);
    this.playSound(enemy.boss ? 100 : 140, 0.12);
    this.dropEnemyLoot(enemy);
    if (enemy.boss) { this.addAchievement("guardian"); this.setTip("The Stone Guardian falls! Collect its reward, then find the blue exit."); }
    this.persist();
  }

  damagePlayer(amount) {
    if (this.player.invulnerable > 0 || this.state !== "playing") return;
    const reduced = Math.max(1, Math.round(amount * (1 - (this.player.damageReduction || 0))));
    this.player.invulnerable = 0.8; this.player.hp = Math.max(0, this.player.hp - reduced); this.shake = Math.max(this.shake, 0.22); this.floaters.push({ x: this.player.x, y: this.player.y - 24, text: `-${reduced}`, color: "#ff9aab", life: 0.9 }); this.burst(this.player.x, this.player.y, "#ff7891", 8); this.playSound(90, 0.08); if (this.player.hp <= 0) this.gameOver(); }

  special() {
    if (this.state !== "playing") return;
    if (this.player.energy < 100) { this.setTip(`Your study spell needs ${100 - Math.floor(this.player.energy)}% more charge. Find a shrine or answer a chest question.`); return; }
    this.askQuestion("STUDY SPELL", { type: "spell" });
  }

  usePotion() {
    if (this.state !== "playing") return;
    if (this.player.potionCooldown > 0) { this.setTip("Your potion is still cooling down."); return; }
    const selected = this.getQuickUsePotionSlot();
    if (!selected) { this.setTip("Open Inventory and choose a potion in Quick Use first."); return; }
    this.consumeItem(selected.container, selected.index);
  }

  getPotionSlots() {
    const slots = [];
    ["main", "hotbar"].forEach((container) => this.save.inventory[container].forEach((item, index) => {
      if (item?.kind === "consumable" && item.slot === "potion" && item.quantity > 0) slots.push({ container, index, item });
    }));
    return slots;
  }

  getQuickUsePotionSlot() {
    const healthPotions = this.getPotionSlots().filter(({ item }) => item.heal > 0);
    return healthPotions.find(({ item }) => item.id === "small-potion") || healthPotions.find(({ item }) => item.id === "large-potion") || healthPotions[0] || null;
  }

  selectQuickUsePotion(container, index) {
    const item = this.getSlotData(container, index);
    if (!item || item.kind !== "consumable" || item.slot !== "potion") return;
    this.save.inventory.quickUsePotionUid = item.uid;
    this.persist();
    this.setTip(`${item.name} selected for Quick Use. Press P or click the potion image.`);
  }

  interact() {
    if (this.state !== "playing") return;
    const interaction = this.getNearestInteraction();
    if (interaction?.type === "chest") {
      if (interaction.target.opened) { this.openChest(interaction.target); return; }
      this.askQuestion("STUDY CHEST", interaction.target); this.tutorialStep = Math.max(this.tutorialStep, 3); return;
    }
    if (interaction?.type === "shrine") { this.askQuestion("ARCANE SHRINE", interaction.target); return; }
    if (interaction?.type === "exit") { this.beginRoomTransition(); return; }
    if (this.exit && distance(this.exit, this.player) < 78 && !this.exit.unlocked) {
      this.setTip("The exit is sealed. Defeat every wave and finish the room objective first.");
      return;
    }
    this.setTip("Move closer to a chest, shrine, or blue portal to interact.");
  }

  resetQuestionDeck() {
    this.questionDeck = fisherYates(this.questions);
    this.questionCursor = 0;
  }

  nextQuestion() {
    if (!this.questionDeck.length || this.questionCursor >= this.questionDeck.length) this.resetQuestionDeck();
    return this.questionDeck[this.questionCursor++];
  }

  beginRoomTransition() {
    if (this.state !== "playing" || !this.exit?.unlocked) return;
    this.resetGameplayInput();
    this.hideInteractionPrompt();
    this.transition = { phase: "out", progress: 0, targetFloor: this.floor + 1 };
    this.state = "transitioning";
    this.setTip(`Entering room ${this.floor + 1}...`);
    this.playSound(440, 0.12);
  }

  askQuestion(context, target) {
    if (this.state !== "playing") return;
    this.resetGameplayInput();
    const question = this.nextQuestion();
    const choices = [...question.choices];
    while (choices.length < 2) choices.push({ id: `${question.id}-fallback-${choices.length}`, text: "Try checking the notes again." });
    const shuffledChoices = fisherYates(choices);
    this.questionSession = { question, target, answered: false, choices: shuffledChoices, correctAnswerId: question.correctAnswerId };
    this.questionContext.textContent = context;
    this.questionTitle.textContent = context === "STUDY SPELL" ? "Answer to unleash your spell" : context === "EXIT PORTAL" ? "Answer to open the next floor" : "Answer to continue your quest";
    this.questionText.textContent = question.question;
    this.questionFeedback.textContent = "";
    this.questionContinue.hidden = true;
    this.options.innerHTML = "";
    shuffledChoices.forEach((choice) => { const button = document.createElement("button"); button.type = "button"; button.className = "dungeon-option"; button.dataset.answer = choice.id; button.textContent = choice.text; this.options.appendChild(button); });
    this.state = "question";
    this.showOnly("question");
    this.options.querySelector("button")?.focus();
  }

  answerQuestion(answerId, selectedButton) {
    if (!this.questionSession || this.questionSession.answered) return;
    const session = this.questionSession;
    const selected = session.choices.find((choice) => choice.id === answerId);
    if (!selected) return;
    session.answered = true;
    const correct = selected.id === session.correctAnswerId;
    [...this.options.children].forEach((button) => { button.disabled = true; if (button.dataset.answer === session.correctAnswerId) button.classList.add("correct"); });
    if (correct) {
      selectedButton.classList.add("correct");
      const result = recordCorrectAnswer();
      this.level = result.progress.level;
      this.dispatchProgress(result.progress, result.leveledUp);
      this.player.energy = clamp(this.player.energy + 34, 0, 100);
      this.questionFeedback.textContent = `Correct! +10 XP. ${session.question.explanation}`;
      this.questionFeedback.className = "dungeon-question-feedback is-correct";
      this.playSound(680, 0.12);
      if (session.target.type === "spell") this.setTip("Your study spell is ready. Continue to unleash it.");
    } else {
      selectedButton.classList.add("incorrect");
      this.questionFeedback.textContent = `Good try. The answer is: ${session.question.answer}. ${session.question.explanation}`;
      this.questionFeedback.className = "dungeon-question-feedback is-wrong";
      this.playSound(110, 0.08);
    }
    this.questionContinue.hidden = false;
  }

  continueQuestion() {
    const session = this.questionSession;
    if (!session) return;
    const correct = this.questionFeedback.classList.contains("is-correct");
    const target = session.target;
    if (target.type === "spell") { if (correct) this.castSpell(); }
    else if (target.index !== undefined && this.chests.includes(target)) { if (correct) this.openChest(target); }
    else if (target.index !== undefined && this.shrines.includes(target)) { if (correct) this.useShrine(target); }
    else if (target === this.exit) { if (correct) this.beginRoomTransition(); }
    this.questionSession = null;
    if (this.state === "question") { this.resetGameplayInput(); this.state = "playing"; this.showOnly(null); this.canvas.focus(); }
  }

  castSpell() {
    this.player.energy = 0; this.tutorialStep = Math.max(this.tutorialStep, 5); this.setTip("Study spell unleashed! Nearby monsters take heavy damage."); this.burst(this.player.x, this.player.y, "#b986ff", 42); this.playSound(760, 0.16);
    for (const enemy of this.enemies) if (!enemy.dead && distance(enemy, this.player) < 190) { this.damageEnemy(enemy, 34 + this.floor * 2); const direction = angleBetween(this.player, enemy); this.moveEntity(enemy, Math.cos(direction) * 35, Math.sin(direction) * 35); }
  }

  openChest(chest) {
    if (chest.opened && !Array.isArray(chest.contents)) chest.contents = [];
    if (!chest.opened) {
      chest.opened = true;
      chest.contents = this.generateChestLoot();
      this.player.energy = clamp(this.player.energy + 20, 0, 100);
      this.burst(chest.x, chest.y, "#ffd45e", 22);
      this.playSound(600, 0.14);
      this.setTip("Chest unlocked. Move its rewards into your inventory.");
    }
    this.activeChest = chest;
    this.persist();
    this.state = "chest";
    this.renderChestPanel();
    this.showOnly("chest");
  }

  useShrine(shrine) {
    shrine.used = true; this.player.hp = Math.min(this.player.maxHp, this.player.hp + 28); this.player.energy = 100; this.burst(shrine.x, shrine.y, "#b884ff", 26); this.persist(); this.setTip("The shrine heals you and fully charges your study spell."); this.playSound(520, 0.12);
  }

  showResult(title, copy, reward, boss = false) {
    this.state = "result"; this.resultKicker.textContent = boss ? "BOSS DEFEATED" : "QUEST COMPLETE"; this.resultTitle.textContent = title; this.resultCopy.textContent = copy; this.rewardSummary.textContent = reward; this.resultButton.querySelector("span").textContent = "Enter next floor"; this.resultEmblem.textContent = boss ? "★" : "✦"; this.showOnly("result"); this.playSound(boss ? 760 : 530, 0.16);
  }

  gameOver() {
    this.state = "gameover"; this.resultKicker.textContent = "QUEST OVER"; this.resultTitle.textContent = "The dungeon can wait."; this.resultCopy.textContent = "Your run ended, but your Quibly XP and collected rewards are safe. Try again with a new plan."; this.rewardSummary.textContent = `Room ${this.floor} · ${this.save.coins} coins saved`; this.resultButton.querySelector("span").textContent = "Try the room again"; this.resultEmblem.textContent = "↻"; this.pendingResultAction = () => { this.generateFloor(); this.state = "playing"; this.showOnly(null); this.canvas.focus(); }; this.showOnly("result"); this.playSound(80, 0.18);
  }

  continueResult() { if (this.pendingResultAction) { const action = this.pendingResultAction; this.pendingResultAction = null; action(); } }

  togglePause(forcePause = false) { if (this.state === "playing" || forcePause) { this.resetGameplayInput(); this.state = "paused"; this.showOnly("pause"); } else if (this.state === "paused") this.resumeQuest(); }
  resumeQuest() { this.resetGameplayInput(); this.state = "playing"; this.showOnly(null); this.canvas.focus(); }
  quitToMenu() { this.resetGameplayInput(); this.populateStudySets(); this.state = "menu"; this.hideHud(); this.showOnly("start"); this.drawMenuBackdrop(); }

  openInventory() { if (this.state !== "playing" && this.state !== "paused") return; this.resetGameplayInput(); this.stateBeforeModal = this.state; this.state = "inventory"; this.renderInventory(); this.showOnly("inventory"); }
  closeModal() { if (this.state === "inventory" || this.state === "settings") { this.resetGameplayInput(); this.state = this.stateBeforeModal || "playing"; this.showOnly(this.state === "paused" ? "pause" : null); this.canvas.focus(); } }
  closeChest() { if (this.state !== "chest") return; this.persist(); this.activeChest = null; this.resetGameplayInput(); this.state = "playing"; this.showOnly(null); this.canvas.focus(); this.setTip("Chest closed. Your items are safe in your inventory."); }

  itemIcon(item, size = 40) { return itemIconMarkup(item, size); }
  itemLabel(item) { if (!item) return "Empty slot"; const stats = item.damage ? ` · ${item.damage} damage` : item.defense ? ` · ${item.defense} defense` : item.heal ? ` · heals ${item.heal}` : ""; return `${item.name} · ${item.rarity}${stats}${item.quantity > 1 ? ` · ${item.quantity}` : ""}`; }
  itemTooltip(item) { if (!item) return "Select an item to see its details."; const lines = [`${item.name} · ${item.rarity}`, item.damage ? `${item.damage} attack damage` : "", item.defense ? `${item.defense} defense` : "", item.speedBonus ? `+${Math.round(item.speedBonus * 100)}% movement speed` : "", item.heal ? `Restores ${item.heal} HP` : "", item.strength ? `+${item.strength} attack for ${item.duration}s` : "", item.description].filter(Boolean); return lines.join(" · "); }

  positionItemTooltip(x, y) {
    if (!this.itemTooltipPopup || this.itemTooltipPopup.hidden) return;
    const gap = 14;
    const bounds = this.itemTooltipPopup.getBoundingClientRect();
    const left = clamp(x + gap, 10, window.innerWidth - bounds.width - 10);
    const top = clamp(y + gap, 10, window.innerHeight - bounds.height - 10);
    this.itemTooltipPopup.style.left = `${left}px`;
    this.itemTooltipPopup.style.top = `${top}px`;
  }

  showItemTooltip(item, x, y) {
    const canonical = normalizeItem(item);
    if (!canonical || !this.itemTooltipPopup) return;
    const popup = this.itemTooltipPopup;
    popup.innerHTML = "";
    const name = document.createElement("strong");
    name.className = `item-tooltip-name rarity-text-${canonical.rarity.toLowerCase()}`;
    name.textContent = canonical.name;
    const type = document.createElement("span");
    type.className = "item-tooltip-type";
    type.textContent = `${canonical.rarity} · ${canonical.category || this.itemCategoryLabel(canonical)}`;
    const stats = document.createElement("div");
    stats.className = "item-tooltip-stats";
    [[canonical.damage, "Attack damage"], [canonical.defense, "Defense"], [canonical.heal, "Healing"], [canonical.strength, "Attack bonus"], [canonical.speedBonus ? `${Math.round(canonical.speedBonus * 100)}%` : "", "Movement speed"]].forEach(([value, label]) => {
      if (!value) return;
      const line = document.createElement("span");
      line.textContent = `${value}${typeof value === "number" && label !== "Movement speed" ? "" : ""} ${label}`;
      stats.appendChild(line);
    });
    const description = document.createElement("p");
    description.className = "item-tooltip-description";
    description.textContent = canonical.description;
    const quantity = document.createElement("span");
    quantity.className = "item-tooltip-quantity";
    quantity.textContent = `Quantity: ${canonical.quantity}`;
    popup.append(name, type, stats, description, quantity);
    popup.hidden = false;
    popup.classList.add("is-visible");
    this.positionItemTooltip(x, y);
  }

  hideItemTooltip() {
    window.clearTimeout(this.itemTooltipTimer);
    this.itemTooltipTimer = null;
    if (!this.itemTooltipPopup) return;
    this.itemTooltipPopup.classList.remove("is-visible");
    this.itemTooltipPopup.hidden = true;
  }

  bindItemTooltip(slot, item, tooltipRoot) {
    if (!item) return;
    const schedule = (event) => {
      window.clearTimeout(this.itemTooltipTimer);
      if (tooltipRoot) tooltipRoot.textContent = this.itemTooltip(item);
      this.itemTooltipTimer = window.setTimeout(() => this.showItemTooltip(item, event.clientX || slot.getBoundingClientRect().left, event.clientY || slot.getBoundingClientRect().top), 150);
    };
    slot.addEventListener("mouseenter", schedule);
    slot.addEventListener("mousemove", (event) => { if (this.itemTooltipPopup?.classList.contains("is-visible")) this.positionItemTooltip(event.clientX, event.clientY); });
    slot.addEventListener("mouseleave", () => this.hideItemTooltip());
    slot.addEventListener("focus", () => { const rect = slot.getBoundingClientRect(); schedule({ clientX: rect.left, clientY: rect.bottom }); });
    slot.addEventListener("blur", () => this.hideItemTooltip());
  }

  itemCategoryLabel(item) {
    if (item.slot === "weapon") return "Weapon";
    if (item.kind === "equipment") return "Armor";
    if (item.kind === "consumable") return "Consumable";
    if (item.kind === "material") return "Material";
    if (item.kind === "currency") return "Currency";
    return "Reward";
  }

  showRewardNotification(item, quantity = 1, rewardContext = {}) {
    const canonical = normalizeItem(item);
    const amount = integer(quantity, 0);
    if (!canonical || amount <= 0 || !this.rewardToastStack) return;
    const eventKey = rewardContext.key ? String(rewardContext.key) : "";
    if (eventKey && this.recentRewardEvents.has(eventKey)) return;
    if (eventKey) {
      this.recentRewardEvents.add(eventKey);
      window.setTimeout(() => this.recentRewardEvents.delete(eventKey), 4600);
    }

    const rarity = RARITY[canonical.rarity] ? canonical.rarity : "Common";
    const toast = document.createElement("article");
    toast.className = `dungeon-reward-toast is-${rarity.toLowerCase()}`;
    toast.setAttribute("role", "status");
    const icon = document.createElement("span");
    icon.className = "reward-toast-icon";
    icon.innerHTML = this.itemIcon(canonical, 36);
    icon.setAttribute("aria-hidden", "true");
    const copy = document.createElement("span");
    copy.className = "reward-toast-copy";
    const kicker = document.createElement("small");
    kicker.className = "reward-toast-kicker";
    kicker.textContent = "ITEM ACQUIRED";
    const name = document.createElement("strong");
    name.className = "reward-toast-name";
    name.textContent = canonical.name;
    const meta = document.createElement("span");
    meta.className = "reward-toast-meta";
    meta.textContent = `${rarity} · ${this.itemCategoryLabel(canonical)}`;
    copy.append(kicker, name, meta);
    const count = document.createElement("strong");
    count.className = "reward-toast-quantity";
    count.textContent = `×${amount}`;
    toast.append(icon, copy, count);
    this.rewardToastStack.appendChild(toast);
    window.setTimeout(() => toast.classList.add("is-leaving"), 4000);
    window.setTimeout(() => toast.remove(), 4240);
  }

  notifyRewardAdded(item, quantity, rewardContext = {}) {
    if (integer(quantity, 0) > 0) this.showRewardNotification(item, quantity, rewardContext);
  }

  renderSlot(root, container, index, item, tooltipRoot) {
    if (!root) return;
    const slot = document.createElement("button"); slot.type = "button"; slot.className = `inventory-slot ${item ? `rarity-${item.rarity.toLowerCase()}` : "is-empty"}`; slot.dataset.container = container; slot.dataset.index = index; slot.draggable = Boolean(item); slot.setAttribute("aria-label", `${this.itemLabel(item)}${container === "chest" && item ? " · Click to take" : ""}`); slot.title = item ? "" : this.itemTooltip(item);
    if (container === "hotbar") slot.insertAdjacentHTML("afterbegin", `<span class="hotbar-number">${index + 1}</span>`);
    if (container === "equipment") slot.insertAdjacentHTML("afterbegin", `<span class="equipment-slot-label">${index === "weapon" ? "SWORD" : String(index).toUpperCase()}</span>`);
    if (item) { const icon = document.createElement("span"); icon.className = "item-icon"; icon.innerHTML = this.itemIcon(item, 38); slot.appendChild(icon); if (item.quantity > 1) { const quantity = document.createElement("b"); quantity.className = "item-quantity"; quantity.textContent = item.quantity; slot.appendChild(quantity); } }
    slot.addEventListener("click", (event) => this.handleSlotClick(container, index, event));
    slot.addEventListener("contextmenu", (event) => { event.preventDefault(); this.handleSlotRightClick(container, index); });
    slot.addEventListener("dragstart", () => { this.dragSlot = { container, index }; slot.classList.add("is-dragging"); });
    slot.addEventListener("dragend", () => { this.dragSlot = null; slot.classList.remove("is-dragging"); });
    slot.addEventListener("dragover", (event) => event.preventDefault());
    slot.addEventListener("drop", (event) => { event.preventDefault(); this.dropOnSlot(container, index); });
    this.bindItemTooltip(slot, item, tooltipRoot);
    root.appendChild(slot);
  }

  renderGrid(root, container, count, tooltipRoot) { if (!root) return; root.innerHTML = ""; for (let index = 0; index < count; index += 1) this.renderSlot(root, container, index, this.getSlotData(container, index), tooltipRoot); }

  renderEquipmentSlots() {
    if (!this.equipmentSlots) return;
    this.equipmentSlots.innerHTML = "";
    EQUIPMENT_SLOTS.forEach((slot) => this.renderSlot(this.equipmentSlots, "equipment", slot, this.getSlotData("equipment", slot), this.inventoryTooltip));
  }

  renderInventory() {
    if (!this.save?.inventory) return;
    const equipment = this.save.inventory.equipment;
    const attack = this.player?.damage || equipment.weapon?.damage || 10;
    const defense = EQUIPMENT_SLOTS.filter((slot) => slot !== "weapon").reduce((sum, slot) => sum + (equipment[slot]?.defense || 0), 0);
    const reduction = Math.round(clamp(defense / 100, 0, 0.45) * 100);
    this.inventoryStats.innerHTML = `<span><small>ATTACK</small><strong>${attack}</strong></span><span><small>DEFENSE</small><strong>${defense} · ${reduction}% reduction</strong></span><span><small>COINS</small><strong>${this.save.coins}</strong></span>`;
    this.renderEquipmentSlots(); this.renderGrid(this.inventoryGrid, "main", INVENTORY_SIZE, this.inventoryTooltip); this.renderGrid(this.inventoryHotbar, "hotbar", HOTBAR_SIZE, this.inventoryTooltip);
    this.renderPotionUsePanel();
    if (this.equipmentPreview) this.equipmentPreview.innerHTML = equipment.weapon ? `<strong>${equipment.weapon.name}</strong><span>${equipment.weapon.damage} attack · ${equipment.weapon.rarity}</span>` : "<strong>Wooden Sword</strong><span>10 attack · Common</span>";
    this.achievementList.innerHTML = this.save.achievements.length ? `<span class="section-kicker">ACHIEVEMENTS</span>${this.save.achievements.map((achievement) => `<span class="achievement-pill">★ ${achievement === "guardian" ? "Guardian breaker" : achievement === "first-room" ? "First room" : achievement}</span>`).join("")}` : `<span class="section-kicker">ACHIEVEMENTS</span><p>Explore more rooms to earn badges.</p>`;
  }

  renderPotionUsePanel() {
    if (!this.potionUseList) return;
    this.potionUseList.innerHTML = "";
    const potionSlots = [];
    ["main", "hotbar"].forEach((container) => {
      this.save.inventory[container].forEach((item, index) => {
        if (item?.kind === "consumable" && item.slot === "potion" && item.quantity > 0) potionSlots.push({ container, index, item });
      });
    });
    if (!potionSlots.length) {
      const empty = document.createElement("p");
      empty.className = "potion-use-empty";
      empty.textContent = "No potions yet. Find one in a treasure chest.";
      this.potionUseList.appendChild(empty);
      return;
    }
    potionSlots.forEach(({ container, index, item }) => {
      const row = document.createElement("div");
      const selected = item.uid === this.save.inventory.quickUsePotionUid;
      row.className = `potion-use-row rarity-${item.rarity.toLowerCase()}${selected ? " is-selected" : ""}`;
      const icon = document.createElement("span");
      icon.className = "potion-use-icon potion-use-icon-button";
      icon.innerHTML = this.itemIcon(item, 34);
      icon.setAttribute("role", "button");
      icon.setAttribute("tabindex", "0");
      icon.setAttribute("aria-label", `${selected ? "Use" : "Choose"} ${item.name}`);
      const activatePotion = () => selected ? this.consumeItem(container, index) : this.selectQuickUsePotion(container, index);
      icon.addEventListener("click", activatePotion);
      icon.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        activatePotion();
      });
      const copy = document.createElement("span");
      copy.className = "potion-use-copy";
      const name = document.createElement("strong");
      name.textContent = item.name;
      const effect = document.createElement("small");
      effect.textContent = item.heal ? `Restores ${item.heal} HP · ×${item.quantity}` : `${item.description} · ×${item.quantity}`;
      copy.append(name, effect);
      const choose = document.createElement("button");
      choose.type = "button";
      choose.className = "text-button potion-use-button";
      choose.textContent = selected ? "Use now" : "Choose";
      choose.setAttribute("aria-label", `${selected ? "Use" : "Choose"} ${item.name} ${selected ? "now" : "for quick use"}`);
      choose.setAttribute("aria-pressed", String(selected));
      choose.addEventListener("click", () => selected ? this.consumeItem(container, index) : this.selectQuickUsePotion(container, index));
      row.append(icon, copy, choose);
      this.potionUseList.appendChild(row);
    });
  }

  renderHotbar() {
    if (!this.hotbar) return;
    this.hotbar.innerHTML = "";
    const selected = this.getQuickUsePotionSlot();
    const potionCount = this.getHealthPotionCount();
    const displayItem = selected?.item || { id: "small-potion", name: "Small Health Potion", rarity: "Common", icon: ITEM_ICON_REGISTRY["small-potion"]?.icon || "potion-small" };
    this.hotbar.hidden = false;
    const slot = document.createElement("button");
    slot.type = "button";
    slot.className = `inventory-slot quick-use-hotbar-slot rarity-${displayItem.rarity.toLowerCase()}${potionCount ? " is-selected" : " is-unavailable"}`;
    slot.disabled = potionCount === 0;
    slot.setAttribute("aria-disabled", String(potionCount === 0));
    slot.setAttribute("aria-label", potionCount ? `Use health potion. ${potionCount} remaining.` : "No health potions available.");
    slot.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || slot.disabled) return;
      event.preventDefault();
      event.stopPropagation();
      this.usePotion();
    });
    const icon = document.createElement("span");
    icon.className = "item-icon";
    icon.innerHTML = this.itemIcon(displayItem, 40);
    const quantity = document.createElement("b");
    quantity.className = "quick-use-potion-quantity";
    quantity.textContent = String(potionCount);
    slot.append(icon, quantity);
    this.hotbar.appendChild(slot);
  }

  renderChestPanel() {
    if (!this.activeChest) return;
    if (this.chestTitle) this.chestTitle.textContent = `${this.getChestTier()} Chest`;
    this.renderGrid(this.chestSlots, "chest", 9, this.chestTooltip); this.renderGrid(this.chestInventoryGrid, "main", INVENTORY_SIZE, this.chestTooltip); this.renderGrid(this.chestHotbar, "hotbar", HOTBAR_SIZE, this.chestTooltip);
  }

  getSlotData(container, index) { if (container === "chest") return this.activeChest?.contents?.[index] || null; if (container === "equipment") return this.save.inventory.equipment[index] || null; return this.save.inventory[container]?.[index] || null; }
  setSlotData(container, index, item) { if (container === "chest") { if (this.activeChest) this.activeChest.contents[index] = item || null; } else if (container === "equipment") this.save.inventory.equipment[index] = item || null; else this.save.inventory[container][index] = item || null; }
  sameStack(first, second) { return first && second && first.id === second.id && first.rarity === second.rarity && first.kind !== "equipment"; }
  findEmptySlot(container) { const slots = container === "equipment" ? EQUIPMENT_SLOTS : container === "chest" ? Array.from({ length: 9 }, (_, index) => index) : this.save.inventory[container].map((_, index) => index); return slots.find((index) => !this.getSlotData(container, index)); }

  addItem(item, persistAfter = true, rewardContext = {}) {
    if (!item) return null;
    const incoming = normalizeItem(item);
    if (!incoming) return item;
    if (incoming.kind === "currency") { this.save.coins += incoming.quantity; this.notifyRewardAdded(incoming, incoming.quantity, rewardContext); if (persistAfter) this.persist(); return null; }
    let remaining = incoming.quantity;
    ["main", "hotbar"].forEach((container) => { this.save.inventory[container].forEach((slot, index) => { if (remaining > 0 && this.sameStack(slot, incoming) && slot.quantity < slot.maxStack) { const moved = Math.min(remaining, slot.maxStack - slot.quantity); slot.quantity += moved; remaining -= moved; } }); });
    ["main", "hotbar"].forEach((container) => { while (remaining > 0) { const index = this.findEmptySlot(container); if (index === undefined) break; const quantity = Math.min(remaining, incoming.maxStack); this.setSlotData(container, index, { ...incoming, uid: `${incoming.id}-${Date.now()}-${itemSerial += 1}`, quantity }); remaining -= quantity; } });
    this.notifyRewardAdded(incoming, incoming.quantity - remaining, rewardContext);
    if (remaining <= 0) { if (persistAfter) this.persist(); return null; }
    return { ...incoming, quantity: remaining };
  }

  handleSlotClick(container, index, event) {
    const item = this.getSlotData(container, index);
    this.selectedInventorySlot = { container, index };
    if (event.shiftKey) { this.quickTransfer(container, index); return; }
    if (container === "chest" && item && !this.dragSlot) { this.quickTransfer(container, index); return; }
    if (!this.dragSlot) { if (item) this.dragSlot = { container, index }; this.updateInventoryTooltip(item); return; }
    if (this.dragSlot.container === container && this.dragSlot.index === index) { this.dragSlot = null; return; }
    this.moveSlot(this.dragSlot.container, this.dragSlot.index, container, index); this.dragSlot = null;
  }

  handleSlotRightClick(container, index) { const item = this.getSlotData(container, index); if (!item) return; const empty = this.findEmptySlot(container === "equipment" ? "main" : container); if (empty === undefined) { this.setTip("There is no empty slot for a split stack."); return; } if (item.quantity <= 1) { this.selectedInventorySlot = { container, index }; this.updateInventoryTooltip(item); return; } const amount = Math.ceil(item.quantity / 2); item.quantity -= amount; this.setSlotData(container === "equipment" ? "main" : container, empty, { ...item, uid: `${item.id}-${Date.now()}-${itemSerial += 1}`, quantity: amount }); this.persist(); this.renderInventory(); }
  dropOnSlot(container, index) { if (!this.dragSlot) return; this.moveSlot(this.dragSlot.container, this.dragSlot.index, container, index); this.dragSlot = null; }

  moveSlot(fromContainer, fromIndex, toContainer, toIndex) {
    const source = this.getSlotData(fromContainer, fromIndex); if (!source) return;
    if (toContainer === "equipment" && !this.isCompatibleEquipment(source, toIndex)) { this.setTip("That item does not fit in this equipment slot."); return; }
    const target = this.getSlotData(toContainer, toIndex);
    if (this.sameStack(source, target)) { const moved = Math.min(source.quantity, target.maxStack - target.quantity); target.quantity += moved; source.quantity -= moved; if (!source.quantity) this.setSlotData(fromContainer, fromIndex, null); }
    else { this.setSlotData(fromContainer, fromIndex, target); this.setSlotData(toContainer, toIndex, source); }
    this.applyEquipment(); this.persist(); if (this.state === "chest") this.renderChestPanel(); else this.renderInventory();
  }

  isCompatibleEquipment(item, slot) { return Boolean(item && item.kind === "equipment" && item.slot === slot); }
  quickTransfer(container, index) { const item = this.getSlotData(container, index); if (!item) return; if (container === "chest") { const remaining = this.addItem(item, false, { key: `chest:${this.activeChest?.id || "unknown"}:${index}:${this.rewardEventSerial += 1}` }); if (!remaining) { this.setSlotData("chest", index, null); this.setTip(`${item.name} moved into your inventory.`); } else { this.setSlotData("chest", index, remaining); this.setTip("Your inventory is full. Make room before taking the rest."); } } else if (item.kind === "equipment") this.quickEquipFromSlot(container, index); else { const targetContainer = container === "hotbar" ? "main" : "hotbar"; const target = this.findEmptySlot(targetContainer); if (target === undefined) { this.setTip("That inventory section is full."); return; } this.moveSlot(container, index, targetContainer, target); return; } this.persist(); if (this.state === "chest") this.renderChestPanel(); else this.renderInventory(); }
  takeAllFromChest() { if (this.state !== "chest" || !this.activeChest) return; let moved = 0; this.activeChest.contents.slice(0, 9).forEach((item, index) => { if (!item) return; const quantity = item.quantity; const remaining = this.addItem(item, false, { key: `chest:${this.activeChest.id}:${index}:${this.rewardEventSerial += 1}` }); if (!remaining) { this.setSlotData("chest", index, null); moved += quantity; } else { this.setSlotData("chest", index, remaining); moved += quantity - remaining.quantity; } }); this.applyEquipment(); this.persist(); this.renderChestPanel(); this.setTip(moved ? `Moved ${moved} item${moved === 1 ? "" : "s"} into your inventory.` : "Your inventory is full. Make room before taking chest items."); }
  quickEquipFromSlot(container, index) { const item = this.getSlotData(container, index); if (!item || item.kind !== "equipment") return; const slot = item.slot; const current = this.save.inventory.equipment[slot]; const empty = this.findEmptySlot("main"); if (current && empty === undefined && !(container === "main" && this.getSlotData("main", index) === null)) { this.setTip("Make room in your backpack before changing equipment."); return; } this.setSlotData(container, index, current || null); this.save.inventory.equipment[slot] = item; this.applyEquipment(); this.persist(); }
  quickEquipSelected() { const selected = this.selectedInventorySlot; if (selected && this.getSlotData(selected.container, selected.index)?.kind === "equipment") { this.quickEquipFromSlot(selected.container, selected.index); this.renderInventory(); return; } const candidate = [...this.save.inventory.main.map((item, index) => ({ item, container: "main", index })), ...this.save.inventory.hotbar.map((item, index) => ({ item, container: "hotbar", index }))].find((entry) => entry.item?.kind === "equipment"); if (candidate) { this.quickEquipFromSlot(candidate.container, candidate.index); this.renderInventory(); } else this.setTip("Select a sword or armor piece to equip."); }
  sortInventory() { const items = [...this.save.inventory.main, ...this.save.inventory.hotbar].filter(Boolean).sort((first, second) => (RARITY[second.rarity]?.score || 0) - (RARITY[first.rarity]?.score || 0) || first.kind.localeCompare(second.kind) || first.name.localeCompare(second.name)); this.save.inventory.main = Array(INVENTORY_SIZE).fill(null); this.save.inventory.hotbar = Array(HOTBAR_SIZE).fill(null); items.forEach((item, index) => { if (index < INVENTORY_SIZE) this.save.inventory.main[index] = item; else if (index < INVENTORY_SIZE + HOTBAR_SIZE) this.save.inventory.hotbar[index - INVENTORY_SIZE] = item; }); this.save.inventory.selectedHotbar = clamp(this.save.inventory.selectedHotbar, 0, HOTBAR_SIZE - 1); this.persist(); this.renderInventory(); this.setTip("Inventory sorted by rarity and category."); }
  discardSelectedItem() { const selected = this.selectedInventorySlot; const item = selected && this.getSlotData(selected.container, selected.index); if (!item || selected.container === "equipment") { this.setTip("Select an item in your backpack or hotbar first."); return; } if (["Rare", "Epic", "Legendary"].includes(item.rarity) && !window.confirm(`Discard ${item.name}? This item is ${item.rarity}.`)) return; this.setSlotData(selected.container, selected.index, null); this.selectedInventorySlot = null; this.persist(); this.renderInventory(); this.setTip(`${item.name} discarded.`); }
  updateInventoryTooltip(item) { if (this.inventoryTooltip) this.inventoryTooltip.textContent = this.itemTooltip(item); if (this.chestTooltip) this.chestTooltip.textContent = this.itemTooltip(item); }
  selectHotbar(index) { this.save.inventory.selectedHotbar = (index + HOTBAR_SIZE) % HOTBAR_SIZE; this.renderHotbar(); this.updateHud(); this.persist(); }
  getHealthPotionCount() { return [...this.save.inventory.main, ...this.save.inventory.hotbar].reduce((count, item) => count + (item?.kind === "consumable" && item.heal > 0 ? item.quantity : 0), 0); }
  getPotionCount() { return this.getHealthPotionCount(); }
  consumeItem(container, index) { const item = this.getSlotData(container, index); if (!item || item.kind !== "consumable") return; if (item.heal && this.player.hp >= this.player.maxHp) { this.setTip(`${item.name} cannot be used while your health is full.`); return; } if (this.player.potionCooldown > 0) { this.setTip("Your potion is still cooling down."); return; } if (item.heal) { const startingHp = this.player.hp; this.player.hp = Math.min(this.player.maxHp, this.player.hp + item.heal); const restored = Math.ceil(this.player.hp - startingHp); this.setTip(`${item.name} restored ${restored} HP.`); this.floaters.push({ x: this.player.x, y: this.player.y - 24, text: `+${restored}`, color: "#78e69e", life: 0.9 }); } if (item.strength) { this.potionEffects.strength = item.duration; this.setTip(`${item.name} active for ${item.duration} seconds.`); } if (item.speedBonus) { this.potionEffects.speed = item.duration; this.setTip(`${item.name} active for ${item.duration} seconds.`); } item.quantity -= 1; if (item.quantity <= 0) this.setSlotData(container, index, null); this.player.potionCooldown = 0.7; this.applyEquipment(); this.burst(this.player.x, this.player.y, "#78e69e", 16); this.persist(); this.playSound(520, 0.08); }

  getGearTier(room = this.floor) { if (room >= 21) return "mythic"; if (room >= 16) return "diamond"; if (room >= 11) return "golden"; if (room >= 6) return "iron"; return room >= 2 ? "stone" : "wooden"; }
  getChestTier() { if (this.floor >= 21) return "Legendary"; if (this.floor >= 16) return "Epic"; if (this.floor >= 11) return "Rare"; return this.floor >= 6 ? "Rare" : "Common"; }
  makeEquipmentForTier(tier, category = "weapon") { const armorTier = tier === "wooden" || tier === "stone" ? "leather" : tier; const id = category === "weapon" ? `${tier}-sword` : `${armorTier}-${["helmet", "chestplate", "leggings", "boots"][this.randomInt(4)]}`; return makeItem(id); }
  generateChestLoot() { const tier = this.getGearTier(this.floor); const loot = [this.makeEquipmentForTier(tier, this.random() < 0.65 ? "weapon" : "armor"), makeItem("coin-pouch", 12 + this.floor * 4), makeItem(this.floor >= 11 ? "large-potion" : "small-potion")]; if (this.floor >= 6) loot.push(this.makeEquipmentForTier(tier, "armor")); if (this.floor >= 16) loot.push(makeItem("arcane-dust", 3)); return loot.filter(Boolean); }

  addAchievement(name) { if (!this.save.achievements.includes(name)) this.save.achievements.push(name); }

  applyEquipment() {
    if (!this.player || !this.save.inventory) return;
    const equipment = this.save.inventory.equipment;
    const defense = EQUIPMENT_SLOTS.filter((slot) => slot !== "weapon").reduce((sum, slot) => sum + (equipment[slot]?.defense || 0), 0);
    const bootsBonus = equipment.boots?.speedBonus || 0;
    this.player.baseDamage = equipment.weapon?.damage || 10;
    this.player.damage = this.player.baseDamage + (this.potionEffects.strength > 0 ? 8 : 0);
    this.player.damageReduction = clamp(defense / 100, 0, 0.45);
    this.player.maxHp = 100 + Math.floor(defense * 0.8);
    this.player.speed = this.player.baseSpeed * (1 + bootsBonus + (this.potionEffects.speed > 0 ? 0.28 : 0));
    this.player.hp = Math.min(this.player.hp, this.player.maxHp);
  }

  persist() {
    if (Array.isArray(this.chests)) this.chests.forEach((chest) => { if (chest.id) this.save.chestStates[chest.id] = { opened: Boolean(chest.opened), contents: Array.isArray(chest.contents) ? chest.contents : [] }; });
    this.save.inventory.selectedHotbar = clamp(integer(this.save.inventory.selectedHotbar), 0, HOTBAR_SIZE - 1);
    this.save = normalizeSave(this.save);
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)); } catch { /* gameplay continues in memory */ }
    this.updateHud(); this.renderInventory(); if (this.state === "chest") this.renderChestPanel();
  }

  dispatchProgress(progress = getProgress(), leveledUp = false) { window.dispatchEvent(new CustomEvent(XP_EVENT, { detail: { progress, leveledUp } })); }

  updateHud() {
    if (!this.player) return;
    const livingEnemies = this.enemies.filter((enemy) => !enemy.dead).length;
    const cleared = this.roomCleared;
    this.healthBar.style.width = `${(this.player.hp / this.player.maxHp) * 100}%`;
    this.healthValue.textContent = `${Math.ceil(this.player.hp)} / ${this.player.maxHp}`;
    this.floorValue.textContent = this.floor;
    this.coinsValue.textContent = this.save.coins;
    this.levelValue.textContent = getProgress().level;
    this.energyBar.style.width = `${this.player.energy}%`;
    this.potionsValue.textContent = this.getPotionCount();
    this.renderHotbar();
    if (this.roomTitle) this.roomTitle.textContent = this.roomSpec?.title || `Room ${this.floor}`;
    if (this.roomObjective) this.roomObjective.textContent = cleared ? "Exit unlocked · press E at the blue door" : this.roomSpec?.objective || "Defeat every wave";
    if (this.roomWave) this.roomWave.textContent = cleared ? "ROOM CLEARED" : `WAVE ${Math.max(1, this.currentWave)} / ${this.roomWaves.length} · ${livingEnemies} ${livingEnemies === 1 ? "ENEMY" : "ENEMIES"}`;
  }

  updateSettingsUI() { this.soundToggle.checked = !this.save.settings.muted; }
  showHud() { this.hud.hidden = false; this.updateHud(); }
  hideHud() { this.hud.hidden = true; }

  showOnly(panel) {
    this.resetGameplayInput();
    this.hideInteractionPrompt();
    const panels = { start: this.startPanel, question: this.questionPanel, pause: this.pausePanel, result: this.resultPanel, inventory: this.inventoryPanel, chest: this.chestPanel, settings: this.settingsPanel };
    Object.values(panels).forEach((element) => { if (element) element.hidden = true; });
    this.overlay.hidden = !panel;
    if (panel && panels[panel]) panels[panel].hidden = false;
    if (panel === "start") { this.hideHud(); this.save = loadSave(); this.updateSettingsUI(); this.saveNote.textContent = `Highest room: ${this.save.highestFloor} · ${this.save.coins} coins · saved in this browser`; }
    if (panel === "inventory") this.renderInventory();
  }

  setTip(message) { this.tutorialTip.textContent = message; }

  handleKeyDown(event) {
    if (event.code === "Escape") {
      if (this.state === "inventory") this.closeModal();
      else if (this.state === "chest") this.closeChest();
      else this.togglePause();
      return;
    }
    if (event.code === "KeyE" && this.state === "inventory") { this.closeModal(); return; }
    if (event.code === "KeyE" && this.state === "chest") { this.closeChest(); return; }
    if (this.state !== "playing") return;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(event.code)) event.preventDefault();
    if (event.repeat && ["Space", "KeyE", "KeyQ", "KeyP"].includes(event.code)) return;
    if (MOVEMENT_CODES.has(event.code)) {
      this.keys.add(event.code);
      this.updateMovementIntent();
      return;
    }
    if (event.code.startsWith("Digit") && Number(event.code.slice(5)) >= 1 && Number(event.code.slice(5)) <= 9) { this.selectHotbar(Number(event.code.slice(5)) - 1); return; }
    if (event.code === "Space") this.attack();
    if (event.code === "KeyE") {
      const nearby = this.getNearestInteraction();
      const lockedExit = this.exit && !this.exit.unlocked && distance(this.exit, this.player) < 78;
      if (nearby || lockedExit) this.interact();
      else this.openInventory();
    }
    if (event.code === "KeyQ") this.special();
    if (event.code === "KeyP") this.usePotion();
  }

  handleKeyUp(event) {
    this.keys.delete(event.code);
    if (MOVEMENT_CODES.has(event.code) && this.state === "playing") this.updateMovementIntent();
  }

  burst(x, y, color, count) { for (let index = 0; index < count; index += 1) { const angle = Math.random() * Math.PI * 2; const speed = 25 + Math.random() * 115; this.particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, size: 2 + Math.random() * 3, color, life: 0.35 + Math.random() * 0.5 }); } }

  playSound(frequency, duration) {
    if (this.save.settings.muted) return;
    try { this.audioContext ||= new AudioContext(); const oscillator = this.audioContext.createOscillator(); const gain = this.audioContext.createGain(); oscillator.frequency.value = frequency; oscillator.type = "triangle"; gain.gain.setValueAtTime(0.035, this.audioContext.currentTime); gain.gain.exponentialRampToValueAtTime(0.001, this.audioContext.currentTime + duration); oscillator.connect(gain).connect(this.audioContext.destination); oscillator.start(); oscillator.stop(this.audioContext.currentTime + duration); } catch { /* audio is optional */ }
  }

  theme() { return THEMES[(this.floor - 1) % THEMES.length]; }

  drawMenuBackdrop() {
    const { ctx } = this; const theme = THEMES[0]; ctx.clearRect(0, 0, this.canvas.width, this.canvas.height); const gradient = ctx.createLinearGradient(0, 0, this.canvas.width, this.canvas.height); gradient.addColorStop(0, "#1e3158"); gradient.addColorStop(1, "#46386c"); ctx.fillStyle = gradient; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height); for (let x = 0; x < this.canvas.width; x += TILE) for (let y = 0; y < this.canvas.height; y += TILE) { ctx.fillStyle = (x / TILE + y / TILE) % 2 ? "#304363" : "#34496c"; ctx.fillRect(x, y, TILE - 1, TILE - 1); } ctx.fillStyle = "#ffd45e"; ctx.beginPath(); ctx.arc(250, 205, 26, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = "#d8e7fa"; ctx.beginPath(); ctx.arc(630, 260, 36, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = theme.edge; ctx.fillRect(0, 0, this.canvas.width, 12); ctx.fillRect(0, this.canvas.height - 12, this.canvas.width, 12);
  }

  draw() {
    if (!this.player || !this.world.length) { this.drawMenuBackdrop(); return; }
    const { ctx } = this; const theme = this.theme(); ctx.clearRect(0, 0, this.canvas.width, this.canvas.height); ctx.save(); const shakeX = this.shake ? (Math.random() - 0.5) * this.shake * 18 : 0; const shakeY = this.shake ? (Math.random() - 0.5) * this.shake * 18 : 0; ctx.translate(-this.camera.x + shakeX, -this.camera.y + shakeY); this.drawWorld(theme); ctx.restore();
    if (this.transition) {
      const alpha = this.transition.phase === "out" ? this.transition.progress : this.transition.progress;
      ctx.fillStyle = `rgba(11, 17, 38, ${clamp(alpha, 0, 1)})`;
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      if (alpha > 0.35) { ctx.fillStyle = "#fff1bf"; ctx.font = "900 22px Trebuchet MS"; ctx.textAlign = "center"; ctx.fillText(`ROOM ${this.transition.targetFloor}`, this.canvas.width / 2, this.canvas.height / 2); }
    }
    if (this.roomClearFlash > 0 && !this.transition) {
      const fade = clamp(this.roomClearFlash > 1.6 ? (2.2 - this.roomClearFlash) * 5 : this.roomClearFlash * 3, 0, 1);
      ctx.save(); ctx.globalAlpha = fade; ctx.fillStyle = "rgba(20, 27, 59, 0.86)"; ctx.fillRect(this.canvas.width / 2 - 190, 46, 380, 70); ctx.strokeStyle = "#ffe17b"; ctx.lineWidth = 2; ctx.strokeRect(this.canvas.width / 2 - 190, 46, 380, 70); ctx.fillStyle = "#fff1bf"; ctx.font = "900 25px Trebuchet MS"; ctx.textAlign = "center"; ctx.fillText("ROOM CLEARED!", this.canvas.width / 2, 77); ctx.fillStyle = "#b9d6ff"; ctx.font = "700 13px Trebuchet MS"; ctx.fillText("The exit door is now unlocked", this.canvas.width / 2, 99); ctx.restore();
    }
  }

  drawWorld(theme) {
    const { ctx } = this; ctx.fillStyle = theme.wall; ctx.fillRect(0, 0, WORLD_COLS * TILE, WORLD_ROWS * TILE);
    const left = Math.max(0, Math.floor(this.camera.x / TILE) - 1); const right = Math.min(WORLD_COLS, Math.ceil((this.camera.x + this.canvas.width) / TILE) + 1); const top = Math.max(0, Math.floor(this.camera.y / TILE) - 1); const bottom = Math.min(WORLD_ROWS, Math.ceil((this.camera.y + this.canvas.height) / TILE) + 1);
    for (let y = top; y < bottom; y += 1) for (let x = left; x < right; x += 1) { if (this.world[y][x] === 0) { ctx.fillStyle = (x + y) % 2 ? theme.tile : theme.tileAlt; ctx.fillRect(x * TILE, y * TILE, TILE - 1, TILE - 1); ctx.fillStyle = "rgba(255,255,255,0.04)"; ctx.fillRect(x * TILE + 4, y * TILE + 4, TILE - 9, 2); } else { ctx.fillStyle = theme.wall; ctx.fillRect(x * TILE, y * TILE, TILE, TILE); ctx.fillStyle = theme.edge; ctx.fillRect(x * TILE + 2, y * TILE + 2, TILE - 4, 3); ctx.fillStyle = "rgba(0,0,0,0.18)"; ctx.fillRect(x * TILE + 2, y * TILE + TILE - 7, TILE - 4, 5); } }
    this.drawTorches(theme); this.drawObstacles(theme); this.drawHazards(); this.drawDoors(theme); this.chests.forEach((chest) => this.drawChest(chest, theme)); this.shrines.forEach((shrine) => this.drawShrine(shrine, theme)); this.loot.forEach((item) => this.drawLoot(item, theme)); this.telegraphs.forEach((item) => this.drawTelegraph(item)); this.projectiles.forEach((item) => this.drawProjectile(item)); this.enemies.forEach((enemy) => this.drawEnemy(enemy)); this.drawPlayer(); this.particles.forEach((particle) => { this.ctx.globalAlpha = clamp(particle.life * 2, 0, 1); this.ctx.fillStyle = particle.color; this.ctx.beginPath(); this.ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2); this.ctx.fill(); this.ctx.globalAlpha = 1; }); this.floaters.forEach((floater) => { this.ctx.globalAlpha = clamp(floater.life * 2, 0, 1); this.ctx.fillStyle = floater.color; this.ctx.font = "900 14px Trebuchet MS"; this.ctx.textAlign = "center"; this.ctx.fillText(floater.text, floater.x, floater.y); this.ctx.globalAlpha = 1; });
  }

  drawTorches(theme) { for (const room of this.rooms) { const points = [{ x: room.x * TILE + 18, y: room.y * TILE + 20 }, { x: (room.x + room.width - 1) * TILE + 30, y: room.y * TILE + 20 }, { x: room.x * TILE + 18, y: (room.y + room.height - 1) * TILE + 26 }, { x: (room.x + room.width - 1) * TILE + 30, y: (room.y + room.height - 1) * TILE + 26 }]; points.forEach((point) => { this.ctx.fillStyle = "#4a2e35"; this.ctx.fillRect(point.x - 3, point.y, 6, 21); this.ctx.fillStyle = theme.accent; this.ctx.shadowColor = theme.glow; this.ctx.shadowBlur = 16; this.ctx.beginPath(); this.ctx.arc(point.x, point.y - 3, 6, 0, Math.PI * 2); this.ctx.fill(); this.ctx.shadowBlur = 0; }); } }
  drawObstacles(theme) { for (const obstacle of this.obstacles) { const ctx = this.ctx; ctx.fillStyle = "#202d4b"; ctx.fillRect(obstacle.x, obstacle.y, obstacle.width, obstacle.height); ctx.fillStyle = theme.edge; ctx.fillRect(obstacle.x + 4, obstacle.y + 4, obstacle.width - 8, 6); ctx.fillStyle = "rgba(0,0,0,0.2)"; ctx.fillRect(obstacle.x + 5, obstacle.y + obstacle.height - 9, obstacle.width - 10, 5); ctx.strokeStyle = "rgba(255,255,255,0.12)"; ctx.lineWidth = 2; ctx.strokeRect(obstacle.x + 2, obstacle.y + 2, obstacle.width - 4, obstacle.height - 4); } }
  drawHazards() { for (const hazard of this.hazards) { const ctx = this.ctx; ctx.globalAlpha = 0.45 + Math.sin(performance.now() / 260) * 0.08; ctx.fillStyle = "#ff9b61"; ctx.shadowColor = "#ff6f61"; ctx.shadowBlur = 16; ctx.beginPath(); ctx.arc(hazard.x, hazard.y, hazard.radius, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; ctx.shadowBlur = 0; ctx.strokeStyle = "#ffd071"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(hazard.x, hazard.y, hazard.radius - 4, 0, Math.PI * 2); ctx.stroke(); } }
  drawDoors(theme) { const ctx = this.ctx; if (!this.entrance || !this.exit) return; ctx.save(); ctx.translate(this.entrance.x, this.entrance.y); ctx.fillStyle = "#4c5b76"; ctx.fillRect(-13, -27, 26, 54); ctx.fillStyle = "#18243d"; ctx.fillRect(-8, -20, 16, 40); ctx.fillStyle = "#8ca2c6"; ctx.fillRect(-20, 25, 40, 5); ctx.restore(); this.drawExit(theme); }
  drawChest(chest, theme) { const ctx = this.ctx; ctx.save(); ctx.translate(chest.x, chest.y); ctx.fillStyle = chest.opened ? "#765f59" : "#b56d36"; ctx.fillRect(-18, -12, 36, 25); ctx.fillStyle = chest.opened ? "#574952" : theme.accent; ctx.fillRect(-20, -15, 40, 9); ctx.fillStyle = "#fff0a5"; ctx.fillRect(-3, -4, 6, 8); ctx.restore(); }
  drawShrine(shrine, theme) { const ctx = this.ctx; ctx.save(); ctx.translate(shrine.x, shrine.y); ctx.globalAlpha = shrine.used ? 0.4 : 1; ctx.fillStyle = theme.glow; ctx.shadowColor = theme.glow; ctx.shadowBlur = 19; ctx.beginPath(); ctx.moveTo(0, -22); ctx.lineTo(18, 9); ctx.lineTo(0, 22); ctx.lineTo(-18, 9); ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
  drawExit(theme) { const ctx = this.ctx; if (!this.exit) return; const pulse = this.exit.unlocked ? 1 + Math.sin(performance.now() / 280) * 0.08 : 1; ctx.save(); ctx.translate(this.exit.x, this.exit.y); ctx.scale(pulse, pulse); ctx.strokeStyle = this.exit.unlocked ? theme.glow : "#71809e"; ctx.lineWidth = 5; ctx.shadowColor = this.exit.unlocked ? theme.glow : "transparent"; ctx.shadowBlur = this.exit.unlocked ? 20 : 0; ctx.beginPath(); ctx.arc(0, 0, 27, 0, Math.PI * 2); ctx.stroke(); ctx.shadowBlur = 0; ctx.fillStyle = this.exit.unlocked ? "rgba(128,200,255,0.28)" : "rgba(78,91,120,0.42)"; ctx.beginPath(); ctx.arc(0, 0, 22, 0, Math.PI * 2); ctx.fill(); if (!this.exit.unlocked) { ctx.strokeStyle = "#d8e2f1"; ctx.lineWidth = 4; ctx.strokeRect(-8, -2, 16, 14); ctx.fillStyle = "#d8e2f1"; ctx.fillRect(-3, -10, 6, 10); } else { ctx.fillStyle = "#fff1a9"; ctx.font = "900 12px Trebuchet MS"; ctx.textAlign = "center"; ctx.fillText("EXIT", 0, 4); } ctx.restore(); }
  drawLoot(item, theme) { const ctx = this.ctx; ctx.save(); const bob = item.age ? Math.sin(item.age * 5) * 3 : 0; ctx.translate(item.x, item.y - bob); const reward = item.type === "room-reward"; const lootItem = item.item || (item.type === "coin" ? { id: "coin-pouch", rarity: "Common", quantity: item.amount } : null); const color = lootItem ? (RARITY[lootItem.rarity]?.color || "#fff") : reward ? "#8ed5ff" : "#ffd45e"; ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = lootItem && ["Rare", "Epic", "Legendary"].includes(lootItem.rarity) ? 18 : 12; ctx.beginPath(); ctx.arc(0, 0, lootItem ? 12 : reward ? 12 : 8, 0, Math.PI * 2); ctx.fill(); if (lootItem) drawItemIcon(ctx, lootItem, 0, 0, 25); if (lootItem?.quantity > 1) { ctx.fillStyle = "#fff"; ctx.font = "900 10px Trebuchet MS"; ctx.textAlign = "center"; ctx.fillText(lootItem.quantity, 14, 14); } if (reward || ["Epic", "Legendary"].includes(lootItem?.rarity)) { ctx.strokeStyle = "#fff1a9"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 17 + Math.sin(performance.now() / 240) * 2, 0, Math.PI * 2); ctx.stroke(); } ctx.shadowBlur = 0; ctx.restore(); }
  drawTelegraph(item) { const ctx = this.ctx; ctx.globalAlpha = 0.3 + Math.sin(item.life * 18) * 0.13; ctx.fillStyle = "#ff6c7e"; ctx.beginPath(); ctx.arc(item.x, item.y, item.radius, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; ctx.strokeStyle = "#ffb1a9"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(item.x, item.y, item.radius * (1.1 - item.life * 0.1), 0, Math.PI * 2); ctx.stroke(); }
  drawProjectile(item) { const ctx = this.ctx; ctx.fillStyle = item.color; ctx.shadowColor = item.color; ctx.shadowBlur = 12; ctx.beginPath(); ctx.arc(item.x, item.y, item.radius, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0; }

  drawCharacterSprite(key, x, y, height, options = {}) {
    const asset = this.characterAssets?.[key];
    if (!asset?.ready || !asset.crop) return false;
    const crop = asset.crop;
    const displayHeight = height * (options.scale || 1);
    const displayWidth = displayHeight * crop.sw / crop.sh;
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x, y + (options.bob || 0));
    if (options.skewX) ctx.transform(1, 0, options.skewX, 1, 0, 0);
    ctx.scale(options.flipX ? -1 : 1, 1);
    ctx.globalAlpha = options.alpha ?? 1;
    ctx.drawImage(asset.image, crop.sx, crop.sy, crop.sw, crop.sh, -displayWidth / 2, -displayHeight / 2, displayWidth, displayHeight);
    ctx.restore();
    return true;
  }

  drawEnemy(enemy) {
    if (enemy.dead) return;
    const spriteKey = enemy.boss ? "boss" : enemy.type;
    const sprite = CHARACTER_ASSET_CONFIG[spriteKey];
    if (!sprite) return;
    let bob = 0;
    let animationScale = 1;
    if (enemy.type === "slime") {
      bob = Math.abs(Math.sin(enemy.phase * 6)) * 1.5;
      animationScale = 1 + Math.sin(enemy.phase * 6) * 0.035;
    } else if (enemy.type === "skeleton") {
      bob = Math.sin(enemy.phase * 7) * 1.3;
    } else if (enemy.type === "goblin") {
      bob = Math.sin(enemy.phase * 11) * 2;
    } else if (enemy.type === "mage") {
      bob = Math.sin(enemy.phase * 2.4) * 3;
    } else if (enemy.boss) {
      bob = Math.sin(enemy.phase * 1.5) * 1.2;
    }
    const displayHeight = sprite.height * sprite.scale * animationScale;
    const alpha = enemy.hitFlash > 0 ? 0.55 : 1;
    if (!this.drawCharacterSprite(spriteKey, enemy.x, enemy.y, displayHeight, { bob, alpha })) return;

    const ctx = this.ctx;
    const width = enemy.boss ? 78 : 42;
    const barY = enemy.y + bob - displayHeight / 2 - 10;
    ctx.fillStyle = "rgba(12,18,31,0.75)";
    ctx.fillRect(enemy.x - width / 2, barY, width, 5);
    ctx.fillStyle = enemy.boss ? "#ff967b" : "#73e19a";
    ctx.fillRect(enemy.x - width / 2, barY, width * clamp(enemy.hp / enemy.maxHp, 0, 1), 5);
    if (enemy.boss) {
      ctx.fillStyle = "#fff1c2";
      ctx.font = "900 12px Trebuchet MS";
      ctx.textAlign = "center";
      ctx.fillText(enemy.name, enemy.x, barY - 7);
    }
  }

  drawPlayer() {
    const blink = this.player.invulnerable > 0 && Math.floor(this.player.invulnerable * 12) % 2 === 0;
    if (blink) return;
    const attacking = this.player.attackTimer > 0;
    const attackDirection = attacking
      ? (this.player.attackSwingVector || this.player.attackVector || { x: 1, y: 0 })
      : (this.player.attackVector || this.player.attackSwingVector || { x: 1, y: 0 });
    const attackProgress = attacking ? clamp(this.player.attackElapsed / ATTACK_TOTAL_DURATION, 0, 1) : 0;
    let forwardOffset = 0;
    if (attacking) {
      forwardOffset = attackProgress < 0.38
        ? 5 * easeOutCubic(attackProgress / 0.38)
        : 5 * (1 - easeInOutCubic((attackProgress - 0.38) / 0.62));
    }
    const moving = Boolean(this.player.movementVector);
    const bob = moving ? Math.sin(this.animationTime * 10) * 2.2 : Math.sin(this.animationTime * 2.4) * 1;
    const breathing = moving ? 1 : 1 + Math.sin(this.animationTime * 2.4) * 0.018;
    const bodyX = this.player.x + attackDirection.x * forwardOffset;
    const bodyY = this.player.y + attackDirection.y * forwardOffset;
    const bodyLean = attacking ? -attackDirection.x * 0.055 : 0;
    const swordPose = { bodyX, bodyY, bob, bodyScale: breathing, bodyLean };
    const swordBehindBody = attackDirection.y < -0.35;

    // The upward-facing blade belongs behind the hero. Every other direction is
    // drawn in front, but all directions use the same hand anchor and body pose.
    if (swordBehindBody) this.drawSword(attackDirection, swordPose);
    this.drawCharacterSprite("player", bodyX, bodyY, CHARACTER_ASSET_CONFIG.player.height * breathing, { bob, flipX: this.player.visualFacing === "left", skewX: bodyLean });
    if (!swordBehindBody) this.drawSword(attackDirection, swordPose);
  }

  drawSlashTrail(handX, handY, direction, swingOffset, elapsed, weapon) {
    if (elapsed < ATTACK_WINDUP_DURATION || elapsed > ATTACK_WINDUP_DURATION + ATTACK_SLASH_DURATION) return;
    const slashProgress = clamp((elapsed - ATTACK_WINDUP_DURATION) / ATTACK_SLASH_DURATION, 0, 1);
    const rarityColor = { Common: "#e8f2ff", Uncommon: "#7fe2ac", Rare: "#5aa6ff", Epic: "#ad7af5", Legendary: "#ffc94e" }[weapon?.rarity] || "#ffe16b";
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(handX, handY);
    ctx.rotate(Math.atan2(direction.y, direction.x));
    ctx.globalAlpha = 0.34 * (1 - slashProgress * 0.5);
    ctx.strokeStyle = rarityColor;
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(0, 0, 38, swingOffset - 0.9, swingOffset - 0.08);
    ctx.stroke();
    ctx.globalAlpha *= 0.48;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 47, swingOffset - 0.72, swingOffset - 0.12);
    ctx.stroke();
    ctx.restore();
  }

  drawSwordFallback(ctx, weapon) {
    const swordColor = { Common: "#e8f2ff", Uncommon: "#7fe2ac", Rare: "#5aa6ff", Epic: "#ad7af5", Legendary: "#ffc94e" }[weapon?.rarity] || "#e8f2ff";
    ctx.strokeStyle = swordColor;
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-37, -37);
    ctx.stroke();
    ctx.strokeStyle = "#a9bce2";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-2, 2);
    ctx.lineTo(5, -5);
    ctx.stroke();
  }

  getSwordHandAnchor(direction) {
    const horizontal = direction.x > 0.35 ? "right" : direction.x < -0.35 ? "left" : "";
    const vertical = direction.y < -0.35 ? "up" : direction.y > 0.35 ? "down" : "";
    const side = horizontal || (this.player.visualFacing === "left" ? "left" : "right");
    const key = vertical && horizontal ? `${vertical}-${horizontal}` : vertical || side;
    const anchor = SWORD_HAND_ANCHORS[key] || SWORD_HAND_ANCHORS[side];
    return { ...anchor, x: horizontal ? anchor.x : Math.abs(anchor.x) * (side === "left" ? -1 : 1) };
  }

  getSwordHandPosition(direction, pose) {
    const anchor = this.getSwordHandAnchor(direction);
    const bodyScale = pose.bodyScale || 1;
    const bodyLean = pose.bodyLean || 0;
    return {
      x: pose.bodyX + (anchor.x + bodyLean * anchor.y) * bodyScale,
      y: pose.bodyY + (pose.bob || 0) + anchor.y * bodyScale,
    };
  }

  drawSword(direction, pose = { bodyX: this.player.x, bodyY: this.player.y }) {
    const ctx = this.ctx;
    const attacking = this.player.attackTimer > 0;
    const elapsed = this.player.attackElapsed;
    const baseAngle = Math.atan2(direction.y, direction.x);
    let swingOffset = 0;
    if (attacking) {
      if (elapsed < ATTACK_WINDUP_DURATION) {
        swingOffset = -0.82 * easeOutCubic(elapsed / ATTACK_WINDUP_DURATION);
      } else if (elapsed < ATTACK_WINDUP_DURATION + ATTACK_SLASH_DURATION) {
        const slashProgress = (elapsed - ATTACK_WINDUP_DURATION) / ATTACK_SLASH_DURATION;
        swingOffset = -0.82 + ATTACK_SLASH_ANGLE * easeInOutCubic(slashProgress);
      } else {
        const returnProgress = clamp((elapsed - ATTACK_WINDUP_DURATION - ATTACK_SLASH_DURATION) / (ATTACK_TOTAL_DURATION - ATTACK_WINDUP_DURATION - ATTACK_SLASH_DURATION), 0, 1);
        swingOffset = (-0.82 + ATTACK_SLASH_ANGLE) * (1 - easeOutCubic(returnProgress));
      }
    }
    const { x: handX, y: handY } = this.getSwordHandPosition(direction, pose);
    const weapon = this.save.inventory?.equipment?.weapon || { id: "wooden-sword", rarity: "Common" };

    if (attacking) this.drawSlashTrail(handX, handY, direction, swingOffset, elapsed, weapon);
    ctx.save();
    ctx.translate(handX, handY);
    ctx.rotate(baseAngle + Math.PI * 0.75 + swingOffset);
    // The SVG sword grip is near the lower-right of its 48px viewBox. Its draw
    // center is offset so that the grip, rather than the icon center, sits at
    // the hand anchor and remains the rotation pivot for every swing.
    if (!drawItemIcon(ctx, weapon, SWORD_ICON_HAND_CENTER.x, SWORD_ICON_HAND_CENTER.y, SWORD_ICON_SIZE)) this.drawSwordFallback(ctx, weapon);
    ctx.restore();
  }
}
