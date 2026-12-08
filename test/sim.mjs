import {
  createGame,
  startNextExpedition,
  drawNextCard,
  resolveTurnChoices,
  getPlayerTotalScore,
  getWinners
} from '../js/game.js';
import { chooseAIMove } from '../js/ai.js';

function playFullGame(playersConfig) {
  const state = createGame({
    mode: 'normal',
    relicsEnabled: true,
    players: playersConfig
  });

  while (true) {
    if (state.phase === 'decision') {
      for (const p of state.players) {
        if (p.inCave) p.choice = chooseAIMove(state, p);
      }
      resolveTurnChoices(state);
    } else if (state.phase === 'reveal') {
      drawNextCard(state);
    } else if (state.phase === 'expedition_end') {
      if (state.currentExpedition >= state.totalExpeditions) break;
      startNextExpedition(state);
    }
  }
  return state;
}

function measureTies(difficulty, botCount, numGames = 2000) {
  let ties = 0;
  for (let g = 0; g < numGames; g++) {
    const players = Array.from({ length: botCount }, (_, i) => ({
      id: `b${i}`,
      name: `Bot ${i + 1}`,
      color: '#000',
      isAI: true,
      aiDifficulty: difficulty
    }));
    const state = playFullGame(players);
    if (getWinners(state).length > 1) ties += 1;
  }
  return (ties / numGames) * 100;
}

function measureHardVsEasy(numGames = 2000) {
  let hardWins = 0;
  let easyWins = 0;
  let ties = 0;
  let hardSum = 0;
  let easySum = 0;

  for (let g = 0; g < numGames; g++) {
    const state = playFullGame([
      { id: 'h1', name: 'Hard', color: '#111', isAI: true, aiDifficulty: 'hard' },
      { id: 'e1', name: 'Easy', color: '#222', isAI: true, aiDifficulty: 'easy' }
    ]);
    const hScore = getPlayerTotalScore(state.players[0]);
    const eScore = getPlayerTotalScore(state.players[1]);
    hardSum += hScore;
    easySum += eScore;
    if (hScore > eScore) hardWins += 1;
    else if (eScore > hScore) easyWins += 1;
    else ties += 1;
  }
  const decisive = hardWins + easyWins;
  return {
    hardWinPct: (hardWins / numGames) * 100,
    hardDecisivePct: (hardWins / Math.max(1, decisive)) * 100,
    hardAvg: hardSum / numGames,
    easyAvg: easySum / numGames,
    tiePct: (ties / numGames) * 100
  };
}

const N = 2000;
console.log(`=== ${N}-Game Simulation ===`);
for (const diff of ['easy', 'medium', 'hard']) {
  const t4 = measureTies(diff, 4, N);
  const t8 = measureTies(diff, 8, N);
  console.log(`${diff.padEnd(6)} | 4 bots tie: ${t4.toFixed(1)}% | 8 bots tie: ${t8.toFixed(1)}%`);
}
const hve = measureHardVsEasy(N);
console.log(`Hard vs Easy (1v1): Hard win=${hve.hardWinPct.toFixed(1)}% (decisive ${hve.hardDecisivePct.toFixed(1)}%), tie=${hve.tiePct.toFixed(1)}%, avg Hard=${hve.hardAvg.toFixed(1)} vs Easy=${hve.easyAvg.toFixed(1)}`);
