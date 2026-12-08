import { PLAYER_COLORS, STRINGS } from './i18n.js';
import {
  createGame,
  startNextExpedition,
  drawNextCard,
  resolveTurnChoices,
  getTotalPathGems,
  getPlayerTotalScore,
  getWinners
} from './game.js';
import { chooseAIMove, generateKidHint } from './ai.js';

const SAVE_KEY = 'race_for_diamond_save_v1';
const SEEN_RULES_KEY = 'race_for_diamond_seen_rules_v1';
const LANG_KEY = 'race_for_diamond_lang_v1';

const appEl = document.getElementById('app');
const rulesModal = document.getElementById('rules-modal');
const rulesTitle = document.getElementById('rules-modal-title');
const rulesList = document.getElementById('rules-modal-list');
const rulesCloseBtn = document.getElementById('rules-modal-close');

let lang = localStorage.getItem(LANG_KEY) || 'he';
let gameState = null;
let passConfirmed = false;
let activeHintText = '';

// Setup configuration state (supports 2 to 8 players, with AI fillers)
let setupConfig = {
  mode: 'normal',
  playerCount: 4,
  relicsEnabled: true,
  aiDifficulty: 'medium',
  hintsMode: 'unlimited',
  players: createDefaultPlayers(8)
};

function createDefaultPlayers(count) {
  const s = STRINGS[lang];
  const list = [];
  for (let i = 0; i < count; i++) {
    const isAI = i >= 1; // Default: 1 human + AI fillers, easily toggled!
    list.push({
      id: `p_${i + 1}`,
      name: isAI ? `${s.botDefault} ${i}` : `${s.playerDefault} ${i + 1}`,
      color: PLAYER_COLORS[i % PLAYER_COLORS.length].hex,
      isAI
    });
  }
  return list;
}

function t() {
  return STRINGS[lang];
}

function applyDir() {
  document.documentElement.lang = lang;
  document.documentElement.dir = t().dir;
}

function loadSavedGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.players || !parsed.phase) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveGame() {
  if (!gameState) return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(gameState));
  } catch {
    // Ignore storage quota errors
  }
}

function clearSavedGame() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // Ignore
  }
}

/* ---------- Lightweight Inline SVG Icons ---------- */
function svgDiamond(size = 22) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 32 32" aria-hidden="true">
    <polygon points="16,3 28,12 16,29 4,12" fill="#06B6D4"/>
    <polygon points="16,3 28,12 16,12" fill="#67E8F9"/>
    <polygon points="16,3 4,12 16,12" fill="#22D3EE"/>
  </svg>`;
}

function svgRuby(size = 18) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
    <polygon points="12,2 21,9 17,21 7,21 3,9" fill="#F43F5E"/>
    <polygon points="12,2 21,9 12,11 3,9" fill="#FDA4AF"/>
  </svg>`;
}

function svgRelic(size = 24) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M12 2L15 8L21 9L16.5 14L17.5 21L12 18L6.5 21L7.5 14L3 9L9 8L12 2Z" fill="#F59E0B" stroke="#FDE68A" stroke-width="1.5"/>
  </svg>`;
}

function svgHazard(type, size = 26) {
  if (type === 'fire') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2C12 2 18 7.5 18 13.5C18 17.6 15.3 21 12 21C8.7 21 6 17.6 6 13.5C6 10.5 7.5 7.8 9 6.2C9 6.2 9.2 9 11 9.5C10.5 7 12 2 12 2Z" fill="#F97316"/>
      <path d="M12 11C12 11 15 13.5 15 16.5C15 18.4 13.7 20 12 20C10.3 20 9 18.4 9 16.5C9 14.5 12 11 12 11Z" fill="#FDE047"/>
    </svg>`;
  }
  if (type === 'rocks') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
      <polygon points="4,19 8,8 14,10 19,19" fill="#94A3B8"/>
      <polygon points="10,19 15,5 21,12 20,19" fill="#64748B"/>
      <polygon points="2,19 5,13 10,15 11,19" fill="#CBD5E1"/>
    </svg>`;
  }
  if (type === 'scorpions') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 18C15 18 17 16 17 13C17 10 15 8 15 5C15 3.5 16 2.5 17.5 2.5" stroke="#FB923C" stroke-width="2.4" stroke-linecap="round"/>
      <ellipse cx="10.5" cy="14" rx="4.5" ry="3" fill="#EA580C"/>
      <path d="M7 11L4 8M7 17L4 20M10 11L9 7" stroke="#FB923C" stroke-width="2" stroke-linecap="round"/>
    </svg>`;
  }
  if (type === 'mummies') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="11" r="7" fill="#E2E8F0"/>
      <path d="M6 9H18M5.5 13H18.5M7 16H17" stroke="#94A3B8" stroke-width="1.6"/>
      <circle cx="9.5" cy="10.5" r="1.4" fill="#F43F5E"/>
      <circle cx="14.5" cy="10.5" r="1.4" fill="#F43F5E"/>
    </svg>`;
  }
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M6 19C6 15 10 15 10 12C10 9 6 9 6 6C6 4 8 3 11 3C14 3 16 5 16 7C16 9 13 10 13 13C13 16 18 15 18 19" stroke="#4ADE80" stroke-width="3" stroke-linecap="round"/>
    <circle cx="10.5" cy="5.5" r="1" fill="#0F172A"/>
  </svg>`;
}

