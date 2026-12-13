// Seeded architectural maze generator with controlled braiding, topological dead-end peel,
// Jasmine-Vine Trellises (shearable shortcuts), Reflecting Canals, Dusk Gates, Turnstiles, and BFS par solver.

export const TILE = {
  FLOOR: 0,
  HEDGE: 1,
  TRELLIS: 2,     // Shearable thin jasmine-vine hedge
  CANAL: 3,       // Turquoise reflecting canal (bridgeable with Cedar Plank)
  PLANK: 4,       // Placed Cedar Plank over canal
  SHEARED: 5,     // Cut trellis floor with clipped twigs
  DUSK_GATE: 6,   // Locks below threshold unless lit by Sun Prism
  TURNSTILE: 7,   // Brass turnstile (passable on active axis, rotates 90 deg on step)
};

export const DIRS = [
  { dx: 0, dy: -1, bit: 1, name: 'N' },
  { dx: 1, dy: 0, bit: 2, name: 'E' },
  { dx: 0, dy: 1, bit: 4, name: 'S' },
  { dx: -1, dy: 0, bit: 8, name: 'W' },
];

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function nextRand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function cellIndex(cols, x, y) {
  return y * cols + x;
}

export function isWallLike(tile) {
  return tile === TILE.HEDGE || tile === TILE.TRELLIS;
}

export function isWalkable(tile, gateLocked = false) {
  if (tile === TILE.FLOOR || tile === TILE.PLANK || tile === TILE.SHEARED || tile === TILE.TURNSTILE) return true;
  if (tile === TILE.DUSK_GATE) return !gateLocked;
  return false;
}

/**
 * Generates a complete playable garden maze from a campaign spec.
 */
