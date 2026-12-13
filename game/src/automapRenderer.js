// Surveyor's Folded Vellum Automap Renderer:
// Hand-pinned cream rag-paper folio with brass corner tacks, center-fold crease,
// progressive wet-ink discovery wash, hand-wobbled iron-gall walls, dead-end X stamps,
// shortcut marks, and completed route-comparison rendering for the Belvedere Certificate.

import { cellIndex, isWallLike, mulberry32, TILE } from './mazeGenerator.js';

export function createAutomapRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const vellumBg = bakeVellumPaper(W, H);

  function renderAutomap(state, nowMs) {
    const { maze, player } = state;
    ctx.drawImage(vellumBg, 0, 0);

    const padX = 16;
    const padY = 14;
    const cell = Math.floor(Math.min((W - padX * 2) / maze.cols, (H - padY * 2) / maze.rows));
    const ox = Math.floor((W - cell * maze.cols) / 2);
    const oy = Math.floor((H - cell * maze.rows) / 2);

    // 1. Progressive wet-ink discovery wash & tile features
    for (let gy = 0; gy < maze.rows; gy++) {
      for (let gx = 0; gx < maze.cols; gx++) {
        const idx = cellIndex(maze.cols, gx, gy);
        const discAt = player.discoveredAt[idx];
        if (discAt === 0) continue;

        const t = Math.min(1, Math.max(0.15, (nowMs - discAt) / 320));
        const ease = 1 - Math.pow(1 - t, 3);
        const x = ox + gx * cell;
        const y = oy + gy * cell;
        const tile = maze.grid[idx];

        if (tile === TILE.HEDGE) {
          ctx.fillStyle = `rgba(52, 74, 52, ${0.78 * ease})`;
          ctx.fillRect(x, y, cell, cell);
        } else if (tile === TILE.TRELLIS) {
          ctx.fillStyle = `rgba(116, 148, 86, ${0.72 * ease})`;
          ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
        } else if (tile === TILE.CANAL) {
          ctx.fillStyle = `rgba(30, 152, 166, ${0.78 * ease})`;
          ctx.fillRect(x, y, cell, cell);
        } else {
          // Warm ochre inked corridor wash
          ctx.fillStyle = `rgba(202, 166, 114, ${0.28 * ease})`;
          ctx.fillRect(x, y, cell, cell);

          if (tile === TILE.SHEARED) {
            // Emerald snip diamond for sheared shortcut
            ctx.fillStyle = '#2c8a52';
            ctx.beginPath();
            ctx.arc(x + cell * 0.5, y + cell * 0.5, Math.max(2.2, cell * 0.22), 0, Math.PI * 2);
            ctx.fill();
          } else if (tile === TILE.PLANK) {
            ctx.fillStyle = '#a46c3d';
            ctx.fillRect(x + 2, y + cell * 0.3, cell - 4, cell * 0.4);
          } else if (tile === TILE.DUSK_GATE) {
            ctx.strokeStyle = '#8a3a26';
            ctx.lineWidth = 1.4;
            ctx.strokeRect(x + 2, y + 2, cell - 4, cell - 4);
          }
        }
      }
    }

    // 2. Hand-wobbled iron-gall wall ink outlines on discovered wall borders
    ctx.save();
    ctx.strokeStyle = '#3a2a1d';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    for (let gy = 0; gy < maze.rows; gy++) {
      for (let gx = 0; gx < maze.cols; gx++) {
        const idx = cellIndex(maze.cols, gx, gy);
        if (player.discoveredAt[idx] === 0) continue;
        if (!isWallLike(maze.grid[idx])) continue;
        const x = ox + gx * cell;
        const y = oy + gy * cell;
        const j = ((gx * 31 + gy * 17) % 3 - 1) * 0.45;
        if (gy > 0 && !isWallLike(maze.grid[cellIndex(maze.cols, gx, gy - 1)])) {
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x + cell * 0.5, y + j, x + cell, y);
        }
        if (gy < maze.rows - 1 && !isWallLike(maze.grid[cellIndex(maze.cols, gx, gy + 1)])) {
          ctx.moveTo(x, y + cell);
          ctx.quadraticCurveTo(x + cell * 0.5, y + cell + j, x + cell, y + cell);
        }
        if (gx > 0 && !isWallLike(maze.grid[cellIndex(maze.cols, gx - 1, gy)])) {
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x + j, y + cell * 0.5, x, y + cell);
        }
        if (gx < maze.cols - 1 && !isWallLike(maze.grid[cellIndex(maze.cols, gx + 1, gy)])) {
          ctx.moveTo(x + cell, y);
          ctx.quadraticCurveTo(x + cell + j, y + cell * 0.5, x + cell, y + cell);
        }
      }
    }
    ctx.stroke();
    ctx.restore();

    // 3. Sepia backtrack dashes & vermilion active route line
    if (player.backtrackEdges.length > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(130, 96, 64, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      for (const e of player.backtrackEdges) {
        ctx.moveTo(ox + (e.x1 + 0.5) * cell, oy + (e.y1 + 0.5) * cell);
        ctx.lineTo(ox + (e.x2 + 0.5) * cell, oy + (e.y2 + 0.5) * cell);
      }
      ctx.stroke();
      ctx.restore();
    }

    if (player.thread.length >= 2) {
      ctx.save();
      ctx.strokeStyle = '#c83e2b';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      player.thread.forEach((p, i) => {
        const px = ox + (p.x + 0.5) * cell;
        const py = oy + (p.y + 0.5) * cell;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.restore();
    }

    // 4. Stamped hand-inked red X marks on explored/echoed dead ends
    ctx.save();
    ctx.strokeStyle = '#b43524';
    ctx.lineWidth = 1.6;
    for (const idx of player.stampedDeadEnds) {
      const gx = idx % maze.cols;
      const gy = (idx - gx) / maze.cols;
      const cx = ox + (gx + 0.5) * cell;
      const cy = oy + (gy + 0.5) * cell;
      const r = Math.max(2.6, cell * 0.28);
      ctx.beginPath();
      ctx.moveTo(cx - r, cy - r);
      ctx.lineTo(cx + r, cy + r);
      ctx.moveTo(cx + r, cy - r);
      ctx.lineTo(cx - r, cy + r);
      ctx.stroke();
    }
    ctx.restore();

    // 5. Deployed Sun Prisms (golden dots) & Clockwork Groundskeepers (amber diamonds)
    for (const p of maze.prisms) {
      const cx = ox + (p.x + 0.5) * cell;
      const cy = oy + (p.y + 0.5) * cell;
      ctx.fillStyle = '#e8b339';
      ctx.strokeStyle = '#5e4214';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(2.8, cell * 0.28), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    for (const w of maze.wardens ?? []) {
      const idx = cellIndex(maze.cols, w.x, w.y);
      if (player.discoveredAt[idx] === 0) continue;
      const cx = ox + (w.x + 0.5) * cell;
      const cy = oy + (w.y + 0.5) * cell;
      const r = Math.max(3, cell * 0.30);
      ctx.fillStyle = '#e07b28';
      ctx.strokeStyle = '#3b2410';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r, cy);
      ctx.lineTo(cx, cy + r);
      ctx.lineTo(cx - r, cy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // 6. Gold-leaf Exit Star (always visible as surveyor's estate landmark)
    drawGoldStar(ctx, ox + (maze.exit.x + 0.5) * cell, oy + (maze.exit.y + 0.5) * cell, Math.max(4.5, cell * 0.44));

    // 7. Player crimson-and-brass compass pin
    const px = ox + (player.x + 0.5) * cell;
    const py = oy + (player.y + 0.5) * cell;
    ctx.fillStyle = '#c83e2b';
    ctx.strokeStyle = '#f6eedc';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(3.6, cell * 0.34), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  return { renderAutomap };
}

/**
 * Renders the completed side-by-side route comparison chart on the Belvedere Certificate.
 */
export function renderCertificateChart(canvas, state) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const { maze, player } = state;

  ctx.fillStyle = '#f4ead4';
  ctx.fillRect(0, 0, W, H);

  const pad = 12;
  const cell = Math.floor(Math.min((W - pad * 2) / maze.cols, (H - pad * 2) / maze.rows));
  const ox = Math.floor((W - cell * maze.cols) / 2);
  const oy = Math.floor((H - cell * maze.rows) / 2);

  for (let gy = 0; gy < maze.rows; gy++) {
    for (let gx = 0; gx < maze.cols; gx++) {
      const t = maze.grid[cellIndex(maze.cols, gx, gy)];
      const x = ox + gx * cell;
      const y = oy + gy * cell;
      if (t === TILE.HEDGE) {
        ctx.fillStyle = '#3a573c';
        ctx.fillRect(x, y, cell, cell);
      } else if (t === TILE.CANAL) {
        ctx.fillStyle = '#1ea8b4';
        ctx.fillRect(x, y, cell, cell);
      } else if (t === TILE.SHEARED || t === TILE.PLANK) {
        ctx.fillStyle = '#38945d';
        ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
      }
    }
  }

  // Optimal dashed gold path
  if (maze.optimalPath.length >= 2) {
    ctx.save();
    ctx.strokeStyle = '#c59226';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    maze.optimalPath.forEach((p, i) => {
      const px = ox + (p.x + 0.5) * cell;
      const py = oy + (p.y + 0.5) * cell;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.restore();
  }

  // Player's actual route in vermilion
  if (player.allPath.length >= 2) {
    ctx.save();
    ctx.strokeStyle = '#c83e2b';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    player.allPath.forEach((p, i) => {
      const px = ox + (p.x + 0.5) * cell;
      const py = oy + (p.y + 0.5) * cell;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.restore();
  }

  drawGoldStar(ctx, ox + (maze.exit.x + 0.5) * cell, oy + (maze.exit.y + 0.5) * cell, Math.max(4.5, cell * 0.45));
}

function bakeVellumPaper(W, H) {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const rng = mulberry32(7711);

  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#f5ecd8');
  grad.addColorStop(0.5, '#efe2c7');
  grad.addColorStop(1, '#e6d4b2');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  // Warm tea-stain mottling
  for (let i = 0; i < 42; i++) {
    g.fillStyle = `rgba(176, 144, 96, ${0.03 + rng() * 0.04})`;
    g.beginPath();
    g.arc(rng() * W, rng() * H, 14 + rng() * 34, 0, Math.PI * 2);
    g.fill();
  }

  // Faint surveyor's latitude / longitude hairlines
  g.strokeStyle = 'rgba(102, 82, 58, 0.11)';
  g.lineWidth = 1;
  for (let x = 28; x < W; x += 28) {
    g.beginPath();
    g.moveTo(x, 6);
    g.lineTo(x, H - 6);
    g.stroke();
  }
  for (let y = 28; y < H; y += 28) {
    g.beginPath();
    g.moveTo(6, y);
    g.lineTo(W - 6, y);
    g.stroke();
  }

  // Subtle center-fold crease
  g.strokeStyle = 'rgba(110, 88, 62, 0.16)';
  g.beginPath();
  g.moveTo(W * 0.5, 0);
  g.lineTo(W * 0.5, H);
  g.moveTo(0, H * 0.5);
  g.lineTo(W, H * 0.5);
  g.stroke();

  g.strokeStyle = 'rgba(255, 250, 238, 0.45)';
  g.beginPath();
  g.moveTo(W * 0.5 + 1, 0);
  g.lineTo(W * 0.5 + 1, H);
  g.moveTo(0, H * 0.5 + 1);
  g.lineTo(W, H * 0.5 + 1);
  g.stroke();

  // Outer inked folio border
  g.strokeStyle = 'rgba(98, 74, 44, 0.45)';
  g.lineWidth = 1.5;
  g.strokeRect(4, 4, W - 8, H - 8);

  // 4 gleaming brass corner tacks
  const tacks = [[10, 10], [W - 10, 10], [10, H - 10], [W - 10, H - 10]];
  for (const [tx, ty] of tacks) {
    g.fillStyle = 'rgba(30, 20, 12, 0.28)';
    g.beginPath();
    g.arc(tx + 1, ty + 1.5, 3.4, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = '#d8ae56';
    g.strokeStyle = '#6f5118';
    g.lineWidth = 0.9;
    g.beginPath();
    g.arc(tx, ty, 3.1, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    g.fillStyle = '#fff4cc';
    g.beginPath();
    g.arc(tx - 0.9, ty - 0.9, 1.0, 0, Math.PI * 2);
    g.fill();
  }

  return c;
}

function drawGoldStar(ctx, cx, cy, r) {
  ctx.save();
  ctx.fillStyle = '#e8b339';
  ctx.strokeStyle = '#5e4214';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rad = i % 2 === 0 ? r : r * 0.45;
    if (i === 0) ctx.moveTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    else ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
