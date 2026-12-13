// Instant-response Player Controller:
// Sub-cell visual glide, Ariadne's vermilion silk thread, sepia chalk backtrack trail,
// progressive wet-ink automap discovery, and turnstile rotation.

import { cellIndex, DIRS, isWalkable, isWallLike, TILE } from './mazeGenerator.js';
import { advanceSundialOnStep, isDuskGateLocked, stepClockworkWardens } from './sundialEngine.js';

export function createPlayerState(maze, nowMs) {
  const n = maze.cols * maze.rows;
  const discoveredAt = new Float64Array(n);
  const visitedCount = new Uint16Array(n);
  const stampedDeadEnds = new Set();

  const player = {
    x: maze.start.x,
    y: maze.start.y,
    renderX: maze.start.x,
    renderY: maze.start.y,
    facingX: 1,
    facingY: 0,
    thread: [{ x: maze.start.x, y: maze.start.y }],   // Active Ariadne's vermilion silk thread
    backtrackEdges: [],                                // Sepia chalk-dash edges left when reversing
    allPath: [{ x: maze.start.x, y: maze.start.y }],  // Full history for finish certificate
    discoveredAt,
    visitedCount,
    stampedDeadEnds,
    chartedCount: 0,
    moveBump: null, // { dx, dy, bornAt }
  };

  visitedCount[cellIndex(maze.cols, maze.start.x, maze.start.y)] = 1;
  revealSightlines(player, maze, maze.start.x, maze.start.y, nowMs);
  return player;
}

export function discoverCell(player, maze, x, y, nowMs) {
  if (x < 0 || x >= maze.cols || y < 0 || y >= maze.rows) return;
  const idx = cellIndex(maze.cols, x, y);
  if (player.discoveredAt[idx] === 0) {
    player.discoveredAt[idx] = Math.max(1, nowMs);
    if (!isWallLike(maze.grid[idx])) {
      player.chartedCount += 1;
    }
  }
}

export function revealSightlines(player, maze, px, py, nowMs) {
  // Always reveal immediate 3x3 neighborhood around player
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      discoverCell(player, maze, px + dx, py + dy, nowMs);
    }
  }
  // Cast corridor sightlines in all 4 cardinal directions up to 5 tiles
  for (const d of DIRS) {
    for (let step = 1; step <= 5; step++) {
      const nx = px + d.dx * step;
      const ny = py + d.dy * step;
      if (nx < 0 || nx >= maze.cols || ny < 0 || ny >= maze.rows) break;
      discoverCell(player, maze, nx, ny, nowMs);
      // Also ink flanking walls beside visible corridor
      discoverCell(player, maze, nx + d.dy, ny + d.dx, nowMs);
      discoverCell(player, maze, nx - d.dy, ny - d.dx, nowMs);
      if (isWallLike(maze.grid[cellIndex(maze.cols, nx, ny)])) break;
    }
  }
}

export function attemptPlayerStep(player, maze, sundial, dx, dy, nowMs) {
  const nx = player.x + dx;
  const ny = player.y + dy;
  player.facingX = dx;
  player.facingY = dy;

  if (nx < 0 || nx >= maze.cols || ny < 0 || ny >= maze.rows) {
    player.moveBump = { dx, dy, bornAt: nowMs };
    return { moved: false, reason: 'edge' };
  }

  const tile = maze.grid[cellIndex(maze.cols, nx, ny)];
  if (tile === TILE.CANAL) {
    player.moveBump = { dx, dy, bornAt: nowMs };
    return { moved: false, reason: 'canal', target: { x: nx, y: ny } };
  }
  if (tile === TILE.TRELLIS) {
    player.moveBump = { dx, dy, bornAt: nowMs };
    return { moved: false, reason: 'trellis', target: { x: nx, y: ny } };
  }
  if (tile === TILE.DUSK_GATE) {
    const gate = maze.duskGates.find((g) => g.x === nx && g.y === ny);
    if (isDuskGateLocked(sundial, gate)) {
      player.moveBump = { dx, dy, bornAt: nowMs };
      sundial.floats.push({
        x: nx,
        y: ny,
        text: 'DUSK GATE LOCKED',
        color: '#a84432',
        bornAt: nowMs,
        ttl: 1500,
      });
      return { moved: false, reason: 'dusk_gate', target: { x: nx, y: ny } };
    }
  }
  if (tile === TILE.TURNSTILE) {
    const ts = maze.turnstiles.find((t) => t.x === nx && t.y === ny);
    const movingHoriz = Math.abs(dx) === 1;
    if (ts && ((ts.axis === 'H' && !movingHoriz) || (ts.axis === 'V' && movingHoriz))) {
      player.moveBump = { dx, dy, bornAt: nowMs };
      return { moved: false, reason: 'turnstile_blocked', target: { x: nx, y: ny } };
    }
  }
  if (!isWalkable(tile, false)) {
    player.moveBump = { dx, dy, bornAt: nowMs };
    return { moved: false, reason: 'wall' };
  }

  // Rotate turnstile if we are leaving one
  const leavingTs = maze.turnstiles.find((t) => t.x === player.x && t.y === player.y);
  if (leavingTs) {
    leavingTs.axis = leavingTs.axis === 'H' ? 'V' : 'H';
  }

  const prevX = player.x;
  const prevY = player.y;
  player.x = nx;
  player.y = ny;
  player.visitedCount[cellIndex(maze.cols, nx, ny)] += 1;
  player.allPath.push({ x: nx, y: ny });

  // Ariadne's vermilion silk thread + sepia chalk backtrack memory
  if (player.thread.length >= 2) {
    const prevNode = player.thread[player.thread.length - 2];
    if (prevNode.x === nx && prevNode.y === ny) {
      player.thread.pop();
      player.backtrackEdges.push({ x1: prevX, y1: prevY, x2: nx, y2: ny });
      sundial.backtracks += 1;
    } else {
      player.thread.push({ x: nx, y: ny });
    }
  } else {
    player.thread.push({ x: nx, y: ny });
  }

  revealSightlines(player, maze, nx, ny, nowMs);
  const { hitBriar } = advanceSundialOnStep(sundial, maze, nx, ny, nowMs);
  if (hitBriar) {
    player.stampedDeadEnds.add(cellIndex(maze.cols, nx, ny));
  }

  const reachedExit = nx === maze.exit.x && ny === maze.exit.y;
  let spotted = false;
  if (!reachedExit) {
    const resW = stepClockworkWardens(sundial, maze, nx, ny, nowMs);
    spotted = resW.spotted;
  }
  return { moved: true, hitBriar, spotted, reachedExit };
}

export function updatePlayerGlide(player, dtSec) {
  const rate = Math.min(1, dtSec * 22);
  player.renderX += (player.x - player.renderX) * rate;
  player.renderY += (player.y - player.renderY) * rate;
  if (Math.abs(player.x - player.renderX) < 0.004) player.renderX = player.x;
  if (Math.abs(player.y - player.renderY) < 0.004) player.renderY = player.y;
}

export function getChartedRatio(player, maze) {
  if (maze.totalFloorCells <= 0) return 0;
  return Math.min(1, player.chartedCount / maze.totalFloorCells);
}