function hazardLabel(type) {
  const s = t();
  if (type === 'fire') return s.hazardFire;
  if (type === 'rocks') return s.hazardRocks;
  if (type === 'scorpions') return s.hazardScorpions;
  if (type === 'mummies') return s.hazardMummies;
  return s.hazardSnakes;
}

/* ---------- Rules Modal ---------- */
function openRulesModal() {
  const s = t();
  rulesTitle.textContent = s.rulesTitle;
  rulesList.innerHTML = s.rulesSteps.map((step) => `<li>${step}</li>`).join('');
  rulesCloseBtn.textContent = s.gotIt;
  rulesModal.classList.remove('hidden');
}

rulesCloseBtn.addEventListener('click', () => {
  rulesModal.classList.add('hidden');
  localStorage.setItem(SEEN_RULES_KEY, '1');
});

rulesModal.addEventListener('click', (e) => {
  if (e.target === rulesModal) {
    rulesModal.classList.add('hidden');
  }
});

/* ---------- Render Router ---------- */
function render() {
  applyDir();
  window.scrollTo(0, 0);
  if (!gameState) {
    renderSetup();
    return;
  }
  if (gameState.phase === 'decision' || gameState.phase === 'reveal') {
    renderCave();
    return;
  }
  if (gameState.phase === 'expedition_end') {
    renderExpeditionEnd();
    return;
  }
  if (gameState.phase === 'summary') {
    renderSummary();
    return;
  }
}