export function generateGardenMaze(spec) {
  const cols = spec.cols % 2 === 0 ? spec.cols + 1 : spec.cols;
  const rows = spec.rows % 2 === 0 ? spec.rows + 1 : spec.rows;
  const rng = mulberry32(spec.seed);
  const grid = new Uint8Array(cols * rows).fill(TILE.HEDGE);

  const inBounds = (x, y) => x >= 1 && x < cols - 1 && y >= 1 && y < rows - 1;
  const set = (x, y, v) => { grid[y * cols + x] = v; };
  const get = (x, y) => grid[y * cols + x];

  // 1. Recursive backtracker on odd coordinates for crisp architectural corridors
  const start = { x: 1, y: rows - 2 };
  const exit = { x: cols - 2, y: 1 };
  const visited = new Uint8Array(cols * rows);
  const stack = [start];
  visited[cellIndex(cols, start.x, start.y)] = 1;
  set(start.x, start.y, TILE.FLOOR);

  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const neighbors = [];
    for (const d of DIRS) {
      const nx = cur.x + d.dx * 2;
      const ny = cur.y + d.dy * 2;
      if (inBounds(nx, ny) && !visited[cellIndex(cols, nx, ny)]) {
        neighbors.push({ nx, ny, mx: cur.x + d.dx, my: cur.y + d.dy });
      }
    }
    if (neighbors.length === 0) {
      stack.pop();
    } else {
      const pick = neighbors[Math.floor(rng() * neighbors.length)];
      visited[cellIndex(cols, pick.nx, pick.ny)] = 1;
      set(pick.mx, pick.my, TILE.FLOOR);
      set(pick.nx, pick.ny, TILE.FLOOR);
      stack.push({ x: pick.nx, y: pick.ny });
    }
  }

  // 2. Controlled braiding to create meaningful loop decisions while preserving dead ends
  const braidCandidates = [];
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (get(x, y) !== TILE.HEDGE) continue;
      const horizOpen = get(x - 1, y) === TILE.FLOOR && get(x + 1, y) === TILE.FLOOR && get(x, y - 1) === TILE.HEDGE && get(x, y + 1) === TILE.HEDGE;
      const vertOpen = get(x, y - 1) === TILE.FLOOR && get(x, y + 1) === TILE.FLOOR && get(x - 1, y) === TILE.HEDGE && get(x + 1, y) === TILE.HEDGE;
      if (horizOpen || vertOpen) braidCandidates.push({ x, y });
    }
  }
  shuffleInPlace(braidCandidates, rng);
  const braidCount = Math.floor(braidCandidates.length * spec.braid);
  for (let i = 0; i < braidCount; i++) {
    set(braidCandidates[i].x, braidCandidates[i].y, TILE.FLOOR);
  }

  // 3. Place Jasmine-Vine Trellises (shearable walls that genuinely shorten BFS distance!)
  const baseDist = computeDistances(grid, cols, rows, start);
  const trellisCandidates = [];
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (get(x, y) !== TILE.HEDGE) continue;
      const h = get(x - 1, y) === TILE.FLOOR && get(x + 1, y) === TILE.FLOOR && get(x, y - 1) === TILE.HEDGE && get(x, y + 1) === TILE.HEDGE;
      const v = get(x, y - 1) === TILE.FLOOR && get(x, y + 1) === TILE.FLOOR && get(x - 1, y) === TILE.HEDGE && get(x + 1, y) === TILE.HEDGE;
      if (!h && !v) continue;
      const d1 = h ? baseDist[cellIndex(cols, x - 1, y)] : baseDist[cellIndex(cols, x, y - 1)];
      const d2 = h ? baseDist[cellIndex(cols, x + 1, y)] : baseDist[cellIndex(cols, x, y + 1)];
      const saving = Math.abs(d1 - d2);
      if (saving >= 6) {
        trellisCandidates.push({ x, y, saving });
      }
    }
  }
  trellisCandidates.sort((a, b) => b.saving - a.saving);
  const placedTrellises = [];
  for (const cand of trellisCandidates) {
    if (placedTrellises.length >= spec.trellises) break;
    if (placedTrellises.some((t) => Math.abs(t.x - cand.x) + Math.abs(t.y - cand.y) < 3)) continue;
    set(cand.x, cand.y, TILE.TRELLIS);
    placedTrellises.push(cand);
  }

  // Compute baseline shortest path before adding canals/gates/turnstiles
  const shortestPath = findShortestPath(grid, cols, rows, start, exit);
  const onOptimal = new Set(shortestPath.map((p) => cellIndex(cols, p.x, p.y)));

  // 4. Place Reflecting Canals (bridgeable water tiles on strategic crossings & side channels)
  const canalTiles = [];
  if (spec.canals > 0) {
    const canalCands = [];
    for (let y = 2; y < rows - 2; y++) {
      for (let x = 2; x < cols - 2; x++) {
        if (get(x, y) !== TILE.FLOOR) continue;
        if ((x === start.x && y === start.y) || (x === exit.x && y === exit.y)) continue;
        const hCorridor = get(x - 1, y) === TILE.FLOOR && get(x + 1, y) === TILE.FLOOR && isWallLike(get(x, y - 1)) && isWallLike(get(x, y + 1));
        const vCorridor = get(x, y - 1) === TILE.FLOOR && get(x, y + 1) === TILE.FLOOR && isWallLike(get(x - 1, y)) && isWallLike(get(x + 1, y));
        if (!hCorridor && !vCorridor) continue;
        // Prefer tiles that have an alternate route or sit on key bridges (only block optimal if player has planks)
        const priority = onOptimal.has(cellIndex(cols, x, y)) ? 2 : 1;
        canalCands.push({ x, y, priority, r: rng() });
      }
    }
    canalCands.sort((a, b) => (b.priority - a.priority) || (a.r - b.r));
    for (const c of canalCands) {
      if (canalTiles.length >= spec.canals) break;
      if (canalTiles.some((o) => Math.abs(o.x - c.x) + Math.abs(o.y - c.y) < 3)) continue;
      // 0-1 BFS ensures minimum canals required never exceeds available planks (zero soft-locks!)
      set(c.x, c.y, TILE.CANAL);
      const minCanals = computeMinCanalsToExit(grid, cols, rows, start, exit);
      const maxAllowed = Math.max(0, spec.tools.plank - 1);
      if (minCanals >= 0 && minCanals <= maxAllowed) {
        canalTiles.push({ x: c.x, y: c.y });
      } else {
        set(c.x, c.y, TILE.FLOOR);
      }
    }
  }

  // 5. Place Dusk Gates (Wing III & IV — lock when sunlight falls below threshold unless lit by Sun Prism)
  const duskGates = [];
  if (spec.duskGates > 0) {
    const gateCands = shortestPath.slice(4, Math.max(5, shortestPath.length - 3));
    shuffleInPlace(gateCands, rng);
    const thresholds = [62, 48, 36, 26];
    for (const p of gateCands) {
      if (duskGates.length >= spec.duskGates) break;
      if (get(p.x, p.y) !== TILE.FLOOR) continue;
      if (duskGates.some((g) => Math.abs(g.x - p.x) + Math.abs(g.y - p.y) < 4)) continue;
      set(p.x, p.y, TILE.DUSK_GATE);
      duskGates.push({
        x: p.x,
        y: p.y,
        threshold: thresholds[duskGates.length % thresholds.length],
        litByPrism: false,
      });
    }
  }

  // 6. Place Brass Turnstiles (Wing IV — rotate 90 deg after passage)
  const turnstiles = [];
  if (spec.turnstiles > 0) {
    const tsCands = [];
    for (let y = 2; y < rows - 2; y++) {
      for (let x = 2; x < cols - 2; x++) {
        if (get(x, y) !== TILE.FLOOR) continue;
        if ((x === start.x && y === start.y) || (x === exit.x && y === exit.y)) continue;
        const deg = countFloorNeighbors(grid, cols, rows, x, y);
        if (deg >= 3) tsCands.push({ x, y, r: rng() });
      }
    }
    tsCands.sort((a, b) => a.r - b.r);
    for (const c of tsCands) {
      if (turnstiles.length >= spec.turnstiles) break;
      if (turnstiles.some((t) => Math.abs(t.x - c.x) + Math.abs(t.y - c.y) < 4)) continue;
      set(c.x, c.y, TILE.TURNSTILE);
      turnstiles.push({ x: c.x, y: c.y, axis: (turnstiles.length % 2 === 0) ? 'H' : 'V' });
    }
  }

  // 7. Place Brass Clockwork Groundskeepers (Wings II-IV: patrol straight lanes with directional sight cones)
  const wardenCount = spec.wardens ?? (spec.wing >= 4 ? 2 : spec.wing >= 2 ? 1 : 0);
  const wardens = buildClockworkWardens(grid, cols, rows, start, exit, wardenCount, rng);

  // 8. Topological Dead-End Peel (assigns deadDepth 1..k for subtle architectural AO & briar foreshadowing)
  const { deadDepth, deadTips } = computeDeadEndPeel(grid, cols, rows, start, exit);

  // 9. Compute optimal path & par (accounting for bridges/shears)
  const optimalPath = findShortestPath(grid, cols, rows, start, exit, { allowCanals: true });
  const parSteps = Math.max(14, Math.round(optimalPath.length * 1.06));

  return {
    spec,
    cols,
    rows,
    grid,
    start,
    exit,
    duskGates,
    turnstiles,
    wardens,
    prisms: [],
    deadDepth,
    deadTips,
    optimalPath,
    parSteps,
    totalFloorCells: countChartableCells(grid),
  };
}

