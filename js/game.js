export const TREASURE_VALUES = [1, 2, 3, 4, 5, 5, 7, 7, 9, 11, 11, 13, 14, 15, 17];
export const HAZARD_TYPES = ['fire', 'rocks', 'snakes', 'scorpions', 'mummies'];
export const RELIC_VALUES = [5, 7, 8, 10, 12];

export function shuffle(array, rng = Math.random) {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function createInitialDeck() {
  const cards = [];
  let idCounter = 1;

  for (const val of TREASURE_VALUES) {
    cards.push({ id: `t_${idCounter++}`, type: 'treasure', value: val });
  }
  for (const hazard of HAZARD_TYPES) {
    for (let i = 0; i < 3; i++) {
      cards.push({ id: `h_${hazard}_${i + 1}`, type: 'hazard', hazardType: hazard });
    }
  }
  return cards;
}

export function createGame(config) {
  const {
    mode = 'normal', // 'normal' (5) | 'short' (1)
    relicsEnabled = true,
    aiDifficulty = 'medium', // 'easy' | 'medium' | 'hard'
    hintsMode = 'unlimited', // 'unlimited' | 'limited'
    players = []
  } = config;

  const totalExpeditions = mode === 'short' ? 1 : 5;
  const relicPool = relicsEnabled
    ? RELIC_VALUES.map((val, idx) => ({ id: `r_${idx + 1}`, type: 'relic', value: val }))
    : [];

const PERSONALITIES = [
  'very_cautious',
  'cautious',
  'balanced',
  'swing',
  'bold',
  'very_bold'
];

  const gamePlayers = players.map((p, idx) => ({
    id: p.id || `p_${idx + 1}`,
    name: p.name,
    color: p.color,
    isAI: Boolean(p.isAI),
    aiDifficulty: p.aiDifficulty || null,
    personality: p.personality || PERSONALITIES[idx % PERSONALITIES.length],
    aiBias: typeof p.aiBias === 'number' ? p.aiBias : (Math.random() - 0.5) * 2,
    chest: 0,
    relics: [],
    pocket: 0,
    inCave: true,
    choice: null,
    lastAction: null,
    lostInCollapse: false,
    hintsLeft: hintsMode === 'unlimited' ? null : 3
  }));

  const state = {
    version: 1,
    mode,
    totalExpeditions,
    currentExpedition: 0,
    relicsEnabled,
    aiDifficulty,
    hintsMode,
    deck: createInitialDeck(),
    relicPool,
    players: gamePlayers,
    path: [],
    revealedHazards: [],
    phase: 'setup',
    expeditionEndReason: null,
    collapseHazard: null,
    lastRevealSummary: null,
    decisionQueue: [],
    currentDecisionIndex: 0
  };

  startNextExpedition(state);
  return state;
}

export function startNextExpedition(state) {
  state.currentExpedition += 1;
  state.path = [];
  state.revealedHazards = [];
  state.expeditionEndReason = null;
  state.collapseHazard = null;
  state.lastRevealSummary = null;

  for (const p of state.players) {
    p.pocket = 0;
    p.inCave = true;
    p.choice = null;
    p.lastAction = null;
    p.lostInCollapse = false;
    p.hintsLeft = state.hintsMode === 'unlimited' ? null : 3;
  }

  if (state.relicsEnabled && state.relicPool.length > 0) {
    const nextRelic = state.relicPool.shift();
    state.deck.push(nextRelic);
  }

  state.deck = shuffle(state.deck);
  drawNextCard(state);
}

export function drawNextCard(state) {
  if (state.deck.length === 0) {
    finishExpedition(state, 'all_returned', null);
    return;
  }

  const rawCard = state.deck.pop();
  const pathCard = {
    ...rawCard,
    remainderGems: 0,
    relicCollected: false
  };
  state.path.push(pathCard);

  const inCavePlayers = state.players.filter((p) => p.inCave);

  if (pathCard.type === 'treasure') {
    const count = inCavePlayers.length;
    const share = count > 0 ? Math.floor(pathCard.value / count) : 0;
    const rem = count > 0 ? pathCard.value % count : pathCard.value;

    for (const p of inCavePlayers) {
      p.pocket += share;
    }
    pathCard.remainderGems = rem;
    prepareDecisionPhase(state);
    return;
  }

  if (pathCard.type === 'relic') {
    prepareDecisionPhase(state);
    return;
  }

  if (pathCard.type === 'hazard') {
    if (state.revealedHazards.includes(pathCard.hazardType)) {
      // Second hazard of same type -> Cave collapse!
      for (const p of inCavePlayers) {
        p.pocket = 0;
        p.lostInCollapse = true;
      }
      finishExpedition(state, 'collapsed', pathCard);
      return;
    }

    state.revealedHazards.push(pathCard.hazardType);
    prepareDecisionPhase(state);
  }
}

function prepareDecisionPhase(state) {
  for (const p of state.players) {
    p.choice = null;
  }
  const humanInCave = state.players.filter((p) => p.inCave && !p.isAI);
  state.decisionQueue = humanInCave.map((p) => p.id);
  state.currentDecisionIndex = 0;
  state.phase = 'decision';
}

export function getTotalPathGems(state) {
  return state.path.reduce((sum, card) => sum + (card.remainderGems || 0), 0);
}

export function getUncollectedRelicsOnPath(state) {
  return state.path.filter((card) => card.type === 'relic' && !card.relicCollected);
}

export function resolveTurnChoices(state) {
  const inCave = state.players.filter((p) => p.inCave);
  const returning = inCave.filter((p) => p.choice === 'return');
  const continuing = inCave.filter((p) => p.choice === 'continue');

  let pathShare = 0;
  let relicsClaimed = [];

  if (returning.length > 0) {
    const totalPathGems = getTotalPathGems(state);
    pathShare = Math.floor(totalPathGems / returning.length);
    const leftover = totalPathGems % returning.length;

    // Clear remainderGems from path cards and put indivisible leftover on the last treasure card
    let lastTreasure = null;
    for (const c of state.path) {
      if (c.type === 'treasure') {
        c.remainderGems = 0;
        lastTreasure = c;
      }
    }
    if (lastTreasure && leftover > 0) {
      lastTreasure.remainderGems = leftover;
    }

    // Relics: only if exactly 1 player returns alone
    if (returning.length === 1) {
      const uncollected = getUncollectedRelicsOnPath(state);
      for (const r of uncollected) {
        r.relicCollected = true;
        returning[0].relics.push(r.value);
        relicsClaimed.push(r.value);
      }
    }

    for (const p of returning) {
      p.chest += p.pocket + pathShare;
      p.pocket = 0;
      p.inCave = false;
      p.lastAction = 'return';
    }
  }

  for (const p of continuing) {
    p.lastAction = 'continue';
  }

  state.lastRevealSummary = {
    returningIds: returning.map((p) => p.id),
    continuingIds: continuing.map((p) => p.id),
    pathShare,
    relicsClaimed
  };

  const remainingInCave = state.players.filter((p) => p.inCave);
  if (remainingInCave.length === 0) {
    finishExpedition(state, 'all_returned', null);
    return;
  }

  state.phase = 'reveal';
}

function finishExpedition(state, reason, collapsingCard) {
  state.expeditionEndReason = reason;
  state.collapseHazard = collapsingCard ? collapsingCard.hazardType : null;

  // Return revealed cards to deck, EXCEPT:
  // 1) the collapsing 2nd hazard card (removed permanently)
  // 2) any relic cards on the path (collected belong to player; uncollected are removed from game)
  const cardsToReturn = state.path.filter((card) => {
    if (card.type === 'relic') return false;
    if (collapsingCard && card.id === collapsingCard.id) return false;
    return true;
  });

  for (const card of cardsToReturn) {
    const clean = { id: card.id, type: card.type };
    if (card.value !== undefined) clean.value = card.value;
    if (card.hazardType !== undefined) clean.hazardType = card.hazardType;
    state.deck.push(clean);
  }

  state.phase = 'expedition_end';
}

export function getPlayerTotalScore(player) {
  const relicSum = player.relics.reduce((a, b) => a + b, 0);
  return player.chest + relicSum;
}

export function getWinners(state) {
  let maxScore = -1;
  for (const p of state.players) {
    const score = getPlayerTotalScore(p);
    if (score > maxScore) maxScore = score;
  }
  return state.players.filter((p) => getPlayerTotalScore(p) === maxScore);
}
