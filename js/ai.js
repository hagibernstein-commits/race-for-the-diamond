import { getTotalPathGems, getUncollectedRelicsOnPath } from './game.js';

export function chooseAIMove(state, player, rng = Math.random) {
  const difficulty = state.aiDifficulty || 'medium';
  const cardsCount = state.path.length;
  const warnings = state.revealedHazards.length;
  const pocket = player.pocket;
  const pathGems = getTotalPathGems(state);
  const uncollectedRelics = getUncollectedRelicsOnPath(state);
  const inCaveCount = state.players.filter((p) => p.inCave).length;

  if (difficulty === 'easy') {
    // Easy: ignores hazards & relics, returns after a random number of cards (sometimes early)
    const randomStopAt = 2 + Math.floor(rng() * 5); // 2..6 cards
    if (cardsCount >= randomStopAt && rng() < 0.65) {
      return 'return';
    }
    if (cardsCount >= 1 && pocket >= 10 && rng() < 0.5) {
      return 'return';
    }
    return 'continue';
  }

  if (difficulty === 'medium') {
    // Medium: counts revealed hazards, factors in remaining players (inCaveCount),
    // and avoids all bots bailing in lockstep on the exact same turn.
    if (warnings === 0) {
      // 0% collapse risk: never return unless there's a huge solo-snipe opportunity
      const relicVal = uncollectedRelics.reduce((s, r) => s + r.value, 0);
      if (inCaveCount <= 2 && relicVal > 0 && pocket + pathGems >= 10) {
        return 'return';
      }
      return 'continue';
    }

    const expectedPathShare = Math.floor(pathGems / Math.max(1, inCaveCount));
    const guaranteedIfReturn = pocket + expectedPathShare;
    const relicVal = uncollectedRelics.reduce((s, r) => s + r.value, 0);

    // If few players remain in cave, each treasure card is worth much more, so push deeper!
    const soloBonus = inCaveCount === 1 ? 6 : inCaveCount === 2 ? 3 : 0;
    // Slight per-decision jitter (-2..+2) so Medium bots don't all return on the exact same card
    const jitter = Math.floor(rng() * 5) - 2;

    if (relicVal > 0 && inCaveCount <= 2 && warnings >= 1 && guaranteedIfReturn >= 4) {
      return 'return';
    }

    // With 5 hazard types (15 cards), 1 warning = ~7-9% collapse risk, 2 = ~15-18%, 3+ = ~25%+
    const baseThreshold = warnings === 1 ? 13 : warnings === 2 ? 9 : warnings === 3 ? 6 : 4;
    const targetThreshold = Math.max(3, baseThreshold + soloBonus + jitter);

    if (guaranteedIfReturn >= targetThreshold) {
      return 'return';
    }
    if (warnings >= 3 && guaranteedIfReturn >= 4 && rng() < 0.7) {
      return 'return';
    }
    return 'continue';
  }

  // Hard: counts remaining deck composition, exact hazard probability, expected value & relic solo calculation
  const remainingDeck = state.deck;
  const totalRemaining = remainingDeck.length;
  if (totalRemaining === 0) return 'return';

  let dangerCards = 0;
  let remainingTreasureSum = 0;
  let safeCards = 0;

  for (const c of remainingDeck) {
    if (c.type === 'hazard' && state.revealedHazards.includes(c.hazardType)) {
      dangerCards += 1;
    } else {
      safeCards += 1;
      if (c.type === 'treasure') {
        remainingTreasureSum += c.value;
      }
    }
  }

  const pCollapse = dangerCards / totalRemaining;
  const pSafe = safeCards / totalRemaining;
  const avgTreasureIfSafe = safeCards > 0 ? remainingTreasureSum / safeCards : 0;

  // Estimate expected gain from continuing 1 more turn vs returning now
  const expectedShareNextTurn = Math.floor(avgTreasureIfSafe / Math.max(1, inCaveCount));
  const relicValueOnPath = uncollectedRelics.reduce((s, r) => s + r.value, 0);

  // If there is a relic and few players are in the cave, returning might snipe it
  if (relicValueOnPath > 0) {
    if (inCaveCount === 1) {
      // Already alone! Can stay if collapse risk is low (< 12%) to grab more treasure, otherwise take the relic
      if (pCollapse >= 0.12 || pocket >= 6) return 'return';
      return 'continue';
    }
    // Multiple players in cave: if low hazard risk and others might leave, staying could leave us alone for the relic!
    if (inCaveCount === 2 && pCollapse < 0.14 && pocket < 8) {
      return 'continue';
    }
    if (pCollapse >= 0.14) {
      return 'return';
    }
  }

  const guaranteedNow = pocket + Math.floor(pathGems / Math.max(1, inCaveCount));
  const expectedIfContinue = pSafe * (guaranteedNow + expectedShareNextTurn);

  // Risk-adjusted comparison (slight risk aversion when holding a lot of gems)
  if (guaranteedNow > 0 && expectedIfContinue <= guaranteedNow * 1.03) {
    return 'return';
  }
  if (pCollapse >= 0.22 && guaranteedNow >= 4) {
    return 'return';
  }

  return 'continue';
}

