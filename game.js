(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const levelEl = document.getElementById("level");
  const scoreEl = document.getElementById("score");
  const livesEl = document.getElementById("lives");
  const movesEl = document.getElementById("moves");
  const timerEl = document.getElementById("timer");
  const contamBarEl = document.getElementById("contamination-bar");
  const contamPctEl = document.getElementById("contamination-pct");
  const statusEl = document.getElementById("status-text");
  const resetBtn = document.getElementById("reset-btn");
  const nextBtn = document.getElementById("next-btn");
  const bossBtn = document.getElementById("boss-btn");
  const audioBtn = document.getElementById("audio-btn");
  const menuBtn = document.getElementById("menu-btn");
  const pauseBtn = document.getElementById("pause-btn");
  const mainMenuEl = document.getElementById("main-menu");
  const menuHomeEl = document.getElementById("menu-home");
  const menuPlayBtn = document.getElementById("menu-play");
  const menuLevelsBtn = document.getElementById("menu-levels");
  const menuInstructionsBtn = document.getElementById("menu-instructions");
  const menuSettingsBtn = document.getElementById("menu-settings");
  const menuExitBtn = document.getElementById("menu-exit");
  const menuPanelLevels = document.getElementById("menu-panel-levels");
  const menuPanelInstructions = document.getElementById("menu-panel-instructions");
  const menuPanelSettings = document.getElementById("menu-panel-settings");
  const menuPanelExit = document.getElementById("menu-panel-exit");
  const menuPanelPause = document.getElementById("menu-panel-pause");
  const menuPanelComplete = document.getElementById("menu-panel-complete");
  const menuPanelGameOver = document.getElementById("menu-panel-gameover");
  const menuPanelVictory = document.getElementById("menu-panel-victory");
  const completeStatsEl = document.getElementById("complete-stats");
  const gameoverReasonEl = document.getElementById("gameover-reason");
  const victoryStatsEl = document.getElementById("victory-stats");
  const pauseResumeBtn = document.getElementById("pause-resume-btn");
  const pauseRestartBtn = document.getElementById("pause-restart-btn");
  const completeNextBtn = document.getElementById("complete-next-btn");
  const completeRestartBtn = document.getElementById("complete-restart-btn");
  const gameoverRestartBtn = document.getElementById("gameover-restart-btn");
  const victoryReplayBtn = document.getElementById("victory-replay-btn");
  const settingsAudioToggle = document.getElementById("settings-audio-toggle");
  const puShieldBtn = document.getElementById("pu-shield");
  const puSlowBtn = document.getElementById("pu-slow");
  const puCleanseBtn = document.getElementById("pu-cleanse");
  const puMovesBtn = document.getElementById("pu-moves");
  const puAlignBtn = document.getElementById("pu-align");

  const progressSummaryEl = document.getElementById("progress-summary");

  // --- Persistent Player Progress (Stars, Achievements, Unlocks, Best Score) ---
  const PROGRESS_KEY = "pressed_flora_progress_v1";
  const progress = loadProgress();

  function loadProgress() {
    try {
      const raw = localStorage.getItem(PROGRESS_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {
      // Ignore storage errors
    }
    return {
      unlockedLevel: 1,
      bestScore: 0,
      starsByLevel: {},
      achievements: [],
    };
  }

  function saveProgress() {
    try {
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
    } catch (_) {
      // Ignore storage errors
    }
    refreshProgressUI();
  }

  function unlockAchievement(name) {
    if (!progress.achievements.includes(name)) {
      progress.achievements.push(name);
      saveProgress();
    }
  }

  function refreshProgressUI() {
    const totalStars = Object.values(progress.starsByLevel).reduce((a, b) => a + b, 0);
    if (progressSummaryEl) {
      progressSummaryEl.textContent = `★ ${totalStars}/12 Stars · Unlocked: ${Math.min(4, progress.unlockedLevel)}/4 · Best: ${progress.bestScore} · Badges: ${progress.achievements.length}`;
    }
    document.querySelectorAll("[data-level]").forEach((btn) => {
      const lvl = Number(btn.getAttribute("data-level")) || 1;
      const locked = lvl > progress.unlockedLevel;
      btn.disabled = locked;
      btn.style.opacity = locked ? "0.5" : "1";
      const stars = progress.starsByLevel[lvl] || 0;
      const baseLabel = btn.getAttribute("data-label") || btn.textContent.replace(/ [★☆]+$/g, "");
      btn.setAttribute("data-label", baseLabel);
      btn.textContent = locked
        ? `🔒 ${baseLabel}`
        : `${baseLabel} ${"★".repeat(stars)}${"☆".repeat(Math.max(0, 3 - stars))}`;
    });
  }

  function awardLevelCompletion() {
    // Bonus score calculation
    const timeBonus = state.timeLeft ? Math.round(state.timeLeft * 5) : 50;
    const cleanBonus = state.contamination < 20 ? 100 : 0;
    const moveBonus = Math.max(0, 120 - state.moves * 6);
    const totalBonus = timeBonus + cleanBonus + moveBonus;
    state.score += totalBonus;

    // Star rating (1-3)
    const stars = state.contamination < 25 && state.moves <= 12 ? 3 : state.moves <= 20 ? 2 : 1;
    const prevStars = progress.starsByLevel[state.level] || 0;
    progress.starsByLevel[state.level] = Math.max(prevStars, stars);

    // Unlock next level
    if (state.level >= progress.unlockedLevel) {
      progress.unlockedLevel = Math.min(4, state.level + 1);
    }
    if (state.score > progress.bestScore) {
      progress.bestScore = state.score;
    }

    // Achievements
    unlockAchievement("First Sprout");
    if (stars === 3) unlockAchievement("Botanical Master");
    if (state.contamination === 0) unlockAchievement("Uncontaminated");
    if (state.level >= 4) unlockAchievement("Apex Navigator");

    saveProgress();
    return { stars, totalBonus };
  }

  // --- Web Audio API Synthesizer (No External Files Needed) ---
  const audio = {
    ctx: null,
    enabled: true,
    musicTimer: null,
    noteIdx: 0,
    lastStatus: "pending",
  };

  function ensureAudio() {
    if (!audio.enabled) return null;
    if (!audio.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      audio.ctx = new AudioCtx();
    }
    if (audio.ctx.state === "suspended") {
      audio.ctx.resume().catch(() => {});
    }
    if (!audio.musicTimer) {
      startBackgroundMusic();
    }
    return audio.ctx;
  }

  function playTone(freq, duration = 0.22, type = "sine", volume = 0.08, delay = 0) {
    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  function startBackgroundMusic() {
    // Calm botanical pentatonic arpeggio loop (C major pentatonic)
    const scale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 392.0, 329.63];
    audio.musicTimer = setInterval(() => {
      if (!audio.enabled || !audio.ctx || audio.ctx.state !== "running") return;
      const freq = scale[audio.noteIdx % scale.length];
      audio.noteIdx += 1;
      playTone(freq, 1.35, "sine", 0.028);
      if (audio.noteIdx % 4 === 1) {
        playTone(freq / 2, 2.2, "triangle", 0.022);
      }
    }, 950);
  }

  function playButtonSound() {
    playTone(540, 0.09, "triangle", 0.06);
  }

  function playCollisionSound(isSpore = false) {
    if (isSpore) {
      playTone(170, 0.28, "sawtooth", 0.035);
    } else {
      playTone(740, 0.16, "sine", 0.06);
    }
  }

  function playSuccessSound() {
    [523.25, 659.25, 783.99, 987.77].forEach((f, i) => {
      playTone(f, 0.48, "triangle", 0.07, i * 0.09);
    });
  }

  function playFailureSound() {
    [293.66, 246.94, 196.0].forEach((f, i) => {
      playTone(f, 0.34, "sawtooth", 0.04, i * 0.11);
    });
  }

  function toggleAudio() {
    audio.enabled = !audio.enabled;
    const label = audio.enabled ? "Sound: On" : "Sound: Off";
    if (audioBtn) audioBtn.textContent = label;
    if (settingsAudioToggle) settingsAudioToggle.textContent = label;
    if (audio.enabled) playButtonSound();
  }

  function showMenuPanel(panel) {
    [
      menuHomeEl,
      menuPanelLevels,
      menuPanelInstructions,
      menuPanelSettings,
      menuPanelExit,
      menuPanelPause,
      menuPanelComplete,
      menuPanelGameOver,
      menuPanelVictory,
    ].forEach((el) => {
      if (el) el.classList.add("hidden");
    });
    if (panel) panel.classList.remove("hidden");
  }

  function showOverlay(panel) {
    if (mainMenuEl) {
      mainMenuEl.classList.remove("hidden");
      showMenuPanel(panel);
    }
  }

  function openMainMenu() {
    state.paused = true;
    showOverlay(menuHomeEl);
  }

  function closeMainMenu() {
    state.paused = false;
    if (mainMenuEl) mainMenuEl.classList.add("hidden");
  }

  function togglePause() {
    if (state.paused) {
      closeMainMenu();
    } else {
      state.paused = true;
      showOverlay(menuPanelPause);
    }
  }

  // --- Game & Scene State ---
  const state = {
    level: 1,
    score: 0,
    lives: 3,
    contamination: 0, // 0..100
    moves: 0,
    gridSize: 4,
    tiles: [],
    board: { x: 0, y: 0, size: 0, cellSize: 0 },
    viewport: { width: 0, height: 0, dpr: 1 },
    lastTime: 0,
    time: 0,
    rafId: null,
    clouds: [],
    shoals: [],
    motes: [],
    sparkles: [],
    // Game state for rail charge validation & node collision
    conflicts: new Set(),
    allValid: false,
    connectedOppositePairs: 0,
    validationStatus: "pending", // "pending" | "success" | "failure"
    detectedNode: null,
    collisionPulse: 0,
    // Spore-drift contamination, temporary danger zones & timed challenges
    spores: [],
    dangerZones: [],
    dangerSpawnTimer: 3,
    contaminatedTimer: 0,
    timeLeft: null, // seconds (null on Level 1 tutorial)
    timedOut: false,
    maxMoves: null, // move budget (null on Level 1 tutorial)
    outOfMoves: false,
    shieldTimer: 0,
    slowMoTimer: 0,
    particles: [],
    // Easy tutorial progress (Level 1)
    tutorial: {
      moved: false,
      nodeAligned: false,
      safeLane: false,
      startX: 0.5,
      startY: 0.22,
    },
    // Interactive pressed-flora sextant
    sextant: {
      x: 0.5, // normalized viewport coords
      y: 0.22,
      angle: 0, // target radians
      displayAngle: 0, // smoothed visual radians
      targetAngle: -0.35, // sun bearing target
      aligned: false,
      dragging: false,
      dragOffsetX: 0,
      dragOffsetY: 0,
      keys: {},
    },
  };

  // --- Ambient Scene Entities ---
  function initSceneEntities() {
    state.clouds = [
      { x: 0.1, y: 0.12, scale: 1.0, speed: 0.008 },
      { x: 0.48, y: 0.08, scale: 1.25, speed: 0.0055 },
      { x: 0.82, y: 0.16, scale: 0.85, speed: 0.011 },
    ];

    // Moving shoals across distinct ocean lanes (richer, denser reef life)
    state.shoals = [
      { lane: 0, x: 0.08, speed: 0.032, dir: 1, count: 7, color: "#f6d88b", phase: 0.4 },
      { lane: 0, x: 0.68, speed: 0.028, dir: 1, count: 5, color: "#ffd1a9", phase: 2.2 },
      { lane: 1, x: 0.78, speed: 0.025, dir: -1, count: 9, color: "#e8a598", phase: 1.8 },
      { lane: 1, x: 0.24, speed: 0.034, dir: -1, count: 6, color: "#c9f2e3", phase: 5.0 },
      { lane: 2, x: 0.35, speed: 0.04, dir: 1, count: 6, color: "#d5f2ea", phase: 3.1 },
      { lane: 2, x: 0.88, speed: 0.031, dir: 1, count: 8, color: "#f2c6de", phase: 1.1 },
      { lane: 3, x: 0.62, speed: 0.021, dir: -1, count: 10, color: "#f7e3a8", phase: 4.5 },
    ];

    // Floating sunlit dust / pollen motes inside the glass conservatory
    state.motes = Array.from({ length: 28 }, (_, i) => ({
      x: (i * 0.37) % 1,
      y: (i * 0.53) % 1,
      r: 1.2 + (i % 4) * 0.65,
      speedY: 0.008 + (i % 5) * 0.003,
      drift: 0.5 + (i % 7) * 0.3,
      phase: i * 1.1,
    }));

    // Shimmering ocean surface sparkles
    state.sparkles = Array.from({ length: 22 }, (_, i) => ({
      x: ((i * 0.29) + 0.05) % 1,
      laneOffset: (i % 6) / 6,
      phase: i * 0.9,
      size: 1.5 + (i % 3) * 0.9,
    }));

    // Drifting spore-contamination clouds
    state.spores = Array.from({ length: 6 }, (_, i) => ({
      x: (i * 0.19 + 0.1) % 1,
      y: 0.28 + (i % 3) * 0.22,
      vx: (i % 2 === 0 ? 1 : -1) * (0.032 + (i % 3) * 0.012),
      r: 14 + (i % 3) * 5,
      phase: i * 1.7,
    }));
  }

  // --- Puzzle Board: Charged Nodes, Rails & Alignment Rules ---
  // Directions: 0 = North, 1 = East, 2 = South, 3 = West
  const DIRS = [
    { dr: -1, dc: 0, opp: 2 },
    { dr: 0, dc: 1, opp: 3 },
    { dr: 1, dc: 0, opp: 0 },
    { dr: 0, dc: -1, opp: 1 },
  ];

  function getOpenSides(tile) {
    let base = [];
    if (tile.type === "straight") base = [0, 2];
    else if (tile.type === "corner") base = [0, 1];
    else if (tile.type === "tee") base = [0, 1, 3];
    else if (tile.type === "cross") base = [0, 1, 2, 3];
    else if (tile.type === "root") base = [1];
    else if (tile.type === "bloom") base = [3];
    const r = ((tile.rotation % 4) + 4) % 4;
    return base.map((side) => (side + r) % 4);
  }

  function getTileAt(row, col) {
    return state.tiles.find((t) => t.row === row && t.col === col) || null;
  }

  // Evaluate connected rail networks and flag any rail shared by identical charges
  function evaluateRails() {
    const visited = new Set();
    const conflictSet = new Set();
    let anyConflict = false;
    let oppositePairs = 0;

    for (const tile of state.tiles) {
      const key = `${tile.row},${tile.col}`;
      if (visited.has(key)) continue;

      // Flood-fill along mutually connected rails
      const queue = [tile];
      const component = [];
      const chargesSeen = { solar: 0, lunar: 0 };
      visited.add(key);

      while (queue.length > 0) {
        const cur = queue.shift();
        component.push(cur);
        if (cur.charge === "solar") chargesSeen.solar += 1;
        if (cur.charge === "lunar") chargesSeen.lunar += 1;

        const open = getOpenSides(cur);
        for (const side of open) {
          const d = DIRS[side];
          const next = getTileAt(cur.row + d.dr, cur.col + d.dc);
          if (!next) continue;
          const nextOpen = getOpenSides(next);
          if (!nextOpen.includes(d.opp)) continue;

          const nKey = `${next.row},${next.col}`;
          if (!visited.has(nKey)) {
            visited.add(nKey);
            queue.push(next);
          }
        }
      }

      // Alignment rule: prevent identical charges from touching the same rail
      if (chargesSeen.solar > 1 || chargesSeen.lunar > 1) {
        anyConflict = true;
        for (const t of component) {
          conflictSet.add(`${t.row},${t.col}`);
        }
      } else if (chargesSeen.solar === 1 && chargesSeen.lunar === 1) {
        oppositePairs += 1;
      }
    }

    state.conflicts = conflictSet;
    state.allValid = !anyConflict;
    state.connectedOppositePairs = oppositePairs;

    if (anyConflict) {
      state.validationStatus = "failure";
      statusEl.textContent = "Failure: Rail conflict! Identical charges (+/+ or −/−) cannot share the same rail.";
    } else if (oppositePairs >= 1 && state.sextant.aligned) {
      state.validationStatus = "success";
      statusEl.textContent = "Success: Opposite charges linked and sextant aligned with the sun beacon!";
    } else {
      state.validationStatus = "pending";
      statusEl.textContent =
        oppositePairs >= 1
          ? "Rails valid! Align the sextant (Space/Enter) to complete verification."
          : "No conflicts. Link opposite charges (+/−) and align the sextant.";
    }

    if (audio.lastStatus !== state.validationStatus) {
      if (state.validationStatus === "success") {
        state.score += 150 * state.level;
        const { stars, totalBonus } = awardLevelCompletion();
        playSuccessSound();
        const starText = "★".repeat(stars) + "☆".repeat(3 - stars);
        if (state.level >= 4) {
          if (victoryStatsEl) {
            victoryStatsEl.textContent = `${starText} · Final Score: ${state.score} (+${totalBonus} bonus) · Moves: ${state.moves}`;
          }
          state.paused = true;
          showOverlay(menuPanelVictory);
        } else if (state.moves > 0) {
          if (completeStatsEl) {
            completeStatsEl.textContent = `${starText} · Score: ${state.score} (+${totalBonus} bonus) · Moves: ${state.moves}`;
          }
          state.paused = true;
          showOverlay(menuPanelComplete);
        }
      } else if (state.validationStatus === "failure" && state.moves > 0) {
        playFailureSound();
      }
      audio.lastStatus = state.validationStatus;
    }
    syncHud();
  }

  function syncHud() {
    if (levelEl) levelEl.textContent = state.level >= 4 ? `${state.level} (BOSS)` : String(state.level);
    if (scoreEl) scoreEl.textContent = String(state.score);
    if (livesEl) livesEl.textContent = "♥".repeat(Math.max(0, state.lives)) + "♡".repeat(Math.max(0, 3 - state.lives));
    if (movesEl) {
      movesEl.textContent =
        state.maxMoves === null ? "∞" : String(Math.max(0, state.maxMoves - state.moves));
    }
    if (timerEl) {
      timerEl.textContent = state.timeLeft === null ? "∞" : `${Math.ceil(state.timeLeft)}s`;
    }
    const pct = Math.round(Math.max(0, Math.min(100, state.contamination)));
    if (contamPctEl) contamPctEl.textContent = `${pct}%`;
    if (contamBarEl) contamBarEl.style.width = `${pct}%`;
  }

  function createBoard(size) {
    const types = ["straight", "corner"];
    const tiles = [];

    // Easy deterministic Level 1 tutorial board:
    // Top row has a Solar (+) root at (0,0) and Lunar (-) bloom at (0,3)
    // connected by straight rails—only 1-2 gentle rotations away from a safe sea-lane!
    if (state.level === 1) {
      const layout = [
        [
          { type: "root", charge: "solar", rotation: 0 },
          { type: "straight", charge: null, rotation: 0 }, // rotate once to horizontal
          { type: "straight", charge: null, rotation: 1 },
          { type: "bloom", charge: "lunar", rotation: 0 },
        ],
        [
          { type: "corner", charge: null, rotation: 1 },
          { type: "straight", charge: null, rotation: 1 },
          { type: "corner", charge: null, rotation: 2 },
          { type: "straight", charge: null, rotation: 0 },
        ],
        [
          { type: "straight", charge: null, rotation: 0 },
          { type: "corner", charge: null, rotation: 0 },
          { type: "straight", charge: null, rotation: 1 },
          { type: "corner", charge: null, rotation: 3 },
        ],
        [
          { type: "root", charge: "lunar", rotation: 1 },
          { type: "straight", charge: null, rotation: 1 },
          { type: "straight", charge: null, rotation: 1 },
          { type: "bloom", charge: "solar", rotation: 0 },
        ],
      ];

      for (let row = 0; row < size; row++) {
        for (let col = 0; col < size; col++) {
          const spec = layout[row][col];
          tiles.push({
            row,
            col,
            type: spec.type,
            charge: spec.charge,
            rotation: spec.rotation,
            angle: (spec.rotation * Math.PI) / 2,
          });
        }
      }
      return tiles;
    }

    // Higher levels: larger grids, more charged nodes & branching rails (tee/cross)
    const maxIdx = size - 1;
    const mid = Math.floor(size / 2);
    const charges = new Map([
      [`0,0`, "solar"],
      [`0,${maxIdx}`, "lunar"],
      [`${maxIdx},0`, "lunar"],
      [`${maxIdx},${maxIdx}`, "solar"],
    ]);

    if (state.level >= 2) {
      charges.set(`0,${mid}`, "solar");
      charges.set(`${maxIdx},${mid}`, "lunar");
    }
    if (state.level >= 3) {
      charges.set(`${mid},0`, "solar");
      charges.set(`${mid},${maxIdx}`, "lunar");
    }
    if (state.level >= 4) {
      // Final Boss: 10 alternating charged nodes
      charges.set(`1,1`, "lunar");
      charges.set(`${maxIdx - 1},${maxIdx - 1}`, "solar");
    }

    const railPool =
      state.level === 2
        ? ["straight", "corner", "tee", "corner", "straight"]
        : state.level >= 4
          ? ["tee", "cross", "tee", "corner", "cross", "straight"]
          : ["straight", "corner", "tee", "cross", "tee", "corner"];

    // Progressive smarter obstacles (never blocks charged nodes)
    const obstacles = new Set();
    if (state.level === 2) {
      obstacles.add("2,2");
    } else if (state.level === 3) {
      obstacles.add("2,2");
      obstacles.add("3,3");
      obstacles.add("1,4");
    } else if (state.level >= 4) {
      obstacles.add("1,2");
      obstacles.add("2,1");
      obstacles.add("2,4");
      obstacles.add("3,2");
      obstacles.add("4,3");
      // Add extra strategic obstacles for Level 5+
      const extraObs = Math.min(4, state.level - 4);
      for (let i = 0; i < extraObs; i++) {
        const r = 1 + ((i * 2 + state.level) % (size - 2));
        const c = 1 + ((i * 3 + state.level) % (size - 2));
        const k = `${r},${c}`;
        if (!charges.has(k)) obstacles.add(k);
      }
    }

    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        const key = `${row},${col}`;
        const charge = charges.get(key) || null;
        const isObstacle = !charge && obstacles.has(key);
        let type = isObstacle
          ? "obstacle"
          : railPool[(row * 3 + col * 5 + state.level) % railPool.length];
        if (charge && row === 0 && col === 0) type = "root";
        else if (charge && row === maxIdx && col === maxIdx) type = "bloom";

        const rotation = isObstacle ? 0 : Math.floor(Math.random() * 4);
        tiles.push({
          row,
          col,
          type,
          charge,
          obstacle: isObstacle,
          rotation,
          angle: (rotation * Math.PI) / 2,
        });
      }
    }

    return tiles;
  }

  function resetLevel() {
    state.gridSize = state.level === 1 ? 4 : state.level === 2 ? 5 : 6;
    state.moves = 0;
    state.tiles = createBoard(state.gridSize);
    state.sextant.x = 0.5;
    state.sextant.y = 0.22;
    state.sextant.angle = 0;
    state.sextant.aligned = false;
    state.tutorial.moved = false;
    state.tutorial.nodeAligned = false;
    state.tutorial.safeLane = false;
    state.tutorial.startX = 0.5;
    state.tutorial.startY = 0.22;
    state.dangerZones = [];
    state.dangerSpawnTimer = 3.5;
    state.contaminatedTimer = 0;
    state.timedOut = false;
    state.outOfMoves = false;
    state.contamination = 0;
    state.timeLeft =
      state.level === 1
        ? null
        : state.level === 2
          ? 45
          : state.level === 3
            ? 60
            : Math.max(22, 42 - (state.level - 4) * 3);
    state.maxMoves =
      state.level === 1
        ? null
        : state.level === 2
          ? 18
          : state.level === 3
            ? 24
            : Math.max(16, 26 - Math.floor((state.level - 4) / 2));
    resizeCanvas();
    evaluateRails();
    syncHud();
  }

  function nextLevel() {
    state.level += 1;
    resetLevel();
  }

  function startBossLevel() {
    state.level = 4;
    resetLevel();
  }

  // --- Responsive Canvas Sizing ---
  function resizeCanvas() {
    const parent = canvas.parentElement;
    const rect = parent.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    state.viewport.width = Math.max(1, Math.floor(rect.width));
    state.viewport.height = Math.max(1, Math.floor(rect.height));
    state.viewport.dpr = dpr;

    canvas.width = Math.floor(state.viewport.width * dpr);
    canvas.height = Math.floor(state.viewport.height * dpr);

    // Center the glass puzzle table inside the conservatory
    const usableW = state.viewport.width * 0.62;
    const usableH = state.viewport.height * 0.56;
    const boardSize = Math.max(140, Math.min(usableW, usableH, 380));

    state.board.size = boardSize;
    state.board.cellSize = boardSize / state.gridSize;
    state.board.x = (state.viewport.width - boardSize) / 2;
    state.board.y = state.viewport.height * 0.28 + (state.viewport.height * 0.56 - boardSize) / 2;
  }

  // --- Input Handling (Mouse & Keyboard) ---
  function getSextantScreenPos() {
    return {
      x: state.sextant.x * state.viewport.width,
      y: state.sextant.y * state.viewport.height,
    };
  }

  function isPointOnSextant(x, y) {
    const pos = getSextantScreenPos();
    const dx = x - pos.x;
    const dy = y - pos.y;
    return Math.hypot(dx, dy) <= 56;
  }

  function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function updateSextantAlignment() {
    const { width: w, height: h } = state.viewport;
    const sx = state.sextant.x * w;
    const sy = state.sextant.y * h;
    const sunX = w * 0.72;
    const sunY = h * 0.16;

    // Bearing from sextant to the sun beacon
    const bearing = Math.atan2(sunY - sy, sunX - sx);
    state.sextant.targetAngle = bearing;

    const diff = Math.abs(normalizeAngle(state.sextant.angle - bearing));
    const tolerance = Math.max(0.032, state.level >= 4 ? 0.045 - (state.level - 4) * 0.003 : 0.08);
    state.sextant.aligned = diff < tolerance;
    evaluateRails();
  }

  function spawnParticles(x, y, color, count = 10) {
    if (state.particles.length > 90) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 28 + Math.random() * 68;
      state.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 12,
        life: 0.45 + Math.random() * 0.45,
        maxLife: 0.9,
        r: 2 + Math.random() * 2.5,
        color,
      });
    }
  }

  function alignSextant() {
    updateSextantAlignment();
    state.sextant.angle = state.sextant.targetAngle;
    state.sextant.aligned = true;
    const pos = getSextantScreenPos();
    spawnParticles(pos.x, pos.y, "#f4d35e", 16);
    evaluateRails();
  }

  // Sprite collision & charged node detection (sextant vs. board nodes)
  function checkNodeCollisions() {
    const pos = getSextantScreenPos();
    const { x: bx, y: by, cellSize } = state.board;
    const sextantRadius = 38;
    const nodeRadius = cellSize * 0.2;

    let detected = null;
    let closest = Infinity;

    for (const tile of state.tiles) {
      if (!tile.charge) continue;
      const nx = bx + tile.col * cellSize + cellSize / 2;
      const ny = by + tile.row * cellSize + cellSize / 2;
      const dist = Math.hypot(pos.x - nx, pos.y - ny);
      if (dist <= sextantRadius + nodeRadius && dist < closest) {
        closest = dist;
        detected = tile;
      }
    }

    if (detected !== state.detectedNode && detected) {
      state.collisionPulse = 1;
      playCollisionSound(false);
    }
    state.detectedNode = detected;
  }

  function getTileAtPointer(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    const { x: bx, y: by, size, cellSize } = state.board;
    if (x < bx || x >= bx + size || y < by || y >= by + size) {
      return null;
    }

    const col = Math.floor((x - bx) / cellSize);
    const row = Math.floor((y - by) / cellSize);
    return state.tiles.find((t) => t.row === row && t.col === col) || null;
  }

  function onPointerDown(event) {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    // Check sextant drag first
    if (isPointOnSextant(x, y)) {
      const pos = getSextantScreenPos();
      state.sextant.dragging = true;
      state.sextant.dragOffsetX = x - pos.x;
      state.sextant.dragOffsetY = y - pos.y;
      canvas.setPointerCapture(event.pointerId);
      return;
    }

    const tile = getTileAtPointer(event.clientX, event.clientY);
    if (!tile || tile.obstacle || state.timedOut || state.outOfMoves) return;

    tile.rotation += 1;
    state.moves += 1;
    playButtonSound();
    const { x: bx, y: by, cellSize } = state.board;
    spawnParticles(
      bx + tile.col * cellSize + cellSize / 2,
      by + tile.row * cellSize + cellSize / 2,
      tile.charge === "solar" ? "#f4d35e" : tile.charge === "lunar" ? "#8ce8f0" : "#89c9a4",
      8
    );
    movesEl.textContent =
      state.maxMoves === null ? String(state.moves) : `${state.moves}/${state.maxMoves}`;
    if (state.maxMoves !== null && state.moves >= state.maxMoves && state.validationStatus !== "success") {
      state.outOfMoves = true;
      state.validationStatus = "failure";
      statusEl.textContent = "Out of moves! Press R or click Reset to try again.";
    }
    evaluateRails();
  }

  function onPointerMove(event) {
    if (!state.sextant.dragging) return;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left - state.sextant.dragOffsetX;
    const y = event.clientY - rect.top - state.sextant.dragOffsetY;

    state.sextant.x = Math.max(0.08, Math.min(0.92, x / state.viewport.width));
    state.sextant.y = Math.max(0.08, Math.min(0.9, y / state.viewport.height));
    updateSextantAlignment();
  }

  function onPointerUp(event) {
    if (!state.sextant.dragging) return;
    state.sextant.dragging = false;
    try {
      canvas.releasePointerCapture(event.pointerId);
    } catch (_) {
      // Ignore if pointer capture is already released
    }
  }

  function onWheel(event) {
    event.preventDefault();
    const step = event.deltaY > 0 ? 0.08 : -0.08;
    state.sextant.angle += step;
    updateSextantAlignment();
  }

  function onKeyDown(event) {
    const key = event.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) {
      event.preventDefault();
    }
    state.sextant.keys[key] = true;

    if (key === " " || key === "enter") {
      alignSextant();
    } else if (key === "r") {
      resetLevel();
    } else if (key === "p" || key === "escape") {
      togglePause();
    }
  }

  function onKeyUp(event) {
    state.sextant.keys[event.key.toLowerCase()] = false;
  }

  // --- Update Loop ---
  function update(dt) {
    if (state.paused) return;
    state.time += dt;

    // Clouds
    for (const c of state.clouds) {
      c.x += c.speed * dt;
      if (c.x > 1.2) c.x = -0.2;
    }

    // Power-up timers
    state.shieldTimer = Math.max(0, state.shieldTimer - dt);
    state.slowMoTimer = Math.max(0, state.slowMoTimer - dt);
    const timeScale = state.slowMoTimer > 0 ? 0.4 : 1;

    // Moving shoals (progressively faster every level)
    const speedBoost = Math.min(3.4, 1 + (state.level - 1) * 0.32) * timeScale;
    for (const s of state.shoals) {
      s.x += s.speed * speedBoost * s.dir * dt;
      if (s.dir > 0 && s.x > 1.18) s.x = -0.18;
      if (s.dir < 0 && s.x < -0.18) s.x = 1.18;
    }

    // Floating dust / pollen motes
    for (const m of state.motes) {
      m.y -= m.speedY * dt;
      if (m.y < -0.05) {
        m.y = 1.05;
        m.x = (m.x + 0.27) % 1;
      }
    }

    // Smooth tile rotation easing
    const speed = 12;
    for (const tile of state.tiles) {
      const target = (tile.rotation * Math.PI) / 2;
      const diff = target - tile.angle;
      if (Math.abs(diff) > 0.001) {
        tile.angle += diff * Math.min(1, dt * speed);
      } else {
        tile.angle = target;
      }
    }

    // Keyboard movement & rotation for the pressed-flora sextant
    const k = state.sextant.keys;
    const moveSpeed = 0.34;
    const rotSpeed = 1.65;
    let moved = false;

    if (k.arrowleft || k.a) {
      state.sextant.x = Math.max(0.08, state.sextant.x - moveSpeed * dt);
      moved = true;
    }
    if (k.arrowright || k.d) {
      state.sextant.x = Math.min(0.92, state.sextant.x + moveSpeed * dt);
      moved = true;
    }
    if (k.arrowup || k.w) {
      state.sextant.y = Math.max(0.08, state.sextant.y - moveSpeed * dt);
      moved = true;
    }
    if (k.arrowdown || k.s) {
      state.sextant.y = Math.min(0.9, state.sextant.y + moveSpeed * dt);
      moved = true;
    }
    if (k.q) {
      state.sextant.angle -= rotSpeed * dt;
      moved = true;
    }
    if (k.e) {
      state.sextant.angle += rotSpeed * dt;
      moved = true;
    }
    if (moved) {
      updateSextantAlignment();
    }

    // Smoothly ease sextant visual rotation
    const sDiff = normalizeAngle(state.sextant.angle - state.sextant.displayAngle);
    state.sextant.displayAngle += sDiff * Math.min(1, dt * 10);

    // Update burst particles
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 40 * dt;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }

    // Decay collision highlight pulse & run sprite-to-node collision detection
    state.collisionPulse = Math.max(0, state.collisionPulse - dt * 2.2);
    checkNodeCollisions();

    // Track Level 1 tutorial step completion
    if (state.level === 1) {
      const distMoved = Math.hypot(
        state.sextant.x - state.tutorial.startX,
        state.sextant.y - state.tutorial.startY
      );
      if (distMoved > 0.04) state.tutorial.moved = true;
      if (state.sextant.aligned) state.tutorial.nodeAligned = true;
      if (state.allValid && state.connectedOppositePairs >= 1) state.tutorial.safeLane = true;
    }

    // Spore-drift contamination update & collision with sextant
    const sporeBoost = (state.level >= 4 ? 2.2 : 1 + (state.level - 1) * 0.35) * timeScale;
    const sx = state.sextant.x * state.viewport.width;
    const sy = state.sextant.y * state.viewport.height;
    let touchingSpore = false;
    for (const sp of state.spores) {
      sp.x += sp.vx * sporeBoost * dt;
      if (sp.x > 1.12) sp.x = -0.12;
      if (sp.x < -0.12) sp.x = 1.12;

      const px = sp.x * state.viewport.width;
      const py = (sp.y + Math.sin(state.time * 1.3 + sp.phase) * 0.03) * state.viewport.height;
      if (Math.hypot(sx - px, sy - py) < sp.r + 28) {
        touchingSpore = true;
        if (state.contaminatedTimer <= 0.1) playCollisionSound(true);
        state.contaminatedTimer = 1.8;
      }
    }
    if (touchingSpore && state.shieldTimer <= 0) {
      state.contamination = Math.min(100, state.contamination + dt * 32);
      if (state.contamination >= 100 && state.lives > 0) {
        state.lives -= 1;
        state.contamination = 25;
        playFailureSound();
      }
    } else {
      state.contamination = Math.max(0, state.contamination - dt * 10);
    }
    state.contaminatedTimer = Math.max(0, state.contaminatedTimer - dt);
    syncHud();

    // Temporary danger zones on higher levels (Level 2+)
    if (state.level >= 2 && !state.timedOut) {
      state.dangerSpawnTimer -= dt;
      if (state.dangerSpawnTimer <= 0 && state.dangerZones.length < 2) {
        const col = Math.floor(Math.random() * state.gridSize);
        const row = Math.floor(Math.random() * state.gridSize);
        state.dangerZones.push({ row, col, ttl: 5.5, maxTtl: 5.5 });
        state.dangerSpawnTimer = 4.5;
      }
      for (let i = state.dangerZones.length - 1; i >= 0; i--) {
        state.dangerZones[i].ttl -= dt;
        if (state.dangerZones[i].ttl <= 0) state.dangerZones.splice(i, 1);
      }
    }

    // Timed alignment challenge countdown (Level 2+)
    if (state.timeLeft !== null && !state.timedOut && state.validationStatus !== "success") {
      state.timeLeft = Math.max(0, state.timeLeft - dt);
      if (timerEl) timerEl.textContent = `${Math.ceil(state.timeLeft)}s`;
      if (state.timeLeft <= 0) {
        state.timedOut = true;
        state.validationStatus = "failure";
        statusEl.textContent = "Time's up! Click Reset or press R to retry the timed alignment.";
      }
    }
  }

  // --- Background: Sky, Sun & Clouds ---
  function drawSkyAndClouds(w, h, horizonY) {
    const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
    skyGrad.addColorStop(0, "#8bc7d4");
    skyGrad.addColorStop(0.55, "#cce7e8");
    skyGrad.addColorStop(1, "#f7ebd2");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, horizonY + 2);

    // Warm sun glow
    const sunX = w * 0.72;
    const sunY = h * 0.16;
    const sunGlow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, Math.min(w, h) * 0.28);
    sunGlow.addColorStop(0, "rgba(255, 250, 224, 0.95)");
    sunGlow.addColorStop(0.35, "rgba(255, 236, 185, 0.45)");
    sunGlow.addColorStop(1, "rgba(255, 236, 185, 0)");
    ctx.fillStyle = sunGlow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, Math.min(w, h) * 0.28, 0, Math.PI * 2);
    ctx.fill();

    // Soft drifting clouds
    ctx.fillStyle = "rgba(255, 253, 246, 0.65)";
    for (const c of state.clouds) {
      const cx = c.x * w;
      const cy = c.y * h;
      const r = 24 * c.scale;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.arc(cx + r * 0.9, cy - r * 0.25, r * 0.85, 0, Math.PI * 2);
      ctx.arc(cx + r * 1.75, cy, r * 0.7, 0, Math.PI * 2);
      ctx.arc(cx - r * 0.8, cy + r * 0.1, r * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // --- Ocean Lanes & Moving Shoals ---
  function drawOceanLanes(w, h, horizonY) {
    const seaH = h - horizonY;
    const seaGrad = ctx.createLinearGradient(0, horizonY, 0, h);
    seaGrad.addColorStop(0, "#4ea6b4");
    seaGrad.addColorStop(0.35, "#2f8699");
    seaGrad.addColorStop(0.75, "#1f6578");
    seaGrad.addColorStop(1, "#164959");
    ctx.fillStyle = seaGrad;
    ctx.fillRect(0, horizonY, w, seaH);

    // 4 stylized curved ocean lanes
    const laneCount = 4;
    const laneTops = Array.from({ length: laneCount }, (_, i) => horizonY + (seaH * (i + 0.35)) / (laneCount + 0.2));

    for (let i = 0; i < laneCount; i++) {
      const baseY = laneTops[i];
      const amp = 4 + i * 1.8;
      const freq = 0.008 - i * 0.0008;
      const phase = state.time * (0.9 + i * 0.25) + i * 1.4;

      ctx.beginPath();
      ctx.moveTo(0, baseY);
      for (let x = 0; x <= w; x += 24) {
        const y = baseY + Math.sin(x * freq + phase) * amp;
        ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `rgba(218, 246, 248, ${0.22 + i * 0.05})`;
      ctx.lineWidth = 2 + i * 0.7;
      ctx.stroke();

      // Secondary translucent lane band
      ctx.beginPath();
      for (let x = 0; x <= w; x += 24) {
        const y = baseY + 12 + Math.sin(x * freq + phase + 0.9) * (amp * 0.8);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `rgba(116, 209, 214, ${0.14})`;
      ctx.lineWidth = 10 + i * 3;
      ctx.stroke();
    }

    // Moving shoals of shimmering fish swimming along the ocean lanes
    for (const s of state.shoals) {
      const laneY = laneTops[s.lane] + 10;
      const headX = s.x * w;

      for (let i = 0; i < s.count; i++) {
        const offsetX = -i * 14 * s.dir + Math.sin(state.time * 2 + i + s.phase) * 3;
        const offsetY =
          Math.sin(i * 1.2 + state.time * 3 + s.phase) * 6 +
          ((i % 3) - 1) * 6;
        const fx = headX + offsetX;
        const fy = laneY + offsetY;
        const size = 5 + (i % 2) * 1.5;

        ctx.save();
        ctx.translate(fx, fy);
        if (s.dir < 0) ctx.scale(-1, 1);

        ctx.fillStyle = s.color;
        ctx.globalAlpha = 0.78 - i * 0.04;

        // Fish body
        ctx.beginPath();
        ctx.ellipse(0, 0, size, size * 0.45, 0, 0, Math.PI * 2);
        ctx.fill();

        // Tail
        const wag = Math.sin(state.time * 10 + i * 1.5) * 2.2;
        ctx.beginPath();
        ctx.moveTo(-size * 0.8, 0);
        ctx.lineTo(-size * 1.5, -size * 0.45 + wag);
        ctx.lineTo(-size * 1.5, size * 0.45 + wag);
        ctx.closePath();
        ctx.fill();

        ctx.restore();
      }
    }

    // Surface sparkles
    for (const sp of state.sparkles) {
      const twinkle = 0.35 + 0.65 * Math.max(0, Math.sin(state.time * 2.8 + sp.phase));
      const sx = sp.x * w;
      const sy = horizonY + 12 + sp.laneOffset * (seaH * 0.75);
      ctx.fillStyle = `rgba(255, 252, 232, ${twinkle * 0.75})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sp.size * twinkle, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // --- Glass Conservatory Architecture ---
  function drawConservatoryFrame(w, h) {
    // Diagonal sunbeams through the glass dome
    ctx.save();
    const beamGrad = ctx.createLinearGradient(w * 0.75, 0, w * 0.25, h);
    beamGrad.addColorStop(0, "rgba(255, 248, 214, 0.22)");
    beamGrad.addColorStop(0.6, "rgba(255, 248, 214, 0.05)");
    beamGrad.addColorStop(1, "rgba(255, 248, 214, 0)");
    ctx.fillStyle = beamGrad;

    ctx.beginPath();
    ctx.moveTo(w * 0.56, 0);
    ctx.lineTo(w * 0.78, 0);
    ctx.lineTo(w * 0.45, h);
    ctx.lineTo(w * 0.16, h);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(w * 0.82, 0);
    ctx.lineTo(w * 0.96, 0);
    ctx.lineTo(w * 0.72, h);
    ctx.lineTo(w * 0.54, h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Iron/sage conservatory ribs (arched dome)
    ctx.save();
    ctx.strokeStyle = "#314d43";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(w * 0.04, h);
    ctx.quadraticCurveTo(w * 0.04, h * 0.06, w * 0.5, h * 0.03);
    ctx.quadraticCurveTo(w * 0.96, h * 0.06, w * 0.96, h);
    ctx.stroke();

    // Inner glass pane highlight
    ctx.strokeStyle = "rgba(235, 250, 248, 0.45)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w * 0.055, h);
    ctx.quadraticCurveTo(w * 0.055, h * 0.075, w * 0.5, h * 0.045);
    ctx.quadraticCurveTo(w * 0.945, h * 0.075, w * 0.945, h);
    ctx.stroke();

    // Vertical arched mullions
    ctx.strokeStyle = "rgba(49, 77, 67, 0.58)";
    ctx.lineWidth = 3;
    const ribs = [0.2, 0.35, 0.5, 0.65, 0.8];
    for (const r of ribs) {
      ctx.beginPath();
      ctx.moveTo(w * 0.5, h * 0.03);
      ctx.quadraticCurveTo(w * (0.5 + (r - 0.5) * 1.15), h * 0.14, w * r, h);
      ctx.stroke();
    }

    // Horizontal glazing bars
    const bars = [0.18, 0.38];
    ctx.lineWidth = 2.5;
    for (const b of bars) {
      ctx.beginPath();
      ctx.moveTo(w * 0.04, h * b);
      ctx.quadraticCurveTo(w * 0.5, h * (b - 0.03), w * 0.96, h * b);
      ctx.stroke();
    }

    // Brass accent crest at dome apex
    ctx.fillStyle = "#c9a66b";
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.03, 7, 0, Math.PI * 2);
    ctx.fill();

    // Conservatory stone terrace ledge along the bottom
    const ledgeH = Math.max(36, h * 0.085);
    const ledgeGrad = ctx.createLinearGradient(0, h - ledgeH, 0, h);
    ledgeGrad.addColorStop(0, "#e5dec9");
    ledgeGrad.addColorStop(1, "#c8bea4");
    ctx.fillStyle = ledgeGrad;
    ctx.fillRect(0, h - ledgeH, w, ledgeH);

    ctx.strokeStyle = "#9c9278";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, h - ledgeH);
    ctx.lineTo(w, h - ledgeH);
    ctx.stroke();

    ctx.restore();
  }

  // --- Botanical Plants & Hanging Vines ---
  function drawLeaf(x, y, length, width, angle, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(length * 0.45, -width, length, 0);
    ctx.quadraticCurveTo(length * 0.45, width, 0, 0);
    ctx.fill();

    // Subtle central vein
    ctx.strokeStyle = "rgba(255, 255, 240, 0.25)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(2, 0);
    ctx.lineTo(length * 0.85, 0);
    ctx.stroke();
    ctx.restore();
  }

  function drawPlantCluster(baseX, baseY, scale, flip = 1) {
    const sway = Math.sin(state.time * 1.4 + baseX * 0.02) * 0.06;

    // Terracotta pot
    ctx.save();
    ctx.translate(baseX, baseY);
    ctx.fillStyle = "#b87654";
    ctx.beginPath();
    ctx.moveTo(-22 * scale, -28 * scale);
    ctx.lineTo(22 * scale, -28 * scale);
    ctx.lineTo(16 * scale, 0);
    ctx.lineTo(-16 * scale, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#c98562";
    ctx.fillRect(-25 * scale, -34 * scale, 50 * scale, 8 * scale);
    ctx.restore();

    // Layered leaves
    const leafSpecs = [
      { angle: -1.9, len: 74, wid: 20, color: "#2d5f47" },
      { angle: -1.5, len: 88, wid: 22, color: "#3d7a5e" },
      { angle: -1.1, len: 70, wid: 19, color: "#4f946f" },
      { angle: -2.2, len: 56, wid: 16, color: "#3c7557" },
      { angle: -0.75, len: 62, wid: 17, color: "#589f74" },
    ];

    for (const lf of leafSpecs) {
      drawLeaf(
        baseX,
        baseY - 30 * scale,
        lf.len * scale,
        lf.wid * scale,
        lf.angle * (flip > 0 ? 1 : -1) + (flip < 0 ? Math.PI : 0) + sway,
        lf.color
      );
    }

    // Small blooming flower stem
    const bx = baseX + Math.sin(sway * 2) * 8 * flip;
    const by = baseY - 88 * scale;
    ctx.strokeStyle = "#3f7d58";
    ctx.lineWidth = 3 * scale;
    ctx.beginPath();
    ctx.moveTo(baseX, baseY - 30 * scale);
    ctx.quadraticCurveTo(baseX + 10 * flip * scale, baseY - 58 * scale, bx, by);
    ctx.stroke();

    ctx.fillStyle = "#e07a8d";
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5 + state.time * 0.2;
      ctx.beginPath();
      ctx.arc(bx + Math.cos(a) * 6 * scale, by + Math.sin(a) * 6 * scale, 5.5 * scale, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#f4d35e";
    ctx.beginPath();
    ctx.arc(bx, by, 4 * scale, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawHangingVine(x, y, length) {
    const sway = Math.sin(state.time * 1.1 + x * 0.03) * 10;
    ctx.strokeStyle = "#3a6e53";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + sway * 0.6, y + length * 0.5, x + sway, y + length);
    ctx.stroke();

    const steps = 5;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const vx = x + sway * t * t;
      const vy = y + length * t;
      const side = i % 2 === 0 ? 1 : -1;
      drawLeaf(vx, vy, 18, 7, side > 0 ? 0.55 : Math.PI - 0.55, i % 2 === 0 ? "#4e8f6b" : "#3b7556");
    }
  }

  function drawBotanicals(w, h) {
    const ledgeY = h - Math.max(36, h * 0.085) + 12;

    // Hanging vines from the upper conservatory arches
    drawHangingVine(w * 0.14, h * 0.14, h * 0.2);
    drawHangingVine(w * 0.26, h * 0.08, h * 0.15);
    drawHangingVine(w * 0.74, h * 0.08, h * 0.16);
    drawHangingVine(w * 0.86, h * 0.14, h * 0.22);

    // Potted botanical clusters framing the puzzle table
    drawPlantCluster(w * 0.11, ledgeY, Math.min(1.15, w / 680), 1);
    drawPlantCluster(w * 0.89, ledgeY, Math.min(1.15, w / 680), -1);
  }

  // --- Floating Sunlit Motes ---
  function drawMotes(w, h) {
    for (const m of state.motes) {
      const mx = m.x * w + Math.sin(state.time * m.drift + m.phase) * 14;
      const my = m.y * h;
      const alpha = 0.25 + 0.35 * Math.sin(state.time * 1.8 + m.phase);
      ctx.fillStyle = `rgba(255, 250, 220, ${alpha})`;
      ctx.beginPath();
      ctx.arc(mx, my, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // --- Puzzle Board on Frosted Glass Table ---
  function drawTile(tile) {
    const { x: bx, y: by, cellSize } = state.board;
    const cx = bx + tile.col * cellSize + cellSize / 2;
    const cy = by + tile.row * cellSize + cellSize / 2;
    const pad = cellSize * 0.08;
    const inner = cellSize - pad * 2;
    const half = inner / 2;
    const isConflict = state.conflicts instanceof Set && state.conflicts.has(`${tile.row},${tile.col}`);

    ctx.save();
    ctx.translate(cx, cy);

    // Frosted botanical glass tile (warm red tint if rail has identical-charge conflict)
    ctx.fillStyle = isConflict
      ? "rgba(255, 224, 220, 0.92)"
      : "rgba(252, 250, 244, 0.86)";
    ctx.strokeStyle = isConflict
      ? "#d45050"
      : "rgba(182, 198, 188, 0.9)";
    ctx.lineWidth = isConflict ? 2.5 : 2;
    ctx.beginPath();
    ctx.roundRect(-half, -half, inner, inner, 8);
    ctx.fill();
    ctx.stroke();

    // Locked stone/barnacle obstacle tile
    if (tile.obstacle) {
      ctx.fillStyle = "rgba(116, 122, 114, 0.92)";
      ctx.strokeStyle = "#4f554e";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-half, -half, inner, inner, 8);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = "rgba(235, 232, 224, 0.65)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-half * 0.45, -half * 0.45);
      ctx.lineTo(half * 0.45, half * 0.45);
      ctx.moveTo(half * 0.45, -half * 0.45);
      ctx.lineTo(-half * 0.45, half * 0.45);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Rotate connecting rail / stem artwork with soft luminous glow
    ctx.rotate(tile.angle);
    ctx.shadowColor = isConflict
      ? "rgba(235, 76, 76, 0.85)"
      : state.validationStatus === "success"
        ? "rgba(110, 224, 152, 0.9)"
        : "rgba(92, 178, 128, 0.55)";
    ctx.shadowBlur = isConflict ? 14 : state.validationStatus === "success" ? 12 : 7;
    ctx.strokeStyle = isConflict ? "#c93b3b" : "#3f7a58";
    ctx.lineWidth = Math.max(4, cellSize * 0.11);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    ctx.beginPath();
    if (tile.type === "straight") {
      ctx.moveTo(0, -half * 0.98);
      ctx.lineTo(0, half * 0.98);
    } else if (tile.type === "corner") {
      ctx.moveTo(0, -half * 0.98);
      ctx.quadraticCurveTo(0, 0, half * 0.98, 0);
    } else if (tile.type === "tee") {
      ctx.moveTo(0, -half * 0.98);
      ctx.lineTo(0, 0);
      ctx.moveTo(-half * 0.98, 0);
      ctx.lineTo(half * 0.98, 0);
    } else if (tile.type === "cross") {
      ctx.moveTo(0, -half * 0.98);
      ctx.lineTo(0, half * 0.98);
      ctx.moveTo(-half * 0.98, 0);
      ctx.lineTo(half * 0.98, 0);
    } else if (tile.type === "root") {
      ctx.moveTo(0, 0);
      ctx.lineTo(half * 0.98, 0);
    } else if (tile.type === "bloom") {
      ctx.moveTo(-half * 0.98, 0);
      ctx.lineTo(0, 0);
    }
    ctx.stroke();

    // Inner brass rail sheen
    ctx.strokeStyle = isConflict
      ? "rgba(255, 190, 180, 0.75)"
      : "rgba(232, 212, 152, 0.55)";
    ctx.lineWidth = Math.max(1.5, cellSize * 0.03);
    ctx.stroke();

    // Charged node badge (unrotated so +/- stays upright)
    ctx.rotate(-tile.angle);
    if (tile.charge) {
      const pulse = 1 + Math.sin(state.time * 3.2) * (isConflict ? 0.12 : 0.05);
      const r = cellSize * 0.17 * pulse;
      const isSolar = tile.charge === "solar";

      ctx.fillStyle = isConflict
        ? "#e05252"
        : isSolar
          ? "#e8b94c"
          : "#3b9aa6";
      ctx.strokeStyle = "#fffdf6";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Charge symbol (+ for solar, - for lunar)
      ctx.fillStyle = "#fffdf6";
      ctx.font = `bold ${Math.max(11, Math.floor(cellSize * 0.22))}px Georgia, serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(isSolar ? "+" : "−", 0, 1);

      // Node detection reticle when the sextant sprite collides with this node
      if (state.detectedNode === tile) {
        const ringR = r + 7 + state.collisionPulse * 8;
        ctx.strokeStyle = isSolar ? "#ffea99" : "#8ce8f0";
        ctx.lineWidth = 2.5;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, ringR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    ctx.restore();
  }

  function drawPuzzleTable() {
    const { x, y, size } = state.board;

    // Soft glass table shadow
    ctx.save();
    ctx.fillStyle = "rgba(22, 54, 52, 0.22)";
    ctx.beginPath();
    ctx.roundRect(x - 10, y - 6, size + 24, size + 24, 16);
    ctx.fill();

    // Frosted conservatory table surface with validation-colored border
    const borderColor =
      state.validationStatus === "failure"
        ? "rgba(218, 76, 76, 0.95)"
        : state.validationStatus === "success"
          ? "rgba(72, 184, 122, 0.95)"
          : "rgba(201, 166, 107, 0.9)";

    ctx.fillStyle = "rgba(244, 249, 246, 0.58)";
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = state.validationStatus === "pending" ? 3 : 4;
    ctx.beginPath();
    ctx.roundRect(x - 10, y - 10, size + 20, size + 20, 14);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    for (const tile of state.tiles) {
      drawTile(tile);
    }
  }

  // --- Spore-Drift Contamination & Temporary Danger Zones ---
  function drawHazards(w, h) {
    // Temporary danger zones on the puzzle board
    const { x: bx, y: by, cellSize } = state.board;
    for (const dz of state.dangerZones) {
      const alpha = Math.min(1, dz.ttl / 1.5);
      const cx = bx + dz.col * cellSize + cellSize / 2;
      const cy = by + dz.row * cellSize + cellSize / 2;
      const r = cellSize * 0.44 * (0.94 + Math.sin(state.time * 7) * 0.06);

      ctx.save();
      ctx.globalAlpha = 0.55 * alpha;
      ctx.fillStyle = "rgba(196, 92, 62, 0.35)";
      ctx.strokeStyle = "#e05a3e";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Floating spore-drift contamination clouds
    for (const sp of state.spores) {
      const px = sp.x * w;
      const py = (sp.y + Math.sin(state.time * 1.3 + sp.phase) * 0.03) * h;
      const grad = ctx.createRadialGradient(px, py, 2, px, py, sp.r);
      grad.addColorStop(0, "rgba(168, 118, 186, 0.55)");
      grad.addColorStop(0.6, "rgba(218, 178, 120, 0.28)");
      grad.addColorStop(1, "rgba(168, 118, 186, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px, py, sp.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // --- Clear Success / Failure / Node Detection Banner ---
  function drawFeedbackBanner(w) {
    let text = null;
    let bg = "rgba(36, 64, 52, 0.78)";
    let border = "rgba(201, 166, 107, 0.9)";

    if (state.timedOut) {
      text = "⏱ TIME EXPIRED — Press R or Reset to retry";
      bg = "rgba(166, 42, 42, 0.92)";
      border = "rgba(255, 200, 190, 0.95)";
    } else if (state.outOfMoves) {
      text = "✖ OUT OF MOVES — Press R or Reset to retry";
      bg = "rgba(166, 42, 42, 0.92)";
      border = "rgba(255, 200, 190, 0.95)";
    } else if (state.contaminatedTimer > 0) {
      text = "☣ SPORE CONTAMINATION — Move sextant clear!";
      bg = "rgba(116, 58, 134, 0.9)";
      border = "rgba(232, 196, 245, 0.95)";
    } else if (state.validationStatus === "failure") {
      text = "⚠ RAIL CONFLICT — Identical charges share a rail";
      bg = "rgba(176, 48, 48, 0.88)";
      border = "rgba(255, 198, 190, 0.9)";
    } else if (state.validationStatus === "success") {
      text = "✓ ALIGNMENT VERIFIED — Rails & sextant aligned";
      bg = "rgba(44, 128, 86, 0.9)";
      border = "rgba(244, 211, 94, 0.95)";
    } else if (state.detectedNode) {
      const label = state.detectedNode.charge === "solar" ? "Solar (+)" : "Lunar (−)";
      text = `◉ Node Detected: ${label}`;
      bg = "rgba(32, 74, 82, 0.84)";
      border = "rgba(140, 232, 240, 0.85)";
    }

    if (!text) return;

    ctx.save();
    ctx.font = "600 13px Georgia, serif";
    const textW = ctx.measureText(text).width;
    const pillW = Math.min(w - 32, textW + 32);
    const pillH = 30;
    const px = (w - pillW) / 2;
    const py = 14;

    ctx.fillStyle = bg;
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(px, py, pillW, pillH, 15);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#fffdf6";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, w / 2, py + pillH / 2 + 0.5);
    ctx.restore();
  }

  // --- Pressed-Flora Sextant ---
  function drawSextant() {
    const { x, y } = getSextantScreenPos();
    const s = state.sextant;

    ctx.save();
    ctx.translate(x, y);

    // Alignment sightline beam when aligned with the sun beacon
    if (s.aligned) {
      ctx.save();
      ctx.rotate(s.angle);
      const beam = ctx.createLinearGradient(0, 0, 260, 0);
      beam.addColorStop(0, "rgba(255, 232, 130, 0.85)");
      beam.addColorStop(1, "rgba(255, 232, 130, 0)");
      ctx.strokeStyle = beam;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(260, 0);
      ctx.stroke();
      ctx.restore();
    }

    // Soft ambient halo
    ctx.fillStyle = s.aligned
      ? "rgba(255, 224, 120, 0.28)"
      : "rgba(30, 62, 54, 0.14)";
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.fill();

    // Active temporary shield ring
    if (state.shieldTimer > 0) {
      ctx.save();
      ctx.strokeStyle = "rgba(110, 224, 240, 0.9)";
      ctx.fillStyle = "rgba(110, 224, 240, 0.16)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 64 + Math.sin(state.time * 8) * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Rotate sextant assembly (smoothly eased)
    ctx.rotate(s.displayAngle);

    // Brass graduated arc (limbus)
    const r = 46;
    ctx.strokeStyle = s.aligned ? "#f2cc6c" : "#c9a66b";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(0, 0, r, -0.58, 0.58);
    ctx.stroke();

    // Degree tick marks
    ctx.strokeStyle = "#4d3c23";
    ctx.lineWidth = 1.5;
    for (let i = -5; i <= 5; i++) {
      const a = i * 0.1;
      const inner = i % 2 === 0 ? r - 7 : r - 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
      ctx.lineTo(Math.cos(a) * (r + 2), Math.sin(a) * (r + 2));
      ctx.stroke();
    }

    // Frame struts
    ctx.strokeStyle = "#b59056";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(-0.55) * r, Math.sin(-0.55) * r);
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(0.55) * r, Math.sin(0.55) * r);
    ctx.stroke();

    // Pressed-flora leaf inlay inside the frame
    ctx.fillStyle = "rgba(79, 148, 111, 0.72)";
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.quadraticCurveTo(26, -12, 38, 0);
    ctx.quadraticCurveTo(26, 12, 10, 0);
    ctx.fill();

    // Sighting arm / index pointer
    ctx.strokeStyle = s.aligned ? "#fff5c2" : "#314d43";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-12, 0);
    ctx.lineTo(r + 14, 0);
    ctx.stroke();

    // Pivot jewel
    ctx.fillStyle = s.aligned ? "#f4d35e" : "#d96b83";
    ctx.strokeStyle = "#4d3c23";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  // --- Level 1 Tutorial Card ---
  function drawTutorialCard(w, h) {
    if (state.level !== 1 || w < 520) return;

    const steps = [
      { done: state.tutorial.moved, label: "Move sextant (Drag / WASD)" },
      { done: state.tutorial.nodeAligned, label: "Align to sun (Space / Enter)" },
      { done: state.tutorial.safeLane, label: "Link +/− safe sea-lane" },
    ];
    const allDone = steps.every((s) => s.done);

    const cardW = 212;
    const cardH = allDone ? 108 : 96;
    const px = 18;
    const py = h * 0.14;

    ctx.save();
    ctx.fillStyle = "rgba(250, 248, 242, 0.86)";
    ctx.strokeStyle = allDone ? "rgba(61, 148, 98, 0.9)" : "rgba(201, 166, 107, 0.85)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(px, py, cardW, cardH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#244034";
    ctx.font = "bold 12px Georgia, serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("TUTORIAL · LEVEL 1", px + 12, py + 18);

    ctx.font = "11.5px Georgia, serif";
    steps.forEach((step, idx) => {
      const sy = py + 38 + idx * 20;
      ctx.fillStyle = step.done ? "#2f7d57" : "#586c61";
      ctx.fillText(`${step.done ? "✓" : "○"} ${step.label}`, px + 12, sy);
    });

    if (allDone) {
      ctx.fillStyle = "#2f7d57";
      ctx.font = "bold 11px Georgia, serif";
      ctx.fillText("★ Tutorial complete!", px + 12, py + 95);
    }

    ctx.restore();
  }

  function drawParticles() {
    for (const p of state.particles) {
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (0.5 + 0.5 * alpha), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // --- Main Render ---
  function render() {
    const { width: w, height: h, dpr } = state.viewport;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const horizonY = h * 0.44;

    drawSkyAndClouds(w, h, horizonY);
    drawOceanLanes(w, h, horizonY);
    drawConservatoryFrame(w, h);
    drawBotanicals(w, h);
    drawMotes(w, h);
    drawPuzzleTable();
    drawHazards(w, h);
    drawSextant();
    drawParticles();
    drawTutorialCard(w, h);
    drawFeedbackBanner(w);
  }

  function gameLoop(timestamp) {
    if (!state.lastTime) state.lastTime = timestamp;
    const dt = Math.min(0.05, (timestamp - state.lastTime) / 1000);
    state.lastTime = timestamp;

    update(dt);
    render();

    state.rafId = requestAnimationFrame(gameLoop);
  }

  // --- Bootstrap ---
  function init() {
    initSceneEntities();
    window.addEventListener("resize", resizeCanvas);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    resetBtn.addEventListener("click", () => {
      playButtonSound();
      resetLevel();
    });
    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        playButtonSound();
        nextLevel();
      });
    }
    if (bossBtn) {
      bossBtn.addEventListener("click", () => {
        playButtonSound();
        startBossLevel();
      });
    }
    if (audioBtn) audioBtn.addEventListener("click", toggleAudio);
    if (settingsAudioToggle) settingsAudioToggle.addEventListener("click", toggleAudio);
    if (pauseBtn) {
      pauseBtn.addEventListener("click", () => {
        playButtonSound();
        togglePause();
      });
    }
    if (pauseResumeBtn) {
      pauseResumeBtn.addEventListener("click", () => {
        playButtonSound();
        closeMainMenu();
      });
    }
    if (pauseRestartBtn) {
      pauseRestartBtn.addEventListener("click", () => {
        playButtonSound();
        resetLevel();
        closeMainMenu();
      });
    }
    if (completeNextBtn) {
      completeNextBtn.addEventListener("click", () => {
        playButtonSound();
        nextLevel();
        closeMainMenu();
      });
    }
    if (completeRestartBtn) {
      completeRestartBtn.addEventListener("click", () => {
        playButtonSound();
        resetLevel();
        closeMainMenu();
      });
    }
    if (gameoverRestartBtn) {
      gameoverRestartBtn.addEventListener("click", () => {
        playButtonSound();
        state.lives = 3;
        resetLevel();
        closeMainMenu();
      });
    }
    if (victoryReplayBtn) {
      victoryReplayBtn.addEventListener("click", () => {
        playButtonSound();
        state.level = 1;
        state.score = 0;
        state.lives = 3;
        resetLevel();
        closeMainMenu();
      });
    }
    if (menuBtn) {
      menuBtn.addEventListener("click", () => {
        playButtonSound();
        openMainMenu();
      });
    }
    if (menuPlayBtn) {
      menuPlayBtn.addEventListener("click", () => {
        playButtonSound();
        closeMainMenu();
      });
    }
    if (menuLevelsBtn) {
      menuLevelsBtn.addEventListener("click", () => {
        playButtonSound();
        showMenuPanel(menuPanelLevels);
      });
    }
    if (menuInstructionsBtn) {
      menuInstructionsBtn.addEventListener("click", () => {
        playButtonSound();
        showMenuPanel(menuPanelInstructions);
      });
    }
    if (menuSettingsBtn) {
      menuSettingsBtn.addEventListener("click", () => {
        playButtonSound();
        showMenuPanel(menuPanelSettings);
      });
    }
    if (menuExitBtn) {
      menuExitBtn.addEventListener("click", () => {
        playButtonSound();
        showMenuPanel(menuPanelExit);
      });
    }
    document.querySelectorAll(".back-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        playButtonSound();
        showMenuPanel(menuHomeEl);
      });
    });
    document.querySelectorAll("[data-level]").forEach((btn) => {
      btn.addEventListener("click", () => {
        playButtonSound();
        state.level = Number(btn.getAttribute("data-level")) || 1;
        resetLevel();
        closeMainMenu();
      });
    });
    if (puShieldBtn) {
      puShieldBtn.addEventListener("click", () => {
        playButtonSound();
        state.shieldTimer = 6;
        const pos = getSextantScreenPos();
        spawnParticles(pos.x, pos.y, "#7ce6f2", 14);
        statusEl.textContent = "Shield active for 6s — spore contamination blocked!";
      });
    }
    if (puSlowBtn) {
      puSlowBtn.addEventListener("click", () => {
        playButtonSound();
        state.slowMoTimer = 6;
        statusEl.textContent = "Slow-Mo active for 6s — shoals and spores slowed!";
      });
    }
    if (puCleanseBtn) {
      puCleanseBtn.addEventListener("click", () => {
        playButtonSound();
        state.contamination = 0;
        state.contaminatedTimer = 0;
        state.dangerZones = [];
        const pos = getSextantScreenPos();
        spawnParticles(pos.x, pos.y, "#7ae0a4", 18);
        statusEl.textContent = "Contamination cleansed & danger zones cleared!";
        syncHud();
      });
    }
    if (puMovesBtn) {
      puMovesBtn.addEventListener("click", () => {
        playButtonSound();
        if (state.maxMoves !== null) {
          state.maxMoves += 5;
          state.outOfMoves = false;
          evaluateRails();
          statusEl.textContent = "Added +5 extra moves to your budget!";
          syncHud();
        } else {
          statusEl.textContent = "Tutorial level already has unlimited moves.";
        }
      });
    }
    if (puAlignBtn) {
      puAlignBtn.addEventListener("click", () => {
        playButtonSound();
        alignSextant();
      });
    }

    // Mobile-friendly touch controls (press & hold supported)
    const bindHold = (id, key) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener("pointerdown", () => { state.sextant.keys[key] = true; });
      el.addEventListener("pointerup", () => { state.sextant.keys[key] = false; });
      el.addEventListener("pointerleave", () => { state.sextant.keys[key] = false; });
      el.addEventListener("pointercancel", () => { state.sextant.keys[key] = false; });
    };
    bindHold("mc-left", "arrowleft");
    bindHold("mc-right", "arrowright");
    bindHold("mc-up", "arrowup");
    bindHold("mc-down", "arrowdown");
    bindHold("mc-rot-l", "q");
    bindHold("mc-rot-r", "e");
    const mcAlign = document.getElementById("mc-align");
    if (mcAlign) mcAlign.addEventListener("click", () => { playButtonSound(); alignSextant(); });

    // Responsive ResizeObserver for smooth orientation & container resizing
    if (typeof ResizeObserver !== "undefined" && canvas.parentElement) {
      new ResizeObserver(resizeCanvas).observe(canvas.parentElement);
    }

    resetLevel();
    resizeCanvas();
    updateSextantAlignment();
    refreshProgressUI();
    state.rafId = requestAnimationFrame(gameLoop);
  }

  init();
})();
