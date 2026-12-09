import { distance } from '../navigation.mjs';

function woundedMate({ self, mates }) {
  return mates.filter(p => !p.downed && p.hp < p.maxHp)
    .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || distance(self, a) - distance(self, b))[0];
}

export default {
  forward: -45,
  retreatAt: 175,
  upgrades: ['mobility', 'vitality', 'mobility', 'firepower', 'vitality', 'firepower', 'mobility', 'firepower'],

  support({ self, mates, ready, nav }) {
    const heal = ready('fieldHeal');
    if (!heal) return null;
    const inRange = mates.some(p => !p.downed && p.hp < p.maxHp &&
      distance(self, p) <= heal.params.range && nav.clear(self, p));
    return self.hp < self.maxHp || inRange ? heal : null;
  },

  assist(ctx) {
    const skill = ctx.skills.get('fieldHeal');
    if (!skill || !ctx.self.activeSkills?.some(s => s.skillId === skill.id && s.state === 'ready')) return null;
    const ally = woundedMate(ctx);
    if (!ally) return null;
    return { goal: distance(ctx.self, ally) > skill.params.range * 0.9 ? ally : null, face: ally };
  },
};
