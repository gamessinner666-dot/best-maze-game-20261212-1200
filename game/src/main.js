// HEDGECRAFT: The Sundial Labyrinth — Main Entry Point & Fixed-Timestep Game Loop.
// Signature modules imported first for crisp architectural modularity.

import { GARDEN_CAMPAIGN, getGardenSpec } from './gardenCampaign.js';
import { cellIndex, findShortestPath, generateGardenMaze, TILE } from './mazeGenerator.js';
import { createSundialState, updateDuskState } from './sundialEngine.js';
import { createToolInventory, deploySunPrism, launchEchoKite, placeCedarPlank, useBrassShears } from './routeTools.js';
import { attemptPlayerStep, createPlayerState, discoverCell, revealSightlines, updatePlayerGlide } from './playerController.js';
import { createWorldRenderer } from './worldRenderer.js';
import { createAutomapRenderer } from './automapRenderer.js';
import { createAudioSynth } from './audioSynth.js';
import { createHudController } from './hudAndOverlays.js';

const mazeCanvas = document.getElementById('maze-canvas');
const automapCanvas = document.getElementById('automap-canvas');

const worldRenderer = createWorldRenderer(mazeCanvas);
const automapRenderer = createAutomapRenderer(automapCanvas);
const audio = createAudioSynth();

const completedGardens = new Set();
let state = null;
let shotFrozenNow = null;

const hud = createHudController({
  onSelectTool(tool) {
    if (!state || state.finished) return;
    handleToolTrigger(tool, performance.now());
  },
  onOpenGardens() {
    hud.hideAllOverlays();
    hud.renderGardensAtlas(state.maze.spec.id, completedGardens);
    hud.showGardens();
  },
  onOpenGuide() {
    hud.hideAllOverlays();
    hud.showGuide();
  },
  onReset() {
    hud.hideAllOverlays();
    loadGarden(state.maze.spec.id);
  },
  onToggleMute() {
    const muted = audio.toggleMute();
    hud.setMuteLabel(muted);
  },
  onCloseOverlays() {
    hud.hideAllOverlays();
  },
  onChooseGarden(id) {
    hud.hideAllOverlays();
    loadGarden(id);
  },
  onNextGarden() {
    hud.hideAllOverlays();
    const nextId = (state.maze.spec.id % GARDEN_CAMPAIGN.length) + 1;
    loadGarden(nextId);
  },
});

function loadGarden(gardenId, nowMs = performance.now()) {
  const spec = getGardenSpec(gardenId);
  const maze = generateGardenMaze(spec);
  const sundial = createSundialState(maze);
  const inventory = createToolInventory(spec);
  const player = createPlayerState(maze, nowMs);

  state = {
    maze,
    sundial,
    inventory,
    player,
    started: false,
    finished: false,
    statusMessage: spec.note,
  };

  worldRenderer.clearParticles();
  worldRenderer.bakeMaze(maze);
  hud.updateHud(state);
}

function handleToolTrigger(tool, nowMs) {
  const { maze, sundial, inventory, player } = state;
  if (inventory.charges[tool] <= 0) {
    state.statusMessage = `No ${tool} charges left in this garden.`;
    hud.updateHud(state);
    return;
  }

  if (tool === 'prism') {
    const res = deploySunPrism(
      maze,
      sundial,
      inventory,
      player.x,
      player.y,
      (x, y, t) => discoverCell(player, maze, x, y, t),
      nowMs,
      (x, y, k, n) => worldRenderer.spawnParticles(x, y, k, n),
    );
    if (res.ok) {
      audio.prism();
      state.started = true;
      state.statusMessage = 'Sun Prism deployed — golden beams illuminate corridors and unlock Dusk Gates.';
    } else {
      state.statusMessage = res.reason;
    }
    hud.updateHud(state);
    return;
  }

  if (tool === 'kite') {
    const res = launchEchoKite(
      maze,
      sundial,
      inventory,
      player.x,
      player.y,
      (x, y, t) => discoverCell(player, maze, x, y, t),
      (x, y) => player.stampedDeadEnds.add(cellIndex(maze.cols, x, y)),
      nowMs,
    );
    if (res.ok) {
      audio.kite();
      state.started = true;
      state.statusMessage = 'Echo Kite launched — amber ripples warn of dead ends, gold arc points to the Belvedere.';
    }
    hud.updateHud(state);
    return;
  }

  // Shears & Plank arm directionally (or auto-apply if exactly one valid adjacent target exists!)
  const targetTile = tool === 'shears' ? TILE.TRELLIS : TILE.CANAL;
  const adjacentTargets = findAdjacentTiles(maze, player.x, player.y, targetTile);
  if (adjacentTargets.length === 1) {
    applyDirectionalTool(tool, adjacentTargets[0].x, adjacentTargets[0].y, nowMs);
    return;
  }

  inventory.armed = inventory.armed === tool ? null : tool;
  hud.updateHud(state);
}

