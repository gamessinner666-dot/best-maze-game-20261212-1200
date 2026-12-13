// Walnut Drafting Desk HUD, Sundial SVG Needle, Estate Atlas Selector & Belvedere Proof Certificate.

import { GARDEN_CAMPAIGN, getWingSpec } from './gardenCampaign.js';
import { computeMedalTier, computeRunScore } from './sundialEngine.js';
import { getChartedRatio } from './playerController.js';
import { TOOL_HINTS } from './routeTools.js';
import { renderCertificateChart } from './automapRenderer.js';

export function formatTime(ms) {
  const totalSec = Math.max(0, ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec - mins * 60;
  return `${String(mins).padStart(2, '0')}:${secs.toFixed(1).padStart(4, '0')}`;
}

export function createHudController(callbacks) {
  const el = {
    gardenBadge: document.getElementById('garden-badge'),
    wingSubtitle: document.getElementById('wing-subtitle'),
    sundialArc: document.getElementById('sundial-arc'),
    sundialNeedle: document.getElementById('sundial-needle'),
    sunlight: document.getElementById('hud-sunlight'),
    time: document.getElementById('hud-time'),
    steps: document.getElementById('hud-steps'),
    score: document.getElementById('hud-score'),
    charted: document.getElementById('hud-charted'),
    deadends: document.getElementById('hud-deadends'),
    toolHint: document.getElementById('tool-hint'),
    toolBtns: {
      shears: document.getElementById('tool-shears'),
      plank: document.getElementById('tool-plank'),
      prism: document.getElementById('tool-prism'),
      kite: document.getElementById('tool-kite'),
    },
    toolCounts: {
      shears: document.getElementById('count-shears'),
      plank: document.getElementById('count-plank'),
      prism: document.getElementById('count-prism'),
      kite: document.getElementById('count-kite'),
    },
    btnGardens: document.getElementById('btn-gardens'),
    btnGuide: document.getElementById('btn-guide'),
    btnReset: document.getElementById('btn-reset'),
    btnMute: document.getElementById('btn-mute'),
    guideOverlay: document.getElementById('guide-overlay'),
    gardensOverlay: document.getElementById('gardens-overlay'),
    gardensList: document.getElementById('gardens-list'),
    finishOverlay: document.getElementById('finish-overlay'),
    certWing: document.getElementById('cert-wing'),
    certTitle: document.getElementById('cert-title'),
    certSub: document.getElementById('cert-sub'),
    certSeal: document.getElementById('cert-seal'),
    sealTier: document.getElementById('seal-tier'),
    certTime: document.getElementById('cert-time'),
    certSteps: document.getElementById('cert-steps'),
    certSun: document.getElementById('cert-sun'),
    certCharted: document.getElementById('cert-charted'),
    certTools: document.getElementById('cert-tools'),
    certDeadends: document.getElementById('cert-deadends'),
    certScore: document.getElementById('cert-score'),
    certMapCanvas: document.getElementById('cert-map-canvas'),
  };

  // Wire button events
  for (const [tool, btn] of Object.entries(el.toolBtns)) {
    btn.addEventListener('click', () => callbacks.onSelectTool(tool));
  }
  el.btnGardens.addEventListener('click', () => callbacks.onOpenGardens());
  el.btnGuide.addEventListener('click', () => callbacks.onOpenGuide());
  el.btnReset.addEventListener('click', () => callbacks.onReset());
  el.btnMute.addEventListener('click', () => callbacks.onToggleMute());

  document.getElementById('close-guide').addEventListener('click', () => callbacks.onCloseOverlays());
  document.getElementById('close-gardens').addEventListener('click', () => callbacks.onCloseOverlays());
  document.getElementById('btn-cert-replay').addEventListener('click', () => callbacks.onReset());
  document.getElementById('btn-cert-atlas').addEventListener('click', () => callbacks.onOpenGardens());
  document.getElementById('btn-cert-next').addEventListener('click', () => callbacks.onNextGarden());

  function updateHud(state) {
    const { maze, player, sundial, inventory } = state;
    const wing = getWingSpec(maze.spec.wing);
    const chartedRatio = getChartedRatio(player, maze);
    const pctCharted = Math.round(chartedRatio * 100);
    const sunPct = Math.round(sundial.sunlight);

    el.gardenBadge.textContent = `${maze.spec.id} / ${GARDEN_CAMPAIGN.length}`;
    el.wingSubtitle.textContent = `WING ${wing.roman} · ${maze.spec.name.toUpperCase()}`;

    // Sundial SVG arc & needle (100% -> full sunlit arc; 0% -> dusk)
    const arcLen = 56.55;
    const ratio = Math.max(0, Math.min(1, sundial.sunlight / 100));
    el.sundialArc.setAttribute('stroke-dashoffset', String((arcLen * (1 - ratio)).toFixed(2)));
    el.sundialArc.setAttribute('stroke', sunPct <= 25 ? '#e85842' : sunPct <= 50 ? '#f0a448' : '#f0c35a');

    const angle = Math.PI - ratio * Math.PI; // Left = dusk, Right = midday
    const nx = 22 + Math.cos(angle) * 15;
    const ny = 23 - Math.sin(angle) * 15;
    el.sundialNeedle.setAttribute('x2', nx.toFixed(1));
    el.sundialNeedle.setAttribute('y2', ny.toFixed(1));

    el.sunlight.textContent = `${sunPct}%`;
    el.sunlight.className = `gauge-value mono${sunPct <= 25 ? ' danger' : sunPct <= 50 ? ' warn' : ''}`;

    el.time.textContent = formatTime(sundial.elapsedMs);
    el.steps.textContent = `${sundial.steps} / ${maze.parSteps}`;
    el.steps.className = `gauge-value mono${sundial.steps > maze.parSteps ? ' warn' : ''}`;

    const liveScore = computeRunScore(sundial, maze, chartedRatio);
    el.score.textContent = liveScore.toLocaleString('en-US');

    el.charted.textContent = `SURVEYOR FOLIO · ${pctCharted}% MAPPED`;
    el.deadends.textContent = `${sundial.deadEndsHit} DEAD ${sundial.deadEndsHit === 1 ? 'END' : 'ENDS'}`;

    for (const key of ['shears', 'plank', 'prism', 'kite']) {
      const count = inventory.charges[key];
      el.toolCounts[key].textContent = `×${count}`;
      el.toolBtns[key].disabled = count <= 0;
      el.toolBtns[key].classList.toggle('active', inventory.armed === key);
    }

    if (inventory.armed && TOOL_HINTS[inventory.armed]) {
      el.toolHint.textContent = TOOL_HINTS[inventory.armed];
    } else if (state.statusMessage) {
      el.toolHint.textContent = state.statusMessage;
    } else {
      el.toolHint.textContent = maze.spec.note;
    }
  }

  function renderGardensAtlas(currentGardenId, completedIds) {
    el.gardensList.innerHTML = '';
    for (const spec of GARDEN_CAMPAIGN) {
      const wing = getWingSpec(spec.wing);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `garden-card${spec.id === currentGardenId ? ' current' : ''}`;
      const doneMark = completedIds.has(spec.id) ? ' ★' : '';
      btn.innerHTML = `
        <div class="garden-card-wing mono">WING ${wing.roman} · #${spec.id}${doneMark}</div>
        <div class="garden-card-name">${spec.name}</div>
        <div class="garden-card-meta mono">${spec.cols}×${spec.rows} · Tools ${spec.tools.shears}/${spec.tools.plank}/${spec.tools.prism}/${spec.tools.kite}</div>
      `;
      btn.addEventListener('click', () => callbacks.onChooseGarden(spec.id));
      el.gardensList.appendChild(btn);
    }
  }

  function showFinishCertificate(state, failedByDusk = false) {
    const { maze, player, sundial } = state;
    const wing = getWingSpec(maze.spec.wing);
    const chartedRatio = getChartedRatio(player, maze);
    const score = computeRunScore(sundial, maze, chartedRatio);
    const medal = failedByDusk ? 'DUSK' : computeMedalTier(sundial, maze);

    el.certWing.textContent = `WING ${wing.roman} · ${maze.spec.name.toUpperCase()} (${maze.spec.id}/${GARDEN_CAMPAIGN.length})`;
    el.certTitle.textContent = failedByDusk ? 'Dusk Sealed the Estate' : 'Belvedere Reached';
    el.certSub.textContent = failedByDusk
      ? 'Sunlight ran dry before you reached the Sun-Fountain. Try cutting a faster route.'
      : `Courtyard charted and sealed with ${Math.round(sundial.sunlight)}% daylight remaining.`;

    el.sealTier.textContent = medal;
    el.certSeal.className = `wax-seal${medal === 'SILVER' ? ' silver' : medal === 'BRONZE' || medal === 'DUSK' ? ' bronze' : ''}`;

    el.certTime.textContent = formatTime(sundial.elapsedMs);
    el.certSteps.textContent = `${sundial.steps} / ${maze.parSteps}`;
    el.certSun.textContent = `${Math.round(sundial.sunlight)}%`;
    el.certCharted.textContent = `${Math.round(chartedRatio * 100)}%`;
    el.certTools.textContent = String(sundial.toolsUsed);
    el.certDeadends.textContent = String(sundial.deadEndsHit);
    el.certScore.textContent = score.toLocaleString('en-US');

    renderCertificateChart(el.certMapCanvas, state);
    el.finishOverlay.classList.remove('hidden');
  }

  function setMuteLabel(muted) {
    el.btnMute.innerHTML = `${muted ? 'Muted' : 'Sound'} <span class="mono">[M]</span>`;
  }

  return {
    updateHud,
    renderGardensAtlas,
    showFinishCertificate,
    setMuteLabel,
    showGuide() { el.guideOverlay.classList.remove('hidden'); },
    showGardens() { el.gardensOverlay.classList.remove('hidden'); },
    hideAllOverlays() {
      el.guideOverlay.classList.add('hidden');
      el.gardensOverlay.classList.add('hidden');
      el.finishOverlay.classList.add('hidden');
    },
    isAnyOverlayOpen() {
      return !el.guideOverlay.classList.contains('hidden')
        || !el.gardensOverlay.classList.contains('hidden')
        || !el.finishOverlay.classList.contains('hidden');
    },
    isFinishOpen() {
      return !el.finishOverlay.classList.contains('hidden');
    },
  };
}
