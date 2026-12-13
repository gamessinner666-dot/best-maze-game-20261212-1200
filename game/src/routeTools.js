// Route-Rewriting Tools for HEDGECRAFT:
// [1] Brass Shears (cut Jasmine-Vine Trellis), [2] Cedar Plank (bridge Reflecting Canal),
// [3] Sun Prism (bounce sunbeams to hold Dusk Gates open & chart corridors),
// [4] Echo Kite (5-tile BFS acoustic wavefront that reflects amber off dead ends & glints toward Exit).

import { cellIndex, computeDeadEndPeel, DIRS, isWallLike, TILE } from './mazeGenerator.js';
import { recomputeSunbeams } from './sundialEngine.js';

export const TOOL_HINTS = {
  idle: 'WASD / Arrows or click adjacent tiles. Press 1–4 or click a tool to reshape the route.',
  shears: 'BRASS SHEARS armed — click or press a direction toward a jasmine-vine trellis to cut a shortcut.',
  plank: 'CEDAR PLANK armed — click or press a direction toward a turquoise canal to lay a footbridge.',
  prism: 'SUN PRISM — press 3 or click your tile to place a crystal prism that beams open Dusk Gates.',
  kite: 'ECHO KITE — sends a golden breeze wave that rebounds in amber off nearby dead ends.',
};

export function createToolInventory(spec) {
  return {
    charges: { ...spec.tools },
    armed: null, // 'shears' | 'plank' | null
    echoWaves: [], // { origin, cells: [{x,y,dist,isDead}], bornAt, ttl }
  };
}

/**
 * [1] Brass Shears: permanently cuts an adjacent Jasmine-Vine Trellis into a passable shortcut.
 */
export function useBrassShears(maze, sundial, inventory, targetX, targetY, nowMs, spawnParticles) {
  if (inventory.charges.shears <= 0) return { ok: false, reason: 'No shears left.' };
  const idx = cellIndex(maze.cols, targetX, targetY);
  if (maze.grid[idx] !== TILE.TRELLIS) return { ok: false, reason: 'Aim shears at a jasmine-vine trellis.' };

  maze.grid[idx] = TILE.SHEARED;
  inventory.charges.shears -= 1;
  inventory.armed = null;
  sundial.toolsUsed += 1;
  sundial.shortcutsCut += 1;

  // Recompute dead ends after geometry mutation
  const peel = computeDeadEndPeel(maze.grid, maze.cols, maze.rows, maze.start, maze.exit);
  maze.deadDepth = peel.deadDepth;
  maze.deadTips = peel.deadTips;
  recomputeSunbeams(sundial, maze);

  sundial.floats.push({
    x: targetX,
    y: targetY,
    text: 'SHORTCUT CUT',
    color: '#2c7d48',
    bornAt: nowMs,
    ttl: 1800,
  });

  if (spawnParticles) spawnParticles(targetX, targetY, 'petals', 18);
  return { ok: true, mutated: { x: targetX, y: targetY } };
}

/**
 * [2] Cedar Plank: lays a timber footbridge across an adjacent Reflecting Canal.
 */
export function placeCedarPlank(maze, sundial, inventory, targetX, targetY, nowMs, spawnParticles) {
  if (inventory.charges.plank <= 0) return { ok: false, reason: 'No cedar planks left.' };
  const idx = cellIndex(maze.cols, targetX, targetY);
  if (maze.grid[idx] !== TILE.CANAL) return { ok: false, reason: 'Aim plank at a turquoise canal.' };

  maze.grid[idx] = TILE.PLANK;
  inventory.charges.plank -= 1;
  inventory.armed = null;
  sundial.toolsUsed += 1;
  sundial.shortcutsCut += 1;

  sundial.floats.push({
    x: targetX,
    y: targetY,
    text: 'CANAL BRIDGED',
    color: '#1b8994',
    bornAt: nowMs,
    ttl: 1800,
  });

  if (spawnParticles) spawnParticles(targetX, targetY, 'splash', 14);
  return { ok: true, mutated: { x: targetX, y: targetY } };
}

/**
 * [3] Sun Prism: deploys a crystal prism on the player's current tile, projecting 4-way golden sunbeams.
 */
export function deploySunPrism(maze, sundial, inventory, playerX, playerY, discoverCell, nowMs, spawnParticles) {
  if (inventory.charges.prism <= 0) return { ok: false, reason: 'No sun prisms left.' };
  if (maze.prisms.some((p) => p.x === playerX && p.y === playerY)) {
    return { ok: false, reason: 'A prism already stands on this flagstone.' };
  }

  maze.prisms.push({ x: playerX, y: playerY, placedAt: nowMs });
  inventory.charges.prism -= 1;
  inventory.armed = null;
  sundial.toolsUsed += 1;
  recomputeSunbeams(sundial, maze);

  // Sunbeams immediately chart every illuminated cell on the vellum automap
  for (const beam of sundial.sunbeams) {
    for (const c of beam.cells) {
      discoverCell(c.x, c.y, nowMs);
    }
  }

  sundial.floats.push({
    x: playerX,
    y: playerY,
    text: 'SUNBEAM LIT',
    color: '#d4941e',
    bornAt: nowMs,
    ttl: 1900,
  });

  if (spawnParticles) spawnParticles(playerX, playerY, 'gold', 16);
  return { ok: true };
}

/**
 * [4] Echo Kite: runs a 6-tile BFS acoustic wavefront; reveals cells, marks dead ends in amber, and glints toward exit.
 */
export function launchEchoKite(maze, sundial, inventory, playerX, playerY, discoverCell, stampDeadEnd, nowMs) {
  if (inventory.charges.kite <= 0) return { ok: false, reason: 'No echo kite charges left.' };
  inventory.charges.kite -= 1;
  inventory.armed = null;
  sundial.toolsUsed += 1;

  const maxDist = 6;
  const startIdx = cellIndex(maze.cols, playerX, playerY);
  const visited = new Set([startIdx]);
  const queue = [{ x: playerX, y: playerY, dist: 0 }];
  const cells = [];

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const idx = cellIndex(maze.cols, cur.x, cur.y);
    const isDead = maze.deadTips.has(idx);
    cells.push({ x: cur.x, y: cur.y, dist: cur.dist, isDead });
    discoverCell(cur.x, cur.y, nowMs + cur.dist * 60);
    if (isDead && stampDeadEnd) stampDeadEnd(cur.x, cur.y);

    if (cur.dist >= maxDist) continue;
    for (const d of DIRS) {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      if (nx < 0 || nx >= maze.cols || ny < 0 || ny >= maze.rows) continue;
      const nIdx = cellIndex(maze.cols, nx, ny);
      if (visited.has(nIdx) || isWallLike(maze.grid[nIdx])) continue;
      visited.add(nIdx);
      queue.push({ x: nx, y: ny, dist: cur.dist + 1 });
    }
  }

  // Always reveal exit bearing glint
  const angleToExit = Math.atan2(maze.exit.y - playerY, maze.exit.x - playerX);
  inventory.echoWaves.push({
    origin: { x: playerX, y: playerY },
    cells,
    angleToExit,
    bornAt: nowMs,
    ttl: 1700,
  });

  return { ok: true };
}
