import { chargeClearance, distance, nearest } from './navigation.mjs';

export function selectTarget(ctx) {
  const { self, now, threats, weapon, enemies, nav, role } = ctx;
  if (!weapon || self.ammo < weapon.ammoCost) return null;
  let best = null, high = -Infinity;
  for (const e of threats) {
    const range = distance(self, e);
    if (range === 0 || range > weapon.range + (enemies.get(e.kindId)?.hitRadius ?? 0) ||
        !nav.clear(self, e)) continue;
    let score = -range;
    if (range < 115 && e.targetPlayerId === self.playerId) score += 220;
    if (e.hp <= (self.damage ?? weapon.damage)) score += 70;
    if (e.markedUntilMs > now && e.markedByPlayerId !== self.playerId) score += 90;
    score += role.targetBonus?.(ctx, e) ?? 0;
    if (score > high) { high = score; best = e; }
  }
  return best;
}

function evade(ctx, anchor) {
  const { self, mates, threats, role, threatDistance, nav, radius } = ctx;
  const charges = threats.map(e => e.action).filter(a => a?.kind === 'charge' && a.from && a.to);
  const inCharge = charges.some(a => chargeClearance(self, a) < radius + 22);
  if (!inCharge && threatDistance >= role.retreatAt) return null;

  const friend = nearest(self, mates.filter(q => !q.downed));
  let best = null, high = -Infinity;
  for (let i = 0; i < 16; i++) {
    const angle = i * Math.PI / 8;
    const step = Math.max(90, (self.moveSpeed ?? 240) * 0.48);
    const point = { x: self.x + step * Math.cos(angle), y: self.y + step * Math.sin(angle) };
    if (!nav.canWalk(self, point)) continue;
    let score = Math.min(420, ...threats.map(e => distance(e, point)));
    for (const charge of charges) score -= Math.max(0, radius + 58 - chargeClearance(point, charge)) * 4;
    if (friend) score -= Math.max(0, distance(point, friend) - 190) * 0.4;
    score -= Math.max(0, distance(point, anchor) - 320) * 0.45;
    if (score > high) { high = score; best = point; }
  }
  return best;
}

function approach(ctx, point, kind, id, range, available = true) {
  const { self } = ctx;
  const prompt = self.interaction;
  const inReach = available && prompt?.kind === kind && prompt.targetId === id;
  const stop = inReach || distance(self, point) < range * 0.75;
  return { goal: stop ? null : point, face: point, focus: stop,
    interact: inReach ? (kind === 'rescue' ? 'hold' : 'tap') : null };
}

function usefulBox(ctx, box) {
  if (box.state === 'claimed' || box.waitingReason || box.expiresAtMs <= ctx.now) return false;
  if (box.kind === 'supply_crate') return true;
  if (box.kind !== 'ammo_crate') return false;
  const { self, mates, classes } = ctx;
  const stock = p => p.ammo / Math.max(1, classes.get(p.classId)?.startingAmmo ?? 1);
  if (stock(self) > 1.35) return false;
  if (box.ownerPlayerId === self.playerId && stock(self) > 0.55 &&
      (ctx.frame.team ?? mates).some(p => p.playerId !== self.playerId && p.connected !== false && !p.downed)) {
    const reservedMs = Math.min(5000, (box.expiresAtMs - box.availableAtMs) / 3);
    if (ctx.now < box.availableAtMs + reservedMs) return false;
  }
  return !mates.some(p => !p.downed && distance(p, box) <= box.pickupRange * 1.35 &&
    (stock(p) + 0.12 < stock(self) || (box.ownerPlayerId === self.playerId && stock(p) <= stock(self))));
}

function chooseSite(ctx, memory) {
  const { self, mates, now, frame, definition, level } = ctx;
  const needAmmo = self.ammo <= definition.startingAmmo * 0.65;
  const needCare = self.hp < self.maxHp * 0.78;
  if (!needAmmo && !needCare) return null;
  let best = null, high = -Infinity;
  for (const site of memory.sites.values()) {
    if (site.kind === 'ammo' && frame.ammoWaypoint && site.supplyId !== frame.ammoWaypoint.supplyId) continue;
    if (site.availableAtMs > now && !(site.voucherAvailable && frame.teamSupplyVouchers > 0)) continue;
    if (site.kind === 'ammo' ? !needAmmo : !needCare) continue;
    if (mates.some(q => q.search?.supplyId === site.supplyId)) continue;
    const urgentCare = site.kind === 'medical' && self.hp < self.maxHp * 0.5;
    const score = (urgentCare ? 750 : 0) - distance(self, site);
    if (score > high) { best = site; high = score; }
  }
  if (!best) return null;
  return approach(ctx, best, best.kind, best.supplyId, level?.supplies?.[best.supplyId]?.range ?? 100);
}

export function chooseActivity(ctx, memory) {
  const { self, frame, mates, role, now, route } = ctx;
  const escape = evade(ctx, route[0]);
  if (escape) return { goal: escape };

  const casualty = nearest(self, mates.filter(q => q.downed && !mates.some(p => p.rescue?.targetPlayerId === q.playerId)));
  if (casualty) return approach(ctx, casualty, 'rescue', casualty.playerId, 120);

  if (self.search) return { face: memory.sites.get(self.search.supplyId), focus: true };
  const assist = role.assist?.(ctx);
  if (assist) return { ...assist, focus: !assist.goal };
  const box = nearest(self, (frame.supportObjects ?? []).filter(b => usefulBox(ctx, b)));
  if (box) return approach(ctx, box, 'support', box.supportId, box.pickupRange, box.state === 'available');

  const site = chooseSite(ctx, memory);
  if (site) return site;

  const needAmmo = self.ammo <= ctx.definition.startingAmmo * 0.65;
  const waypoint = frame.ammoWaypoint;
  if (needAmmo && waypoint && !memory.sites.has(waypoint.supplyId)) {
    if (distance(self, waypoint) > 56) return { goal: waypoint, face: waypoint };
    return { face: { x: waypoint.x + (waypoint.side === 'east' ? 90 : -90), y: waypoint.y } };
  }

  // Each seat keeps its own view. A shared street and a staggered formation
  // give players a rendezvous even when no teammate is visible.
  const needsSupplies = needAmmo || self.hp < self.maxHp * 0.78;
  if (needsSupplies) {
    const p = route[memory.street % route.length];
    if (distance(self, p) < 48 && now >= memory.nextStreetAt) {
      memory.street++;
      memory.nextStreetAt = now + 1800;
    }
    return { goal: route[memory.street % route.length] };
  }
  return { goal: route[Math.floor(now / 17000) % Math.min(3, route.length)] };
}

export function nextUpgrade(progression, level, route) {
  if (!progression?.unspentPoints || !level?.progression) return null;
  const limits = level.progression.stats;
  const planned = { firepower: 0, mobility: 0, vitality: 0 };
  for (const stat of route) {
    planned[stat]++;
    if (progression.stats[stat] < Math.min(planned[stat], limits[stat].cap)) return stat;
  }
  return Object.keys(planned).find(s => progression.stats[s] < limits[s].cap) ?? null;
}
