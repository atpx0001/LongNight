import { distance } from '../navigation.mjs';

export default {
  forward: 10,
  retreatAt: 155,
  upgrades: ['mobility', 'mobility', 'vitality', 'firepower', 'vitality', 'firepower', 'mobility', 'firepower'],

  support({ self, mates, frame, now, ready, threatDistance }) {
    const skill = ready('deploySlowDevice');
    if (!skill) return null;
    const radius = skill.params.radius;
    const covered = frame.slowFields?.some(f => f.expiresAtMs > now && distance(self, f) < f.radius);
    if (covered) return null;
    const workNearby = mates.some(p => (p.search || p.rescue || p.downed) && distance(self, p) <= radius * 1.6);
    return threatDistance <= radius * 2.5 || (workNearby && (frame.warning || threatDistance < radius * 4))
      ? skill : null;
  },
};
