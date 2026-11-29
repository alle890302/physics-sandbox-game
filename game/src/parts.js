// Parts: the buildable pieces of Junkyard Tinker.
// Each part is a small bundle of physics particles + constraints plus a
// record the renderer and the level budgets read. Parts snap/weld to nearby
// particles when placed, so structures join up without a separate joint tool.

import { addParticle, addConstraint, addRectBody } from './physics.js';

export const PART_DEFS = {
  beam:     { name: 'Beam',     key: '1', cost: 1, color: '#b07a3e', desc: 'Wood plank — drag A to B. Snaps, holds weight, breaks if over-strained.' },
  wheel:    { name: 'Wheel',    key: '2', cost: 1, color: '#3a3f46', desc: 'Rolls with almost no friction. Click to place, snaps to a beam end as an axle.' },
  rope:     { name: 'Rope',     key: '3', cost: 1, color: '#c9a86a', desc: 'Drag A to B — a slack chain that only pulls. Great for wrecking balls.' },
  balloon:  { name: 'Balloon',  key: '4', cost: 2, color: '#d95f4b', desc: 'Lifts about a beam. Click to place; ties itself to the nearest part below.' },
  thruster: { name: 'Thruster', key: '5', cost: 2, color: '#e08a2e', desc: 'Pushes hard while running. Q / E rotate its aim. Bolt it to something heavy.' },
  weight:   { name: 'Weight',   key: '6', cost: 1, color: '#5b6068', desc: 'A dense scrap-iron ball. Wrecking-ball ammo, or ballast for a raft.' },
  spring:   { name: 'Spring',   key: '7', cost: 1, color: '#7fae9c', desc: 'Drag A to B — a bouncy coil. Catapults, suspension, trampolines.' },
};

export const PART_ORDER = ['beam', 'wheel', 'rope', 'balloon', 'thruster', 'weight', 'spring'];

// A part record: {id, type, particles, constraints, ...type-specific}
let nextPartId = 1;

export function makePartStore() {
  return { parts: [], byId: new Map() };
}

function register(store, part) {
  part.id = nextPartId++;
  store.parts.push(part);
  store.byId.set(part.id, part);
  return part;
}

// Find the nearest particle within `radius` of (x,y), optionally of a kind.
export function nearestParticle(world, x, y, radius, kinds = null) {
  let best = null, bestD = radius;
  for (const p of world.particles) {
    if (kinds && !kinds.includes(p.kind)) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) { best = p; bestD = d; }
  }
  return best;
}

// Snap an endpoint to an existing particle, or make a fresh one.
function endpoint(world, x, y, kind, mass, radius) {
  const snap = nearestParticle(world, x, y, 20);
  if (snap) return snap;
  return addParticle(world, x, y, { mass, radius, kind });
}

export function buildBeam(store, world, x1, y1, x2, y2) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 28) return null;
  const a = endpoint(world, x1, y1, 'wood', 1, 4);
  const b = endpoint(world, x2, y2, 'wood', 1, 4);
  if (a === b) return null;
  const c = addConstraint(world, a, b, { type: 'beam', stiffness: 1, breakAt: 0.22, partId: -1 });
  const part = register(store, { type: 'beam', particles: [a, b], constraints: [c], x1, y1, x2, y2 });
  c.partId = part.id;
  return part;
}

export function buildWheel(store, world, x, y) {
  // Placed right on a structure joint, the wheel becomes that joint: the
  // beam end turns into the axle, so the wheel rolls with the frame instead
  // of falling off as a loose ball. (A zero-length axle constraint would
  // never apply force — the solver skips dist==0 — so sharing the particle
  // is the correct weld here.) The reuse radius is 3px on purpose: a wider
  // radius grabs a nearby post top instead of the post bottom under the
  // cursor, and the frame ends up rolling on its own joints.
  const axle = nearestParticle(world, x, y, 3, ['wood', 'rope', 'spring']);
  if (axle) {
    axle.kind = 'wheel';
    axle.radius = 15;
    axle.mass = 1.2;
    axle.invMass = 1 / 1.2;
    return register(store, { type: 'wheel', particles: [axle], constraints: [], axle });
  }
  const near = nearestParticle(world, x, y, 30);
  const p = addParticle(world, x, y, { mass: 1.2, radius: 15, kind: 'wheel' });
  const cons = [];
  if (near) {
    const c = addConstraint(world, p, near, { type: 'beam', rest: Math.hypot(p.x - near.x, p.y - near.y), stiffness: 1, partId: -1 });
    cons.push(c);
  }
  const part = register(store, { type: 'wheel', particles: [p], constraints: cons, axle: near });
  for (const c of cons) c.partId = part.id;
  return part;
}

