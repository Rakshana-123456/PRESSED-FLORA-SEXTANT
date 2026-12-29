(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const levelEl = document.getElementById("level");
  const movesEl = document.getElementById("moves");
  const statusEl = document.getElementById("status-text");
  const resetBtn = document.getElementById("reset-btn");

  // --- Game State ---
  const state = {
    level: 1,
    moves: 0,
    gridSize: 4,
    tiles: [],
    board: { x: 0, y: 0, size: 0, cellSize: 0 },
    viewport: { width: 0, height: 0, dpr: 1 },
    lastTime: 0,
    time: 0,
    rafId: null,
  };

  // --- Tile Helpers ---
  // Each tile is a simple placeholder botanical segment:
  // type: "straight" | "corner" | "root" | "bloom"
  function createBoard(size) {
    const types = ["straight", "corner"];
    const tiles = [];

    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        let type = types[(row + col) % types.length];
        if (row === 0 && col === 0) type = "root";
        if (row === size - 1 && col === size - 1) type = "bloom";

        const rotation = Math.floor(Math.random() * 4);
        tiles.push({
          row,
          col,
          type,
          rotation, // target 90deg step (0..3)
          angle: (rotation * Math.PI) / 2, // smoothed render angle
        });
      }
    }

    return tiles;
  }

  function resetLevel() {
    state.moves = 0;
    state.tiles = createBoard(state.gridSize);
    levelEl.textContent = String(state.level);
    movesEl.textContent = String(state.moves);
    statusEl.textContent = "Click or tap any tile to rotate its stem.";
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

    // Compute centered square board with padding
    const padding = 24;
    const usableW = state.viewport.width - padding * 2;
    const usableH = state.viewport.height - padding * 2;
    const boardSize = Math.max(120, Math.min(usableW, usableH));

    state.board.size = boardSize;
    state.board.cellSize = boardSize / state.gridSize;
    state.board.x = (state.viewport.width - boardSize) / 2;
    state.board.y = (state.viewport.height - boardSize) / 2;
  }

  // --- Input Handling ---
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
    const tile = getTileAtPointer(event.clientX, event.clientY);
    if (!tile) return;

    tile.rotation += 1;
    state.moves += 1;
    movesEl.textContent = String(state.moves);
  }

  // --- Game Loop: Update & Render ---
  function update(dt) {
    state.time += dt;

    // Smoothly ease each tile's visual rotation toward its target angle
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
  }

  function drawTile(tile) {
    const { x: bx, y: by, cellSize } = state.board;
    const cx = bx + tile.col * cellSize + cellSize / 2;
    const cy = by + tile.row * cellSize + cellSize / 2;
    const pad = cellSize * 0.08;
    const inner = cellSize - pad * 2;
    const half = inner / 2;

    // Tile background
    ctx.save();
    ctx.translate(cx, cy);

    ctx.fillStyle = "#fcfaf4";
    ctx.strokeStyle = "#cfc5b2";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-half, -half, inner, inner, 8);
    ctx.fill();
    ctx.stroke();

    // Rotate stem artwork
    ctx.rotate(tile.angle);
    ctx.strokeStyle = "#4c7c59";
    ctx.lineWidth = Math.max(4, cellSize * 0.1);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    ctx.beginPath();
    if (tile.type === "straight") {
      ctx.moveTo(0, -half * 0.9);
      ctx.lineTo(0, half * 0.9);
    } else if (tile.type === "corner") {
      ctx.moveTo(0, -half * 0.9);
      ctx.quadraticCurveTo(0, 0, half * 0.9, 0);
    } else if (tile.type === "root") {
      ctx.moveTo(0, 0);
      ctx.lineTo(half * 0.9, 0);
    } else if (tile.type === "bloom") {
      ctx.moveTo(-half * 0.9, 0);
      ctx.lineTo(0, 0);
    }
    ctx.stroke();

    // Decorative node for root and bloom
    if (tile.type === "root") {
      ctx.fillStyle = "#7a5c3e";
      ctx.beginPath();
      ctx.arc(0, 0, cellSize * 0.14, 0, Math.PI * 2);
      ctx.fill();
    } else if (tile.type === "bloom") {
      const pulse = 1 + Math.sin(state.time * 3) * 0.08;
      ctx.fillStyle = "#d96b83";
      ctx.beginPath();
      ctx.arc(0, 0, cellSize * 0.16 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f4d35e";
      ctx.beginPath();
      ctx.arc(0, 0, cellSize * 0.07 * pulse, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function render() {
    const { width, height, dpr } = state.viewport;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Clear canvas with soft parchment background
    ctx.fillStyle = "#ede6d8";
    ctx.fillRect(0, 0, width, height);

    // Subtle board frame
    const { x, y, size } = state.board;
    ctx.fillStyle = "#e2d8c5";
    ctx.beginPath();
    ctx.roundRect(x - 8, y - 8, size + 16, size + 16, 12);
    ctx.fill();

    // Draw all tiles
    for (const tile of state.tiles) {
      drawTile(tile);
    }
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
    window.addEventListener("resize", resizeCanvas);
    canvas.addEventListener("pointerdown", onPointerDown);
    resetBtn.addEventListener("click", resetLevel);

    resetLevel();
    resizeCanvas();
    state.rafId = requestAnimationFrame(gameLoop);
  }

  init();
})();
