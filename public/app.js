import { getProgress, getSampleSets, getStudySets, recordCorrectAnswer, recordGamePlayed, saveStudySet } from "./storage.js";
import { DungeonQuest } from "./dungeon-quest.js";
import { BrainRunner } from "./brain-runner.js";

const form = document.querySelector("#builder-form");
const notesInput = document.querySelector("#notes");
const notesFileInput = document.querySelector("#notes-file");
const uploadZone = document.querySelector("#upload-zone");
const fileStatus = document.querySelector("#file-status");
const styleInput = document.querySelector("#game-style");
const generateButton = document.querySelector("#generate-button");
const thinkingState = document.querySelector("#thinking-state");
const formMessage = document.querySelector("#form-message");
const resultsPanel = document.querySelector("#results-panel");
const gameTitle = document.querySelector("#game-title");
const gameTagline = document.querySelector("#game-tagline");
const questionsList = document.querySelector("#questions-list");
const scorePill = document.querySelector("#score-pill");
const progressBar = document.querySelector("#progress-bar");
const libraryList = document.querySelector("#library-list");
const newGameButton = document.querySelector("#new-game-button");
const headerPlayerLevel = document.querySelector("#header-player-level");
const playerLevelBadge = document.querySelector("#player-level-badge");
const playerLevel = document.querySelector("#player-level");
const playerXpBar = document.querySelector("#player-xp-bar");
const playerXp = document.querySelector("#player-xp");
const gamesPlayed = document.querySelector("#games-played");
const correctAnswers = document.querySelector("#correct-answers");
const levelUpToast = document.querySelector("#level-up-toast");
const levelUpCopy = document.querySelector("#level-up-copy");
const levelUpDismiss = document.querySelector(".level-up-dismiss");

let currentScore = 0;
let answeredCount = 0;
let totalQuestions = 0;
let gameSessionCounted = false;
let levelUpTimer;

function setMessage(message = "") {
  formMessage.textContent = message;
}

function updateProgressUI(progress = getProgress()) {
  const xpIntoLevel = progress.totalXp % 100;
  const nextLevelXp = 100 - xpIntoLevel;
  headerPlayerLevel.textContent = `Lv. ${progress.level}`;
  playerLevelBadge.textContent = progress.level;
  playerLevel.textContent = `Level ${progress.level}`;
  playerXp.textContent = `${xpIntoLevel} / 100 XP`;
  playerXpBar.style.width = `${xpIntoLevel}%`;
  gamesPlayed.textContent = progress.gamesPlayed;
  correctAnswers.textContent = progress.correctAnswers;
  playerXpBar.setAttribute("aria-label", `${xpIntoLevel} XP toward Level ${progress.level + 1}; ${nextLevelXp} XP to go`);
}

function showLevelUp(level) {
  if (!levelUpToast) return;
  levelUpCopy.textContent = `You reached Level ${level}. Keep the streak going!`;
  levelUpToast.hidden = false;
  levelUpToast.classList.remove("is-visible");
  requestAnimationFrame(() => levelUpToast.classList.add("is-visible"));
  window.clearTimeout(levelUpTimer);
  levelUpTimer = window.setTimeout(() => {
    levelUpToast.classList.remove("is-visible");
    window.setTimeout(() => { levelUpToast.hidden = true; }, 250);
  }, 4200);
}

