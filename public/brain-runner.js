import { getStudySets, recordCorrectAnswer, recordGamePlayed } from "./storage.js";

const SAVE_KEY = "quibly.brainRunner.v1";
const WIDTH = 960;
const HEIGHT = 540;
const GROUND_Y = 430;
const GRAVITY = 1680;
const RUNNER_WIDTH = 34;
const RUNNER_HEIGHT = 56;
const RUNNER_SLIDE_HEIGHT = 24;
const CHECKPOINT_METERS = 500;
const QUESTION_MIN_SECONDS = 20;
const QUESTION_MAX_SECONDS = 30;

const JUMP_POSES = {
  running: {
    head: [0, -43], body: [0, -35, 36, 29, 0],
    arms: [[-13, -32, -22, -19], [13, -32, 22, -19]],
    legs: [[-7, -17, -9, -8, -9, 0], [7, -17, 9, -8, 9, 0]],
  },
  preparation: {
    head: [0, -41], body: [0, -33, 36, 29, -0.02],
    arms: [[-13, -30, -21, -17], [13, -30, 21, -17]],
    legs: [[-7, -8, -12, -1, -9, 0], [7, -8, 12, -1, 9, 0]],
  },
  takeoff: {
    head: [0, -45], body: [0, -37, 36, 29, -0.06],
    arms: [[-13, -32, -19, -44], [13, -32, 19, -44]],
    legs: [[-7, -10, -14, -3, -6, 0], [7, -10, 14, -3, 6, 0]],
  },
  midair: {
    head: [0, -47], body: [0, -39, 36, 29, -0.04],
    arms: [[-13, -34, -21, -47], [13, -34, 21, -47]],
    legs: [[-7, -11, -17, -4, -8, 0], [7, -11, 17, -4, 26, -1]],
  },
  "double-jump": {
    head: [0, -48], body: [0, -40, 36, 29, -0.1],
    arms: [[-13, -35, -21, -52], [13, -35, 22, -52]],
    legs: [[-7, -11, -19, -18, -27, -8], [7, -11, 17, -5, 29, -1]],
  },
  falling: {
    head: [0, -45], body: [0, -37, 36, 29, 0],
    arms: [[-13, -32, -22, -24], [13, -32, 22, -24]],
    legs: [[-7, -9, -8, -1, -8, 0], [7, -9, 8, -1, 8, 0]],
  },
  landing: {
    head: [0, -40], body: [0, -32, 36, 29, 0.02],
    arms: [[-13, -28, -23, -19], [13, -28, 23, -19]],
    legs: [[-7, -7, -14, -1, -11, 0], [7, -7, 14, -1, 11, 0]],
  },
};

const BIOMES = [
  { name: "Grassland", from: 0, sky: ["#73cfff", "#e9fbff"], ground: "#62c978", groundDark: "#36965c", accent: "#ffe16d" },
  { name: "Desert", from: 500, sky: ["#ffc16b", "#fff0b6"], ground: "#e7b45b", groundDark: "#b97835", accent: "#fff1a1" },
  { name: "Snow Mountains", from: 1000, sky: ["#91d8ee", "#edf9ff"], ground: "#d9eef6", groundDark: "#83b9d4", accent: "#ffffff" },
  { name: "Crystal Caverns", from: 2500, sky: ["#6354b8", "#1d2354"], ground: "#7669d8", groundDark: "#413b91", accent: "#9ff5ff" },
  { name: "Lava Kingdom", from: 5000, sky: ["#8d3a48", "#25182e"], ground: "#a94e46", groundDark: "#5d2937", accent: "#ffd05d" },
];

const DEFAULT_SAVE = {
  version: 1,
  highScore: 0,
  farthestDistance: 0,
  totalCoins: 0,
  totalQuestions: 0,
  totalCorrect: 0,
  longestStreak: 0,
  totalRuns: 0,
  totalPlaytime: 0,
  sfxVolume: 0.55,
  musicVolume: 0.25,
  lastStudySetId: "",
  latestCheckpoint: null,
};

function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
function lerp(first, second, amount) { return first + (second - first) * amount; }
function shuffle(items, random = Math.random) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [result[index], result[swap]] = [result[swap], result[index]];
  }
  return result;
}

function loadSave() {
  try {
    const stored = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
    if (!stored || typeof stored !== "object") return { ...DEFAULT_SAVE };
    return {
      ...DEFAULT_SAVE,
      ...stored,
      highScore: Math.max(0, Number(stored.highScore) || 0),
      farthestDistance: Math.max(0, Number(stored.farthestDistance) || 0),
      totalCoins: Math.max(0, Number(stored.totalCoins) || 0),
      totalQuestions: Math.max(0, Number(stored.totalQuestions) || 0),
      totalCorrect: Math.max(0, Number(stored.totalCorrect) || 0),
      longestStreak: Math.max(0, Number(stored.longestStreak) || 0),
      totalRuns: Math.max(0, Number(stored.totalRuns) || 0),
      totalPlaytime: Math.max(0, Number(stored.totalPlaytime) || 0),
      sfxVolume: clamp(Number(stored.sfxVolume) || DEFAULT_SAVE.sfxVolume, 0, 1),
      musicVolume: clamp(Number(stored.musicVolume) || DEFAULT_SAVE.musicVolume, 0, 1),
    };
  } catch {
    return { ...DEFAULT_SAVE };
  }
}

function saveData(data) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); } catch { /* The run still works in memory. */ }
}

function choiceText(choice) {
  if (choice && typeof choice === "object") return String(choice.text ?? choice.answer ?? choice.value ?? "");
  return String(choice ?? "");
}

function normalizeQuestion(item, index) {
  const questionId = `runner-question-${index}`;
  const answer = String(item.answer ?? "").trim();
  const rawOptions = Array.isArray(item.options) ? item.options : [];
  const choices = [];
  const seen = new Set();
  let correctAnswerId = "";
  rawOptions.forEach((rawOption, optionIndex) => {
    const text = choiceText(rawOption).trim();
    const normalized = text.toLowerCase();
    if (!text || seen.has(normalized)) return;
    seen.add(normalized);
    const isCorrect = !correctAnswerId && normalized === answer.toLowerCase();
    const id = isCorrect ? `${questionId}-correct` : `${questionId}-choice-${optionIndex}`;
    choices.push({ id, text });
    if (isCorrect) correctAnswerId = id;
  });
  if (!correctAnswerId && answer) {
    correctAnswerId = `${questionId}-correct`;
    choices.push({ id: correctAnswerId, text: answer });
  }
  while (choices.length < 2) choices.push({ id: `${questionId}-fallback-${choices.length}`, text: "Review your notes and try again." });
  return {
    id: questionId,
    question: String(item.question || "What do you remember from your notes?"),
    explanation: String(item.explanation || "That answer is supported by your study set."),
    choices,
    correctAnswerId,
  };
}

function readQuestions(studySet) {
  const generated = studySet?.game?.questions;
  if (Array.isArray(generated) && generated.length) return generated.filter((item) => item && item.question && item.answer).map(normalizeQuestion);
  const sentences = String(studySet?.notes || "").split(/(?<=[.!?])\s+/).map((sentence) => sentence.trim()).filter((sentence) => sentence.length > 18);
  const facts = sentences.length ? sentences : ["Review the key ideas from your study notes."];
  return facts.slice(0, 8).map((fact, index) => {
    const distractors = facts.filter((_, factIndex) => factIndex !== index).slice(0, 2);
    while (distractors.length < 2) distractors.push("That idea is not in this study set.");
    return normalizeQuestion({
      question: "Which statement is found in your notes?",
      answer: fact,
      options: [fact, ...distractors],
      explanation: "That sentence comes directly from the selected study set.",
    }, index);
  });
}

