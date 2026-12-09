export default {
  forward: -74,
  retreatAt: 215,
  upgrades: ['firepower', 'firepower', 'mobility', 'firepower', 'mobility', 'mobility', 'vitality', 'vitality'],

  targetBonus({ self, skills }, enemy) {
    const windingUp = enemy.action?.phase === 'windup' || enemy.swing;
    if (skills.has('interruptOnHit') && windingUp) return 1000;
    return enemy.hp <= self.damage ? 140 : 0;
  },
};