function renderLibrary() {
  const sets = getStudySets();
  libraryList.innerHTML = "";
  sets.slice(0, 4).forEach((set, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "library-item";
    button.dataset.setId = set.id;
    button.innerHTML = `
      <span class="item-icon">${index % 2 ? "✦" : "↗"}</span>
      <span class="library-item-text"><strong>${escapeHtml(set.title || "Study game")}</strong><small>${escapeHtml(set.goal || "Saved notes")}</small></span>
    `;
    libraryList.appendChild(button);
  });
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function fillSample(sampleId) {
  const sample = getSampleSets().find((item) => item.id === sampleId);
  if (!sample) return;
  notesInput.value = sample.notes;
  styleInput.value = sample.gameStyle;
  fileStatus.textContent = "Sample notes loaded";
  notesInput.focus();
  setMessage("Sample loaded — edit it or build the game as-is.");
}

async function loadNotesFile(file) {
  if (!file) return;
  const fileName = file.name.toLowerCase();
  const supported = fileName.endsWith(".txt") || fileName.endsWith(".md") || fileName.endsWith(".text") || file.type === "text/plain" || file.type === "text/markdown";
  if (!supported) {
    fileStatus.textContent = "Please choose a TXT or MD file.";
    setMessage("Quibly can read TXT and MD notes files for now.");
    return;
  }

  try {
    const text = (await file.text()).trim();
    if (!text) {
      fileStatus.textContent = "That file is empty.";
      setMessage("Choose a notes file with a little text in it.");
      return;
    }
    if (text.length > 24000) {
      fileStatus.textContent = "That file is too large for Version 1.";
      setMessage("Please choose a notes file under 24,000 characters.");
      return;
    }
    notesInput.value = text;
    fileStatus.textContent = `Loaded ${file.name}`;
    setMessage("Notes loaded — press Build my game to make the quiz.");
    notesInput.focus();
  } catch {
    fileStatus.textContent = "Could not read that file.";
    setMessage("Quibly could not read the file. Try a TXT or MD file.");
  }
}

function updateScore() {
  scorePill.textContent = `${currentScore} / ${totalQuestions * 10} XP`;
  const progress = totalQuestions ? (answeredCount / totalQuestions) * 100 : 0;
  progressBar.style.width = `${progress}%`;
}

function renderGame(game) {
  currentScore = 0;
  answeredCount = 0;
  totalQuestions = Array.isArray(game.questions) ? game.questions.length : 0;
  gameSessionCounted = false;
  gameTitle.textContent = game.title || "Your study game";
  gameTagline.textContent = game.tagline || "A quick round made from your notes.";
  questionsList.innerHTML = "";

  if (!totalQuestions) {
    const raw = document.createElement("div");
    raw.className = "raw-game";
    raw.textContent = game.raw || "The AI made a game, but it needs another look. Try again.";
    questionsList.appendChild(raw);
    updateScore();
    resultsPanel.hidden = false;
    resultsPanel.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }

  game.questions.forEach((question, index) => {
    const card = document.createElement("article");
    card.className = "question-card";
    const options = Array.isArray(question.options) ? question.options : [];
    card.innerHTML = `
      <span class="question-number">Round ${String(index + 1).padStart(2, "0")}</span>
      <h3>${escapeHtml(question.question || "What do you remember?")}</h3>
      <div class="options"></div>
      <p class="question-feedback" aria-live="polite"></p>
      <p class="challenge-line"><strong>Bonus:</strong> ${escapeHtml(question.challenge || "Say the answer in your own words.")}</p>
    `;
    const optionsBox = card.querySelector(".options");
    const feedback = card.querySelector(".question-feedback");
    const answer = String(question.answer || "").trim();
    options.forEach((option) => {
      const optionButton = document.createElement("button");
      optionButton.type = "button";
      optionButton.className = "option-button";
      optionButton.textContent = option;
      optionButton.addEventListener("click", () => {
        if (card.dataset.answered) return;
        card.dataset.answered = "true";
        if (!gameSessionCounted) {
          updateProgressUI(recordGamePlayed());
          gameSessionCounted = true;
        }
        answeredCount += 1;
        const isCorrect = option.trim().toLowerCase() === answer.toLowerCase();
        if (isCorrect) {
          currentScore += 10;
          const result = recordCorrectAnswer();
          updateProgressUI(result.progress);
          if (result.leveledUp) showLevelUp(result.progress.level);
          optionButton.classList.add("correct");
          feedback.textContent = `Correct! ${question.explanation || "That matches your notes."}`;
        } else {
          optionButton.classList.add("incorrect");
          feedback.textContent = `Good try. The answer is ${answer}. ${question.explanation || "Check your notes and keep going."}`;
          [...optionsBox.children].find((button) => button.textContent.trim().toLowerCase() === answer.toLowerCase())?.classList.add("correct");
        }
        [...optionsBox.children].forEach((button) => { button.disabled = true; });
        updateScore();
      });
      optionsBox.appendChild(optionButton);
    });
    questionsList.appendChild(card);
  });

  updateScore();
  resultsPanel.hidden = false;
  resultsPanel.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function createGame(event) {
  event.preventDefault();
  setMessage("");
  const notes = notesInput.value.trim();
  if (notes.length < 12) {
    setMessage("Add a few lines of notes first so Quibly can build a game.");
    notesInput.focus();
    return;
  }

  generateButton.disabled = true;
  generateButton.hidden = true;
  thinkingState.hidden = false;
  resultsPanel.hidden = true;

  try {
    const response = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notes, gameStyle: styleInput.value }),
    });
    const data = await response.json();
    if (!response.ok || data.error) throw new Error(data.error || "The game could not be made.");
    renderGame(data.game);
    saveStudySet({
      id: `game-${Date.now()}`,
      title: data.game.title || "Your study game",
      goal: "Saved notes",
      notes,
      gameStyle: styleInput.value,
      game: data.game,
    });
    renderLibrary();
    setMessage("Saved in this browser.");
  } catch (error) {
    setMessage(error.message || "Please check the OpenAI key in .env and try again.");
  } finally {
    generateButton.disabled = false;
    generateButton.hidden = false;
    thinkingState.hidden = true;
  }
}