export function generateKidHint(state, player, lang = 'he') {
  const warnings = state.revealedHazards.length;
  const pocket = player.pocket;
  const pathGems = getTotalPathGems(state);
  const inCaveCount = state.players.filter((p) => p.inCave).length;
  const relics = getUncollectedRelicsOnPath(state);

  if (lang === 'en') {
    const parts = [];
    if (warnings === 0) {
      parts.push('No hazards have appeared yet, so the next card cannot collapse the cave!');
    } else if (warnings === 1) {
      parts.push('There is 1 hazard warning on the path. Only a 2nd card of that same hazard can collapse the cave.');
    } else {
      parts.push(`Watch out! There are already ${warnings} different hazards on the path — the chance of a collapse is higher now.`);
    }

    if (pocket > 0) {
      parts.push(`You have ${pocket} gems in your pocket. If the cave collapses, you lose them.`);
    } else {
      parts.push('Your pocket is empty right now, so you have nothing to lose if you keep going.');
    }

    if (pathGems > 0) {
      const share = Math.floor(pathGems / Math.max(1, inCaveCount));
      parts.push(`There are ${pathGems} extra gems on the path (about +${share} if you return).`);
    }

    if (relics.length > 0) {
      const totalR = relics.reduce((s, r) => s + r.value, 0);
      parts.push(`There is a Relic worth ${totalR} points on the path! You only get it if you return alone.`);
    }

    if (warnings === 0 || pocket === 0) {
      parts.push('Tip: Risk is very low right now — you can keep exploring!');
    } else if (warnings >= 2 && pocket >= 6) {
      parts.push('Tip: Consider returning to camp now to keep your treasure safe!');
    } else {
      parts.push('Tip: Think about whether you want to play it safe or try for one more card.');
    }
    return parts.join(' ');
  }

  // Hebrew kid-friendly explanation
  const parts = [];
  if (warnings === 0) {
    parts.push('עדיין לא הופיעה אף סכנה בשביל, ולכן הקלף הבא בטוח לגמרי — המערה לא יכולה לקרוס עכשיו!');
  } else if (warnings === 1) {
    parts.push('יש אזהרת סכנה אחת בשביל. המערה תקרוס רק אם תצא בדיוק אותה סכנה פעם שנייה.');
  } else {
    parts.push(`זהירות! יש כבר ${warnings} סכנות שונות בשביל, והסיכוי שהמערה תקרוס גדל.`);
  }

  if (pocket > 0) {
    parts.push(`יש לך ${pocket} אבנים בכיס. אם המערה תקרוס, הן ייעלמו.`);
  } else {
    parts.push('הכיס שלך ריק כרגע, אז אין לך מה להפסיד אם תמשיך/י עוד צעד.');
  }

  if (pathGems > 0) {
    const share = Math.floor(pathGems / Math.max(1, inCaveCount));
    parts.push(`על השביל מחכות עוד ${pathGems} אבנים (בערך +${share} אם תחזור/י).`);
  }

  if (relics.length > 0) {
    const totalR = relics.reduce((s, r) => s + r.value, 0);
    parts.push(`יש שריד עתיק בשווי ${totalR} נקודות בשביל! מקבלים אותו רק אם חוזרים לבד.`);
  }

  if (warnings === 0 || pocket === 0) {
    parts.push('המלצה: הסיכון נמוך כרגע, אפשר להמשיך בזהירות!');
  } else if ((warnings >= 2 && pocket >= 5) || pocket >= 10) {
    parts.push('המלצה: יש לך כבר שלל יפה בכיס — כדאי לשקול לחזור למחנה ולשמור אותו!');
  } else {
    parts.push('המלצה: אפשר להמשיך לעוד קלף, או לחזור ולשמור את מה שכבר אספת.');
  }

  return parts.join(' ');
}
