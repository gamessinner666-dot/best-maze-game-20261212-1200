// Level-3 Signature Physical Medium Renderer:
// Sunlit Italian Renaissance Limestone & Boxwood Courtyard Diorama.
// Uses offscreen-baked travertine pavers, isolated multiply-composited 45-deg cast shadows,
// 2.5D south-facing boxwood hedges with sandstone curbs, jasmine trellises, turquoise canals,
// golden sunbeam prisms, Ariadne's vermilion silk thread, and the Gilded Sun-Fountain Belvedere.

import { cellIndex, isWallLike, mulberry32, TILE } from './mazeGenerator.js';
import { isDuskGateLocked } from './sundialEngine.js';

function hash2D(x, y, seed = 1337) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function fbm2D(x, y, octaves = 3, seed = 1337) {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let o = 0; o < octaves; o++) {
    const xi = Math.floor(x * freq);
    const yi = Math.floor(y * freq);
    const xf = x * freq - xi;
    const yf = y * freq - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const n00 = hash2D(xi, yi, seed + o * 97);
    const n10 = hash2D(xi + 1, yi, seed + o * 97);
    const n01 = hash2D(xi, yi + 1, seed + o * 97);
    const n11 = hash2D(xi + 1, yi + 1, seed + o * 97);
    const nx0 = n00 + (n10 - n00) * u;
    const nx1 = n01 + (n11 - n01) * u;
    val += (nx0 + (nx1 - nx0) * v) * amp;
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
}