/* ---------- 1. Setup Screen ---------- */
function renderSetup() {
  const s = t();
  const saved = loadSavedGame();
  const activePlayers = setupConfig.players.slice(0, setupConfig.playerCount);
  const hasAI = activePlayers.some((p) => p.isAI);

  appEl.innerHTML = `
    <header class="top-bar">
      <div class="brand-row">
        <div class="brand-icon">${svgDiamond(40)}</div>
        <div>
          <h1 class="brand-title">${s.appTitle}</h1>
          <p class="brand-sub">${s.appSubtitle}</p>
        </div>
      </div>
      <div style="display:flex;gap:6px;">
        <button id="btn-rules" class="icon-btn" aria-label="${s.howToPlay}">?</button>
        <button id="btn-lang" class="icon-btn">${s.langToggle}</button>
      </div>
    </header>

    ${
      saved
        ? `<button id="btn-continue-saved" class="btn btn-primary btn-lg btn-block">
            <span>${s.continueGame}</span>
            <span class="btn-sub">${s.expeditionOf(saved.currentExpedition, saved.totalExpeditions)} • ${saved.players.length} ${s.players}</span>
           </button>`
        : ''
    }

    <section class="panel">
      <div class="panel-title">${s.gameMode}</div>
      <div class="seg-group seg-2">
        <button class="seg-btn ${setupConfig.mode === 'normal' ? 'active' : ''}" data-mode="normal">${s.modeNormal}</button>
        <button class="seg-btn ${setupConfig.mode === 'short' ? 'active' : ''}" data-mode="short">${s.modeShort}</button>
      </div>
    </section>

    <section class="panel">
      <div class="panel-title">${s.playerCount} (2–8)</div>
      <div class="seg-group seg-7" style="margin-bottom:12px;">
        ${[2, 3, 4, 5, 6, 7, 8]
          .map(
            (n) => `<button class="seg-btn ${setupConfig.playerCount === n ? 'active' : ''}" data-pcount="${n}">${n}</button>`
          )
          .join('')}
      </div>

      <div class="players-setup-list">
        ${activePlayers
          .map(
            (p, idx) => `
          <div class="player-setup-row">
            <button class="color-dot-btn" data-color-idx="${idx}" style="background:${p.color};" aria-label="Color"></button>
            <input class="player-name-input" data-name-idx="${idx}" type="text" maxlength="16" value="${escapeHtml(p.name)}" />
            <button class="type-toggle-btn ${p.isAI ? 'is-ai' : 'is-human'}" data-type-idx="${idx}">
              ${p.isAI ? `🤖 ${s.ai}` : `🧑 ${s.human}`}
            </button>
          </div>
        `
          )
          .join('')}
      </div>
    </section>

    ${
      hasAI
        ? `<section class="panel">
            <div class="panel-title">${s.aiDifficulty}</div>
            <div class="seg-group seg-3">
              <button class="seg-btn ${setupConfig.aiDifficulty === 'easy' ? 'active' : ''}" data-diff="easy">${s.diffEasy}</button>
              <button class="seg-btn ${setupConfig.aiDifficulty === 'medium' ? 'active' : ''}" data-diff="medium">${s.diffMedium}</button>
              <button class="seg-btn ${setupConfig.aiDifficulty === 'hard' ? 'active' : ''}" data-diff="hard">${s.diffHard}</button>
            </div>
          </section>`
        : ''
    }

    <section class="panel" style="display:flex;flex-direction:column;gap:12px;">
      <div>
        <div class="panel-title">${s.relicsLabel}</div>
        <div class="seg-group seg-2">
          <button class="seg-btn ${setupConfig.relicsEnabled ? 'active' : ''}" data-relics="true">${s.relicsOn}</button>
          <button class="seg-btn ${!setupConfig.relicsEnabled ? 'active' : ''}" data-relics="false">${s.relicsOff}</button>
        </div>
      </div>
      <div>
        <div class="panel-title">${s.hintsMode}</div>
        <div class="seg-group seg-2">
          <button class="seg-btn ${setupConfig.hintsMode === 'unlimited' ? 'active' : ''}" data-hints="unlimited">${s.hintsUnlimited}</button>
          <button class="seg-btn ${setupConfig.hintsMode === 'limited' ? 'active' : ''}" data-hints="limited">${s.hintsLimited}</button>
        </div>
      </div>
    </section>

    <button id="btn-start-game" class="btn btn-continue btn-xl btn-block">${s.startGame}</button>
  `;

  // Bind Setup Events
  document.getElementById('btn-rules').addEventListener('click', openRulesModal);
  document.getElementById('btn-lang').addEventListener('click', () => {
    lang = lang === 'he' ? 'en' : 'he';
    localStorage.setItem(LANG_KEY, lang);
    // Update default player names if untouched
    const sNew = STRINGS[lang];
    setupConfig.players.forEach((p, idx) => {
      if (p.name.startsWith('שחקן ') || p.name.startsWith('Player ') || p.name.startsWith('רובוט ') || p.name.startsWith('Bot ')) {
        p.name = p.isAI ? `${sNew.botDefault} ${idx}` : `${sNew.playerDefault} ${idx + 1}`;
      }
    });
    render();
  });

  const contBtn = document.getElementById('btn-continue-saved');
  if (contBtn) {
    contBtn.addEventListener('click', () => {
      gameState = saved;
      passConfirmed = false;
      activeHintText = '';
      render();
    });
  }

  appEl.querySelectorAll('[data-mode]').forEach((btn) =>
    btn.addEventListener('click', () => {
      setupConfig.mode = btn.dataset.mode;
      render();
    })
  );

  appEl.querySelectorAll('[data-pcount]').forEach((btn) =>
    btn.addEventListener('click', () => {
      setupConfig.playerCount = Number(btn.dataset.pcount);
      render();
    })
  );

  appEl.querySelectorAll('[data-color-idx]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.colorIdx);
      const curHex = setupConfig.players[idx].color;
      const curColorIdx = PLAYER_COLORS.findIndex((c) => c.hex === curHex);
      const nextColor = PLAYER_COLORS[(curColorIdx + 1) % PLAYER_COLORS.length];
      setupConfig.players[idx].color = nextColor.hex;
      render();
    })
  );

  appEl.querySelectorAll('[data-name-idx]').forEach((input) =>
    input.addEventListener('input', () => {
      const idx = Number(input.dataset.nameIdx);
      setupConfig.players[idx].name = input.value;
    })
  );

  function getUniqueDefaultName(isAI, excludeIndex) {
    const prefix = isAI ? s.botDefault : s.playerDefault;
    const existing = new Set(
      setupConfig.players
        .filter((_, i) => i !== excludeIndex)
        .map((pl) => pl.name.trim())
    );
    let num = 1;
    while (existing.has(`${prefix} ${num}`)) {
      num += 1;
    }
    return `${prefix} ${num}`;
  }

  appEl.querySelectorAll('[data-type-idx]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.typeIdx);
      const p = setupConfig.players[idx];
      p.isAI = !p.isAI;
      if (p.isAI && (p.name.startsWith(s.playerDefault) || p.name.trim() === '')) {
        p.name = getUniqueDefaultName(true, idx);
      } else if (!p.isAI && (p.name.startsWith(s.botDefault) || p.name.trim() === '')) {
        p.name = getUniqueDefaultName(false, idx);
      }
      render();
    })
  );

  appEl.querySelectorAll('[data-diff]').forEach((btn) =>
    btn.addEventListener('click', () => {
      setupConfig.aiDifficulty = btn.dataset.diff;
      render();
    })
  );

  appEl.querySelectorAll('[data-relics]').forEach((btn) =>
    btn.addEventListener('click', () => {
      setupConfig.relicsEnabled = btn.dataset.relics === 'true';
      render();
    })
  );

  appEl.querySelectorAll('[data-hints]').forEach((btn) =>
    btn.addEventListener('click', () => {
      setupConfig.hintsMode = btn.dataset.hints;
      render();
    })
  );

  document.getElementById('btn-start-game').addEventListener('click', () => {
    const selectedPlayers = setupConfig.players
      .slice(0, setupConfig.playerCount)
      .map((p, i) => ({
        ...p,
        name: p.name.trim() || (p.isAI ? `${s.botDefault} ${i + 1}` : `${s.playerDefault} ${i + 1}`)
      }));

    gameState = createGame({
      mode: setupConfig.mode,
      relicsEnabled: setupConfig.relicsEnabled,
      aiDifficulty: setupConfig.aiDifficulty,
      hintsMode: setupConfig.hintsMode,
      players: selectedPlayers
    });

    passConfirmed = false;
    activeHintText = '';
    saveGame();

    if (!localStorage.getItem(SEEN_RULES_KEY)) {
      openRulesModal();
    }

    // If all players are AI (edge case) or 0 humans in cave, resolve AI immediately
    checkAndAdvanceIfNoHumans();
  });
}