function computeMinCanalsToExit(grid, cols, rows, start, exit) {
  const n = cols * rows;
  const dist = new Int32Array(n).fill(1e9);
  const startIdx = cellIndex(cols, start.x, start.y);
  const exitIdx = cellIndex(cols, exit.x, exit.y);
  const deque = [startIdx];
  dist[startIdx] = 0;

  while (deque.length > 0) {
    const idx = deque.shift();
    if (idx === exitIdx) return dist[idx];
    const x = idx % cols;
    const y = (idx - x) / cols;
    for (const d of DIRS) {
      const nx = x + d.dx;
      const ny = y + d.dy;
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      const nIdx = ny * cols + nx;
      const t = grid[nIdx];
      if (isWallLike(t)) continue;
      const w = t === TILE.CANAL ? 1 : 0;
      if (dist[idx] + w < dist[nIdx]) {
        dist[nIdx] = dist[idx] + w;
        if (w === 0) deque.unshift(nIdx);
        else deque.push(nIdx);
      }
    }
  }
  return -1;
}

function buildClockworkWardens(grid, cols, rows, start, exit, count, rng) {
  if (count <= 0) return [];
  const lanes = [];
  // Find straight walkable segments of length >= 4 away from immediate start/exit
  for (let y = 1; y < rows - 1; y++) {
    let run = [];
    for (let x = 1; x < cols - 1; x++) {
      const t = grid[cellIndex(cols, x, y)];
      const safe = (t === TILE.FLOOR || t === TILE.DUSK_GATE)
        && (Math.abs(x - start.x) + Math.abs(y - start.y) >= 4)
        && (Math.abs(x - exit.x) + Math.abs(y - exit.y) >= 2);
      if (safe) run.push({ x, y });
      else {
        if (run.length >= 4) lanes.push({ cells: run, axis: 'H' });
        run = [];
      }
    }
    if (run.length >= 4) lanes.push({ cells: run, axis: 'H' });
  }
  for (let x = 1; x < cols - 1; x++) {
    let run = [];
    for (let y = 1; y < rows - 1; y++) {
      const t = grid[cellIndex(cols, x, y)];
      const safe = (t === TILE.FLOOR || t === TILE.DUSK_GATE)
        && (Math.abs(x - start.x) + Math.abs(y - start.y) >= 4)
        && (Math.abs(x - exit.x) + Math.abs(y - exit.y) >= 2);
      if (safe) run.push({ x, y });
      else {
        if (run.length >= 4) lanes.push({ cells: run, axis: 'V' });
        run = [];
      }
    }
    if (run.length >= 4) lanes.push({ cells: run, axis: 'V' });
  }

  lanes.sort((a, b) => b.cells.length - a.cells.length || (rng() - 0.5));
  const wardens = [];
  for (const lane of lanes) {
    if (wardens.length >= count) break;
    const mid = Math.floor(lane.cells.length / 2);
    const pos = lane.cells[mid];
    if (wardens.some((w) => Math.abs(w.x - pos.x) + Math.abs(w.y - pos.y) < 5)) continue;
    const dir = lane.axis === 'H' ? { dx: 1, dy: 0 } : { dx: 0, dy: 1 };
    wardens.push({
      x: pos.x,
      y: pos.y,
      lane: lane.cells,
      laneIdx: mid,
      stepDir: 1,
      dx: dir.dx,
      dy: dir.dy,
      dazzled: false,
    });
  }
  return wardens;
}