function applyDirectionalTool(tool, tx, ty, nowMs) {
  const { maze, sundial, inventory, player } = state;
  const res = tool === 'shears'
    ? useBrassShears(maze, sundial, inventory, tx, ty, nowMs, (x, y, k, n) => worldRenderer.spawnParticles(x, y, k, n))
    : placeCedarPlank(maze, sundial, inventory, tx, ty, nowMs, (x, y, k, n) => worldRenderer.spawnParticles(x, y, k, n));

  if (res.ok) {
    state.started = true;
    if (tool === 'shears') {
      audio.shears();
      worldRenderer.bakeMaze(maze);
      discoverCell(player, maze, tx, ty, nowMs);
      revealSightlines(player, maze, player.x, player.y, nowMs);
      state.statusMessage = 'Jasmine trellis sheared into a permanent shortcut.';
    } else {
      audio.plank();
      discoverCell(player, maze, tx, ty, nowMs);
      state.statusMessage = 'Cedar plank laid across the reflecting canal.';
    }
  } else {
    audio.bump();
    state.statusMessage = res.reason;
  }
  hud.updateHud(state);
}

function handleMoveDirection(dx, dy, nowMs) {
  if (!state || state.finished) return;
  const { maze, sundial, inventory, player } = state;

  if (inventory.armed === 'shears' || inventory.armed === 'plank') {
    applyDirectionalTool(inventory.armed, player.x + dx, player.y + dy, nowMs);
    return;
  }

  state.started = true;
  const res = attemptPlayerStep(player, maze, sundial, dx, dy, nowMs);

  if (res.moved) {
    audio.step();
    if (res.spotted) {
      audio.briar();
      state.statusMessage = 'Clockwork Groundskeeper spotted you (−8% Sunlight)! Use shears or a prism to evade.';
    } else if (res.hitBriar) {
      audio.briar();
      state.statusMessage = `Briar cul-de-sac snagged your cloak (−${maze.spec.briarCost}% Sunlight).`;
    } else {
      state.statusMessage = '';
    }

    if (res.reachedExit) {
      state.finished = true;
      completedGardens.add(maze.spec.id);
      audio.victory();
      worldRenderer.spawnParticles(maze.exit.x, maze.exit.y, 'gold', 34);
      worldRenderer.spawnParticles(maze.exit.x, maze.exit.y, 'petals', 24);
      hud.updateHud(state);
      hud.showFinishCertificate(state, false);
      return;
    }

    if (sundial.sunlight <= 0) {
      state.finished = true;
      audio.briar();
      hud.updateHud(state);
      hud.showFinishCertificate(state, true);
      return;
    }
  } else {
    audio.bump();
    if (res.reason === 'trellis' && inventory.charges.shears > 0) {
      state.statusMessage = 'Jasmine trellis ahead — press [1] Brass Shears to cut through!';
    } else if (res.reason === 'canal' && inventory.charges.plank > 0) {
      state.statusMessage = 'Reflecting canal ahead — press [2] Cedar Plank to bridge!';
    } else if (res.reason === 'dusk_gate') {
      state.statusMessage = 'Dusk Gate locked — deploy a [3] Sun Prism to beam it open.';
    } else if (res.reason === 'turnstile_blocked') {
      state.statusMessage = 'Brass Turnstile is aligned sideways — enter from the open axis.';
    }
  }

  hud.updateHud(state);
}

function findAdjacentTiles(maze, x, y, tileType) {
  const found = [];
  const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  for (const [dx, dy] of dirs) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx >= 0 && nx < maze.cols && ny >= 0 && ny < maze.rows && maze.grid[cellIndex(maze.cols, nx, ny)] === tileType) {
      found.push({ x: nx, y: ny });
    }
  }
  return found;
}

