export const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

export function direction(from, to, minLength = 0) {
  const length = Math.max(distance(from, to), minLength, 0.0001);
  return { dx: (to.x - from.x) / length, dy: (to.y - from.y) / length };
}

export function nearest(from, points) {
  let best = null, shortest = Infinity;
  for (const point of points) {
    const length = distance(from, point);
    if (length < shortest) {
      best = point;
      shortest = length;
    }
  }
  return best;
}

function crosses(from, to, rect, margin) {
  let enter = 0, exit = 1;
  for (const [axis, size] of [['x', 'width'], ['y', 'height']]) {
    const low = rect[axis] - margin, high = rect[axis] + rect[size] + margin;
    const step = to[axis] - from[axis];
    if (Math.abs(step) < 1e-8) {
      if (from[axis] < low || from[axis] > high) return false;
    } else {
      const a = (low - from[axis]) / step, b = (high - from[axis]) / step;
      enter = Math.max(enter, Math.min(a, b));
      exit = Math.min(exit, Math.max(a, b));
      if (enter > exit) return false;
    }
  }
  return true;
}

export function navigation(map, world, closed) {
  const radius = map?.playerRadius ?? 0;
  const walls = [...(map?.walls ?? [])];
  if (closed && map?.door) walls.push(map.door);
  const clear = (a, b, margin = 0) => !walls.some(w => crosses(a, b, w, margin));
  const canWalk = (a, b) => b.x >= radius && b.y >= radius &&
    b.x <= world.width - radius && b.y <= world.height - radius &&
    clear(a, b, Math.max(0, radius - 0.5));

  // Build a visibility graph only if a destination needs a detour. Its edges
  // remain valid until the public map or garage door changes.
  let corners, links;
  function buildGraph() {
    corners = [];
    const pad = radius + 3;
    for (const wall of walls) {
      for (const x of [wall.x - pad, wall.x + wall.width + pad]) {
        for (const y of [wall.y - pad, wall.y + wall.height + pad]) {
          if (canWalk({ x, y }, { x, y })) corners.push({ x, y });
        }
      }
    }
    links = corners.map(() => []);
    corners.forEach((a, i) => {
      for (let j = 0; j < i; j++) {
        const b = corners[j];
        if (!canWalk(a, b)) continue;
        const cost = distance(a, b);
        links[i].push([j, cost]);
        links[j].push([i, cost]);
      }
    });
  }

  function waypoint(from, goal) {
    if (canWalk(from, goal)) return goal;
    if (!canWalk(goal, goal)) return null;
    if (!corners) buildGraph();
    const costs = corners.map(p => canWalk(from, p) ? distance(from, p) : Infinity);
    const first = corners.map((p, i) => i);
    const open = new Set(first);
    let best = null, limit = Infinity;
    while (open.size) {
      let next = -1, cost = limit;
      for (const i of open) {
        if (costs[i] < cost) { next = i; cost = costs[i]; }
      }
      if (next < 0) break;
      open.delete(next);
      const p = corners[next], total = cost + distance(p, goal);
      if (total < limit && canWalk(p, goal)) {
        limit = total;
        best = corners[first[next]];
      }
      for (const [i, weight] of links[next]) {
        if (cost + weight < costs[i]) {
          costs[i] = cost + weight;
          first[i] = first[next];
        }
      }
    }
    return best;
  }
  return { clear, canWalk, waypoint };
}

const center = rect => ({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));

export function patrolPoints(map, self, nav, slot, forward, ammoWaypoint) {
  if (!map?.garage) return [self];
  const home = center(map.garage);
  const gate = map.passages?.length ? center(map.passages[0]) : home;
  const heading = ammoWaypoint ? direction(home, ammoWaypoint) :
    map.passages?.length ? direction(home, gate) : direction(center(map.door), home);
  const shift = (p, along, side) => ({
    x: p.x + heading.dx * along - heading.dy * side,
    y: p.y + heading.dy * along + heading.dx * side,
  });
  const span = Math.max(map.garage.width, map.garage.height);
  const lateral = (slot % 4 - 1.5) * 26 + 34;
  const rally = ammoWaypoint ? shift(ammoWaypoint, forward - 210, lateral) :
    shift(gate, span * 0.80 + forward, lateral);
  const route = [rally, shift(rally, -100, 115), shift(rally, 72, 94)];
  // Room roads are public landmarks even in fog. Walk their nearest sections
  // when supplies are scarce until this player actually sights a fixed site.
  const streets = (map.roads ?? []).map(road => {
    const middle = center(road);
    return road.width > road.height
      ? { x: clamp(home.x, road.x, road.x + road.width), y: middle.y }
      : { x: middle.x, y: clamp(home.y, road.y, road.y + road.height) };
  }).filter(p => distance(home, p) < span * 3).sort((a, b) => distance(rally, a) - distance(rally, b));
  for (const p of streets) {
    if (route.every(q => distance(p, q) > 110)) route.push(p);
  }
  const walkable = route.filter(p => nav.canWalk(p, p));
  return walkable.length ? walkable : [home];
}

export function chargeClearance(point, action) {
  if (action?.kind !== 'charge' || !action.from || !action.to) return Infinity;
  const a = action.from, b = action.to;
  const x = b.x - a.x, y = b.y - a.y;
  const fraction = clamp(((point.x - a.x) * x + (point.y - a.y) * y) / Math.max(1, x*x + y*y), 0, 1);
  return distance(point, { x: a.x + fraction*x, y: a.y + fraction*y }) - (action.radius ?? 0);
}