function escapeHtml(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
}

export class BrainRunner {
  constructor(elements) {
    Object.assign(this, elements);
    this.canvas.width = WIDTH;
    this.canvas.height = HEIGHT;
    this.ctx = this.canvas.getContext("2d");
    this.save = loadSave();
    this.state = "menu";
    this.animationFrame = null;
    this.lastTime = 0;
    this.animationTime = 0;
    this.keys = new Set();
    this.questionDeck = [];
    this.questions = [];
    this.currentQuestion = null;
    this.questionAnswered = false;
    this.questionResumeAt = 0;
    this.questionTimer = QUESTION_MIN_SECONDS;
    this.seed = 1;
    this.platforms = [];
    this.obstacles = [];
    this.coins = [];
    this.particles = [];
    this.checkpoints = [];
    this.generatedTo = 0;
    this.cameraX = 0;
    this.nextCheckpointX = CHECKPOINT_METERS * 10;
    this.runCoins = 0;
    this.runCorrect = 0;
    this.runQuestions = 0;
    this.runStreak = 0;
    this.runScore = 0;
    this.runElapsed = 0;
    this.runStartTime = 0;
    this.lastCheckpointX = 0;
    this.slideDustTimer = 0;
    this.player = null;
    this.bindEvents();
    this.populateStudySets();
    this.renderStats();
    this.showPanel("menu");
    this.draw();
  }

