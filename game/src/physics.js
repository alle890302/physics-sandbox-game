// Junkyard Tinker physics: a small deterministic Verlet engine.
// Particles carry position + previous position (velocity is implicit);
// constraints (rigid beams, ropes, springs, welds) are relaxed in fixed
// iterations. No Euler integrator here: stacked beams stay calm because
// every constraint is solved several times per step at a fixed dt.
//
// The world is 2D, y grows downward. Gravity pulls +y. Wind, buoyancy and
// thruster forces are applied per particle before integration. Collisions
// run against ground segments, static boxes and other particles.

export const DT = 1 / 60;
export const GRAVITY = 900; // px / s^2

export function makeWorld(opts = {}) {
  return {
    particles: [],      // {x,y,px,py,invMass,radius,kind,fx,fy, fixed, label}
    constraints: [],    // {a,b,rest,type,stiffness,breakAt,partId,dead}
    statics: [],        // {x,y,w,h} solid boxes (platforms, walls)
    grounds: [],        // {x1,y1,x2,y2} ground segments
    wind: opts.wind ?? 0,
    windGust: 0,
    waterY: opts.waterY ?? null, // y of the water surface, null = no water
    waterX0: opts.waterX0 ?? 0,
    waterX1: opts.waterX1 ?? 0,
    time: 0,
    stepCount: 0,
  };
}

export function addParticle(world, x, y, { mass = 1, radius = 4, kind = 'wood', fixed = false } = {}) {
  const p = {
    x, y, px: x, py: y,
    invMass: fixed ? 0 : 1 / mass,
    mass, radius, kind, fixed,
    fx: 0, fy: 0,
    grounded: false,
    id: world.particles.length,
  };
  world.particles.push(p);
  return p;
}

// A distance constraint. type: 'beam' (rigid, breakable), 'rope' (pull only),
// 'spring' (soft, bouncy), 'weld' (zero-length pin, never breaks).
export function addConstraint(world, a, b, { type = 'beam', rest = null, stiffness = 1, breakAt = 0, partId = -1 } = {}) {
  if (rest === null) rest = Math.hypot(a.x - b.x, a.y - b.y);
  const c = { a, b, rest, type, stiffness, breakAt, partId, dead: false, strain: 0 };
  world.constraints.push(c);
  return c;
}

export function addStaticBox(world, x, y, w, h) {
  const s = { x, y, w, h };
  world.statics.push(s);
  return s;
}

export function addGround(world, x1, y1, x2, y2) {
  const g = { x1, y1, x2, y2 };
  world.grounds.push(g);
  return g;
}

// A rectangle body: 4 corner particles + 4 edges + 2 diagonals.
// Returns the particle list so levels can track it (cargo, tower blocks).
export function addRectBody(world, cx, cy, w, h, { mass = 2, kind = 'crate', fixed = false } = {}) {
  const hw = w / 2, hh = h / 2;
  const m = mass / 4;
  const tl = addParticle(world, cx - hw, cy - hh, { mass: m, radius: 3, kind });
  const tr = addParticle(world, cx + hw, cy - hh, { mass: m, radius: 3, kind });
  const br = addParticle(world, cx + hw, cy + hh, { mass: m, radius: 3, kind });
  const bl = addParticle(world, cx - hw, cy + hh, { mass: m, radius: 3, kind });
  const corners = [tl, tr, br, bl];
  const edges = [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3]];
  for (let k = 0; k < edges.length; k++) {
    const [i, j] = edges[k];
    // The two diagonals are internal bracing: they must NOT be collision
    // surfaces, or a crate resting on another gets kicked sideways by them.
    const c = addConstraint(world, corners[i], corners[j], { type: 'beam', stiffness: 1, breakAt: 0, partId: -2 });
    if (k >= 4) c.collide = false;
    else c.pad = 0; // a crate's edge IS its face: it stacks flush, not
    // 6px proud the way a plank (beam pad 6) does, or crates float.
  }
  return { corners, cx, cy, w, h, kind };
}

