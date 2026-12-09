export default {
  forward: 44,
  retreatAt: 155,
  upgrades: ['firepower', 'firepower', 'mobility', 'vitality', 'firepower', 'vitality', 'mobility', 'mobility'],

  targetBonus({ self, now, mates, skills }, enemy) {
    if (!skills.has('markOnHit') || !mates.some(p => !p.downed)) return 0;
    // A second shot from the marker only refreshes the mark. Mark another
    // visible threat while a teammate can cash in this one.
    if (enemy.markedUntilMs > now && enemy.markedByPlayerId === self.playerId) return -210;
    return enemy.hp > self.damage ? 70 : 0;
  },
};
