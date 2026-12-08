import assert from 'node:assert/strict';
import {
  createGame,
  drawNextCard,
  resolveTurnChoices,
  startNextExpedition,
  getPlayerTotalScore,
  getWinners
} from '../js/game.js';
import { chooseAIMove, generateKidHint } from '../js/ai.js';

// 1. Test 8 players creation & initial expedition
const players8 = Array.from({ length: 8 }, (_, i) => ({
  id: `p${i + 1}`,
  name: `Player ${i + 1}`,
  color: '#000',
  isAI: i > 0
}));

const game = createGame({ mode: 'normal', relicsEnabled: true, aiDifficulty: 'hard', players: players8 });
assert.equal(game.players.length, 8);
assert.equal(game.totalExpeditions, 5);
assert.equal(game.currentExpedition, 1);
assert.equal(game.path.length, 1);
// Deck started with 15 treasure + 15 hazard + 1 relic = 31, minus 1 drawn = 30
assert.equal(game.deck.length, 30);

// 2. Test Treasure division & remainder with 3 players
const g2 = createGame({
  mode: 'short',
  relicsEnabled: false,
  players: [
    { id: 'a', name: 'A', color: '#111', isAI: false },
    { id: 'b', name: 'B', color: '#222', isAI: false },
    { id: 'c', name: 'C', color: '#333', isAI: false }
  ]
});
// Force deterministic path for testing
g2.path = [{ id: 't_test', type: 'treasure', value: 11, remainderGems: 2, relicCollected: false }];
g2.players.forEach((p) => {
  p.inCave = true;
  p.pocket = 3;
});
g2.players[0].choice = 'return';
g2.players[1].choice = 'continue';
g2.players[2].choice = 'continue';
resolveTurnChoices(g2);

// Player A returned alone: gets pocket(3) + all path remainder(2) = 5 in chest
assert.equal(g2.players[0].inCave, false);
assert.equal(g2.players[0].chest, 5);
assert.equal(g2.players[0].pocket, 0);
assert.equal(g2.path[0].remainderGems, 0);

// 3. Test Relic solo vs multi-return
g2.path.push({ id: 'r_test', type: 'relic', value: 10, remainderGems: 0, relicCollected: false });
g2.players[1].choice = 'return';
g2.players[2].choice = 'return';
resolveTurnChoices(g2);
// Both B and C returned together -> neither gets the relic!
assert.equal(g2.players[1].relics.length, 0);
assert.equal(g2.players[2].relics.length, 0);
assert.equal(g2.phase, 'expedition_end');
assert.equal(g2.expeditionEndReason, 'all_returned');

// 4. Test Cave Collapse removes 2nd hazard & zeroes pocket
const g3 = createGame({
  mode: 'normal',
  relicsEnabled: true,
  players: [
    { id: 'a', name: 'A', color: '#111', isAI: false },
    { id: 'b', name: 'B', color: '#222', isAI: true }
  ]
});
g3.path = [{ id: 'h_fire_1', type: 'hazard', hazardType: 'fire', remainderGems: 0, relicCollected: false }];
g3.revealedHazards = ['fire'];
g3.players[0].pocket = 7;
g3.players[0].chest = 4;
g3.players[1].pocket = 7;
g3.deck = [{ id: 'h_fire_2', type: 'hazard', hazardType: 'fire' }];

drawNextCard(g3);
assert.equal(g3.phase, 'expedition_end');
assert.equal(g3.expeditionEndReason, 'collapsed');
assert.equal(g3.collapseHazard, 'fire');
assert.equal(g3.players[0].pocket, 0);
assert.equal(g3.players[0].chest, 4); // Safe chest preserved!
// h_fire_1 returned to deck, h_fire_2 removed permanently
assert.equal(g3.deck.some((c) => c.id === 'h_fire_1'), true);
assert.equal(g3.deck.some((c) => c.id === 'h_fire_2'), false);

// 5. Test AI & Hints
const move = chooseAIMove(game, game.players[1]);
assert.ok(move === 'continue' || move === 'return');
const hintHe = generateKidHint(game, game.players[0], 'he');
assert.ok(hintHe.length > 10);

// 6. Test Tie Winners
g3.players[0].chest = 10;
g3.players[0].relics = [5];
g3.players[1].chest = 15;
g3.players[1].relics = [];
assert.equal(getPlayerTotalScore(g3.players[0]), 15);
assert.equal(getWinners(g3).length, 2);

console.log('ALL GAME ENGINE & AI TESTS PASSED');