export function bodyCenter(body) {
  let x = 0, y = 0;
  for (const p of body.corners) { x += p.x; y += p.y; }
  return { x: x / 4, y: y / 4 };
}

export function bodyDisplacement(body, ox, oy) {
  const c = bodyCenter(body);
  return Math.hypot(c.x - ox, c.y - oy);
}

// ---- one fixed step -------------------------------------------------------

function applyForces(world) {
  const wind = world.wind + world.windGust;
  for (const p of world.particles) {
    if (p.invMass === 0) continue;
    p.fx = 0; p.fy = 0;
    // Gravity, scaled a little by kind: balloons lift, heavy weights sink hard.
    let g = GRAVITY;
    if (p.kind === 'balloon') g = -GRAVITY * 3.5; // net lift ~1 beam
    if (p.kind === 'weight') g = GRAVITY * 1.35;
    p.fy += g * p.mass;
    // Wind pushes light things hardest; balloons catch it like a sail.
    const windArea = p.kind === 'balloon' ? 2.4 : p.kind === 'wheel' ? 0.25 : 0.55;
    p.fx += wind * windArea * p.mass;
    // Buoyancy: anything under the water surface is pushed up. A bare crate
    // settles ~45px deep (it sinks slowly); balloons are what hold it up.
    if (world.waterY !== null && p.x > world.waterX0 && p.x < world.waterX1 && p.y > world.waterY) {
      const depth = Math.min(90, p.y - world.waterY);
      const lift = GRAVITY * p.mass * (0.5 + depth / 60) * 0.8 * (p.kind === 'weight' ? 0.35 : 1.0);
      p.fy -= lift;
      p.fx *= 0.94; // water drag
    }
    // Thruster particles burn while the sim runs (set by the game each step).
    if (p.kind === 'thruster' && p.thrust) {
      p.fx += Math.cos(p.thrustAngle) * p.thrust;
      p.fy += Math.sin(p.thrustAngle) * p.thrust;
    }
  }
}

function integrate(world) {
  const dt2 = DT * DT;
  for (const p of world.particles) {
    if (p.invMass === 0) { p.px = p.x; p.py = p.y; continue; }
    // Balloons drag hard in the air: a free balloon drifts up instead of
    // rocketing off, and a tied one holds its load at a gentle rise.
    const damp = p.kind === 'balloon' ? 0.90 : 0.998;
    const vx = (p.x - p.px) * damp;
    const vy = (p.y - p.py) * damp;
    p.px = p.x; p.py = p.y;
    p.x += vx + p.fx * p.invMass * dt2;
    p.y += vy + p.fy * p.invMass * dt2;
  }
}

function solveConstraints(world, iterations) {
  const list = world.constraints;
  for (let it = 0; it < iterations; it++) {
    // Alternate the sweep direction each iteration: a fixed order biases
    // the relaxation (a stacked crate shears 1px and walks off its perch).
    const forward = it % 2 === 0;
    for (let ci = 0; ci < list.length; ci++) {
      const c = forward ? list[ci] : list[list.length - 1 - ci];
      if (c.dead) continue;
      const a = c.a, b = c.b;
      let dx = b.x - a.x, dy = b.y - a.y;
      let dist = Math.hypot(dx, dy);
      if (dist === 0) continue;
      const diff = (dist - c.rest) / dist;
      c.strain = Math.abs(diff);
      if (c.type === 'rope') {
        // Rope only pulls: slack does nothing.
        if (dist <= c.rest) continue;
      }
      const wSum = a.invMass + b.invMass;
      if (wSum === 0) continue;
      const k = c.type === 'spring' ? c.stiffness * 0.35 : c.stiffness;
      const off = diff * k;
      const wa = a.invMass / wSum, wb = b.invMass / wSum;
      a.x += dx * off * wa; a.y += dy * off * wa;
      b.x -= dx * off * wb; b.y -= dy * off * wb;
      // Beams snap when over-strained: a build can be broken and rebuilt.
      if (c.type === 'beam' && c.breakAt > 0 && Math.abs(dist - c.rest) > c.rest * c.breakAt) {
        c.dead = true;
      }
    }
  }
}