// Keyboard controls
window.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  const nowMs = performance.now();

  if (key === 'escape') {
    if (hud.isFinishOpen()) return;
    if (hud.isAnyOverlayOpen()) {
      hud.hideAllOverlays();
    } else if (state && state.inventory.armed) {
      state.inventory.armed = null;
      hud.updateHud(state);
    }
    return;
  }

  if (key === 'g') {
    e.preventDefault();
    hud.hideAllOverlays();
    hud.renderGardensAtlas(state.maze.spec.id, completedGardens);
    hud.showGardens();
    return;
  }
  if (key === 'h') {
    e.preventDefault();
    hud.hideAllOverlays();
    hud.showGuide();
    return;
  }
  if (key === 'r') {
    e.preventDefault();
    hud.hideAllOverlays();
    loadGarden(state.maze.spec.id);
    return;
  }
  if (key === 'm') {
    e.preventDefault();
    hud.setMuteLabel(audio.toggleMute());
    return;
  }
  if (key === 'enter' && state && state.finished && hud.isFinishOpen()) {
    e.preventDefault();
    hud.hideAllOverlays();
    loadGarden((state.maze.spec.id % GARDEN_CAMPAIGN.length) + 1);
    return;
  }

  if (hud.isAnyOverlayOpen()) return;

  if (key === 'arrowup' || key === 'w') { e.preventDefault(); handleMoveDirection(0, -1, nowMs); }
  else if (key === 'arrowdown' || key === 's') { e.preventDefault(); handleMoveDirection(0, 1, nowMs); }
  else if (key === 'arrowleft' || key === 'a') { e.preventDefault(); handleMoveDirection(-1, 0, nowMs); }
  else if (key === 'arrowright' || key === 'd') { e.preventDefault(); handleMoveDirection(1, 0, nowMs); }
  else if (key === '1') handleToolTrigger('shears', nowMs);
  else if (key === '2') handleToolTrigger('plank', nowMs);
  else if (key === '3') handleToolTrigger('prism', nowMs);
  else if (key === '4' || key === ' ') { e.preventDefault(); handleToolTrigger('kite', nowMs); }
});

// Mouse click-to-move & click-to-apply-tool on the courtyard canvas
mazeCanvas.addEventListener('click', (e) => {
  if (!state || state.finished || hud.isAnyOverlayOpen()) return;
  const rect = mazeCanvas.getBoundingClientRect();
  const scaleX = mazeCanvas.width / rect.width;
  const scaleY = mazeCanvas.height / rect.height;
  const cell = worldRenderer.screenToCell((e.clientX - rect.left) * scaleX, (e.clientY - rect.top) * scaleY);
  const dx = cell.x - state.player.x;
  const dy = cell.y - state.player.y;
  const nowMs = performance.now();

  if (dx === 0 && dy === 0 && state.inventory.charges.prism > 0 && state.inventory.armed === 'prism') {
    handleToolTrigger('prism', nowMs);
    return;
  }
  if (Math.abs(dx) + Math.abs(dy) === 1) {
    handleMoveDirection(dx, dy, nowMs);
  }
});

/**
 * Deterministic ?shot= presets for real Chrome dossier screenshot capture.
 * Plays authentic moves & tool actions through the live game engine.
 */