function countFloorNeighbors(grid, cols, rows, x, y) {
  let n = 0;
  for (const d of DIRS) {
    const nx = x + d.dx;
    const ny = y + d.dy;
    if (nx >= 0 && nx < cols && ny >= 0 && ny < rows && !isWallLike(grid[ny * cols + nx])) n++;
  }
  return n;
}

function countChartableCells(grid) {
  let count = 0;
  for (let i = 0; i < grid.length; i++) {
    if (!isWallLike(grid[i])) count++;
  }
  return count;
}

/**
 * O(N) topological dead-end peel: labels dead-end tips (depth 1) and approach tiles (depth 2..k).
 */
export function computeDeadEndPeel(grid, cols, rows, start, exit) {
  const n = cols * rows;
  const deg = new Int8Array(n);
  const deadDepth = new Uint8Array(n);
  const queue = [];

  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      const idx = y * cols + x;
      if (isWallLike(grid[idx])) continue;
      let d = 0;
      for (const dir of DIRS) {
        if (!isWallLike(grid[(y + dir.dy) * cols + (x + dir.dx)])) d++;
      }
      deg[idx] = d;
      if (d === 1 && !(x === start.x && y === start.y) && !(x === exit.x && y === exit.y)) {
        deadDepth[idx] = 1;
        queue.push(idx);
      }
    }
  }

  const deadTips = new Set(queue);
  let head = 0;
  while (head < queue.length) {
    const idx = queue[head++];
    const x = idx % cols;
    const y = (idx - x) / cols;
    for (const dir of DIRS) {
      const nx = x + dir.dx;
      const ny = y + dir.dy;
      const nIdx = ny * cols + nx;
      if (isWallLike(grid[nIdx]) || deadDepth[nIdx] > 0) continue;
      if ((nx === start.x && ny === start.y) || (nx === exit.x && ny === exit.y)) continue;
      deg[nIdx]--;
      if (deg[nIdx] === 1) {
        deadDepth[nIdx] = Math.min(255, deadDepth[idx] + 1);
        queue.push(nIdx);
      }
    }
  }

  return { deadDepth, deadTips };
}

export function computeDistances(grid, cols, rows, origin) {
  const dist = new Int32Array(cols * rows).fill(-1);
  const q = [cellIndex(cols, origin.x, origin.y)];
  dist[q[0]] = 0;
  let head = 0;
  while (head < q.length) {
    const idx = q[head++];
    const x = idx % cols;
    const y = (idx - x) / cols;
    for (const d of DIRS) {
      const nx = x + d.dx;
      const ny = y + d.dy;
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      const nIdx = ny * cols + nx;
      if (dist[nIdx] !== -1 || isWallLike(grid[nIdx])) continue;
      dist[nIdx] = dist[idx] + 1;
      q.push(nIdx);
    }
  }
  return dist;
}

export function findShortestPath(grid, cols, rows, start, goal, opts = {}) {
  const { allowCanals = false } = opts;
  const n = cols * rows;
  const parent = new Int32Array(n).fill(-1);
  const startIdx = cellIndex(cols, start.x, start.y);
  const goalIdx = cellIndex(cols, goal.x, goal.y);
  const q = [startIdx];
  parent[startIdx] = startIdx;

  let head = 0;
  while (head < q.length) {
    const idx = q[head++];
    if (idx === goalIdx) break;
    const x = idx % cols;
    const y = (idx - x) / cols;
    for (const d of DIRS) {
      const nx = x + d.dx;
      const ny = y + d.dy;
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      const nIdx = ny * cols + nx;
      if (parent[nIdx] !== -1) continue;
      const t = grid[nIdx];
      if (isWallLike(t)) continue;
      if (t === TILE.CANAL && !allowCanals) continue;
      parent[nIdx] = idx;
      q.push(nIdx);
    }
  }

  if (parent[goalIdx] === -1) return [];
  const path = [];
  let cur = goalIdx;
  while (cur !== startIdx) {
    const x = cur % cols;
    const y = (cur - x) / cols;
    path.push({ x, y });
    cur = parent[cur];
  }
  path.push({ x: start.x, y: start.y });
  path.reverse();
  return path;
}

function shuffleInPlace(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
}
