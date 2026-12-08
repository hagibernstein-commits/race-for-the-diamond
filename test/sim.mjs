import {
  createGame,
  startNextExpedition,
  drawNextCard,
  resolveTurnChoices,
  getPlayerTotalScore
} from '../js/game.js';
import { chooseAIMove } from '../js/ai.js';

function runSimulation(numGames = 2000) {
  const totals = { easy: 0, medium: 0, hard: 0 };
  const wins = { easy: 0, medium: 0, hard: 0 };

  for (let g = 0; g < numGames; g++) {
    const state = createGame({
      mode: 'normal',
      relicsEnabled: true,
      players: [
        { id: 'e1', name: 'Easy', color: '#111', isAI: true, aiDifficulty: 'easy' },
        { id: 'm1', name: 'Medium', color: '#222', isAI: true, aiDifficulty: 'medium' },
        { id: 'h1', name: 'Hard', color: '#333', isAI: true, aiDifficulty: 'hard' }
      ]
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
        if (state.currentExpedition >= state.totalExpeditions) {
          break;
        }
        startNextExpedition(state);
      }
    }

    const scores = state.players.map((p) => ({
      diff: p.aiDifficulty,
      score: getPlayerTotalScore(p)
    }));
    const maxScore = Math.max(...scores.map((s) => s.score));
    for (const s of scores) {
      totals[s.diff] += s.score;
      if (s.score === maxScore) wins[s.diff] += 1;
    }
  }

  const avgEasy = totals.easy / numGames;
  const avgMed = totals.medium / numGames;
  const avgHard = totals.hard / numGames;

  console.log(`2000-Game Head-to-Head Simulation:`);
  console.log(`  Easy:   avg=${avgEasy.toFixed(2)}, wins=${wins.easy}`);
  console.log(`  Medium: avg=${avgMed.toFixed(2)}, wins=${wins.medium}`);
  console.log(`  Hard:   avg=${avgHard.toFixed(2)}, wins=${wins.hard}`);

  if (!(avgHard > avgMed && avgMed > avgEasy)) {
    throw new Error(`Expected Hard > Medium > Easy, got Hard=${avgHard}, Med=${avgMed}, Easy=${avgEasy}`);
  }
}

runSimulation(2000);
