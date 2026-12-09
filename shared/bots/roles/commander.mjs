import { distance } from '../navigation.mjs';

export default {
  forward: -20,
  retreatAt: 175,
  upgrades: ['mobility', 'vitality', 'firepower', 'firepower', 'mobility', 'vitality', 'mobility', 'vitality'],

  support({ self, mates, classes, frame, now, ready, threatDistance }) {
    if (threatDistance < 135) return null;
    const ammo = ready('deployAmmoCrate');
    if (ammo) {
      const nearby = mates.filter(p => !p.downed && distance(self, p) < ammo.params.pickupRange * 2);
      const needsAmmo = [self, ...nearby].some(p => p.ammo <= Math.max(ammo.params.ammoAmount,
        (classes.get(p.classId)?.startingAmmo ?? 0) * 0.65));
      const fieldStock = frame.supportObjects?.some(b => b.kind === 'ammo_crate' && b.state !== 'claimed' &&
        distance(self, b) < b.pickupRange * 2);
      if (!fieldStock && (needsAmmo || (now < 5000 && nearby.length))) return ammo;
    }

    const supplies = ready('deploySupplyCrate');
    if (!supplies) return null;
    const cap = frame.teamSupplyVoucherCap ?? supplies.params.teamVoucherCap;
    const free = cap - (frame.teamSupplyVouchers ?? 0);
    const pending = (frame.supportObjects ?? []).filter(b => b.kind === 'supply_crate' && b.state !== 'claimed')
      .reduce((sum, b) => sum + b.amount, 0);
    return free >= pending + supplies.params.voucherAmount ? supplies : null;
  },
};
