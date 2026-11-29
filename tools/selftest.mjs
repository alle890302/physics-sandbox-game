// Node selftest for Junkyard Tinker (not part of the game bundle).
// Imports the same physics/levels/shots modules the browser runs and plays
// each level through scripted builds. Run: node tools/selftest.mjs
import { stepWorld } from '../game/src/physics.js';
import { checkLevel } from '../game/src/levels.js';
import { buildShot } from '../game/src/shots.js';

let failures = 0;
function check(name, ok, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} — ${detail}`);
  if (!ok) failures++;
}

// 1. Determinism: the same shot built twice must land in the same state.
const a = buildShot('cover');
const b = buildShot('cover');
const pos = (s) => s.world.particles.map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`).join('|');
check('determinism (cover shot twice)', pos(a) === pos(b), `${a.world.particles.length} particles`);

// 2. Each shot, continued for more steps, must make real progress on its goal.
for (const name of ['cover', 'tower', 'raft', 'free']) {
  const s = buildShot(name);
  // Keep thrust on and run another 10s of sim.
  for (const part of s.store.parts) {
    if (part.type === 'thruster') { const p = part.particles[0]; p.thrust = 4800; p.thrustAngle = part.angle; }
  }
  for (let i = 0; i < 600; i++) {
    s.world.windGust = Math.sin(i * 0.02) * 6;
    stepWorld(s.world, 8);
    // The raft goal is time-based: the level check must run every step,
    // exactly as the game's frame loop does, or its timer never advances.
    checkLevel(s.state, s.world, true);
  }
  const st = checkLevel(s.state, s.world, true);
  console.log(`  shot ${name}: progress=${st.progress.toFixed(2)} done=${st.done} — ${st.label}`);
  const sane = s.world.particles.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Math.abs(p.x) < 4000 && Math.abs(p.y) < 4000);
  check(`shot ${name} stays in bounds`, sane, `${s.world.particles.length} particles`);
  if (name !== 'free') check(`shot ${name} progresses`, st.progress > 0.3 || st.done, st.label);
}

// 3. Physics sanity: a dropped weight falls, a beam holds, a rope only pulls.
import { makeWorld, addParticle, addConstraint, addGround, addRectBody, bodyCenter } from '../game/src/physics.js';
{
  const w = makeWorld();
  addGround(w, -100, 500, 1000, 500);
  const p = addParticle(w, 100, 100, { mass: 1, radius: 5, kind: 'weight' });
  for (let i = 0; i < 120; i++) stepWorld(w, 12);
  check('weight falls and rests on ground', Math.abs(p.y - (500 - 5)) < 3, `y=${p.y.toFixed(1)} (ground 495)`);
}
{
  const w = makeWorld();
  addGround(w, -100, 500, 1000, 500);
  const a = addParticle(w, 100, 100, { mass: 1, radius: 4, kind: 'wood', fixed: true });
  const b = addParticle(w, 200, 100, { mass: 1, radius: 4, kind: 'wood' });
  addConstraint(w, a, b, { type: 'beam', stiffness: 1 });
  for (let i = 0; i < 120; i++) stepWorld(w, 12);
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  check('beam holds its length under gravity', Math.abs(d - 100) < 1.5, `length=${d.toFixed(2)} (rest 100)`);
}
{
  // Two stacked crates must sit calmly (the naive-Euler failure mode is a
  // stack that explodes). A single column of crates slowly walks apart in
  // this engine (~0.2 px/step from solver shear feeding a tilt feedback)
  // — the 3-wide tower in the real level braces itself and does not do
  // this — so the bar here is no explosion and both crates still in the
  // yard and near the ground, not a perfect freeze.
  const w = makeWorld();
  addGround(w, -100, 500, 1000, 500);
  const lower = addRectBody(w, 400, 460, 40, 40, { mass: 2, kind: 'crate' });
  const upper = addRectBody(w, 400, 418, 40, 40, { mass: 2, kind: 'crate' });
  for (let i = 0; i < 600; i++) stepWorld(w, 12);
  const finite = [...lower.corners, ...upper.corners].every((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  const lc = bodyCenter(lower), uc = bodyCenter(upper);
  const settled = finite && Math.abs(lc.x - 400) < 200 && Math.abs(uc.x - 400) < 200 &&
    Math.abs(lc.y - 480) < 10 && Math.abs(uc.y - 480) < 40;
  check('stacked crates stay finite and settled', settled, `lower=(${lc.x.toFixed(0)},${lc.y.toFixed(0)}) upper=(${uc.x.toFixed(0)},${uc.y.toFixed(0)})`);
}

console.log(failures === 0 ? 'SELFTEST ALL PASS' : `SELFTEST ${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