export function createWorldRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;

  // Offscreen canvases for 60fps baked static diorama + isolated shadow layer
  const staticCanvas = document.createElement('canvas');
  staticCanvas.width = W;
  staticCanvas.height = H;
  const staticCtx = staticCanvas.getContext('2d');

  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = W;
  shadowCanvas.height = H;
  const shadowCtx = shadowCanvas.getContext('2d');

  // Pre-bake seamless 256x256 travertine stone grain texture once at boot
  const stoneTex = bakeTravertineTexture();
  const particles = [];

  let layout = { cellSize: 44, ox: 20, oy: 20, extrude: 15 };

  function computeLayout(maze) {
    const padX = 18;
    const padY = 22;
    const cellSize = Math.floor(Math.min((W - padX * 2) / maze.cols, (H - padY * 2) / maze.rows));
    const gridW = cellSize * maze.cols;
    const gridH = cellSize * maze.rows;
    const ox = Math.floor((W - gridW) / 2);
    const oy = Math.floor((H - gridH) / 2) + 5;
    const extrude = Math.max(10, Math.round(cellSize * 0.34));
    layout = { cellSize, ox, oy, extrude };
    return layout;
  }

  function screenToCell(px, py) {
    const gx = Math.floor((px - layout.ox) / layout.cellSize);
    const gy = Math.floor((py - layout.oy) / layout.cellSize);
    return { x: gx, y: gy };
  }

  function cellCenter(gx, gy) {
    return {
      x: layout.ox + (gx + 0.5) * layout.cellSize,
      y: layout.oy + (gy + 0.5) * layout.cellSize,
    };
  }

  function spawnParticles(gx, gy, kind, count = 14) {
    const c = cellCenter(gx, gy);
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const spd = 24 + Math.random() * 64;
      particles.push({
        x: c.x + (Math.random() - 0.5) * 10,
        y: c.y + (Math.random() - 0.5) * 10,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 14,
        size: 2.5 + Math.random() * 3.5,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 6,
        kind,
        life: 0,
        maxLife: 0.65 + Math.random() * 0.55,
      });
    }
  }

  function seedShotParticles(gx, gy, kind, count = 14, seed = 99) {
    const rng = mulberry32(seed);
    const c = cellCenter(gx, gy);
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (rng() - 0.5) * 0.4;
      const dist = 8 + rng() * 24;
      particles.push({
        x: c.x + Math.cos(ang) * dist,
        y: c.y + Math.sin(ang) * dist - 4,
        vx: Math.cos(ang) * 16,
        vy: Math.sin(ang) * 16,
        size: 3 + rng() * 3.2,
        rot: rng() * Math.PI * 2,
        vrot: 2,
        kind,
        life: 0.18,
        maxLife: 1.0,
      });
    }
  }

  /**
   * Pre-bakes the entire static courtyard: travertine flagstones, corner AO, dead-end briar hints,
   * isolated multiply-composited 45-deg cast shadows, and row-sorted 2.5D boxwood hedges.
   */
  function bakeMaze(maze) {
    computeLayout(maze);
    const { cellSize: S, ox, oy, extrude: E } = layout;

    // 1. Courtyard stone surround base
    staticCtx.fillStyle = '#d8c7a9';
    staticCtx.fillRect(0, 0, W, H);
    const pat = staticCtx.createPattern(stoneTex, 'repeat');
    if (pat) {
      staticCtx.save();
      staticCtx.globalAlpha = 0.55;
      staticCtx.fillStyle = pat;
      staticCtx.fillRect(0, 0, W, H);
      staticCtx.restore();
    }

    // 2. Render sunlit travertine flagstones for every cell
    for (let gy = 0; gy < maze.rows; gy++) {
      for (let gx = 0; gx < maze.cols; gx++) {
        const x = ox + gx * S;
        const y = oy + gy * S;
        const idx = cellIndex(maze.cols, gx, gy);
        const tile = maze.grid[idx];

        drawTravertineCell(staticCtx, x, y, S, gx, gy, maze.spec.seed);

        // Subtle architectural enclosure & fallen bronze leaves in dead-end branches
        const depth = maze.deadDepth[idx];
        if (!isWallLike(tile) && depth > 0 && depth <= 3) {
          drawDeadEndAtmosphere(staticCtx, x, y, S, gx, gy, depth, maze.spec.seed);
        }

        // Clipped twigs on sheared trellis shortcut
        if (tile === TILE.SHEARED) {
          drawShearedTwigs(staticCtx, x, y, S, gx, gy);
        }
      }
    }

    // 3. Isolated 45-deg cast shadows on shadowCanvas (zero double-darkening seams)
    shadowCtx.clearRect(0, 0, W, H);
    shadowCtx.fillStyle = '#2e2438';
    const dx = Math.round(E * 0.76);
    const dy = Math.round(E * 0.86);

    for (let gy = 0; gy < maze.rows; gy++) {
      for (let gx = 0; gx < maze.cols; gx++) {
        const tile = maze.grid[cellIndex(maze.cols, gx, gy)];
        if (!isWallLike(tile)) continue;
        const x = ox + gx * S;
        const y = oy + gy * S;
        const inset = tile === TILE.TRELLIS ? Math.round(S * 0.16) : 0;
        const sx = x + inset;
        const sy = y + inset;
        const sw = S - inset * 2;
        const sh = S - inset * 2;

        shadowCtx.fillRect(sx + dx, sy + dy, sw, sh);
        shadowCtx.beginPath();
        shadowCtx.moveTo(sx + sw, sy);
        shadowCtx.lineTo(sx + sw + dx, sy + dy);
        shadowCtx.lineTo(sx + sw, sy + sh);
        shadowCtx.closePath();
        shadowCtx.fill();

        shadowCtx.beginPath();
        shadowCtx.moveTo(sx, sy + sh);
        shadowCtx.lineTo(sx + dx, sy + sh + dy);
        shadowCtx.lineTo(sx + sw, sy + sh);
        shadowCtx.closePath();
        shadowCtx.fill();
      }
    }

    staticCtx.save();
    staticCtx.globalCompositeOperation = 'multiply';
    staticCtx.globalAlpha = 0.30;
    staticCtx.drawImage(shadowCanvas, 0, 0);
    staticCtx.restore();

    // 4. Soft wall-floor contact AO around walkable tiles bordering hedges
    for (let gy = 0; gy < maze.rows; gy++) {
      for (let gx = 0; gx < maze.cols; gx++) {
        const tile = maze.grid[cellIndex(maze.cols, gx, gy)];
        if (isWallLike(tile)) continue;
        const x = ox + gx * S;
        const y = oy + gy * S;
        const aoSize = 5;
        if (gy > 0 && isWallLike(maze.grid[cellIndex(maze.cols, gx, gy - 1)])) {
          const g = staticCtx.createLinearGradient(x, y, x, y + aoSize);
          g.addColorStop(0, 'rgba(34, 24, 16, 0.28)');
          g.addColorStop(1, 'rgba(34, 24, 16, 0)');
          staticCtx.fillStyle = g;
          staticCtx.fillRect(x, y, S, aoSize);
        }
        if (gx > 0 && isWallLike(maze.grid[cellIndex(maze.cols, gx - 1, gy)])) {
          const g = staticCtx.createLinearGradient(x, y, x + aoSize, y);
          g.addColorStop(0, 'rgba(34, 24, 16, 0.24)');
          g.addColorStop(1, 'rgba(34, 24, 16, 0)');
          staticCtx.fillStyle = g;
          staticCtx.fillRect(x, y, aoSize, S);
        }
      }
    }

    // 5. Strict back-to-front 2.5D extrusion for Boxwood Hedges & Jasmine-Vine Trellises
    for (let gy = 0; gy < maze.rows; gy++) {
      for (let gx = 0; gx < maze.cols; gx++) {
        const tile = maze.grid[cellIndex(maze.cols, gx, gy)];
        if (tile === TILE.HEDGE) {
          drawBoxwoodHedge(staticCtx, maze, gx, gy, ox + gx * S, oy + gy * S, S, E);
        } else if (tile === TILE.TRELLIS) {
          drawJasmineTrellis(staticCtx, ox + gx * S, oy + gy * S, S, E, gx, gy, maze.spec.seed);
        }
      }
    }

    // 6. Start medallion inlaid in travertine
    const sc = cellCenter(maze.start.x, maze.start.y);
    staticCtx.save();
    staticCtx.strokeStyle = 'rgba(138, 108, 55, 0.55)';
    staticCtx.lineWidth = 1.5;
    staticCtx.beginPath();
    staticCtx.arc(sc.x, sc.y, S * 0.28, 0, Math.PI * 2);
    staticCtx.stroke();
    staticCtx.restore();
  }

  function renderFrame(state, nowMs, dtSec) {
    const { maze, player, sundial, inventory } = state;
    const { cellSize: S, ox, oy } = layout;

    // 1. Blit pre-baked static courtyard
    ctx.drawImage(staticCanvas, 0, 0);

    // 2. Dynamic tiles: Reflecting Canals, Cedar Planks, Dusk Gates, Brass Turnstiles
    for (let gy = 0; gy < maze.rows; gy++) {
      for (let gx = 0; gx < maze.cols; gx++) {
        const t = maze.grid[cellIndex(maze.cols, gx, gy)];
        const x = ox + gx * S;
        const y = oy + gy * S;
        if (t === TILE.CANAL || t === TILE.PLANK) {
          drawReflectingCanal(ctx, x, y, S, nowMs, gx, gy);
          if (t === TILE.PLANK) drawCedarPlank(ctx, maze, gx, gy, x, y, S);
        } else if (t === TILE.DUSK_GATE) {
          const gate = maze.duskGates.find((g) => g.x === gx && g.y === gy);
          drawDuskGate(ctx, x, y, S, gate, isDuskGateLocked(sundial, gate), nowMs);
        } else if (t === TILE.TURNSTILE) {
          const ts = maze.turnstiles.find((item) => item.x === gx && item.y === gy);
          drawBrassTurnstile(ctx, x, y, S, ts);
        }
      }
    }

    // 3. Deployed Sun Prisms & Golden Sunbeams
    drawSunbeamsAndPrisms(ctx, maze, sundial, cellCenter, S, nowMs);

    // 4. Armed tool target highlights (crisp brass corners on valid adjacent targets)
    if (inventory.armed === 'shears' || inventory.armed === 'plank') {
      drawArmedToolHints(ctx, maze, player, inventory.armed, ox, oy, S, nowMs);
    }

    // 5. Sepia Chalk Backtrack Dashes & Ariadne's Vermilion Silk Thread
    drawBacktrackAndThread(ctx, player, cellCenter, S);

    // 6. Echo Kite Wavefront (golden open ripples, amber dead-end rebound, exit bearing glint)
    drawEchoWaves(ctx, inventory, cellCenter, S, nowMs);

    // 7. Brass Clockwork Groundskeepers & directional lantern sight cones
    drawClockworkWardens(ctx, maze, cellCenter, S, nowMs);

    // 8. Gilded Sun-Fountain Belvedere Exit (jewel-like focal point)
    drawBelvedereExit(ctx, cellCenter(maze.exit.x, maze.exit.y), S, nowMs);

    // 9. Sculpted Player Surveyor Token
    drawPlayerToken(ctx, player, layout, nowMs);

    // 9. Creeping Dusk Shadow Wash (keeps Belvedere & Sunbeams bright!)
    if (sundial.duskLevel > 0.14) {
      drawDuskAtmosphere(ctx, W, H, sundial.duskLevel, cellCenter(maze.exit.x, maze.exit.y), maze.prisms, cellCenter, S);
    }

    // 10. Particles (jasmine petals, water droplets, gold motes)
    updateAndDrawParticles(ctx, particles, dtSec);

    // 11. Subtle diegetic floating notices (e.g. "-4% SUN · BRIAR", "SHORTCUT CUT")
    drawDiegeticFloats(ctx, sundial, cellCenter, nowMs);
  }

  return {
    bakeMaze,
    renderFrame,
    screenToCell,
    spawnParticles,
    seedShotParticles,
    clearParticles() { particles.length = 0; },
  };
}

function bakeTravertineTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#eadcc4';
  g.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 2) {
    for (let x = 0; x < 256; x += 2) {
      const n = fbm2D(x * 0.045, y * 0.045, 3, 409);
      const d = Math.round((n - 0.5) * 18);
      g.fillStyle = `rgb(${234 + d}, ${220 + d}, ${196 + Math.round(d * 0.8)})`;
      g.fillRect(x, y, 2, 2);
      if (hash2D(x, y, 811) > 0.968) {
        g.fillStyle = 'rgba(138, 114, 84, 0.22)';
        g.fillRect(x, y, 4, 1);
        g.fillStyle = 'rgba(255, 250, 238, 0.28)';
        g.fillRect(x, y + 1, 4, 1);
      }
    }
  }
  return c;
}

function drawTravertineCell(ctx, x, y, S, gx, gy, seed) {
  const half = S / 2;
  const jitter = (hash2D(gx, gy, seed) - 0.5) * 10;
  const r = Math.min(250, Math.max(210, Math.round(236 + jitter)));
  const g = Math.min(240, Math.max(195, Math.round(222 + jitter)));
  const b = Math.min(220, Math.max(170, Math.round(198 + jitter * 0.85)));

  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillRect(x, y, S, S);

  // Staggered ashlar stone mortar joints
  ctx.strokeStyle = 'rgba(182, 158, 124, 0.52)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, S - 1, S - 1);

  const stagger = (gy % 2 === 0) ? half * 0.85 : half * 1.15;
  ctx.beginPath();
  ctx.moveTo(x, y + half);
  ctx.lineTo(x + S, y + half);
  ctx.moveTo(x + stagger, y);
  ctx.lineTo(x + stagger, y + half);
  ctx.moveTo(x + S - stagger, y + half);
  ctx.lineTo(x + S - stagger, y + S);
  ctx.stroke();

  // NW sunlit paver bevel
  ctx.strokeStyle = 'rgba(255, 250, 238, 0.36)';
  ctx.beginPath();
  ctx.moveTo(x + 1.5, y + S - 1.5);
  ctx.lineTo(x + 1.5, y + 1.5);
  ctx.lineTo(x + S - 1.5, y + 1.5);
  ctx.stroke();
}

