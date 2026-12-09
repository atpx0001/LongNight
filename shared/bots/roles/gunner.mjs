export default {
  forward: 30,
  retreatAt: 155,
  upgrades: ['firepower', 'firepower', 'firepower', 'mobility', 'vitality', 'mobility', 'mobility', 'vitality'],

  targetBonus({ now, weapon, skills }, enemy) {
    if (!skills.has('slowOnHit') || enemy.slowedUntilMs > now + weapon.cooldownMs) return 0;
    // Switch off a freshly suppressed enemy to cover another pursuer.
    return enemy.targetPlayerId ? 225 : 125;
  },
};