function checkAndAdvanceIfNoHumans() {
  if (gameState.phase === 'decision' && gameState.decisionQueue.length === 0) {
    runAIDecisionsAndResolve();
  }
  render();
}

function runAIDecisionsAndResolve() {
  for (const p of gameState.players) {
    if (p.inCave && p.isAI && !p.choice) {
      p.choice = chooseAIMove(gameState, p);
    }
  }
  resolveTurnChoices(gameState);
  saveGame();
}

/* ---------- 2. The Cave Screen (Decision & Reveal) ---------- */
function renderCave() {
  const s = t();
  const inCavePlayers = gameState.players.filter((p) => p.inCave);
  const pathGems = getTotalPathGems(gameState);

  // Determine current human player if in decision phase
  let currentHuman = null;
  const needPassScreen = gameState.decisionQueue.length > 1;
  if (gameState.phase === 'decision' && gameState.decisionQueue.length > 0) {
    const pid = gameState.decisionQueue[gameState.currentDecisionIndex];
    currentHuman = gameState.players.find((p) => p.id === pid);
  }

  appEl.innerHTML = `
    <div class="cave-status-bar">
      <div class="exp-badge">${s.expeditionOf(gameState.currentExpedition, gameState.totalExpeditions)}</div>
      <div style="display:flex;align-items:center;gap:6px;">
        <span class="cave-count-pill">${s.inCaveCount(inCavePlayers.length)}</span>
        <button id="btn-cave-rules" class="icon-btn" style="height:34px;min-width:34px;" aria-label="${s.howToPlay}">?</button>
        <button id="btn-cave-menu" class="icon-btn" style="height:34px;padding:0 10px;font-size:0.8rem;">☰</button>
      </div>
    </div>

    <div class="hazards-strip" aria-label="${s.warningsLabel}">
      ${['fire', 'rocks', 'snakes', 'scorpions', 'mummies']
        .map((h) => {
          const active = gameState.revealedHazards.includes(h);
          return `<div class="hazard-pill ${active ? 'active' : ''}">
            ${svgHazard(h, 18)}
            <span>${hazardLabel(h)}</span>
          </div>`;
        })
        .join('')}
    </div>

    <div class="path-container">
      <div class="path-header">
        <span>${s.pathGemsLabel}: <strong style="color:#FDA4AF;">${pathGems}</strong></span>
        <span>${gameState.path.length === 1 && lang === 'he' ? 'קלף 1' : `${gameState.path.length} ${lang === 'he' ? 'קלפים' : gameState.path.length === 1 ? 'card' : 'cards'}`}</span>
      </div>
      <div class="path-scroll-wrap">
        <div id="path-scroll" class="path-scroll">
          ${gameState.path.map((card) => renderPathCard(card)).join('')}
        </div>
        ${gameState.path.length >= 4 ? `<div class="path-scroll-fade" aria-hidden="true">${lang === 'he' ? '‹' : '›'}</div>` : ''}
      </div>
    </div>

    ${
      gameState.phase !== 'reveal'
        ? `<div class="players-grid">
      ${gameState.players
        .map((p) => {
          const isCurrent = currentHuman && currentHuman.id === p.id && (!needPassScreen || passConfirmed);
          const hasChosen = p.inCave && !p.isAI && p.choice !== null;
          return `
            <div class="player-chip ${isCurrent ? 'active-turn' : ''} ${!p.inCave ? 'out-cave' : ''}">
              <div class="player-chip-left">
                <span class="player-dot" style="background:${p.color};"></span>
                <span class="player-chip-name">${p.isAI ? '🤖 ' : ''}${escapeHtml(p.name)}</span>
              </div>
              <div class="player-chip-stats">
                ${
                  p.inCave
                    ? `<span class="stat-pocket" title="${s.pocket}">${svgRuby(14)} ${p.pocket}</span>
                       ${hasChosen ? `<span style="color:#6EE7B7;font-size:0.75rem;">✓</span>` : ''}`
                    : `<span class="stat-chest" title="${s.chest}">${svgDiamond(15)} ${getPlayerTotalScore(p)}</span>`
                }
              </div>
            </div>
          `;
        })
        .join('')}
    </div>`
        : ''
    }

    ${gameState.phase === 'decision' ? renderDecisionArea(currentHuman, needPassScreen, pathGems, inCavePlayers.length) : ''}
    ${gameState.phase === 'reveal' ? renderRevealArea() : ''}
  `;

  // Auto-scroll path to newest card
  const pathScroll = document.getElementById('path-scroll');
  if (pathScroll) {
    pathScroll.scrollLeft = lang === 'he' ? -pathScroll.scrollWidth : pathScroll.scrollWidth;
  }

  document.getElementById('btn-cave-rules').addEventListener('click', openRulesModal);
  document.getElementById('btn-cave-menu').addEventListener('click', () => {
    saveGame();
    gameState = null;
    render();
  });

  bindCavePhaseEvents(currentHuman, needPassScreen);
}