export function buildRope(store, world, x1, y1, x2, y2) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 30) return null;
  const segs = Math.max(3, Math.min(9, Math.round(len / 26)));
  const a = endpoint(world, x1, y1, 'rope', 0.4, 3);
  const b = endpoint(world, x2, y2, 'rope', 0.4, 3);
  const pts = [a];
  for (let i = 1; i < segs; i++) {
    const t = i / segs;
    pts.push(addParticle(world, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, { mass: 0.4, radius: 3, kind: 'rope' }));
  }
  pts.push(b);
  const cons = [];
  for (let i = 0; i < pts.length - 1; i++) {
    cons.push(addConstraint(world, pts[i], pts[i + 1], { type: 'rope', stiffness: 1, partId: -1 }));
  }
  const part = register(store, { type: 'rope', particles: pts, constraints: cons });
  for (const c of cons) c.partId = part.id;
  return part;
}

export function buildBalloon(store, world, x, y) {
  const p = addParticle(world, x, y, { mass: 0.8, radius: 22, kind: 'balloon' });
  const cons = [];
  // Tie a short rope to the nearest structure particle below it.
  const anchor = nearestParticle(world, x, y + 46, 90, ['wood', 'crate', 'weight']);
  let ropePts = [];
  if (anchor) {
    const mid = addParticle(world, x, y + 26, { mass: 0.3, radius: 3, kind: 'rope' });
    ropePts = [p, mid, anchor];
    cons.push(addConstraint(world, p, mid, { type: 'rope', stiffness: 1, partId: -1 }));
    cons.push(addConstraint(world, mid, anchor, { type: 'rope', stiffness: 1, partId: -1 }));
  }
  const part = register(store, { type: 'balloon', particles: [p, ...ropePts.slice(1)], constraints: cons, anchor });
  for (const c of cons) c.partId = part.id;
  return part;
}

export function buildThruster(store, world, x, y, angle = 0) {
  const host = nearestParticle(world, x, y, 34);
  const p = addParticle(world, x, y, { mass: 0.9, radius: 9, kind: 'thruster' });
  p.thrust = 0; p.thrustAngle = angle;
  const cons = [];
  if (host) {
    cons.push(addConstraint(world, p, host, { type: 'weld', rest: Math.hypot(p.x - host.x, p.y - host.y), stiffness: 1, partId: -1 }));
  }
  const part = register(store, { type: 'thruster', particles: [p], constraints: cons, angle });
  for (const c of cons) c.partId = part.id;
  return part;
}

export function buildWeight(store, world, x, y) {
  const host = nearestParticle(world, x, y, 34);
  const p = addParticle(world, x, y, { mass: 6, radius: 13, kind: 'weight' });
  const cons = [];
  if (host) {
    cons.push(addConstraint(world, p, host, { type: 'rope', rest: Math.hypot(p.x - host.x, p.y - host.y), stiffness: 1, partId: -1 }));
  }
  const part = register(store, { type: 'weight', particles: [p], constraints: cons });
  for (const c of cons) c.partId = part.id;
  return part;
}

export function buildSpring(store, world, x1, y1, x2, y2) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 28) return null;
  const a = endpoint(world, x1, y1, 'spring', 0.7, 4);
  const b = endpoint(world, x2, y2, 'spring', 0.7, 4);
  if (a === b) return null;
  const c = addConstraint(world, a, b, { type: 'spring', stiffness: 0.55, partId: -1 });
  c.collide = false; // a coil is not a solid bar: nothing rests on it, and
  // a thruster hanging near it must not grind on its span and lose drive.
  const part = register(store, { type: 'spring', particles: [a, b], constraints: [c] });
  c.partId = part.id;
  return part;
}

// Build a part by type from a drag (x1,y1)->(x2,y2) or a click (x1==x2).
export function buildPart(store, world, type, x1, y1, x2, y2, angle = 0) {
  switch (type) {
    case 'beam': return buildBeam(store, world, x1, y1, x2, y2);
    case 'wheel': return buildWheel(store, world, x1, y1);
    case 'rope': return buildRope(store, world, x1, y1, x2, y2);
    case 'balloon': return buildBalloon(store, world, x1, y1);
    case 'thruster': return buildThruster(store, world, x1, y1, angle);
    case 'weight': return buildWeight(store, world, x1, y1);
    case 'spring': return buildSpring(store, world, x1, y1, x2, y2);
    default: return null;
  }
}

// Remove a part: kill its constraints, then drop particles nothing else uses.
export function removePart(store, world, part) {
  for (const c of part.constraints) c.dead = true;
  const keep = new Set();
  for (const c of world.constraints) {
    if (!c.dead) { keep.add(c.a); keep.add(c.b); }
  }
  for (const p of part.particles) {
    if (!keep.has(p)) {
      const i = world.particles.indexOf(p);
      if (i >= 0) world.particles.splice(i, 1);
    }
  }
  const i = store.parts.indexOf(part);
  if (i >= 0) store.parts.splice(i, 1);
  store.byId.delete(part.id);
}

// A crate body as a placeable level object (not a player part).
export function buildCrate(world, cx, cy, w = 34, h = 34, mass = 2.5) {
  return addRectBody(world, cx, cy, w, h, { mass, kind: 'crate' });
}

export function partCost(store) {
  let n = 0;
  for (const p of store.parts) n += PART_DEFS[p.type].cost;
  return n;
}