// Kill the velocity into a surface (a little bounce back) and keep the
// tangential slide, with friction. `n` is the unit outward normal.
// `friction` is the fraction of tangential velocity lost per contact step
// (0.05 stops a slide in about a second; wheels get ~0.008 and roll).
// A RESTING contact (slow normal velocity, not a wheel) keeps no tangential
// velocity at all: a fall onto a 1px-tilted surface redirects a sliver of
// gravity into sideways motion every step, and without this the sliver
// accumulates until a stacked crate walks off its perch. Positional pushes
// (a cart shoving a crate) still move things — only the velocity is killed.
function surfaceResponse(p, nx, ny, friction) {
  const vx = p.x - p.px, vy = p.y - p.py;
  const vn = vx * nx + vy * ny;
  if (vn >= 0) return;
  const tx = vx - vn * nx, ty = vy - vn * ny;
  const bounce = -vn * 0.12;
  // Resting friction kills the slow creep that walks a stacked crate off a
  // 1px-tilted edge — but only when the slide itself is slow. An impact
  // kick (|vt| >= 1) must survive, damped by normal friction, or a ram
  // can never knock a resting block over: the impulse hands it velocity
  // and this rule would instantly eat it.
  const vt = Math.hypot(tx, ty);
  // Wheels and thrusters are drive units, not crates: a thruster that sags
  // onto the ground must not have its drive velocity killed, or the cart
  // it powers can never accelerate (it did: 0.47 -> 0.00 every step).
  // The resting threshold is 1.0 px/step: the 1px-tilt creep it exists to
  // stop is ~0.03-0.23, and a crate being pushed is exempt via `pushed`
  // (set by collideSegment when a moving segment shoves it), so the
  // threshold can stay high without stalling a pusher.
  const resting = p.kind !== 'wheel' && p.kind !== 'thruster' && !p.pushed && Math.abs(vn) < 1.0 && vt < 1.0;
  const keep = resting ? 0 : (1 - friction);
  p.px = p.x - (tx * keep + nx * bounce);
  p.py = p.y - (ty * keep + ny * bounce);
}