function renderPathCard(card) {
  const s = t();
  if (card.type === 'treasure') {
    return `
      <div class="cave-card card-treasure">
        <span class="cave-card-label" style="color:#67E8F9;">${s.treasureCard}</span>
        <div>${svgRuby(28)}</div>
        <div class="cave-card-val" style="color:#F8FAFC;">${card.value}</div>
        ${card.remainderGems > 0 ? `<span class="remainder-badge">+${card.remainderGems}</span>` : `<span style="height:18px;"></span>`}
      </div>
    `;
  }
  if (card.type === 'relic') {
    return `
      <div class="cave-card card-relic ${card.relicCollected ? 'collected' : ''}">
        <span class="cave-card-label" style="color:#FCD34D;">${s.relicCard}</span>
        <div>${svgRelic(32)}</div>
        <div class="cave-card-val" style="color:#FDE68A;">${card.value}</div>
        <span style="font-size:0.72rem;color:#FCD34D;">${card.relicCollected ? '✓' : '★'}</span>
      </div>
    `;
  }
  return `
    <div class="cave-card card-hazard">
      <span class="cave-card-label" style="color:#FDA4AF;">${s.warningCard}</span>
      <div>${svgHazard(card.hazardType, 34)}</div>
      <div style="font-size:0.95rem;font-weight:800;color:#FECDD3;">${hazardLabel(card.hazardType)}</div>
      <span style="height:12px;"></span>
    </div>
  `;
}