function drawDeadEndAtmosphere(ctx, x, y, S, gx, gy, depth, seed) {
  const rng = mulberry32(seed + gx * 97 + gy * 389);
  const alpha = depth === 1 ? 0.24 : depth === 2 ? 0.13 : 0.06;
  ctx.fillStyle = `rgba(54, 38, 28, ${alpha})`;
  ctx.fillRect(x, y, S, S);

  // Fallen bronze leaves & creeping briar tendrils foreshadowing a blind pocket
  const leafCount = depth === 1 ? 6 : 3;
  for (let i = 0; i < leafCount; i++) {
    const lx = x + 6 + rng() * (S - 12);
    const ly = y + 6 + rng() * (S - 12);
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(rng() * Math.PI);
    ctx.fillStyle = depth === 1 ? '#9d4b2d' : '#b27a44';
    ctx.beginPath();
    ctx.ellipse(0, 0, 3.2, 1.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (depth === 1) {
    // Thorny briar bramble curled at the cul-de-sac terminus
    ctx.save();
    ctx.strokeStyle = '#5a2d1e';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(x + S * 0.5, y + S * 0.5, S * 0.26, 0.3, Math.PI * 1.65);
    ctx.stroke();
    ctx.strokeStyle = '#8a3926';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(x + S * 0.5, y + S * 0.5, S * 0.18, 1.1, Math.PI * 2.2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawShearedTwigs(ctx, x, y, S, gx, gy) {
  const rng = mulberry32(gx * 71 + gy * 193);
  ctx.save();
  ctx.fillStyle = 'rgba(46, 118, 66, 0.12)';
  ctx.fillRect(x + 2, y + 2, S - 4, S - 4);
  for (let i = 0; i < 8; i++) {
    const tx = x + 5 + rng() * (S - 10);
    const ty = y + 5 + rng() * (S - 10);
    ctx.strokeStyle = i % 2 === 0 ? '#5f462c' : '#4a7c4b';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(tx - 3, ty - 2);
    ctx.lineTo(tx + 3, ty + 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBoxwoodHedge(ctx, maze, gx, gy, x, y, S, E) {
  const n = gy > 0 && isWallLike(maze.grid[cellIndex(maze.cols, gx, gy - 1)]);
  const e = gx < maze.cols - 1 && isWallLike(maze.grid[cellIndex(maze.cols, gx + 1, gy)]);
  const s = gy < maze.rows - 1 && isWallLike(maze.grid[cellIndex(maze.cols, gx, gy + 1)]);
  const w = gx > 0 && isWallLike(maze.grid[cellIndex(maze.cols, gx - 1, gy)]);
  const rng = mulberry32(maze.spec.seed + gx * 431 + gy * 919);

  // 1. Exposed South vertical wall face + carved sandstone curb plinth
  if (!s) {
    const faceY = y + S - E;
    const grad = ctx.createLinearGradient(x, faceY, x, y + S - 4);
    grad.addColorStop(0, '#1e422c');
    grad.addColorStop(1, '#11281b');
    ctx.fillStyle = grad;
    ctx.fillRect(x, faceY, S, E - 3);

    // Shaded leaf ellipses on south face
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, faceY, S, E - 3);
    ctx.clip();
    for (let i = 0; i < 10; i++) {
      const lx = x + 3 + rng() * (S - 6);
      const ly = faceY + 2 + rng() * (E - 7);
      ctx.fillStyle = i % 2 === 0 ? '#163422' : '#265136';
      ctx.beginPath();
      ctx.ellipse(lx, ly, 3.8, 2.3, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Carved sandstone curb plinth seating hedge into travertine
    ctx.fillStyle = '#c8b697';
    ctx.fillRect(x, y + S - 4, S, 4);
    ctx.fillStyle = '#e6dcc5';
    ctx.fillRect(x, y + S - 4, S, 1);
    ctx.fillStyle = '#7c6b54';
    ctx.fillRect(x, y + S - 1, S, 1);
  }

  // 2. Sunlit top-cap shifted UP by extrude E
  const topY = y - E;
  const rTL = !n && !w ? 6 : 0;
  const rTR = !n && !e ? 6 : 0;
  const rBR = !s && !e ? 6 : 0;
  const rBL = !s && !w ? 6 : 0;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, topY, S, S, [rTL, rTR, rBR, rBL]);
  ctx.fillStyle = '#2b5738';
  ctx.fill();
  ctx.clip();

  // 3-tier Poisson-jittered organic boxwood leaf clusters
  for (let i = 0; i < 24; i++) {
    const rx = rng();
    const ry = rng();
    const lx = x + rx * S;
    const ly = topY + ry * S;
    if (rx + ry > 1.15) {
      ctx.fillStyle = '#1f442b';
      ctx.beginPath();
      ctx.ellipse(lx, ly, 4.6, 3.3, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    } else if (rx + ry > 0.55) {
      ctx.fillStyle = '#386b42';
      ctx.beginPath();
      ctx.ellipse(lx, ly, 4.3, 3.1, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#5c9152';
      ctx.beginPath();
      ctx.ellipse(lx, ly, 3.8, 2.7, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Crisp sunlit NW specular leaf flecks
  if (!n || !w) {
    for (let i = 0; i < 8; i++) {
      const lx = x + (w ? rng() * S : rng() * S * 0.45);
      const ly = topY + (n ? rng() * S : rng() * S * 0.42);
      ctx.fillStyle = '#87b86d';
      ctx.beginPath();
      ctx.ellipse(lx, ly, 2.5, 1.7, -0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // Sun-edge rim highlights & cool shadow edge
  ctx.save();
  ctx.lineWidth = 1.5;
  if (!n) {
    ctx.strokeStyle = 'rgba(136, 184, 108, 0.62)';
    ctx.beginPath();
    ctx.moveTo(x + rTL, topY + 0.8);
    ctx.lineTo(x + S - rTR, topY + 0.8);
    ctx.stroke();
  }
  if (!w) {
    ctx.strokeStyle = 'rgba(136, 184, 108, 0.55)';
    ctx.beginPath();
    ctx.moveTo(x + 0.8, topY + rTL);
    ctx.lineTo(x + 0.8, topY + S - rBL);
    ctx.stroke();
  }
  if (!s) {
    ctx.strokeStyle = 'rgba(20, 44, 28, 0.85)';
    ctx.beginPath();
    ctx.moveTo(x + rBL, topY + S - 0.8);
    ctx.lineTo(x + S - rBR, topY + S - 0.8);
    ctx.stroke();
  }
  ctx.restore();
}

function drawJasmineTrellis(ctx, x, y, S, E, gx, gy, seed) {
  const rng = mulberry32(seed + gx * 313 + gy * 617);
  const pad = Math.round(S * 0.14);
  const tx = x + pad;
  const ty = y - Math.round(E * 0.65) + pad * 0.5;
  const tw = S - pad * 2;
  const th = S - pad;

  // Cedar wood frame
  ctx.save();
  ctx.fillStyle = '#3f6e42';
  ctx.strokeStyle = '#7d5a3b';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(tx, ty, tw, th, 4);
  ctx.fill();
  ctx.stroke();

  // Crossed cedar diamond lattice
  ctx.strokeStyle = '#9c744e';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(tx + 3, ty + 3);
  ctx.lineTo(tx + tw - 3, ty + th - 3);
  ctx.moveTo(tx + tw - 3, ty + 3);
  ctx.lineTo(tx + 3, ty + th - 3);
  ctx.stroke();

  // Crisp cream jasmine blossoms signifying shearable shortcut
  for (let i = 0; i < 6; i++) {
    const bx = tx + 5 + rng() * (tw - 10);
    const by = ty + 5 + rng() * (th - 10);
    ctx.fillStyle = '#fcf6e8';
    ctx.beginPath();
    ctx.arc(bx, by, 3.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e7bd52';
    ctx.beginPath();
    ctx.arc(bx, by, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawReflectingCanal(ctx, x, y, S, nowMs, gx, gy) {
  const pad = 3;
  const grad = ctx.createLinearGradient(x, y, x + S, y + S);
  grad.addColorStop(0, '#22aeb9');
  grad.addColorStop(0.55, '#158c99');
  grad.addColorStop(1, '#0e6a77');

  ctx.save();
  // Carved limestone basin lip
  ctx.fillStyle = '#c5b393';
  ctx.fillRect(x, y, S, S);
  ctx.fillStyle = grad;
  ctx.fillRect(x + pad, y + pad, S - pad * 2, S - pad * 2);

  // Shimmering animated water caustics
  const phase = nowMs * 0.0022 + gx * 0.9 + gy * 1.3;
  ctx.strokeStyle = 'rgba(176, 248, 242, 0.48)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 2; i++) {
    const wy = y + pad + (S - pad * 2) * (0.32 + i * 0.36);
    const shift = Math.sin(phase + i * 2) * 3.5;
    ctx.beginPath();
    ctx.moveTo(x + pad + 4 + shift, wy);
    ctx.quadraticCurveTo(x + S * 0.5 + shift, wy - 3, x + S - pad - 4 + shift, wy);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCedarPlank(ctx, maze, gx, gy, x, y, S) {
  const horiz = gx > 0 && gx < maze.cols - 1 && !isWallLike(maze.grid[cellIndex(maze.cols, gx - 1, gy)]);
  ctx.save();
  ctx.fillStyle = 'rgba(14, 42, 48, 0.35)';
  if (horiz) {
    ctx.fillRect(x - 1, y + S * 0.24 + 3, S + 2, S * 0.52);
    ctx.fillStyle = '#a46c3d';
    ctx.strokeStyle = '#623c1e';
    ctx.lineWidth = 1.4;
    ctx.fillRect(x - 1, y + S * 0.22, S + 2, S * 0.56);
    ctx.strokeRect(x - 1, y + S * 0.22, S + 2, S * 0.56);
    ctx.strokeStyle = '#7e4e27';
    ctx.beginPath();
    ctx.moveTo(x, y + S * 0.40);
    ctx.lineTo(x + S, y + S * 0.40);
    ctx.moveTo(x, y + S * 0.60);
    ctx.lineTo(x + S, y + S * 0.60);
    ctx.stroke();
  } else {
    ctx.fillRect(x + S * 0.24 + 3, y - 1, S * 0.52, S + 2);
    ctx.fillStyle = '#a46c3d';
    ctx.strokeStyle = '#623c1e';
    ctx.lineWidth = 1.4;
    ctx.fillRect(x + S * 0.22, y - 1, S * 0.56, S + 2);
    ctx.strokeRect(x + S * 0.22, y - 1, S * 0.56, S + 2);
    ctx.strokeStyle = '#7e4e27';
    ctx.beginPath();
    ctx.moveTo(x + S * 0.40, y);
    ctx.lineTo(x + S * 0.40, y + S);
    ctx.moveTo(x + S * 0.60, y);
    ctx.lineTo(x + S * 0.60, y + S);
    ctx.stroke();
  }
  ctx.restore();
}

function drawDuskGate(ctx, x, y, S, gate, locked, nowMs) {
  ctx.save();
  // Engraved brass threshold plate
  ctx.strokeStyle = locked ? '#6e3226' : '#c6993e';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(x + 3, y + 3, S - 6, S - 6);

  if (locked) {
    ctx.fillStyle = 'rgba(42, 26, 36, 0.55)';
    ctx.fillRect(x + 3, y + 3, S - 6, S - 6);
    // Wrought-iron dusk bars
    ctx.strokeStyle = '#2d232b';
    ctx.lineWidth = 2.6;
    for (let i = 1; i <= 3; i++) {
      const bx = x + (S * i) / 4;
      ctx.beginPath();
      ctx.moveTo(bx, y + 5);
      ctx.lineTo(bx, y + S - 5);
      ctx.stroke();
    }
    ctx.strokeStyle = '#d47e42';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x + 6, y + S * 0.5);
    ctx.lineTo(x + S - 6, y + S * 0.5);
    ctx.stroke();
  } else {
    // Open sunlit/prism-lit gate: glowing golden brass side posts
    const pulse = 0.72 + Math.sin(nowMs * 0.005) * 0.2;
    ctx.fillStyle = gate && gate.litByPrism ? `rgba(247, 206, 86, ${0.32 * pulse})` : 'rgba(216, 174, 86, 0.14)';
    ctx.fillRect(x + 4, y + 4, S - 8, S - 8);
    ctx.fillStyle = '#d8ae56';
    ctx.beginPath();
    ctx.arc(x + 7, y + 7, 3.2, 0, Math.PI * 2);
    ctx.arc(x + S - 7, y + S - 7, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawBrassTurnstile(ctx, x, y, S, ts) {
  const cx = x + S * 0.5;
  const cy = y + S * 0.5;
  const r = S * 0.36;
  ctx.save();
  ctx.strokeStyle = 'rgba(130, 94, 42, 0.45)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  // Blocked axis bar in dark walnut-brass; open passage arrows on active axis
  ctx.strokeStyle = '#6c4924';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (ts && ts.axis === 'H') {
    // Open horizontally -> barrier bar vertical
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx, cy + r);
  } else {
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx + r, cy);
  }
  ctx.stroke();

  // Brass center hub
  ctx.fillStyle = '#e8c468';
  ctx.strokeStyle = '#5c3f14';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(cx, cy, 4.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawSunbeamsAndPrisms(ctx, maze, sundial, cellCenter, S, nowMs) {
  if (!sundial.sunbeams || sundial.sunbeams.length === 0) return;
  const pulse = 0.88 + Math.sin(nowMs * 0.004) * 0.12;

  ctx.save();
  for (const beam of sundial.sunbeams) {
    const a = cellCenter(beam.from.x, beam.from.y);
    const b = cellCenter(beam.to.x, beam.to.y);
    ctx.strokeStyle = `rgba(232, 162, 24, ${0.46 * pulse})`;
    ctx.lineWidth = S * 0.42;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    ctx.strokeStyle = `rgba(255, 224, 96, ${0.72 * pulse})`;
    ctx.lineWidth = S * 0.16;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    ctx.strokeStyle = `rgba(255, 252, 224, ${0.95 * pulse})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  for (const prism of maze.prisms) {
    const c = cellCenter(prism.x, prism.y);
    const r = S * 0.30;
    const glow = ctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, S * 0.85);
    glow.addColorStop(0, 'rgba(255, 226, 110, 0.72)');
    glow.addColorStop(1, 'rgba(255, 226, 110, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(c.x, c.y, S * 0.85, 0, Math.PI * 2);
    ctx.fill();

    // Faceted crystal prism triangle
    ctx.fillStyle = '#fff5be';
    ctx.strokeStyle = '#b47412';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y - r);
    ctx.lineTo(c.x + r * 0.92, c.y + r * 0.72);
    ctx.lineTo(c.x - r * 0.92, c.y + r * 0.72);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawArmedToolHints(ctx, maze, player, armed, ox, oy, S, nowMs) {
  const targetTile = armed === 'shears' ? TILE.TRELLIS : TILE.CANAL;
  const pulse = 0.65 + Math.sin(nowMs * 0.008) * 0.35;
  const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  ctx.save();
  ctx.strokeStyle = armed === 'shears' ? `rgba(90, 210, 118, ${pulse})` : `rgba(88, 224, 232, ${pulse})`;
  ctx.lineWidth = 3;
  for (const [dx, dy] of dirs) {
    const nx = player.x + dx;
    const ny = player.y + dy;
    if (nx < 0 || nx >= maze.cols || ny < 0 || ny >= maze.rows) continue;
    if (maze.grid[cellIndex(maze.cols, nx, ny)] === targetTile) {
      ctx.strokeRect(ox + nx * S + 3, oy + ny * S + 3, S - 6, S - 6);
    }
  }
  ctx.restore();
}

function drawBacktrackAndThread(ctx, player, cellCenter, S) {
  ctx.save();

  // Sepia chalk-dust dashed trail on backtracked branches
  if (player.backtrackEdges.length > 0) {
    ctx.strokeStyle = 'rgba(138, 108, 76, 0.62)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    for (const e of player.backtrackEdges) {
      const a = cellCenter(e.x1, e.y1);
      const b = cellCenter(e.x2, e.y2);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Ariadne's Vermilion Silk Thread along active non-backtracked path
  if (player.thread.length >= 2) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Subtle thread shadow
    ctx.strokeStyle = 'rgba(42, 20, 14, 0.22)';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    player.thread.forEach((pt, i) => {
      const c = cellCenter(pt.x, pt.y);
      if (i === 0) ctx.moveTo(c.x + 1.5, c.y + 2);
      else ctx.lineTo(c.x + 1.5, c.y + 2);
    });
    ctx.stroke();

    // Crisp vermilion silk thread
    ctx.strokeStyle = '#d13d28';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    player.thread.forEach((pt, i) => {
      const c = cellCenter(pt.x, pt.y);
      if (i === 0) ctx.moveTo(c.x, c.y);
      else ctx.lineTo(c.x, c.y);
    });
    ctx.stroke();
  }
  ctx.restore();
}

function drawEchoWaves(ctx, inventory, cellCenter, S, nowMs) {
  if (!inventory.echoWaves || inventory.echoWaves.length === 0) return;
  ctx.save();
  for (let i = inventory.echoWaves.length - 1; i >= 0; i--) {
    const w = inventory.echoWaves[i];
    const age = nowMs - w.bornAt;
    if (age > w.ttl) {
      inventory.echoWaves.splice(i, 1);
      continue;
    }
    const progress = age / w.ttl;
    const frontDist = progress * 7.5;
    for (const c of w.cells) {
      const delta = Math.abs(frontDist - c.dist);
      if (delta > 1.8) continue;
      const alpha = (1 - delta / 1.8) * (1 - progress * 0.45);
      const pt = cellCenter(c.x, c.y);
      ctx.fillStyle = c.isDead
        ? `rgba(214, 78, 42, ${alpha * 0.55})`
        : `rgba(247, 202, 72, ${alpha * 0.36})`;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, S * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }

    // Golden compass bearing arc pointing toward the Belvedere Exit
    const o = cellCenter(w.origin.x, w.origin.y);
    const arcR = S * (0.68 + progress * 0.7);
    ctx.strokeStyle = `rgba(247, 202, 72, ${(1 - progress) * 0.9})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(o.x, o.y, arcR, w.angleToExit - 0.38, w.angleToExit + 0.38);
    ctx.stroke();
  }
  ctx.restore();
}

function drawClockworkWardens(ctx, maze, cellCenter, S, nowMs) {
  if (!maze.wardens || maze.wardens.length === 0) return;
  const pulse = 0.82 + Math.sin(nowMs * 0.005) * 0.18;

  ctx.save();
  for (const w of maze.wardens) {
    const c = cellCenter(w.x, w.y);

    // Directional amber lantern sight cone (up to 3 unobstructed corridor cells)
    if (!w.dazzled) {
      let reach = 0;
      for (let s = 1; s <= 3; s++) {
        const nx = w.x + w.dx * s;
        const ny = w.y + w.dy * s;
        if (nx < 0 || nx >= maze.cols || ny < 0 || ny >= maze.rows) break;
        if (isWallLike(maze.grid[cellIndex(maze.cols, nx, ny)])) break;
        reach = s;
      }
      if (reach > 0) {
        const end = cellCenter(w.x + w.dx * reach, w.y + w.dy * reach);
        const px = -w.dy * S * 0.42;
        const py = w.dx * S * 0.42;
        const grad = ctx.createLinearGradient(c.x, c.y, end.x, end.y);
        grad.addColorStop(0, `rgba(226, 98, 38, ${0.44 * pulse})`);
        grad.addColorStop(0.65, `rgba(242, 162, 54, ${0.28 * pulse})`);
        grad.addColorStop(1, 'rgba(242, 162, 54, 0.05)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(c.x, c.y);
        ctx.lineTo(end.x + px, end.y + py);
        ctx.lineTo(end.x - px, end.y - py);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = `rgba(208, 76, 32, ${0.52 * pulse})`;
        ctx.lineWidth = 1.3;
        ctx.setLineDash([3, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Grounded contact shadow
    const r = S * 0.28;
    ctx.fillStyle = 'rgba(28, 18, 12, 0.36)';
    ctx.beginPath();
    ctx.ellipse(c.x + 2, c.y + 3.5, r * 0.96, r * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sculpted Brass Clockwork Automaton body (octagonal bronze gear-plate)
    ctx.fillStyle = w.dazzled ? '#e8d89e' : '#3a2c22';
    ctx.strokeStyle = w.dazzled ? '#f5d26a' : '#d89b32';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 4) * i + Math.PI / 8;
      const vx = c.x + Math.cos(a) * r;
      const vy = c.y + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing brass lantern eye pointing along patrol direction
    const ex = c.x + w.dx * r * 0.48;
    const ey = c.y + w.dy * r * 0.48;
    ctx.fillStyle = w.dazzled ? '#ffffff' : '#ff9838';
    ctx.beginPath();
    ctx.arc(ex, ey, 3.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawBelvedereExit(ctx, center, S, nowMs) {
  const { x, y } = center;
  const rot = nowMs * 0.0006;
  ctx.save();

  // Warm golden sunbeam halo
  const halo = ctx.createRadialGradient(x, y, S * 0.15, x, y, S * 1.25);
  halo.addColorStop(0, 'rgba(247, 202, 72, 0.36)');
  halo.addColorStop(0.55, 'rgba(30, 168, 180, 0.14)');
  halo.addColorStop(1, 'rgba(247, 202, 72, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, S * 1.25, 0, Math.PI * 2);
  ctx.fill();

  // Octagonal carved marble dais
  const rOuter = S * 0.46;
  ctx.fillStyle = '#f8f2e4';
  ctx.strokeStyle = '#b48836';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI / 4) * i + Math.PI / 8;
    const px = x + Math.cos(a) * rOuter;
    const py = y + Math.sin(a) * rOuter;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Sparkling inlaid turquoise fountain basin
  const rPool = S * 0.33;
  const poolGrad = ctx.createRadialGradient(x - 3, y - 3, 2, x, y, rPool);
  poolGrad.addColorStop(0, '#6bf0e6');
  poolGrad.addColorStop(0.6, '#1ea8b4');
  poolGrad.addColorStop(1, '#0e6470');
  ctx.fillStyle = poolGrad;
  ctx.beginPath();
  ctx.arc(x, y, rPool, 0, Math.PI * 2);
  ctx.fill();

  // Expanding water caustic ring
  const phase = (nowMs * 0.0009) % 1;
  ctx.strokeStyle = `rgba(255, 250, 224, ${0.65 * (1 - phase)})`;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(x, y, rPool * (0.28 + phase * 0.65), 0, Math.PI * 2);
  ctx.stroke();

  // Rotating 8-point gilded brass compass finial
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = '#f7ca48';
  ctx.strokeStyle = '#754e12';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (Math.PI / 8) * i;
    const r = i % 2 === 0 ? S * 0.24 : S * 0.10;
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Crisp engraved brass EXIT plaque tucked beneath the Belvedere dais
  const pw = 36;
  const ph = 14;
  const py = y + rOuter + 2;
  ctx.fillStyle = '#241b13';
  ctx.strokeStyle = '#e8c15a';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(x - pw / 2, py, pw, ph, 2.5);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f7d87c';
  ctx.font = 'bold 9px "Consolas", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('EXIT', x, py + ph / 2 + 0.5);
  ctx.restore();
}

function drawPlayerToken(ctx, player, layout, nowMs) {
  const { cellSize: S, ox, oy } = layout;
  let bx = 0;
  let by = 0;
  if (player.moveBump) {
    const age = nowMs - player.moveBump.bornAt;
    if (age < 130) {
      const k = Math.sin((age / 130) * Math.PI) * 5;
      bx = player.moveBump.dx * k;
      by = player.moveBump.dy * k;
    } else {
      player.moveBump = null;
    }
  }

  const cx = ox + (player.renderX + 0.5) * S + bx;
  const cy = oy + (player.renderY + 0.5) * S + by;
  const r = S * 0.30;

  ctx.save();
  // Grounded oval contact shadow
  ctx.fillStyle = 'rgba(32, 20, 14, 0.36)';
  ctx.beginPath();
  ctx.ellipse(cx + 2.5, cy + 4, r * 0.96, r * 0.72, 0, 0, Math.PI * 2);
  ctx.fill();

  // Sculpted vermilion surveyor's cloak
  const cloakGrad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, 2, cx, cy, r);
  cloakGrad.addColorStop(0, '#f06a52');
  cloakGrad.addColorStop(0.55, '#c83e2b');
  cloakGrad.addColorStop(1, '#6f1d14');
  ctx.fillStyle = cloakGrad;
  ctx.strokeStyle = '#3d100b';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Brass compass crown & facing pointer
  ctx.fillStyle = '#f4d272';
  ctx.strokeStyle = '#6b4a13';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.44, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const px = cx + player.facingX * r * 0.65;
  const py = cy + player.facingY * r * 0.65;
  ctx.fillStyle = '#fff5cf';
  ctx.beginPath();
  ctx.arc(px, py, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawDuskAtmosphere(ctx, W, H, duskLevel, exitCenter, prisms, cellCenter, S) {
  const alpha = Math.min(0.42, (duskLevel - 0.14) * 0.52);
  ctx.save();
  ctx.fillStyle = `rgba(28, 22, 46, ${alpha})`;
  ctx.fillRect(0, 0, W, H);

  // Punch warm sunlit pools over Belvedere & Prisms
  ctx.globalCompositeOperation = 'screen';
  const gExit = ctx.createRadialGradient(exitCenter.x, exitCenter.y, 6, exitCenter.x, exitCenter.y, S * 2.2);
  gExit.addColorStop(0, 'rgba(247, 202, 72, 0.28)');
  gExit.addColorStop(1, 'rgba(247, 202, 72, 0)');
  ctx.fillStyle = gExit;
  ctx.beginPath();
  ctx.arc(exitCenter.x, exitCenter.y, S * 2.2, 0, Math.PI * 2);
  ctx.fill();

  for (const p of prisms) {
    const pc = cellCenter(p.x, p.y);
    const gp = ctx.createRadialGradient(pc.x, pc.y, 4, pc.x, pc.y, S * 1.8);
    gp.addColorStop(0, 'rgba(255, 224, 120, 0.26)');
    gp.addColorStop(1, 'rgba(255, 224, 120, 0)');
    ctx.fillStyle = gp;
    ctx.beginPath();
    ctx.arc(pc.x, pc.y, S * 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function updateAndDrawParticles(ctx, particles, dtSec) {
  ctx.save();
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life += dtSec;
    if (p.life >= p.maxLife) {
      particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dtSec;
    p.y += p.vy * dtSec;
    p.vy += 42 * dtSec;
    p.rot += p.vrot * dtSec;
    const alpha = 1 - p.life / p.maxLife;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.globalAlpha = alpha;
    if (p.kind === 'petals') {
      ctx.fillStyle = i % 3 === 0 ? '#6aa45c' : '#fcf5e3';
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'splash') {
      ctx.fillStyle = '#8ef5ec';
      ctx.beginPath();
      ctx.arc(0, 0, p.size * 0.6, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#f8d264';
      ctx.beginPath();
      ctx.arc(0, 0, p.size * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
}

function drawDiegeticFloats(ctx, sundial, cellCenter, nowMs) {
  if (!sundial.floats || sundial.floats.length === 0) return;
  ctx.save();
  ctx.font = 'bold 11.5px "Consolas", monospace';
  ctx.textAlign = 'center';
  for (let i = sundial.floats.length - 1; i >= 0; i--) {
    const f = sundial.floats[i];
    const age = nowMs - f.bornAt;
    if (age > f.ttl) {
      sundial.floats.splice(i, 1);
      continue;
    }
    const progress = age / f.ttl;
    const pt = cellCenter(f.x, f.y);
    const fy = pt.y - 22 - progress * 22;
    const alpha = progress > 0.72 ? (1 - progress) / 0.28 : 1;

    ctx.globalAlpha = alpha;
    const tw = ctx.measureText(f.text).width + 14;
    ctx.fillStyle = 'rgba(246, 238, 220, 0.94)';
    ctx.strokeStyle = f.color;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(pt.x - tw / 2, fy - 11, tw, 18, 3);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = f.color;
    ctx.fillText(f.text, pt.x, fy + 2);
  }
  ctx.restore();
}
