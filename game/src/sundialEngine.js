// Sundial Daylight & Dusk-Shadow Engine:
// Every step advances the courtyard sundial; wrong turns into briar dead ends snag sunlight,
// lengthen shadows, and lock unlit Dusk Gates unless illuminated by a Sun Prism.

import { cellIndex, DIRS, isWallLike } from './mazeGenerator.js';

export function createSundialState(maze) {
  return {
    sunlight: 100,         // 100% midday -> 0% dusk
    steps: 0,
    elapsedMs: 0,
    deadEndsHit: 0,
    toolsUsed: 0,
    shortcutsCut: 0,
    backtracks: 0,
    snaggedTips: new Set(),
    duskLevel: 0,          // 0..1 visual dusk progression
    sunbeams: [],          // Array of { x, y, dir } lit by deployed Sun Prisms
    floats: [],            // Short diegetic floating world notices { x, y, text, color, bornAt }
  };
}

export function advanceSundialOnStep(sundial, maze, x, y, nowMs) {
  sundial.steps += 1;
  const drain = maze.spec.sunPerStep;
  sundial.sunlight = Math.max(0, sundial.sunlight - drain);

  let hitBriar = false;
  const idx = cellIndex(maze.cols, x, y);
  if (maze.deadTips.has(idx) && !sundial.snaggedTips.has(idx)) {
    sundial.snaggedTips.add(idx);
    sundial.deadEndsHit += 1;
    const cost = maze.spec.briarCost;
    sundial.sunlight = Math.max(0, sundial.sunlight - cost);
    hitBriar = true;
    sundial.floats.push({
      x,
      y,
      text: `-${cost}% SUN · BRIAR`,
      color: '#c93f2b',
      bornAt: nowMs,
      ttl: 2200,
    });
  }

  updateDuskState(sundial, maze);
  return { hitBriar };
}

export function updateDuskState(sundial, maze) {
  sundial.duskLevel = Math.max(0, Math.min(1, (100 - sundial.sunlight) / 100));
  recomputeSunbeams(sundial, maze);
}

export function recomputeSunbeams(sundial, maze) {
  const litCells = new Set();
  const beams = [];

  for (const gate of maze.duskGates) {
    gate.litByPrism = false;
  }

  for (const prism of maze.prisms) {
    litCells.add(cellIndex(maze.cols, prism.x, prism.y));
    for (const dir of DIRS) {
      let cx = prism.x + dir.dx;
      let cy = prism.y + dir.dy;
      const seg = [{ x: prism.x, y: prism.y }];
      while (cx >= 0 && cx < maze.cols && cy >= 0 && cy < maze.rows) {
        const t = maze.grid[cellIndex(maze.cols, cx, cy)];
        if (isWallLike(t)) break;
        seg.push({ x: cx, y: cy });
        litCells.add(cellIndex(maze.cols, cx, cy));
        cx += dir.dx;
        cy += dir.dy;
      }
      if (seg.length > 1) {
        beams.push({ from: seg[0], to: seg[seg.length - 1], cells: seg });
      }
    }
  }

  for (const gate of maze.duskGates) {
    if (litCells.has(cellIndex(maze.cols, gate.x, gate.y))) {
      gate.litByPrism = true;
    }
  }

  for (const warden of maze.wardens ?? []) {
    warden.dazzled = litCells.has(cellIndex(maze.cols, warden.x, warden.y));
  }

  sundial.sunbeams = beams;
  sundial.litCells = litCells;
}

/**
 * Advances every Clockwork Groundskeeper 1 step along its courtyard lane and returns
 * whether the player was spotted inside a groundskeeper's 3-tile lantern sight cone.
 */
export function stepClockworkWardens(sundial, maze, playerX, playerY, nowMs) {
  let spotted = false;
  for (const w of maze.wardens ?? []) {
    w.dazzled = sundial.litCells ? sundial.litCells.has(cellIndex(maze.cols, w.x, w.y)) : false;
    if (!w.dazzled && w.lane.length >= 2) {
      let nextIdx = w.laneIdx + w.stepDir;
      if (nextIdx < 0 || nextIdx >= w.lane.length) {
        w.stepDir *= -1;
        nextIdx = w.laneIdx + w.stepDir;
      }
      const next = w.lane[nextIdx];
      w.dx = Math.sign(next.x - w.x);
      w.dy = Math.sign(next.y - w.y);
      w.x = next.x;
      w.y = next.y;
      w.laneIdx = nextIdx;
    }
    if (!w.dazzled && isCellInWardenCone(maze, w, playerX, playerY)) {
      spotted = true;
      sundial.sunlight = Math.max(0, sundial.sunlight - 8);
      sundial.floats.push({
        x: playerX,
        y: playerY,
        text: '-8% SUN · SPOTTED!',
        color: '#c93f2b',
        bornAt: nowMs,
        ttl: 2000,
      });
    }
  }
  if (spotted) updateDuskState(sundial, maze);
  return { spotted };
}

export function isCellInWardenCone(maze, warden, tx, ty) {
  if (warden.x === tx && warden.y === ty) return true;
  for (let s = 1; s <= 3; s++) {
    const cx = warden.x + warden.dx * s;
    const cy = warden.y + warden.dy * s;
    if (cx < 0 || cx >= maze.cols || cy < 0 || cy >= maze.rows) break;
    if (isWallLike(maze.grid[cellIndex(maze.cols, cx, cy)])) break;
    if (cx === tx && cy === ty) return true;
  }
  return false;
}

export function isDuskGateLocked(sundial, gate) {
  if (!gate) return false;
  if (gate.litByPrism) return false;
  return sundial.sunlight < gate.threshold;
}

export function computeRunScore(sundial, maze, chartedRatio) {
  const base = 1000;
  const sunBonus = Math.round(sundial.sunlight * 8);
  const parDiff = maze.parSteps - sundial.steps;
  const parBonus = parDiff >= 0 ? parDiff * 18 : Math.max(-240, parDiff * 10);
  const chartBonus = Math.round(chartedRatio * 220);
  const shortcutBonus = sundial.shortcutsCut * 90;
  const deadPenalty = sundial.deadEndsHit * 65;
  return Math.max(100, base + sunBonus + parBonus + chartBonus + shortcutBonus - deadPenalty);
}

export function computeMedalTier(sundial, maze) {
  if (sundial.sunlight >= 45 && sundial.steps <= maze.parSteps + 6) return 'GOLD';
  if (sundial.sunlight >= 20 && sundial.steps <= maze.parSteps + 18) return 'SILVER';
  return 'BRONZE';
}