function renderDecisionArea(currentHuman, needPassScreen, pathGems, inCaveCount) {
  const s = t();
  if (!currentHuman) return '';

  if (needPassScreen && !passConfirmed) {
    return `
      <section class="panel pass-card">
        <div class="pass-avatar" style="background:${currentHuman.color};">${escapeHtml(currentHuman.name.charAt(0))}</div>
        <h2 class="pass-title">${s.passTitle(escapeHtml(currentHuman.name))}</h2>
        <p class="pass-sub">${s.passSub}</p>
        <button id="btn-pass-confirm" class="btn btn-primary btn-lg btn-block">${s.passBtn}</button>
      </section>
    `;
  }

  const returnGain = currentHuman.pocket + Math.floor(pathGems / Math.max(1, inCaveCount));
  const hintsBadge =
    currentHuman.hintsLeft === null
      ? s.hintsUnlimitedTag
      : s.hintsLeft(currentHuman.hintsLeft);
  const canHint = currentHuman.hintsLeft === null || currentHuman.hintsLeft > 0;

  return `
    <section class="panel decision-box">
      <div class="decision-player-banner">
        <div style="display:flex;align-items:center;gap:8px;">
          <span class="player-dot" style="background:${currentHuman.color};width:18px;height:18px;"></span>
          <strong style="font-size:1.15rem;">${escapeHtml(currentHuman.name)}</strong>
        </div>
        <button id="btn-hint" class="btn btn-hint" ${!canHint ? 'disabled' : ''}>
          <span>💡 ${s.hintBtn}</span>
          <span style="font-size:0.78rem;opacity:0.85;">(${hintsBadge})</span>
        </button>
      </div>

      ${activeHintText ? `<div class="hint-box">${escapeHtml(activeHintText)}</div>` : ''}

      <div class="decision-buttons">
        <button id="btn-choose-continue" class="btn btn-continue btn-xl">
          <span>${s.continueBtn}</span>
          <span class="btn-sub">${s.continueSub}</span>
        </button>
        <button id="btn-choose-return" class="btn btn-return btn-xl">
          <span>${s.returnBtn}</span>
          <span class="btn-sub">${s.returnSub} (<bdi dir="ltr">+${returnGain}</bdi>)</span>
        </button>
      </div>
    </section>
  `;
}