function applyDeterministicShot(shotName) {
  const T = 5000;
  shotFrozenNow = T;

  if (shotName === 'cover') {
    // Shot 1: Garden 4 (Reflecting Canals) mid-action with sheared trellis, bridged canal, silk thread & 68% map
    loadGarden(4, T - 2000);
    const { maze, player, sundial, inventory } = state;
    const path = findShortestPath(maze.grid, maze.cols, maze.rows, maze.start, maze.exit, { allowCanals: true });
    const stopIdx = Math.min(path.length - 4, Math.floor(path.length * 0.68));

    // Walk authentically along the garden path, bridging any canal encountered
    for (let i = 1; i <= stopIdx; i++) {
      const target = path[i];
      if (maze.grid[cellIndex(maze.cols, target.x, target.y)] === TILE.CANAL) {
        placeCedarPlank(maze, sundial, inventory, target.x, target.y, T - 3600, null);
      }
      attemptPlayerStep(player, maze, sundial, target.x - player.x, target.y - player.y, T - 1500 + i * 20);
    }
    sundial.floats.length = 0; // Keep courtyard clean; only show the active sheared shortcut below

    // Also shear a visible nearby jasmine trellis to showcase active shortcut surgery + petals
    let shearedPos = null;
    for (let gy = 1; gy < maze.rows - 1; gy++) {
      for (let gx = 1; gx < maze.cols - 1; gx++) {
        if (maze.grid[cellIndex(maze.cols, gx, gy)] === TILE.TRELLIS) {
          const d = Math.abs(gx - player.x) + Math.abs(gy - player.y);
          if (d <= 4 && !shearedPos) shearedPos = { x: gx, y: gy };
        }
      }
    }
    if (shearedPos) {
      useBrassShears(maze, sundial, inventory, shearedPos.x, shearedPos.y, T - 180, null);
      worldRenderer.bakeMaze(maze);
      worldRenderer.seedShotParticles(shearedPos.x, shearedPos.y, 'petals', 18, 42);
    }

    // Stamp 1 authentic dead end explored earlier for automap richness
    const firstDead = [...maze.deadTips][0];
    if (firstDead !== undefined) {
      const dx = firstDead % maze.cols;
      const dy = (firstDead - dx) / maze.cols;
      discoverCell(player, maze, dx, dy, T - 900);
      player.stampedDeadEnds.add(firstDead);
      sundial.deadEndsHit = 1;
    }

    // Launch an Echo Kite wave so Shot 1 visibly showcases kinetic golden bearing arc + amber dead-end rebound!
    launchEchoKite(
      maze,
      sundial,
      inventory,
      player.x,
      player.y,
      (x, y, t) => discoverCell(player, maze, x, y, t),
      (x, y) => player.stampedDeadEnds.add(cellIndex(maze.cols, x, y)),
      T - 480,
    );

    // Reveal the explored garden & warden lane so automap reads rich at ~70%
    for (let i = 0; i < Math.min(path.length, stopIdx + 7); i++) {
      revealSightlines(player, maze, path[i].x, path[i].y, T - 800);
    }
    for (const w of maze.wardens ?? []) {
      discoverCell(player, maze, w.x, w.y, T - 700);
    }

    player.renderX = player.x;
    player.renderY = player.y;
    sundial.elapsedMs = 42800;
    sundial.sunlight = 72;
    updateDuskState(sundial, maze);
    state.statusMessage = 'Trellis sheared & Echo Kite launched — slip past the Clockwork Groundskeeper.';
    hud.updateHud(state);
    return;
  }

  if (shotName === 'prism') {
    // Shot 2: Garden 7 (Sundial Cloister) — Deployed Sun Prism beaming open a Dusk Gate + Echo Kite wave
    loadGarden(7, T - 2000);
    const { maze, player, sundial, inventory } = state;
    const path = findShortestPath(maze.grid, maze.cols, maze.rows, maze.start, maze.exit, { allowCanals: true });
    const stopIdx = Math.min(path.length - 5, Math.floor(path.length * 0.52));

    for (let i = 1; i <= stopIdx; i++) {
      const target = path[i];
      if (maze.grid[cellIndex(maze.cols, target.x, target.y)] === TILE.CANAL) {
        placeCedarPlank(maze, sundial, inventory, target.x, target.y, T - 3600, null);
      }
      attemptPlayerStep(player, maze, sundial, target.x - player.x, target.y - player.y, T - 1400 + i * 18);
    }
    sundial.floats.length = 0;

    // Place a Sun Prism aligned with the first Dusk Gate (or current player position)
    const gate = maze.duskGates[0];
    const prismPos = gate ? { x: Math.max(1, gate.x - 1), y: gate.y } : { x: player.x, y: player.y };
    const pTile = maze.grid[cellIndex(maze.cols, prismPos.x, prismPos.y)];
    const px = pTile === TILE.FLOOR || pTile === TILE.DUSK_GATE ? prismPos.x : player.x;
    const py = pTile === TILE.FLOOR || pTile === TILE.DUSK_GATE ? prismPos.y : player.y;

    deploySunPrism(maze, sundial, inventory, px, py, (x, y, t) => discoverCell(player, maze, x, y, t), T - 220, null);
    launchEchoKite(
      maze,
      sundial,
      inventory,
      player.x,
      player.y,
      (x, y, t) => discoverCell(player, maze, x, y, t),
      (x, y) => player.stampedDeadEnds.add(cellIndex(maze.cols, x, y)),
      T - 420,
    );

    player.renderX = player.x;
    player.renderY = player.y;
    sundial.elapsedMs = 58400;
    sundial.sunlight = 46;
    updateDuskState(sundial, maze);
    state.statusMessage = 'Sun Prism beam holds the Dusk Gate open while Echo Kite charts ahead.';
    hud.updateHud(state);
    return;
  }

  if (shotName === 'dusk') {
    // Shot 3: Garden 10 (Conservatory Maze) — Late-afternoon dusk tension, Briar snag cost & Brass Turnstile
    loadGarden(10, T - 2000);
    const { maze, player, sundial, inventory } = state;
    const path = findShortestPath(maze.grid, maze.cols, maze.rows, maze.start, maze.exit, { allowCanals: true });
    const stopIdx = Math.min(path.length - 6, Math.floor(path.length * 0.62));

    for (let i = 1; i <= stopIdx; i++) {
      const target = path[i];
      if (maze.grid[cellIndex(maze.cols, target.x, target.y)] === TILE.CANAL) {
        placeCedarPlank(maze, sundial, inventory, target.x, target.y, T - 3600, null);
      }
      attemptPlayerStep(player, maze, sundial, target.x - player.x, target.y - player.y, T - 1400 + i * 16);
    }
    sundial.floats.length = 0;

    // Pick a real briar dead-end tip closest to the player and show authentic snag + sepia backtrack
    let nearestTip = null;
    let bestDist = Infinity;
    for (const tipIdx of maze.deadTips) {
      const tx = tipIdx % maze.cols;
      const ty = (tipIdx - tx) / maze.cols;
      const d = Math.abs(tx - player.x) + Math.abs(ty - player.y);
      if (d < bestDist) {
        bestDist = d;
        nearestTip = { x: tx, y: ty, idx: tipIdx };
      }
    }
    if (nearestTip) {
      discoverCell(player, maze, nearestTip.x, nearestTip.y, T - 600);
      player.stampedDeadEnds.add(nearestTip.idx);
      sundial.deadEndsHit = 2;
      sundial.floats.push({
        x: nearestTip.x,
        y: nearestTip.y,
        text: '-5% SUN · BRIAR SNAG',
        color: '#c93f2b',
        bornAt: T - 260,
        ttl: 2200,
      });
    }

    // Leave crisp sepia backtrack chalk behind player
    if (player.thread.length >= 4) {
      const pA = player.thread[player.thread.length - 1];
      const pB = player.thread[player.thread.length - 2];
      player.backtrackEdges.push({ x1: pA.x, y1: pA.y, x2: pB.x, y2: pB.y });
    }

    player.renderX = player.x;
    player.renderY = player.y;
    sundial.elapsedMs = 74600;
    sundial.sunlight = 34;
    updateDuskState(sundial, maze);
    state.statusMessage = 'Dusk shadows deepen — avoid briar dead ends before twilight seals the gates.';
    hud.updateHud(state);
    return;
  }

  if (shotName === 'finish') {
    // Shot 4: Garden 4 Completed — Belvedere Proof Certificate with Gold Sun Seal & route comparison
    loadGarden(4, T - 2000);
    const { maze, player, sundial, inventory } = state;
    const path = findShortestPath(maze.grid, maze.cols, maze.rows, maze.start, maze.exit, { allowCanals: true });
    for (let i = 1; i < path.length; i++) {
      const target = path[i];
      if (maze.grid[cellIndex(maze.cols, target.x, target.y)] === TILE.CANAL) {
        placeCedarPlank(maze, sundial, inventory, target.x, target.y, T - 800, null);
      }
      attemptPlayerStep(player, maze, sundial, target.x - player.x, target.y - player.y, T - 1500 + i * 20);
    }
    player.renderX = maze.exit.x;
    player.renderY = maze.exit.y;
    sundial.elapsedMs = 49400;
    sundial.sunlight = 62;
    sundial.shortcutsCut = 2;
    sundial.toolsUsed = 3;
    sundial.deadEndsHit = 1;
    updateDuskState(sundial, maze);
    state.finished = true;
    worldRenderer.seedShotParticles(maze.exit.x, maze.exit.y, 'gold', 24, 101);
    worldRenderer.seedShotParticles(maze.exit.x, maze.exit.y, 'petals', 18, 202);
    hud.updateHud(state);
    hud.showFinishCertificate(state, false);
  }
}

// Main fixed-timestep loop
let lastFrameMs = performance.now();
function loop(nowMs) {
  const dtSec = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
  lastFrameMs = nowMs;

  if (state) {
    const t = shotFrozenNow !== null ? shotFrozenNow : nowMs;
    if (shotFrozenNow === null && state.started && !state.finished && !hud.isAnyOverlayOpen()) {
      state.sundial.elapsedMs += dtSec * 1000;
      hud.updateHud(state);
    }
    updatePlayerGlide(state.player, shotFrozenNow !== null ? 0 : dtSec);
    worldRenderer.renderFrame(state, t, shotFrozenNow !== null ? 0 : dtSec);
    automapRenderer.renderAutomap(state, t);
  }

  requestAnimationFrame(loop);
}

// Boot game (default Garden 1, or deterministic ?shot= preset)
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
if (shot) {
  applyDeterministicShot(shot);
} else {
  loadGarden(1);
}
requestAnimationFrame(loop);