// Collide a particle with a line segment (ground, or a beam's span).
// `pad` thickens the segment: a beam pushes with its half-width, not as a
// zero-thickness line. Returns true on contact.
// The swept test catches fast particles that would jump clean over the
// segment in one step (a falling weight moves ~16px/step; its radius is 5).
// The response is TWO-SIDED when segA/segB are the segment's particles: the
// overlap is shared by inverse mass, so a beam can SHOVE a crate (a
// one-sided push only ever repels the pusher). For ground segments (no
// particles) the particle takes the whole push.
// Every positional push moves the previous position by the same amount, or
// verlet reads the push as velocity and launches the particle.
function collideSegment(p, x1, y1, x2, y2, friction, pad = 0, segA = null, segB = null) {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  const len = Math.sqrt(len2) || 1;
  const R = p.radius + pad;

  // Share a push between the particle and the segment's endpoints, by
  // inverse mass, split along the segment by the contact parameter t.
  // (The resting-friction rule in surfaceResponse is what keeps a stack
  // from walking off a 1px-tilted edge; the reaction alone fed the tilt.)
  function distribute(nx, ny, push, t) {
    const wP = p.invMass;
    if (!segA || !segB) {
      p.x += nx * push; p.y += ny * push;
      p.px += nx * push; p.py += ny * push;
      return;
    }
    const wA = segA.invMass, wB = segB.invMass;
    const wSeg = (1 - t) * wA + t * wB;
    const W = wP + wSeg;
    if (W === 0) return;
    const pShare = push * (wSeg / W);
    const sShare = push * (wP / W);
    p.x += nx * pShare; p.y += ny * pShare;
    p.px += nx * pShare; p.py += ny * pShare;
    const aMove = sShare * ((1 - t) * wA / (wSeg || 1));
    const bMove = sShare * (t * wB / (wSeg || 1));
    segA.x -= nx * aMove; segA.y -= ny * aMove;
    segA.px -= nx * aMove; segA.py -= ny * aMove;
    segB.x -= nx * bMove; segB.y -= ny * bMove;
    segB.px -= nx * bMove; segB.py -= ny * bMove;
  }

  // Snap near-axis normals to exactly axis-aligned: a segment that is
  // within ~2° of horizontal has a normal that is within ~2° of vertical,
  // and that sliver of horizontal component turns a resting contact into
  // a slow sideways walk (a stacked crate slides off a 1px-tilted edge
  // in ~10s, a feedback loop: tilt -> sideways push -> more tilt).
  // Snapping the normal kills the walk; a genuinely sloped surface
  // (a ramp, a roof) is far from axis-aligned and is untouched.
  function snapNormal(nx, ny) {
    if (Math.abs(dy) < 0.035 * len && Math.abs(nx) < 0.05) return [0, ny >= 0 ? 1 : -1];
    if (Math.abs(dx) < 0.035 * len && Math.abs(ny) < 0.05) return [nx >= 0 ? 1 : -1, 0];
    return [nx, ny];
  }

  // Swept first: did the particle cross the segment's line between its
  // previous and current position?
  let lx = -dy / len, ly = dx / len; // line normal (either orientation)
  [lx, ly] = snapNormal(lx, ly);
  const dPrev = (p.px - x1) * lx + (p.py - y1) * ly;
  const dCur = (p.x - x1) * lx + (p.y - y1) * ly;
  if (dPrev !== 0 && dCur !== 0 && Math.sign(dPrev) !== Math.sign(dCur)) {
    const t = dPrev / (dPrev - dCur);
    const ix = p.px + (p.x - p.px) * t, iy = p.py + (p.y - p.py) * t;
    const segT = ((ix - x1) * dx + (iy - y1) * dy) / len2;
    if (segT >= -0.02 && segT <= 1.02) {
      const side = dPrev >= 0 ? 1 : -1;
      const nx = lx * side, ny = ly * side;
      const vx = p.x - p.px, vy = p.y - p.py;
      p.x = ix + nx * R; p.y = iy + ny * R;
      const vn = vx * nx + vy * ny;
      const tx = vx - vn * nx, ty = vy - vn * ny;
      p.px = p.x - tx * (1 - friction);
      p.py = p.y - ty * (1 - friction);
      // Momentum: the particle's normal velocity is spent stopping it —
      // hand that impulse to the segment's body, or a fast ram hits a
      // tower and nothing moves. Segment is pushed away from the particle.
      if (segA && segB && vn < 0) {
        const wSeg = (1 - segT) * segA.invMass + segT * segB.invMass;
        const J = -vn / (p.invMass + wSeg);
        segA.px += J * (1 - segT) * segA.invMass * nx;
        segA.py += J * (1 - segT) * segA.invMass * ny;
        segB.px += J * segT * segB.invMass * nx;
        segB.py += J * segT * segB.invMass * ny;
      }
      p.grounded = true;
      return true;
    }
  }
  // Static overlap: push out along the closest-point normal.
  let t = len2 === 0 ? 0 : ((p.x - x1) * dx + (p.y - y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = x1 + dx * t, cy = y1 + dy * t;
  let nx = p.x - cx, ny = p.y - cy;
  const d = Math.hypot(nx, ny);
  if (d >= R) return false;
  if (d === 0) { nx = 0; ny = -1; } else { nx /= d; ny /= d; }
  [nx, ny] = snapNormal(nx, ny);
  distribute(nx, ny, R - d, t);
  // Momentum: if the particle is moving into the segment, exchange
  // velocity along the normal so a hit knocks the segment's body.
  // (Ground/static boxes have no particles — surfaceResponse below
  // handles them; this is for beams/ropes/springs/crate edges.)
  if (segA && segB) {
    const vax0 = segA.x - segA.px, vay0 = segA.y - segA.py;
    const vbx0 = segB.x - segB.px, vby0 = segB.y - segB.py;
    // A segment that is itself moving horizontally is pushing this
    // particle (a bumper shoving a crate): mark it so the ground's
    // resting friction below does not eat the velocity it is handed.
    if (Math.abs((1 - t) * vax0 + t * vbx0) > 0.05) p.pushed = true;
    const vpx = p.x - p.px, vpy = p.y - p.py;
    const vax = vax0, vay = vay0;
    const vbx = vbx0, vby = vby0;
    const vsx = (1 - t) * vax + t * vbx, vsy = (1 - t) * vay + t * vby;
    const rvn = (vpx - vsx) * nx + (vpy - vsy) * ny;
    if (rvn < 0) {
      const wP = p.invMass;
      const wSeg = (1 - t) * segA.invMass + t * segB.invMass;
      const J = -(1 + 0.1) * rvn / (wP + wSeg);
      p.px -= J * wP * nx; p.py -= J * wP * ny;
      segA.px += J * (1 - t) * segA.invMass * nx; segA.py += J * (1 - t) * segA.invMass * ny;
      segB.px += J * t * segB.invMass * nx; segB.py += J * t * segB.invMass * ny;
    }
  }
  surfaceResponse(p, nx, ny, friction);
  p.grounded = true;
  return true;
}

function collideWorld(world) {
  // Clear per-pass flags first: the segments and particle-particle phases
  // below set `pushed` when a moving object shoves a particle, and the
  // ground phase after them reads it — so a pushed crate is exempt from
  // the resting-friction kill in the same pass, not one pass late.
  for (const p of world.particles) { p.grounded = false; p.pushed = false; }
  // Beam / rope / spring spans are solid: a crate rests on a beam's middle,
  // not just on its endpoints. (A segment's own endpoints are skipped, and
  // internal bracing — a crate body's diagonals — is never a surface.)
  for (const c of world.constraints) {
    if (c.dead || c.collide === false) continue;
    const pad = c.pad !== undefined ? c.pad : (c.type === 'beam' ? 6 : c.type === 'rope' ? 2 : 3);
    for (const p of world.particles) {
      if (p === c.a || p === c.b) continue;
      collideSegment(p, c.a.x, c.a.y, c.b.x, c.b.y, 0.03, pad, c.a, c.b);
    }
  }
  // Particle-particle circles (wheels, weights, balloons, beam ends).
  // Pairs joined by a live constraint never collide: a short axle or a
  // post wants its two particles close, and the push-apart would fight it.
  const linked = new Set();
  for (const c of world.constraints) {
    if (c.dead) continue;
    const i = world.particles.indexOf(c.a), j = world.particles.indexOf(c.b);
    if (i >= 0 && j >= 0) linked.add(i < j ? `${i}:${j}` : `${j}:${i}`);
  }
  const ps = world.particles;
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i];
    for (let j = i + 1; j < ps.length; j++) {
      if (linked.has(`${i}:${j}`)) continue;
      const b = ps[j];
      const wSum = a.invMass + b.invMass;
      if (wSum === 0) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const rr = a.radius + b.radius;
      const d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d, ny = dy / d;
      const push = (rr - d) / wSum;
      // Move the previous positions by the same push, or the correction
      // reads as velocity and the pair springs apart.
      a.x -= nx * push * a.invMass; a.y -= ny * push * a.invMass;
      a.px -= nx * push * a.invMass; a.py -= ny * push * a.invMass;
      b.x += nx * push * b.invMass; b.y += ny * push * b.invMass;
      b.px += nx * push * b.invMass; b.py += ny * push * b.invMass;
      // Momentum: a positional correction alone moves nothing — a ram
      // hitting a tower would only creep it. If the pair is approaching,
      // exchange velocity along the normal (a little bounce, e=0.1).
      const rvx = (a.x - a.px) - (b.x - b.px), rvy = (a.y - a.py) - (b.y - b.py);
      const rvn = rvx * nx + rvy * ny;
      if (rvn < 0) {
        const j = -(1 + 0.1) * rvn / wSum;
        a.px += j * a.invMass * nx; a.py += j * a.invMass * ny;
        b.px -= j * b.invMass * nx; b.py -= j * b.invMass * ny;
      }
      // A pair in contact with a MOVING particle is being pushed, not
      // creeping: mark the other side so the ground's resting friction
      // does not eat the velocity it is handed. (Keyed on absolute
      // velocity, not relative: once crate and cart move together the
      // relative velocity is ~0 and the flag would clear mid-push.)
      // A resting stack never trips it: its particles move ~0.03/step.
      if (Math.abs(a.x - a.px) > 0.05) b.pushed = true;
      if (Math.abs(b.x - b.px) > 0.05) a.pushed = true;
    }
  }
  for (const p of world.particles) {
    if (p.invMass === 0) continue;
    for (const g of world.grounds) {
      collideSegment(p, g.x1, g.y1, g.x2, g.y2, p.kind === 'wheel' ? 0.008 : 0.03);
    }
    for (const s of world.statics) {
      // Push out of the nearest face of the box.
      const left = s.x - p.radius, right = s.x + s.w + p.radius;
      const top = s.y - p.radius, bottom = s.y + s.h + p.radius;
      if (p.x > left && p.x < right && p.y > top && p.y < bottom) {
        const dl = p.x - left, dr = right - p.x, dt2 = p.y - top, db = bottom - p.y;
        const m = Math.min(dl, dr, dt2, db);
        // Push out of the nearest face; move the previous position too, so
        // the push does not read as velocity (same rule as collideSegment).
        // The face normal also gets the resting-friction response, so a
        // block parked on a platform stays parked.
        if (m === dt2) { const push = p.y - top; p.y = top; p.py -= push; surfaceResponse(p, 0, -1, 0.03); }
        else if (m === db) { const push = bottom - p.y; p.y = bottom; p.py += push; surfaceResponse(p, 0, 1, 0.03); }
        else if (m === dl) { const push = p.x - left; p.x = left; p.px -= push; surfaceResponse(p, -1, 0, 0.03); }
        else { const push = right - p.x; p.x = right; p.px += push; surfaceResponse(p, 1, 0, 0.03); }
        p.grounded = true;
      }
    }
  }
  // Safety net: nothing belongs under the floor. A segment push can leave a
  // particle below a ground line after that line's own pass; the next step's
  // integrate then takes the below-ground position as its previous one, so
  // the swept test never sees a crossing and the particle is lost for good.
  // Pull anything more than its radius under a ground line back up to it.
  for (const p of world.particles) {
    if (p.invMass === 0) continue;
    for (const g of world.grounds) {
      if (Math.abs(g.x2 - g.x1) < 4) continue; // walls are vertical
      const x0 = Math.min(g.x1, g.x2), x1 = Math.max(g.x1, g.x2);
      if (p.x < x0 - 4 || p.x > x1 + 4) continue;
      const t = (p.x - g.x1) / (g.x2 - g.x1);
      const lineY = g.y1 + (g.y2 - g.y1) * t;
      const under = p.y - lineY;
      if (under > p.radius + 1 && under < 200) {
        p.y = lineY - p.radius;
        if (p.py > p.y) p.py = p.y; // kill downward velocity
        p.grounded = true;
      }
    }
  }
}
export function stepWorld(world, iterations = 12) {
  applyForces(world);
  integrate(world);
  for (let i = 0; i < 2; i++) {
    solveConstraints(world, iterations);
    collideWorld(world);
  }
  world.time += DT;
  world.stepCount++;
}

// Count live constraints of a part (for break effects / HUD).
export function liveConstraints(world) {
  let n = 0;
  for (const c of world.constraints) if (!c.dead) n++;
  return n;
}