function renderRevealArea() {
  const s = t();
  const summary = gameState.lastRevealSummary || { returningIds: [], continuingIds: [] };
  const participants = gameState.players.filter(
    (p) => summary.returningIds.includes(p.id) || summary.continuingIds.includes(p.id)
  );

  return `
    <section class="panel" style="padding:12px 14px;">
      <h2 class="panel-title" style="color:var(--text-main);font-size:1rem;margin-bottom:6px;">${s.revealTitle}</h2>
      <div class="reveal-list">
        ${participants
          .map((p) => {
            const isRet = summary.returningIds.includes(p.id);
            return `
              <div class="reveal-row">
                <div style="display:flex;align-items:center;gap:5px;min-width:0;overflow:hidden;">
                  <span class="player-dot" style="background:${p.color};width:10px;height:10px;"></span>
                  <strong style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${p.isAI ? '🤖' : ''}${escapeHtml(p.name)}</strong>
                </div>
                <span class="action-pill ${isRet ? 'return' : 'continue'}">
                  ${isRet ? s.choseReturn : s.choseContinue}
                </span>
              </div>
            `;
          })
          .join('')}
      </div>
      <button id="btn-draw-next" class="btn btn-primary btn-lg btn-block">${s.drawNextBtn}</button>
    </section>
  `;
}

function bindCavePhaseEvents(currentHuman, needPassScreen) {
  const passBtn = document.getElementById('btn-pass-confirm');
  if (passBtn) {
    passBtn.addEventListener('click', () => {
      passConfirmed = true;
      render();
    });
  }

  const hintBtn = document.getElementById('btn-hint');
  if (hintBtn && currentHuman) {
    hintBtn.addEventListener('click', () => {
      if (currentHuman.hintsLeft !== null) {
        if (currentHuman.hintsLeft <= 0) return;
        currentHuman.hintsLeft -= 1;
      }
      activeHintText = generateKidHint(gameState, currentHuman, lang);
      render();
    });
  }

  const contBtn = document.getElementById('btn-choose-continue');
  const retBtn = document.getElementById('btn-choose-return');
  if (contBtn && retBtn && currentHuman) {
    const submitChoice = (choice) => {
      currentHuman.choice = choice;
      activeHintText = '';
      passConfirmed = false;

      if (gameState.currentDecisionIndex + 1 < gameState.decisionQueue.length) {
        gameState.currentDecisionIndex += 1;
        render();
      } else {
        runAIDecisionsAndResolve();
        render();
      }
    };
    contBtn.addEventListener('click', () => submitChoice('continue'));
    retBtn.addEventListener('click', () => submitChoice('return'));
  }

  const drawBtn = document.getElementById('btn-draw-next');
  if (drawBtn) {
    drawBtn.addEventListener('click', () => {
      drawNextCard(gameState);
      saveGame();
      checkAndAdvanceIfNoHumans();
    });
  }
}

/* ---------- 3. End of Expedition Screen ---------- */
function renderExpeditionEnd() {
  const s = t();
  const collapsed = gameState.expeditionEndReason === 'collapsed';
  const isLast = gameState.currentExpedition >= gameState.totalExpeditions;
  const sorted = [...gameState.players].sort((a, b) => getPlayerTotalScore(b) - getPlayerTotalScore(a));

  appEl.innerHTML = `
    <div class="cave-status-bar">
      <div class="exp-badge">${s.expeditionOf(gameState.currentExpedition, gameState.totalExpeditions)}</div>
      <button id="btn-end-menu" class="icon-btn" style="height:34px;padding:0 10px;font-size:0.8rem;">☰</button>
    </div>

    <div class="end-banner ${collapsed ? 'collapsed' : 'safe'}">
      <div style="margin-bottom:8px;">
        ${collapsed ? svgHazard(gameState.collapseHazard, 44) : svgDiamond(44)}
      </div>
      <h2 style="font-size:1.3rem;font-weight:900;margin-bottom:6px;">
        ${collapsed ? s.expeditionEndCollapsed(hazardLabel(gameState.collapseHazard)) : s.expeditionEndAllReturned}
      </h2>
      ${collapsed ? `<p style="color:#FDA4AF;font-size:0.95rem;">${s.expeditionEndLostNote}</p>` : ''}
    </div>

    <section class="panel">
      <div class="panel-title">${s.chestTableTitle}</div>
      <div class="score-table">
        ${sorted
          .map(
            (p) => `
          <div class="score-row">
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="player-dot" style="background:${p.color};"></span>
              <strong>${p.isAI ? '🤖 ' : ''}${escapeHtml(p.name)}</strong>
            </div>
            <div class="score-breakdown">
              ${p.relics.length > 0 ? `<span style="color:#FCD34D;">${svgRelic(16)} ${p.relics.reduce((a, b) => a + b, 0)}</span>` : ''}
              <span class="total-score-pill">${getPlayerTotalScore(p)}</span>
            </div>
          </div>
        `
          )
          .join('')}
      </div>
    </section>

    <button id="btn-next-exp" class="btn btn-primary btn-xl btn-block">
      ${isLast ? s.finishGameBtn : s.nextExpeditionBtn}
    </button>
  `;

  document.getElementById('btn-end-menu').addEventListener('click', () => {
    saveGame();
    gameState = null;
    render();
  });

  document.getElementById('btn-next-exp').addEventListener('click', () => {
    if (isLast) {
      gameState.phase = 'summary';
      clearSavedGame();
      render();
    } else {
      startNextExpedition(gameState);
      passConfirmed = false;
      activeHintText = '';
      saveGame();
      checkAndAdvanceIfNoHumans();
    }
  });
}