  bindEvents() {
    this.onKeyDown = (event) => this.handleKeyDown(event);
    this.onKeyUp = (event) => this.handleKeyUp(event);
    window.addEventListener("keydown", this.onKeyDown, true);
    window.addEventListener("keyup", this.onKeyUp, true);
    this.onWindowBlur = () => {
      this.keys.clear();
      this.clearControlHighlights();
      if (this.state === "playing") this.pause();
    };
    window.addEventListener("blur", this.onWindowBlur);
    this.startButton.addEventListener("click", () => this.startRun());
    this.resumeButton.addEventListener("click", () => this.resume());
    this.pauseButton.addEventListener("click", () => this.pause());
    this.menuButton.addEventListener("click", () => this.close());
    this.quitButton.addEventListener("click", () => {
      this.persistRunTime();
      this.keys.clear();
      this.state = "menu";
      this.showPanel("menu");
    });
    this.continueButton.addEventListener("click", () => this.continueFromCheckpoint());
    this.restartButton.addEventListener("click", () => this.startRun());
    this.sfxVolume.addEventListener("input", () => { this.save.sfxVolume = Number(this.sfxVolume.value); saveData(this.save); });
    this.musicVolume.addEventListener("input", () => { this.save.musicVolume = Number(this.musicVolume.value); saveData(this.save); });
    this.questionOptions.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-choice-id]");
      if (button) this.answerQuestion(button.dataset.choiceId, button);
    });
    this.studySetSelect.addEventListener("change", () => {
      this.save.lastStudySetId = this.studySetSelect.value;
      this.menuStudySet.textContent = this.studySetSelect.options[this.studySetSelect.selectedIndex]?.textContent || "Choose a study set";
      saveData(this.save);
    });
  }

  populateStudySets() {
    const sets = getStudySets();
    this.studySetSelect.innerHTML = "";
    sets.forEach((set) => {
      const option = document.createElement("option");
      option.value = set.id;
      option.textContent = set.title || "Study set";
      this.studySetSelect.appendChild(option);
    });
    if (this.save.lastStudySetId && sets.some((set) => set.id === this.save.lastStudySetId)) this.studySetSelect.value = this.save.lastStudySetId;
    this.menuStudySet.textContent = this.studySetSelect.options[this.studySetSelect.selectedIndex]?.textContent || "Choose a study set";
  }

  open() {
    this.shell.hidden = false;
    this.populateStudySets();
    this.renderStats();
    this.showPanel("menu");
    this.startLoop();
    this.shell.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  launch() {
    if (!this.shell.hidden && this.state === "playing") return;
    try {
      this.open();
      this.startRun();
    } catch (error) {
      console.error("Brain Runner failed to launch", error);
      this.state = "menu";
      this.keys.clear();
      this.cancelLoop();
      this.shell.hidden = false;
      this.hud.hidden = true;
      this.showPanel("menu");
      this.menuMessage.textContent = "Brain Runner could not start. Please choose a study set and try again.";
    }
  }

  close() {
    this.persistRunTime();
    this.keys.clear();
    this.state = "menu";
    this.cancelLoop();
    this.shell.hidden = true;
    this.hud.hidden = true;
    this.controlsPanel.hidden = true;
    this.overlay.hidden = true;
  }

  startLoop() {
    if (this.animationFrame !== null) return;
    this.lastTime = performance.now();
    const frame = (time) => {
      this.animationFrame = requestAnimationFrame(frame);
      const delta = Math.min(0.033, Math.max(0, (time - this.lastTime) / 1000));
      this.lastTime = time;
      this.update(delta);
      this.draw();
    };
    this.animationFrame = requestAnimationFrame(frame);
  }

  cancelLoop() {
    if (this.animationFrame !== null) cancelAnimationFrame(this.animationFrame);
    this.animationFrame = null;
  }

  handleKeyDown(event) {
    if (this.shell.hidden) return;
    this.setControlKeyActive(event.code, true);
    if (event.code === "Escape") {
      event.preventDefault();
      if (this.state === "playing") this.pause();
      else if (this.state === "paused") this.resume();
      return;
    }
    if (this.state !== "playing") return;
    if (event.code === "Space" || event.code === "KeyW" || event.code === "ArrowUp") {
      event.preventDefault();
      if (!event.repeat) this.player.jumpBuffer = 0.14;
    }
    if (event.code === "KeyS" || event.code === "ArrowDown") {
      event.preventDefault();
      this.keys.add(event.code);
    }
  }

  handleKeyUp(event) {
    this.keys.delete(event.code);
    this.setControlKeyActive(event.code, false);
  }

  setControlKeyActive(code, active) {
    if (!this.controlsPanel) return;
    this.controlsPanel.querySelectorAll("[data-key]").forEach((key) => {
      if (key.dataset.key === code) key.classList.toggle("is-active", active);
    });
  }

  clearControlHighlights() {
    if (!this.controlsPanel) return;
    this.controlsPanel.querySelectorAll("[data-key].is-active").forEach((key) => key.classList.remove("is-active"));
  }

  pause() {
    if (this.state !== "playing") return;
    this.persistRunTime();
    this.state = "paused";
    this.showPanel("pause");
  }

  resume() {
    if (this.state !== "paused") return;
    this.state = "playing";
    this.hideOverlay();
  }

  startRun() {
    const sets = getStudySets();
    const studySet = sets.find((set) => set.id === this.studySetSelect.value) || sets[0];
    if (!studySet) {
      this.menuMessage.textContent = "Create a study set first, then return here to run.";
      return;
    }
    this.save.lastStudySetId = studySet.id;
    this.save.totalRuns += 1;
    saveData(this.save);
    const progress = recordGamePlayed();
    window.dispatchEvent(new CustomEvent("quibly:progress-changed", { detail: { progress } }));
    this.questions = readQuestions(studySet);
    this.questionDeck = shuffle(this.questions);
    this.seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
    this.runCoins = 0;
    this.runCorrect = 0;
    this.runQuestions = 0;
    this.runStreak = 0;
    this.runScore = 0;
    this.runElapsed = 0;
    this.committedRunTime = 0;
    this.runStartTime = performance.now();
    this.slideDustTimer = 0;
    this.finalScore = 0;
    this.nextCheckpointX = CHECKPOINT_METERS * 10;
    this.lastCheckpointX = 0;
    this.platforms = [];
    this.obstacles = [];
    this.coins = [];
    this.checkpoints = [];
    this.particles = [];
    this.generatedTo = 0;
    this.cameraX = 0;
    this.player = { x: 150, y: GROUND_Y, vy: 0, width: RUNNER_WIDTH, height: RUNNER_HEIGHT, grounded: true, coyote: 0.12, jumpBuffer: 0, doubleJumpUsed: false, slide: false, slideTarget: false, slideBlend: 0, jumpPose: "running", previousJumpPose: "running", jumpPoseTime: 0, jumpTransition: 1, jumpNumber: 0, landingTimer: 0, invulnerable: 0, hitFlash: 0 };
    this.questionTimer = QUESTION_MIN_SECONDS + Math.random() * (QUESTION_MAX_SECONDS - QUESTION_MIN_SECONDS);
    this.generateAhead();
    this.state = "playing";
    this.hud.hidden = false;
    this.controlsPanel.hidden = false;
    this.clearControlHighlights();
    this.hideOverlay();
    this.canvas.focus();
    this.startLoop();
  }

  update(delta) {
    this.animationTime += delta;
    if (this.state === "playing") this.updateRun(delta);
    if (this.state === "countdown" && performance.now() >= this.questionResumeAt) {
      this.state = "playing";
      this.questionTimer = QUESTION_MIN_SECONDS + Math.random() * (QUESTION_MAX_SECONDS - QUESTION_MIN_SECONDS);
      this.player.invulnerable = 1.2;
      this.hideOverlay();
    }
    this.updateParticles(delta);
    this.updateHud();
  }

  updateRun(delta) {
    this.runElapsed += delta;
    const distance = this.getDistance();
    const difficulty = this.getDifficulty(distance);
    const speed = Math.min(370, 245 + difficulty * 31 + Math.floor(distance / 500) * 7);
    const wasAirborne = !this.player.grounded;
    const previousBottom = this.player.y;
    this.player.x += speed * delta;
    this.player.jumpBuffer = Math.max(0, this.player.jumpBuffer - delta);
    this.player.invulnerable = Math.max(0, this.player.invulnerable - delta);
    this.player.hitFlash = Math.max(0, this.player.hitFlash - delta);
    this.player.vy += GRAVITY * delta;
    this.player.y += this.player.vy * delta;
    this.updatePlatforms(delta);
    this.resolvePlatforms(previousBottom);
    this.updateObstacles(delta);
    this.updateSlideState(delta);
    this.tryJump();
    if (wasAirborne && this.player.grounded && !this.player.jumpBuffer) this.startLandingAnimation();
    this.updateJumpAnimation(delta);
    this.collectCoins();
    this.checkObstacleCollisions();
    this.checkCheckpoint();
    this.generateAhead();
    this.cameraX = Math.max(0, this.player.x - 210);
    this.questionTimer -= delta;
    if (this.questionTimer <= 0) this.openQuestion();
    if (this.player.y > HEIGHT + 90) this.die("You missed the platform.");
  }

  tryJump() {
    if (!this.player.jumpBuffer) return;
    if (this.player.grounded || this.player.coyote > 0) {
      this.player.vy = -625;
      this.player.grounded = false;
      this.player.coyote = 0;
      this.player.slideTarget = false;
      this.player.slide = false;
      this.player.slideBlend = Math.min(this.player.slideBlend, 0.22);
      this.player.jumpNumber = 1;
      this.player.landingTimer = 0;
      this.player.jumpPoseTime = 0;
      this.setJumpPose("preparation");
      this.player.jumpBuffer = 0;
      this.playTone(440, 0.06);
      return;
    }
    if (!this.player.doubleJumpUsed) {
      this.player.vy = -555;
      this.player.doubleJumpUsed = true;
      this.player.jumpNumber = 2;
      this.player.landingTimer = 0;
      this.player.jumpPoseTime = 0;
      this.setJumpPose("double-jump");
      this.player.jumpBuffer = 0;
      this.burst(this.player.x, this.player.y + 2, "#ffffff", 8);
      this.playTone(560, 0.07);
    }
  }

  setJumpPose(pose) {
    const player = this.player;
    if (player.jumpPose === pose) return;
    player.previousJumpPose = player.jumpPose || pose;
    player.jumpPose = pose;
    player.jumpTransition = 0;
  }

  startLandingAnimation() {
    this.player.landingTimer = 0.14;
    this.player.jumpNumber = 0;
    this.player.jumpPoseTime = 0;
    this.setJumpPose("landing");
  }

  updateJumpAnimation(delta) {
    const player = this.player;
    player.jumpPoseTime += delta;
    player.jumpTransition = clamp(player.jumpTransition + delta / 0.07, 0, 1);
    if (player.landingTimer > 0) {
      player.landingTimer = Math.max(0, player.landingTimer - delta);
      if (player.landingTimer === 0) this.setJumpPose(player.slide ? "sliding" : "running");
      return;
    }
    if (!player.grounded) {
      const firstJumpPreparation = player.jumpNumber === 1 && player.jumpPoseTime < 0.06;
      const firstJumpTakeoff = player.jumpNumber === 1 && player.vy < 0 && player.jumpPoseTime < 0.18;
      const doubleJumpKick = player.jumpNumber === 2 && player.jumpPoseTime < 0.14;
      if (firstJumpPreparation) this.setJumpPose("preparation");
      else if (doubleJumpKick) this.setJumpPose("double-jump");
      else if (firstJumpTakeoff) this.setJumpPose("takeoff");
      else if (player.vy < 0) this.setJumpPose("midair");
      else this.setJumpPose("falling");
      return;
    }
    this.setJumpPose(player.slide ? "sliding" : "running");
  }

  updateSlideState(delta) {
    const player = this.player;
    const slideInput = this.keys.has("KeyS") || this.keys.has("ArrowDown");
    const wantsSlide = slideInput && player.grounded;
    const mustStayLow = !wantsSlide && player.slide && !this.canStand();
    player.slideTarget = wantsSlide || mustStayLow;
    const transitionTime = player.slideTarget ? 0.075 : 0.11;
    player.slideBlend = clamp(player.slideBlend + (player.slideTarget ? delta : -delta) / transitionTime, 0, 1);
    player.slide = player.slideTarget || (player.slideBlend > 0.02 && player.grounded);

    if (player.slide && player.grounded) {
      this.slideDustTimer -= delta;
      if (this.slideDustTimer <= 0) {
        this.particles.push({ x: player.x - 19, y: player.y - 3, vx: -22 - Math.random() * 28, vy: -12 - Math.random() * 18, life: 0.32 + Math.random() * 0.18, color: "#fff0c0", size: 2 + Math.random() * 2, behind: true });
        this.particles.push({ x: player.x - 10, y: player.y - 2, vx: -10 - Math.random() * 24, vy: -8 - Math.random() * 15, life: 0.25 + Math.random() * 0.16, color: "#d9f4d0", size: 1.5 + Math.random() * 2, behind: true });
        this.slideDustTimer = 0.085;
      }
    } else {
      this.slideDustTimer = 0;
    }
  }

  canStand() {
    const player = this.player;
    const playerBox = { x: player.x - player.width / 2, y: player.y - RUNNER_HEIGHT, width: player.width, height: RUNNER_HEIGHT };
    return !this.obstacles.some((obstacle) => {
      const box = this.getObstacleBox(obstacle);
      return playerBox.x < box.x + box.width && playerBox.x + playerBox.width > box.x && playerBox.y < box.y + box.height && playerBox.y + playerBox.height > box.y;
    });
  }

  updatePlatforms(delta) {
    this.platforms.forEach((platform) => {
      if (platform.type === "moving") platform.y = platform.baseY + Math.sin(this.animationTime * 1.7 + platform.phase) * 26;
      if (platform.type === "falling" && platform.fallStarted) {
        platform.fallTime += delta;
        platform.y += platform.fallTime * 470 * delta;
      }
    });
  }

  resolvePlatforms(previousBottom) {
    const p = this.player;
    p.grounded = false;
    let landing = null;
    for (const platform of this.platforms) {
      const overlapsX = p.x + p.width / 2 > platform.x && p.x - p.width / 2 < platform.x + platform.width;
      const landingOnTop = p.vy >= 0 && previousBottom <= platform.y + 4 && p.y >= platform.y && overlapsX;
      if (landingOnTop && (!landing || platform.y < landing.y)) landing = platform;
    }
    if (landing) {
      p.y = landing.y;
      p.vy = 0;
      p.grounded = true;
      p.coyote = 0.12;
      p.doubleJumpUsed = false;
      if (landing.type === "falling") landing.fallStarted = true;
    } else {
      p.coyote = Math.max(0, p.coyote - 0.033);
    }
  }

  updateObstacles(delta) {
    this.obstacles.forEach((obstacle) => {
      if (obstacle.type === "swing") obstacle.angle = Math.sin(this.animationTime * 2.4 + obstacle.phase) * 0.55;
      if (obstacle.type === "falling-rock" && !obstacle.armed && this.player.x > obstacle.x - 140) obstacle.armed = true;
      if (obstacle.type === "falling-rock" && obstacle.armed && this.player.x > obstacle.x - 150) {
        obstacle.fallSpeed = Math.min(420, (obstacle.fallSpeed || 0) + delta * 900);
        obstacle.y += obstacle.fallSpeed * delta;
      }
    });
    this.obstacles = this.obstacles.filter((obstacle) => obstacle.x > this.cameraX - 180 && obstacle.y < HEIGHT + 150);
  }

  collectCoins() {
    const p = this.player;
    this.coins.forEach((coin) => {
      if (coin.collected) return;
      if (Math.abs(coin.x - p.x) < 27 && Math.abs(coin.y - (p.y - p.height / 2)) < 34) {
        coin.collected = true;
        this.runCoins += 1;
        this.runScore += 25;
        this.save.totalCoins += 1;
        this.burst(coin.x, coin.y, "#ffe16d", 8);
        this.playTone(740, 0.05);
        saveData(this.save);
      }
    });
    this.coins = this.coins.filter((coin) => !coin.collected && coin.x > this.cameraX - 100);
  }

  getObstacleBox(obstacle) {
    if (obstacle.type === "swing") {
      const length = obstacle.length || 65;
      return { x: obstacle.x + Math.sin(obstacle.angle) * length, y: obstacle.y + Math.cos(obstacle.angle) * length, width: 23, height: 23 };
    }
    return { x: obstacle.x, y: obstacle.y, width: obstacle.width, height: obstacle.height };
  }

  checkObstacleCollisions() {
    const pHeight = this.player.slide ? RUNNER_SLIDE_HEIGHT : RUNNER_HEIGHT;
    const pBox = { x: this.player.x - this.player.width / 2, y: this.player.y - pHeight, width: this.player.width, height: pHeight };
    for (const obstacle of this.obstacles) {
      const box = this.getObstacleBox(obstacle);
      if (pBox.x < box.x + box.width && pBox.x + pBox.width > box.x && pBox.y < box.y + box.height && pBox.y + pBox.height > box.y) {
        this.die(obstacle.type === "barrier" ? "Slide under the low barriers." : "Watch the hazards ahead.");
        return;
      }
    }
  }

  checkCheckpoint() {
    if (this.player.x < this.nextCheckpointX) return;
    const distance = Math.floor(this.nextCheckpointX / 10);
    const checkpoint = { x: this.nextCheckpointX, distance, activated: true };
    this.checkpoints.push(checkpoint);
    this.lastCheckpointX = this.nextCheckpointX;
    this.save.latestCheckpoint = { distance, x: this.lastCheckpointX, score: this.runScore, coins: this.runCoins };
    this.nextCheckpointX += CHECKPOINT_METERS * 10;
    this.burst(checkpoint.x, GROUND_Y - 44, "#9bf5ff", 16);
    this.showToast(`Checkpoint ${distance}m reached`);
    saveData(this.save);
  }

  generateAhead() {
    const target = this.player.x + WIDTH * 2.2;
    if (!this.platforms.length) {
      this.addPlatform(0, GROUND_Y, 1450, 34, "ground");
      this.generatedTo = 1450;
      this.addCoins(300, 1200, GROUND_Y - 58, 100);
    }
    while (this.generatedTo < target) {
      const difficulty = this.getDifficulty(this.generatedTo / 10);
      const gap = this.random() < 0.2 + difficulty * 0.08 ? Math.min(100, 42 + difficulty * 12) : 0;
      const x = this.generatedTo + gap;
      const width = 330 + this.random() * 150;
      const platformType = difficulty > 1.8 && this.random() < 0.16 ? "moving" : difficulty > 1.2 && this.random() < 0.08 ? "falling" : "ground";
      this.addPlatform(x, GROUND_Y, width, 34, platformType);
      this.addCoins(x + 46, x + width - 50, GROUND_Y - 60 - (this.random() < 0.3 ? 44 : 0), 90);
      if (difficulty > 0.15 && this.random() < 0.64) this.addObstacle(x + 135 + this.random() * Math.max(35, width - 235), difficulty);
      if (difficulty > 1.2 && this.random() < 0.28) this.addElevatedPlatform(x + 95, GROUND_Y - 98, 135, difficulty);
      this.generatedTo = x + width;
    }
  }

  addPlatform(x, y, width, height, type = "ground") {
    this.platforms.push({ x, y, baseY: y, width, height, type, phase: this.random() * Math.PI * 2, fallStarted: false, fallTime: 0 });
  }

  addElevatedPlatform(x, y, width, difficulty) {
    const type = difficulty > 2 && this.random() < 0.34 ? "moving" : "normal";
    this.addPlatform(x, y, width, 22, type);
    this.addCoins(x + 25, x + width - 20, y - 34, 78);
  }

  addCoins(start, end, y, spacing) {
    for (let x = start; x <= end; x += spacing) this.coins.push({ x, y, phase: this.random() * Math.PI * 2, collected: false });
  }

  addObstacle(x, difficulty) {
    const types = difficulty > 2.2 ? ["spike", "crate", "boulder", "barrier", "swing", "falling-rock"] : difficulty > 0.9 ? ["spike", "crate", "boulder", "barrier"] : ["spike", "crate"];
    const type = types[Math.floor(this.random() * types.length)];
    const obstacle = { type, x, y: GROUND_Y - 30, width: 32, height: 30, angle: 0, phase: this.random() * Math.PI * 2, length: 55, armed: false };
    if (type === "spike") { obstacle.y = GROUND_Y - 23; obstacle.width = 38; obstacle.height = 23; }
    if (type === "crate") { obstacle.y = GROUND_Y - 42; obstacle.width = 42; obstacle.height = 42; }
    if (type === "boulder") { obstacle.y = GROUND_Y - 32; obstacle.width = 42; obstacle.height = 42; }
    if (type === "barrier") { obstacle.y = GROUND_Y - 72; obstacle.width = 55; obstacle.height = 24; }
    if (type === "swing") { obstacle.x += 28; obstacle.y = GROUND_Y - 145; obstacle.width = 23; obstacle.height = 23; obstacle.armed = true; }
    if (type === "falling-rock") { obstacle.x += 35; obstacle.y = 190; obstacle.width = 28; obstacle.height = 28; obstacle.armed = false; }
    this.obstacles.push(obstacle);
  }

  getDistance() { return Math.max(0, Math.floor((this.player?.x || 0) / 10)); }

  getDifficulty(distance) {
    if (distance < 500) return 0;
    if (distance < 1000) return 1;
    if (distance < 2500) return 2;
    if (distance < 5000) return 3;
    if (distance < 10000) return 4;
    return 5;
  }

  getBiome(distance = this.getDistance()) {
    return [...BIOMES].reverse().find((biome) => distance >= biome.from) || BIOMES[0];
  }

  random() {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 0x100000000;
  }

  openQuestion() {
    if (this.state !== "playing" || !this.questions.length) return;
    if (!this.questionDeck.length) this.questionDeck = shuffle(this.questions);
    const source = this.questionDeck.pop();
    this.currentQuestion = { ...source, choices: shuffle(source.choices) };
    this.questionAnswered = false;
    this.questionText.textContent = this.currentQuestion.question;
    this.questionFeedback.textContent = "Choose the answer you think is right.";
    this.questionCountdown.textContent = "Gameplay paused";
    this.questionOptions.innerHTML = "";
    this.currentQuestion.choices.forEach((choice, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.choiceId = choice.id;
      button.innerHTML = `<span>${String.fromCharCode(65 + index)}</span>${escapeHtml(choice.text)}`;
      this.questionOptions.appendChild(button);
    });
    this.state = "question";
    this.showPanel("question");
  }

  answerQuestion(choiceId, button) {
    if (this.state !== "question" || this.questionAnswered) return;
    this.questionAnswered = true;
    this.runQuestions += 1;
    this.save.totalQuestions += 1;
    const correct = choiceId === this.currentQuestion.correctAnswerId;
    [...this.questionOptions.querySelectorAll("button")].forEach((option) => {
      option.disabled = true;
      if (option.dataset.choiceId === this.currentQuestion.correctAnswerId) option.classList.add("is-correct");
    });
    if (correct) {
      this.runCorrect += 1;
      this.runStreak += 1;
      this.runScore += 100 + this.runStreak * 20;
      this.save.totalCorrect += 1;
      this.save.longestStreak = Math.max(this.save.longestStreak, this.runStreak);
      const result = recordCorrectAnswer();
      window.dispatchEvent(new CustomEvent("quibly:progress-changed", { detail: result }));
      button.classList.add("is-selected-correct");
      this.questionFeedback.textContent = `Correct! +${100 + this.runStreak * 20} score. ${this.currentQuestion.explanation}`;
      this.playTone(780, 0.09);
    } else {
      this.runStreak = 0;
      button.classList.add("is-selected-wrong");
      const correctChoice = this.currentQuestion.choices.find((choice) => choice.id === this.currentQuestion.correctAnswerId);
      this.questionFeedback.textContent = `Not quite — the answer is ${correctChoice?.text || "shown in green"}. ${this.currentQuestion.explanation}`;
      this.playTone(190, 0.1);
    }
    saveData(this.save);
    this.questionResumeAt = performance.now() + 1900;
    this.state = "countdown";
    this.showPanel("question");
    this.updateQuestionCountdown();
  }

  updateQuestionCountdown() {
    if (this.state !== "countdown") return;
    const remaining = Math.max(0, this.questionResumeAt - performance.now());
    this.questionCountdown.textContent = remaining > 0 ? `Resuming in ${Math.ceil(remaining / 1000)}…` : "Go!";
  }

  die(message) {
    if (this.state !== "playing") return;
    this.persistRunTime();
    this.state = "dead";
    this.player.hitFlash = 0.5;
    this.burst(this.player.x, this.player.y - 24, "#ff8b8b", 18);
    const distance = this.getDistance();
    const finalScore = this.runScore + distance;
    const newHighScore = finalScore > this.save.highScore;
    this.finalScore = finalScore;
    this.save.highScore = Math.max(this.save.highScore, finalScore);
    this.save.farthestDistance = Math.max(this.save.farthestDistance, distance);
    this.save.latestCheckpoint = this.lastCheckpointX ? { distance: Math.floor(this.lastCheckpointX / 10), x: this.lastCheckpointX, score: this.runScore, coins: this.runCoins } : null;
    saveData(this.save);
    this.deathTitle.textContent = newHighScore ? "New high score!" : "Run complete";
    this.deathCopy.textContent = `${message} Keep your streak alive and try another route.`;
    this.deathStats.innerHTML = `<span><small>SCORE</small><strong>${finalScore}</strong></span><span><small>DISTANCE</small><strong>${distance}m</strong></span><span><small>ACCURACY</small><strong>${this.runQuestions ? Math.round((this.runCorrect / this.runQuestions) * 100) : 0}%</strong></span>`;
    this.continueButton.disabled = !this.lastCheckpointX;
    this.showPanel("dead");
  }

  continueFromCheckpoint() {
    if (!this.lastCheckpointX) return;
    const platform = this.platforms.find((item) => item.x + item.width > this.lastCheckpointX - 20 && item.x < this.lastCheckpointX + 220) || this.platforms.find((item) => item.type === "ground");
    this.player.x = this.lastCheckpointX + 130;
    this.player.y = platform?.y || GROUND_Y;
    this.player.vy = 0;
    this.player.grounded = true;
    this.player.invulnerable = 2.2;
    this.questionTimer = 12;
    this.state = "playing";
    this.hideOverlay();
  }

  persistRunTime(saveNow = true) {
    if (!this.runStartTime || !this.player) return;
    const uncommittedTime = Math.max(0, this.runElapsed - (this.committedRunTime || 0));
    this.save.totalPlaytime += uncommittedTime;
    this.committedRunTime = this.runElapsed;
    if (saveNow) saveData(this.save);
  }

  updateParticles(delta) {
    this.particles.forEach((particle) => { particle.x += particle.vx * delta; particle.y += particle.vy * delta; particle.vy += 360 * delta; particle.life -= delta; });
    this.particles = this.particles.filter((particle) => particle.life > 0);
  }

  burst(x, y, color, count) {
    for (let index = 0; index < count; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 25 + Math.random() * 100;
      this.particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 30, life: 0.45 + Math.random() * 0.35, color, size: 2 + Math.random() * 3 });
    }
  }

  showToast(message) {
    const toast = document.createElement("div");
    toast.className = "brain-runner-toast";
    toast.textContent = message;
    this.toastStack.appendChild(toast);
    window.setTimeout(() => toast.remove(), 2800);
  }

  playTone(frequency, duration) {
    if (!this.save.sfxVolume) return;
    try {
      this.audioContext ||= new AudioContext();
      const oscillator = this.audioContext.createOscillator();
      const gain = this.audioContext.createGain();
      oscillator.frequency.value = frequency;
      oscillator.type = "triangle";
      gain.gain.setValueAtTime(0.035 * this.save.sfxVolume, this.audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.audioContext.currentTime + duration);
      oscillator.connect(gain).connect(this.audioContext.destination);
      oscillator.start();
      oscillator.stop(this.audioContext.currentTime + duration);
    } catch { /* Audio is optional. */ }
  }

  renderStats() {
    this.menuHighScore.textContent = this.save.highScore;
    this.menuDistance.textContent = `${this.save.farthestDistance}m`;
    this.menuAccuracy.textContent = `${this.save.totalQuestions ? Math.round((this.save.totalCorrect / this.save.totalQuestions) * 100) : 0}%`;
    this.menuRuns.textContent = this.save.totalRuns;
    this.sfxVolume.value = this.save.sfxVolume;
    this.musicVolume.value = this.save.musicVolume;
    this.menuStudySet.textContent = this.studySetSelect?.options[this.studySetSelect.selectedIndex]?.textContent || "Choose a study set";
  }

  updateHud() {
    if (!this.player) return;
    const distance = this.getDistance();
    this.hudScore.textContent = this.state === "dead" ? this.finalScore : this.runScore + distance;
    this.hudHighScore.textContent = this.save.highScore;
    this.hudDistance.textContent = `${distance}m`;
    this.hudBiome.textContent = this.getBiome(distance).name;
    this.hudCoins.textContent = this.runCoins;
    this.hudStreak.textContent = this.runStreak;
    if (this.state === "countdown") this.updateQuestionCountdown();
  }

  showPanel(name) {
    this.overlay.hidden = false;
    this.controlsPanel.hidden = this.shell.hidden || name === "menu";
    [this.menuPanel, this.questionPanel, this.pausePanel, this.deathPanel].forEach((panel) => { panel.hidden = true; });
    const panel = { menu: this.menuPanel, question: this.questionPanel, pause: this.pausePanel, dead: this.deathPanel }[name];
    if (panel) panel.hidden = false;
    this.hud.hidden = name !== "question" && name !== "pause" && name !== "dead" && this.state === "menu";
    if (name === "menu") this.renderStats();
  }

  hideOverlay() {
    this.overlay.hidden = true;
    this.hud.hidden = false;
    this.controlsPanel.hidden = this.shell.hidden || this.state === "menu";
  }

  draw() {
    const biome = this.getBiome(this.getDistance());
    const ctx = this.ctx;
    const gradient = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    gradient.addColorStop(0, biome.sky[0]);
    gradient.addColorStop(1, biome.sky[1]);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    this.drawBackground(biome);
    ctx.save();
    ctx.translate(-this.cameraX, 0);
    this.platforms.filter((platform) => platform.x + platform.width > this.cameraX - 80 && platform.x < this.cameraX + WIDTH + 100).forEach((platform) => this.drawPlatform(platform, biome));
    this.checkpoints.filter((checkpoint) => checkpoint.x > this.cameraX - 80 && checkpoint.x < this.cameraX + WIDTH + 100).forEach((checkpoint) => this.drawCheckpoint(checkpoint, biome));
    this.coins.filter((coin) => coin.x > this.cameraX - 80 && coin.x < this.cameraX + WIDTH + 100).forEach((coin) => this.drawCoin(coin));
    this.obstacles.filter((obstacle) => obstacle.x > this.cameraX - 120 && obstacle.x < this.cameraX + WIDTH + 150).forEach((obstacle) => this.drawObstacle(obstacle, biome));
    this.drawParticles(true);
    if (this.player) this.drawPlayer(biome);
    this.drawParticles(false);
    ctx.restore();
  }

  drawParticles(behind) {
    const ctx = this.ctx;
    this.particles.filter((particle) => Boolean(particle.behind) === behind).forEach((particle) => {
      ctx.globalAlpha = clamp(particle.life * 2, 0, 1);
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    });
  }

  drawBackground(biome) {
    const ctx = this.ctx;
    const distance = this.getDistance();
    const parallax = this.cameraX;
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = biome.accent;
    for (let index = 0; index < 8; index += 1) {
      const x = ((index * 190 - parallax * 0.18) % 1200 + 1200) % 1200 - 120;
      const y = 175 + (index % 3) * 20;
      ctx.beginPath();
      ctx.arc(x, y, 80 + (index % 2) * 35, Math.PI, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 0.26;
    ctx.fillStyle = biome.name === "Lava Kingdom" ? "#25182e" : biome.name === "Crystal Caverns" ? "#2e2b78" : biome.groundDark;
    for (let index = 0; index < 7; index += 1) {
      const x = ((index * 260 - parallax * 0.38) % 1500 + 1500) % 1500 - 240;
      const height = 85 + (index % 3) * 34;
      ctx.beginPath();
      ctx.moveTo(x, GROUND_Y);
      ctx.lineTo(x + 130, GROUND_Y - height);
      ctx.lineTo(x + 270, GROUND_Y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (biome.name === "Grassland") {
      ctx.fillStyle = "rgba(255,255,255,0.7)";
      for (let index = 0; index < 4; index += 1) { const x = ((index * 320 - parallax * 0.12) % 1200 + 1200) % 1200 - 100; this.roundRect(ctx, x, 80 + index % 2 * 70, 82, 18, 9); ctx.fill(); }
    }
    if (biome.name === "Desert") {
      ctx.fillStyle = "rgba(153,89,35,0.4)";
      for (let index = 0; index < 4; index += 1) { const x = ((index * 285 - parallax * 0.25) % 1200 + 1200) % 1200 - 80; ctx.fillRect(x, 310 - index % 2 * 45, 14, 100); ctx.fillRect(x - 15, 320 - index % 2 * 45, 44, 10); }
    }
    if (biome.name === "Snow Mountains") {
      ctx.fillStyle = "rgba(255,255,255,0.68)";
      for (let index = 0; index < 11; index += 1) { const x = ((index * 123 - parallax * 0.22) % 1200 + 1200) % 1200; ctx.beginPath(); ctx.arc(x, 120 + (index % 5) * 34 + Math.sin(this.animationTime + index) * 4, 2.5, 0, Math.PI * 2); ctx.fill(); }
    }
    if (biome.name === "Crystal Caverns") {
      ctx.fillStyle = "rgba(159,245,255,0.5)";
      for (let index = 0; index < 9; index += 1) { const x = ((index * 150 - parallax * 0.36) % 1200 + 1200) % 1200; ctx.beginPath(); ctx.moveTo(x, 280); ctx.lineTo(x + 12, 210 + index % 3 * 17); ctx.lineTo(x + 26, 280); ctx.closePath(); ctx.fill(); }
    }
    if (biome.name === "Lava Kingdom") {
      ctx.fillStyle = "rgba(255,112,75,0.32)";
      for (let index = 0; index < 8; index += 1) { const x = ((index * 170 - parallax * 0.3) % 1200 + 1200) % 1200; ctx.beginPath(); ctx.arc(x, 355 + Math.sin(this.animationTime * 2 + index) * 5, 10 + index % 3 * 4, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.fillStyle = `rgba(18, 39, 68, ${distance > 2500 ? 0.2 : 0.08})`;
    ctx.fillRect(0, GROUND_Y + 34, WIDTH, HEIGHT - GROUND_Y - 34);
  }

  drawPlatform(platform, biome) {
    const ctx = this.ctx;
    ctx.fillStyle = biome.ground;
    this.roundRect(ctx, platform.x, platform.y, platform.width, platform.height, 10);
    ctx.fill();
    ctx.fillStyle = biome.groundDark;
    this.roundRect(ctx, platform.x, platform.y + platform.height - 9, platform.width, 9, 4);
    ctx.fill();
    if (platform.type === "moving") { ctx.fillStyle = biome.accent; ctx.fillRect(platform.x + platform.width / 2 - 17, platform.y - 5, 34, 4); }
    if (platform.type === "falling") { ctx.strokeStyle = biome.accent; ctx.lineWidth = 2; ctx.setLineDash([4, 4]); ctx.strokeRect(platform.x + 4, platform.y + 3, platform.width - 8, platform.height - 6); ctx.setLineDash([]); }
  }

  drawCheckpoint(checkpoint, biome) {
    const ctx = this.ctx;
    ctx.strokeStyle = biome.accent;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(checkpoint.x, GROUND_Y); ctx.lineTo(checkpoint.x, GROUND_Y - 72); ctx.stroke();
    ctx.fillStyle = "#ffcf4d";
    ctx.beginPath(); ctx.moveTo(checkpoint.x + 2, GROUND_Y - 70); ctx.lineTo(checkpoint.x + 42, GROUND_Y - 58); ctx.lineTo(checkpoint.x + 2, GROUND_Y - 45); ctx.closePath(); ctx.fill();
    ctx.fillStyle = biome.accent;
    ctx.globalAlpha = 0.45 + Math.sin(this.animationTime * 4) * 0.2;
    ctx.beginPath(); ctx.arc(checkpoint.x, GROUND_Y - 76, 12, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }

  drawCoin(coin) {
    const ctx = this.ctx;
    const scale = 0.7 + Math.abs(Math.sin(this.animationTime * 4 + coin.phase)) * 0.3;
    ctx.save();
    ctx.translate(coin.x, coin.y);
    ctx.scale(scale, 1);
    ctx.fillStyle = "#ffd54f";
    ctx.shadowColor = "rgba(255,213,79,0.65)";
    ctx.shadowBlur = 9;
    ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#be7b25"; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = "#fff5a8"; ctx.font = "900 10px Arial Rounded MT Bold"; ctx.textAlign = "center"; ctx.fillText("✦", 0, 4);
    ctx.restore();
  }

  drawObstacle(obstacle, biome) {
    const ctx = this.ctx;
    const box = this.getObstacleBox(obstacle);
    if (obstacle.type === "spike") {
      ctx.fillStyle = "#f06b75"; ctx.strokeStyle = "#9f3f5b"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(obstacle.x, GROUND_Y); ctx.lineTo(obstacle.x + obstacle.width / 2, obstacle.y); ctx.lineTo(obstacle.x + obstacle.width, GROUND_Y); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (obstacle.type === "crate") {
      ctx.fillStyle = "#b97948"; ctx.strokeStyle = "#71412f"; ctx.lineWidth = 3; this.roundRect(ctx, obstacle.x, obstacle.y, obstacle.width, obstacle.height, 5); ctx.fill(); ctx.stroke(); ctx.strokeStyle = "#e7b178"; ctx.beginPath(); ctx.moveTo(obstacle.x + 7, obstacle.y + 7); ctx.lineTo(obstacle.x + obstacle.width - 7, obstacle.y + obstacle.height - 7); ctx.moveTo(obstacle.x + obstacle.width - 7, obstacle.y + 7); ctx.lineTo(obstacle.x + 7, obstacle.y + obstacle.height - 7); ctx.stroke();
    } else if (obstacle.type === "boulder") {
      ctx.fillStyle = "#6f788e"; ctx.strokeStyle = "#353c59"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(obstacle.x + 20, obstacle.y + 20, 21, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = "rgba(255,255,255,0.2)"; ctx.beginPath(); ctx.arc(obstacle.x + 13, obstacle.y + 13, 6, 0, Math.PI * 2); ctx.fill();
    } else if (obstacle.type === "barrier") {
      ctx.fillStyle = "#e86f65"; ctx.strokeStyle = "#873f52"; ctx.lineWidth = 3; this.roundRect(ctx, obstacle.x, obstacle.y, obstacle.width, obstacle.height, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = "#ffd16d"; ctx.fillRect(obstacle.x + 8, obstacle.y + 7, obstacle.width - 16, 5);
    } else if (obstacle.type === "swing") {
      ctx.strokeStyle = "rgba(255,255,255,0.5)"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(obstacle.x, obstacle.y); ctx.lineTo(box.x + box.width / 2, box.y + box.height / 2); ctx.stroke(); ctx.fillStyle = "#b79bff"; ctx.strokeStyle = "#392d83"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(box.x + box.width / 2, box.y + box.height / 2, 14, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else {
      ctx.fillStyle = biome.accent; ctx.strokeStyle = "#5d2937"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(obstacle.x + 14, obstacle.y + 14, 15, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  }

  drawPlayer() {
    const ctx = this.ctx;
    const player = this.player;
    const pose = player.jumpPose || "running";
    const slideBlend = clamp(player.slideBlend ?? (player.slide ? 1 : 0), 0, 1);
    const top = player.y - RUNNER_HEIGHT;
    ctx.save();
    ctx.globalAlpha = player.hitFlash > 0 ? 0.6 : 1;
    ctx.fillStyle = "rgba(25,48,82,0.18)";
    ctx.beginPath();
    const shadowWidth = pose === "sliding" ? lerp(25, 31, slideBlend) : player.grounded ? 25 : 20;
    ctx.ellipse(player.x, player.y + 4, shadowWidth, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    if (pose === "sliding") {
      if (slideBlend < 1) {
        ctx.save();
        ctx.globalAlpha = 1 - slideBlend;
        this.drawStandingPlayerPose(top);
        ctx.restore();
      }
      if (slideBlend > 0) {
        ctx.save();
        ctx.globalAlpha = slideBlend;
        this.drawSlidingPlayerPose();
        ctx.restore();
      }
    } else if (pose !== "running" || (player.previousJumpPose !== "running" && player.jumpTransition < 1)) {
      ctx.save();
      this.drawJumpingPlayerPose(pose);
      ctx.restore();
    } else {
      ctx.save();
      this.drawStandingPlayerPose(top);
      ctx.restore();
    }
    ctx.restore();
  }

  mixJumpPose(from, to, amount) {
    const mixArray = (first, second) => first.map((value, index) => lerp(value, second[index], amount));
    return {
      head: mixArray(from.head, to.head),
      body: mixArray(from.body, to.body),
      arms: to.arms.map((arm, index) => mixArray(from.arms[index], arm)),
      legs: to.legs.map((leg, index) => mixArray(from.legs[index], leg)),
    };
  }

  drawJumpingPlayerPose(poseName) {
    const ctx = this.ctx;
    const player = this.player;
    const target = JUMP_POSES[poseName] || JUMP_POSES.midair;
    const source = JUMP_POSES[player.previousJumpPose] || target;
    const transition = clamp(player.jumpTransition, 0, 1);
    const amount = 1 - ((1 - transition) ** 3);
    const pose = this.mixJumpPose(source, target, amount);
    const x = player.x;
    const y = player.y;

    ctx.strokeStyle = "#55365c";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    pose.legs.forEach((leg) => {
      ctx.beginPath();
      ctx.moveTo(x + leg[0], y + leg[1]);
      ctx.lineTo(x + leg[2], y + leg[3]);
      ctx.lineTo(x + leg[4], y + leg[5]);
      ctx.stroke();
    });
    ctx.strokeStyle = "#e8edff";
    ctx.lineWidth = 5;
    pose.legs.forEach((leg) => {
      ctx.beginPath();
      ctx.moveTo(x + leg[4] - 4, y + leg[5]);
      ctx.lineTo(x + leg[4] + 5, y + leg[5]);
      ctx.stroke();
    });
    ctx.strokeStyle = "#55365c";
    ctx.lineWidth = 6;
    pose.arms.forEach((arm) => {
      ctx.beginPath();
      ctx.moveTo(x + arm[0], y + arm[1]);
      ctx.lineTo(x + arm[2], y + arm[3]);
      ctx.stroke();
      ctx.fillStyle = "#ffb36d";
      ctx.beginPath();
      ctx.arc(x + arm[2], y + arm[3], 4, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.save();
    ctx.translate(x + pose.body[0], y + pose.body[1] + pose.body[3] / 2);
    ctx.rotate(pose.body[4]);
    ctx.fillStyle = "#3e78d4";
    ctx.strokeStyle = "#55365c";
    ctx.lineWidth = 4;
    this.roundRect(ctx, -pose.body[2] / 2, -pose.body[3] / 2, pose.body[2], pose.body[3], 11);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    const headX = x + pose.head[0];
    const headY = y + pose.head[1];
    ctx.fillStyle = "#ffb36d";
    ctx.strokeStyle = "#55365c";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(headX, headY, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#69405a";
    ctx.beginPath();
    ctx.arc(headX, headY - 6, 18, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1c3154";
    ctx.beginPath();
    ctx.arc(headX - 6, headY + 1, 2.5, 0, Math.PI * 2);
    ctx.arc(headX + 6, headY + 1, 2.5, 0, Math.PI * 2);
    ctx.fill();
    if (poseName === "double-jump") {
      ctx.strokeStyle = "rgba(255,255,255,0.72)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y + 3, 17, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();
    }
  }

  drawStandingPlayerPose(top) {
    const ctx = this.ctx;
    const running = this.player.grounded && !this.player.slide;
    const phase = this.animationTime * 13;
    const legSwing = running ? Math.sin(phase) * 0.55 : 0;
    const armSwing = running ? Math.sin(phase + Math.PI) * 0.45 : 0;
    ctx.strokeStyle = "#55365c";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(this.player.x - 7, top + 39);
    ctx.lineTo(this.player.x - 9 + Math.sin(legSwing) * 9, this.player.y);
    ctx.moveTo(this.player.x + 7, top + 39);
    ctx.lineTo(this.player.x + 9 - Math.sin(legSwing) * 9, this.player.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(this.player.x - 13, top + 24);
    ctx.lineTo(this.player.x - 22 + Math.sin(armSwing) * 7, top + 37);
    ctx.moveTo(this.player.x + 13, top + 24);
    ctx.lineTo(this.player.x + 22 - Math.sin(armSwing) * 7, top + 37);
    ctx.stroke();
    ctx.fillStyle = "#3e78d4";
    ctx.strokeStyle = "#55365c";
    ctx.lineWidth = 4;
    this.roundRect(ctx, this.player.x - 18, top + 21, 36, 29, 11);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffb36d";
    ctx.beginPath();
    ctx.arc(this.player.x, top + 13, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#69405a";
    ctx.beginPath();
    ctx.arc(this.player.x, top + 7, 18, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1c3154";
    ctx.beginPath();
    ctx.arc(this.player.x - 6, top + 14, 2.5, 0, Math.PI * 2);
    ctx.arc(this.player.x + 6, top + 14, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  drawSlidingPlayerPose() {
    const ctx = this.ctx;
    const x = this.player.x;
    const y = this.player.y;
    ctx.strokeStyle = "#55365c";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    // Legs stay full-sized and bend forward; the pose changes limb positions instead of distorting the body.
    ctx.beginPath();
    ctx.moveTo(x - 3, y - 15);
    ctx.lineTo(x + 8, y - 7);
    ctx.lineTo(x + 26, y - 3);
    ctx.moveTo(x + 7, y - 14);
    ctx.lineTo(x + 19, y - 8);
    ctx.lineTo(x + 39, y - 1);
    ctx.stroke();
    ctx.strokeStyle = "#e8edff";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x + 20, y - 3);
    ctx.lineTo(x + 29, y - 2);
    ctx.moveTo(x + 33, y - 1);
    ctx.lineTo(x + 42, y);
    ctx.stroke();
    // Arms counterbalance the backward lean while the body stays upright as a separate pose.
    ctx.strokeStyle = "#55365c";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(x - 11, y - 22);
    ctx.lineTo(x - 25, y - 13);
    ctx.moveTo(x + 11, y - 21);
    ctx.lineTo(x + 26, y - 29);
    ctx.stroke();
    ctx.fillStyle = "#ffb36d";
    ctx.beginPath();
    ctx.arc(x - 25, y - 13, 4, 0, Math.PI * 2);
    ctx.arc(x + 26, y - 29, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(x + 1, y - 16);
    ctx.rotate(-0.12);
    ctx.fillStyle = "#3e78d4";
    ctx.strokeStyle = "#55365c";
    ctx.lineWidth = 4;
    this.roundRect(ctx, -17, -15, 34, 29, 10);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    const headX = x - 7;
    const headY = y - 32;
    ctx.fillStyle = "#ffb36d";
    ctx.strokeStyle = "#55365c";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(headX, headY, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#69405a";
    ctx.beginPath();
    ctx.arc(headX, headY - 6, 18, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1c3154";
    ctx.beginPath();
    ctx.arc(headX - 6, headY + 1, 2.5, 0, Math.PI * 2);
    ctx.arc(headX + 6, headY + 1, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  roundRect(ctx, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + width, y, x + width, y + height, r); ctx.arcTo(x + width, y + height, x, y + height, r); ctx.arcTo(x, y + height, x, y, r); ctx.arcTo(x, y, x + width, y, r); ctx.closePath();
  }
}
