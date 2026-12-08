import { getTotalPathGems, getUncollectedRelicsOnPath } from './game.js';

export function chooseAIMove(state, player, rng = Math.random) {
  const difficulty = player.aiDifficulty || state.aiDifficulty || 'medium';
  const personality = player.personality || 'balanced';
  const aiBias = typeof player.aiBias === 'number' ? player.aiBias : 0; // -1..+1
  const cardsCount = state.path.length;
  const warnings = state.revealedHazards.length;
  const pocket = player.pocket;
  const pathGems = getTotalPathGems(state);
  const uncollectedRelics = getUncollectedRelicsOnPath(state);
  const inCaveCount = state.players.filter((p) => p.inCave).length;

  let persOffset = 0;
  if (personality === 'very_cautious') persOffset = -3;
  else if (personality === 'cautious') persOffset = -1.5;
  else if (personality === 'bold') persOffset = 1.5;
  else if (personality === 'very_bold') persOffset = 3;
  else if (personality === 'swing') {
    persOffset = (state.currentExpedition + cardsCount) % 2 === 0 ? -2.5 : 2.5;
  }

  if (difficulty === 'easy') {
    // Easy: weak judgment & mistakes — ignores hazards/players, bails too early or stays blindly
    const baseEarly = personality === 'very_cautious' ? 0.68
      : personality === 'cautious' ? 0.58
      : personality === 'bold' ? 0.36
      : personality === 'very_bold' ? 0.28
      : personality === 'swing' ? ((state.currentExpedition + cardsCount) % 2 === 0 ? 0.62 : 0.32)
      : 0.48;
    const earlyChance = Math.min(0.85, Math.max(0.15, baseEarly + aiBias * 0.1));
    if (cardsCount >= 1 && pocket >= 2 && rng() < earlyChance) {
      return 'return';
    }
    if (cardsCount >= 4 && rng() < 0.32 + aiBias * 0.08) {
      return 'return';
    }
    return 'continue';
  }

  if (difficulty === 'medium') {
    // Medium: counts revealed hazards & remaining players, modulated by personality + aiBias
    if (warnings === 0) {
      return 'continue';
    }

    const expectedPathShare = Math.floor(pathGems / Math.max(1, inCaveCount));
    const guaranteedIfReturn = pocket + expectedPathShare;
    const relicVal = uncollectedRelics.reduce((s, r) => s + r.value, 0);

    if (relicVal > 0 && inCaveCount <= 2 && warnings >= 1 && guaranteedIfReturn >= 4 + aiBias) {
      return 'return';
    }

    const soloBonus = inCaveCount === 1 ? 5 : inCaveCount === 2 ? 2 : 0;
    const baseThreshold = warnings === 1 ? 11 : warnings === 2 ? 7 : warnings === 3 ? 4 : 2;
    const jitter = (rng() - 0.5) * 4;
    const threshold = Math.max(2, baseThreshold + soloBonus + persOffset + aiBias * 3.2 + jitter);

    if (guaranteedIfReturn >= threshold) {
      return 'return';
    }
    if (warnings >= 3 && guaranteedIfReturn >= 3 + aiBias) {
      return 'return';
    }
    return 'continue';
  }

  // Hard: exact deck-counting Expected Value (EV) optimizer with 6 personalities + aiBias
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

  const pSafe = safeCards / totalRemaining;
  const pCollapse = dangerCards / totalRemaining;

  if (pCollapse === 0) {
    return 'continue';
  }

  const avgTreasureIfSafe = safeCards > 0 ? remainingTreasureSum / safeCards : 0;
  const expectedShareNextTurn = avgTreasureIfSafe / Math.max(1, inCaveCount);

  const pathShareNow = Math.floor(pathGems / Math.max(1, inCaveCount));
  const guaranteedNow = pocket + pathShareNow;

  const relicValueOnPath = uncollectedRelics.reduce((s, r) => s + r.value, 0);
  const soloRelicBonus = inCaveCount === 1 ? relicValueOnPath : 0;
  const currentTotalIfReturn = guaranteedNow + soloRelicBonus;

  const baseRisk = personality === 'very_cautious' ? 0.87
    : personality === 'cautious' ? 0.93
    : personality === 'bold' ? 1.07
    : personality === 'very_bold' ? 1.14
    : personality === 'swing' ? ((state.currentExpedition + cardsCount) % 2 === 0 ? 0.89 : 1.11)
    : 1.0;

  const riskFactor = baseRisk + aiBias * 0.11 + (rng() - 0.5) * 0.08;
  const expectedIfContinue = pSafe * (guaranteedNow + expectedShareNextTurn + soloRelicBonus) * riskFactor;

  if (relicValueOnPath > 0 && inCaveCount === 2 && pCollapse <= 0.16 && guaranteedNow <= (9 + persOffset + aiBias * 2)) {
    return 'continue';
  }

  if (currentTotalIfReturn > 0 && expectedIfContinue <= currentTotalIfReturn) {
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