function loadSavedGame(setId) {
  const saved = getStudySets().find((item) => item.id === setId);
  if (!saved) return;
  notesInput.value = saved.notes || "";
  styleInput.value = saved.gameStyle || "Quick quiz";
  if (saved.game) {
    renderGame(saved.game);
    setMessage("Loaded from this browser.");
  } else {
    setMessage("Notes loaded — press Build my game when you are ready.");
    notesInput.focus();
  }
}

document.querySelectorAll("[data-sample]").forEach((button) => {
  button.addEventListener("click", () => fillSample(button.dataset.sample));
});

notesFileInput.addEventListener("change", () => loadNotesFile(notesFileInput.files?.[0]));
uploadZone.addEventListener("dragover", (event) => {
  event.preventDefault();
  uploadZone.classList.add("is-dragging");
});
uploadZone.addEventListener("dragleave", () => uploadZone.classList.remove("is-dragging"));
uploadZone.addEventListener("drop", (event) => {
  event.preventDefault();
  uploadZone.classList.remove("is-dragging");
  loadNotesFile(event.dataTransfer.files?.[0]);
});

libraryList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-set-id]");
  if (button) loadSavedGame(button.dataset.setId);
});

newGameButton.addEventListener("click", () => {
  resultsPanel.hidden = true;
  notesInput.focus();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

levelUpDismiss.addEventListener("click", () => {
  window.clearTimeout(levelUpTimer);
  levelUpToast.classList.remove("is-visible");
  window.setTimeout(() => { levelUpToast.hidden = true; }, 250);
});

document.querySelectorAll("[data-nav-link]").forEach((link) => {
  link.addEventListener("click", () => {
    document.querySelectorAll("[data-nav-link]").forEach((item) => item.classList.toggle("is-active", item === link));
  });
});

document.querySelectorAll("[data-game-style]").forEach((button) => {
  button.addEventListener("click", () => {
    styleInput.value = button.dataset.gameStyle;
    document.querySelectorAll("[data-game-style]").forEach((item) => item.classList.toggle("is-selected", item === button));
    document.querySelector("#create-section").scrollIntoView({ behavior: "smooth", block: "start" });
    setMessage(`${styleInput.value} selected — add notes to build your round.`);
    notesInput.focus({ preventScroll: true });
  });
});

form.addEventListener("submit", createGame);
window.addEventListener("quibly:progress-changed", (event) => {
  const detail = event.detail || {};
  updateProgressUI(detail.progress || getProgress());
  if (detail.leveledUp) showLevelUp(detail.progress.level);
});

const dungeonQuest = new DungeonQuest({
  shell: document.querySelector("#dungeon-section"),
  stage: document.querySelector("#dungeon-stage"),
  canvas: document.querySelector("#dungeon-canvas"),
  interactPrompt: document.querySelector("#dungeon-interact-prompt"),
  rewardToastStack: document.querySelector("#dungeon-reward-toast-stack"),
  itemTooltipPopup: document.querySelector("#dungeon-item-tooltip"),
  overlay: document.querySelector("#dungeon-overlay"),
  hud: document.querySelector("#dungeon-hud"),
  startPanel: document.querySelector("#dungeon-start-panel"),
  questionPanel: document.querySelector("#dungeon-question-panel"),
  pausePanel: document.querySelector("#dungeon-pause-panel"),
  resultPanel: document.querySelector("#dungeon-result-panel"),
  inventoryPanel: document.querySelector("#dungeon-inventory-panel"),
  chestPanel: document.querySelector("#dungeon-chest-panel"),
  settingsPanel: document.querySelector("#dungeon-settings-panel"),
  studySetSelect: document.querySelector("#dungeon-study-set"),
  startButton: document.querySelector("#dungeon-start-button"),
  tutorialButton: document.querySelector("#dungeon-tutorial-button"),
  backButton: document.querySelector("#dungeon-back-button"),
  pauseButton: document.querySelector("#dungeon-pause-button"),
  resumeButton: document.querySelector("#dungeon-resume-button"),
  settingsButton: document.querySelector("#dungeon-settings-button"),
  quitButton: document.querySelector("#dungeon-quit-button"),
  inventoryButton: document.querySelector("#dungeon-inventory-button"),
  inventoryClose: document.querySelector("#dungeon-inventory-close"),
  settingsClose: document.querySelector("#dungeon-settings-close"),
  resultButton: document.querySelector("#dungeon-result-button"),
  soundToggle: document.querySelector("#dungeon-sound-toggle"),
  questionContext: document.querySelector("#dungeon-question-context"),
  questionTitle: document.querySelector("#dungeon-question-title"),
  questionText: document.querySelector("#dungeon-question-text"),
  options: document.querySelector("#dungeon-options"),
  questionFeedback: document.querySelector("#dungeon-question-feedback"),
  questionContinue: document.querySelector("#dungeon-question-continue"),
  resultKicker: document.querySelector("#dungeon-result-kicker"),
  resultTitle: document.querySelector("#dungeon-result-title"),
  resultCopy: document.querySelector("#dungeon-result-copy"),
  rewardSummary: document.querySelector("#dungeon-reward-summary"),
  resultEmblem: document.querySelector("#dungeon-result-emblem"),
  saveNote: document.querySelector("#dungeon-save-note"),
  tutorialTip: document.querySelector("#dungeon-tutorial-tip"),
  healthBar: document.querySelector("#dungeon-health-bar"),
  healthValue: document.querySelector("#dungeon-health-value"),
  floorValue: document.querySelector("#dungeon-floor-value"),
  roomTitle: document.querySelector("#dungeon-room-title"),
  roomObjective: document.querySelector("#dungeon-room-objective"),
  roomWave: document.querySelector("#dungeon-room-wave"),
  coinsValue: document.querySelector("#dungeon-coins-value"),
  levelValue: document.querySelector("#dungeon-level-value"),
  energyBar: document.querySelector("#dungeon-energy-bar"),
  potionsValue: document.querySelector("#dungeon-potions-value"),
  potionUseList: document.querySelector("#dungeon-potion-use-list"),
  inventoryStats: document.querySelector("#dungeon-inventory-stats"),
  inventoryGrid: document.querySelector("#dungeon-inventory-grid"),
  inventoryHotbar: document.querySelector("#dungeon-inventory-hotbar"),
  equipmentSlots: document.querySelector("#dungeon-equipment-slots"),
  equipmentPreview: document.querySelector("#dungeon-equipment-preview"),
  inventoryTooltip: document.querySelector("#dungeon-inventory-tooltip"),
  chestSlots: document.querySelector("#dungeon-chest-slots"),
  chestInventoryGrid: document.querySelector("#dungeon-chest-inventory-grid"),
  chestHotbar: document.querySelector("#dungeon-chest-hotbar"),
  chestTooltip: document.querySelector("#dungeon-chest-tooltip"),
  chestTitle: document.querySelector("#dungeon-chest-title"),
  chestClose: document.querySelector("#dungeon-chest-close"),
  chestDone: document.querySelector("#dungeon-chest-done"),
  takeAllButton: document.querySelector("#dungeon-take-all"),
  quickEquipButton: document.querySelector("#dungeon-quick-equip"),
  sortInventoryButton: document.querySelector("#dungeon-sort-inventory"),
  discardItemButton: document.querySelector("#dungeon-discard-item"),
  hotbar: document.querySelector("#dungeon-hotbar"),
  achievementList: document.querySelector("#dungeon-achievement-list"),
});

document.querySelector("[data-launch-dungeon]")?.addEventListener("click", () => dungeonQuest.open());

const brainRunner = new BrainRunner({
  shell: document.querySelector("#brain-runner-section"),
  stage: document.querySelector("#brain-runner-stage"),
  canvas: document.querySelector("#brain-runner-canvas"),
  overlay: document.querySelector("#brain-runner-overlay"),
  hud: document.querySelector("#brain-runner-hud"),
  controlsPanel: document.querySelector("#brain-runner-controls"),
  menuPanel: document.querySelector("#brain-runner-menu-panel"),
  questionPanel: document.querySelector("#brain-runner-question-panel"),
  pausePanel: document.querySelector("#brain-runner-pause-panel"),
  deathPanel: document.querySelector("#brain-runner-death-panel"),
  studySetSelect: document.querySelector("#brain-runner-study-set"),
  startButton: document.querySelector("#brain-runner-start-button"),
  resumeButton: document.querySelector("#brain-runner-resume-button"),
  pauseButton: document.querySelector("#brain-runner-pause-button"),
  menuButton: document.querySelector("#brain-runner-menu-button"),
  quitButton: document.querySelector("#brain-runner-quit-button"),
  continueButton: document.querySelector("#brain-runner-continue-button"),
  restartButton: document.querySelector("#brain-runner-restart-button"),
  sfxVolume: document.querySelector("#brain-runner-sfx-volume"),
  musicVolume: document.querySelector("#brain-runner-music-volume"),
  questionText: document.querySelector("#brain-runner-question-text"),
  questionOptions: document.querySelector("#brain-runner-question-options"),
  questionFeedback: document.querySelector("#brain-runner-question-feedback"),
  questionCountdown: document.querySelector("#brain-runner-question-countdown"),
  deathTitle: document.querySelector("#brain-runner-death-title"),
  deathCopy: document.querySelector("#brain-runner-death-copy"),
  deathStats: document.querySelector("#brain-runner-death-stats"),
  toastStack: document.querySelector("#brain-runner-toast-stack"),
  hudScore: document.querySelector("#runner-hud-score"),
  hudHighScore: document.querySelector("#runner-hud-high-score"),
  hudDistance: document.querySelector("#runner-hud-distance"),
  hudBiome: document.querySelector("#runner-hud-biome"),
  hudCoins: document.querySelector("#runner-hud-coins"),
  hudStreak: document.querySelector("#runner-hud-streak"),
  menuHighScore: document.querySelector("#runner-menu-high-score"),
  menuDistance: document.querySelector("#runner-menu-distance"),
  menuAccuracy: document.querySelector("#runner-menu-accuracy"),
  menuRuns: document.querySelector("#runner-menu-runs"),
  menuStudySet: document.querySelector("#brain-runner-menu-study"),
  menuMessage: document.querySelector("#brain-runner-menu-message"),
});

document.querySelector("[data-launch-brain-runner]")?.addEventListener("click", () => brainRunner.launch());
updateProgressUI();
renderLibrary();