/* ---------- 4. Final Summary Screen ---------- */
function renderSummary() {
  const s = t();
  const winners = getWinners(gameState);
  const winnerIds = new Set(winners.map((w) => w.id));
  const sorted = [...gameState.players].sort((a, b) => getPlayerTotalScore(b) - getPlayerTotalScore(a));

  const winnerHeading =
    winners.length === 1
      ? s.winnerSingle(escapeHtml(winners[0].name))
      : s.winnerTie(winners.map((w) => escapeHtml(w.name)).join(', '));

  appEl.innerHTML = `
    <div class="end-banner safe" style="background:rgba(245,158,11,0.14);border-color:rgba(245,158,11,0.5);">
      <div style="margin-bottom:8px;">${svgDiamond(52)}</div>
      <p style="font-size:0.95rem;color:var(--text-muted);font-weight:700;">${s.summaryTitle}</p>
      <h1 style="font-size:1.55rem;font-weight:900;color:#FDE68A;margin-top:4px;">${winnerHeading}</h1>
    </div>

    <section class="panel" style="margin-bottom:132px;">
      <div class="score-table">
        ${sorted
          .map((p) => {
            const diamonds = Math.floor(p.chest / 5);
            const rubies = p.chest % 5;
            const relicPts = p.relics.reduce((a, b) => a + b, 0);
            const total = getPlayerTotalScore(p);
            return `
              <div class="score-row ${winnerIds.has(p.id) ? 'winner' : ''}">
                <div>
                  <div style="display:flex;align-items:center;gap:8px;">
                    <span class="player-dot" style="background:${p.color};"></span>
                    <strong style="font-size:1.05rem;">${p.isAI ? '🤖 ' : ''}${escapeHtml(p.name)}</strong>
                  </div>
                  <div style="font-size:0.82rem;color:var(--text-muted);margin-top:4px;display:flex;flex-wrap:wrap;gap:8px;">
                    <span>${svgDiamond(14)} ${diamonds}×5 (${diamonds * 5})</span>
                    <span>${svgRuby(14)} ${rubies}×1 (${rubies})</span>
                    ${relicPts > 0 ? `<span>${svgRelic(14)} ${p.relics.join('+')} (${relicPts})</span>` : ''}
                  </div>
                </div>
                <span class="total-score-pill">${total} ${s.pointsLabel}</span>
              </div>
            `;
          })
          .join('')}
      </div>
    </section>

    <div class="summary-sticky-actions">
      <button id="btn-play-again" class="btn btn-continue btn-lg btn-block">${s.playAgainBtn}</button>
      <button id="btn-back-menu" class="btn btn-secondary btn-lg btn-block">${s.backToMenuBtn}</button>
    </div>
  `;

  document.getElementById('btn-play-again').addEventListener('click', () => {
    const playersCopy = gameState.players.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      isAI: p.isAI
    }));
    gameState = createGame({
      mode: gameState.mode,
      relicsEnabled: gameState.relicsEnabled,
      aiDifficulty: gameState.aiDifficulty,
      hintsMode: gameState.hintsMode,
      players: playersCopy
    });
    passConfirmed = false;
    activeHintText = '';
    saveGame();
    checkAndAdvanceIfNoHumans();
  });

  document.getElementById('btn-back-menu').addEventListener('click', () => {
    gameState = null;
    render();
  });
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Initial boot
render();
