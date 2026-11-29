// Deterministic screenshot scenes: ?shot=cover|tower|raft|free
// Each builds a scripted contraption on its level, runs the sim a fixed
// number of steps from a fixed seed, then freezes — so the screenshot the
// browser takes is the same every time.

import { makeWorld, stepWorld } from './physics.js';
import { makePartStore, buildPart } from './parts.js';
import { setupLevel } from './levels.js';
import { mulberry32 } from './random.js';

export const SHOTS = {
  cover: { level: 'cargo', steps: 400, title: 'Cargo Run — the cart hauls the crate to the flag' },
  tower: { level: 'tower', steps: 200, title: 'Tower Topple — the wrecking ball meets the tower' },
  raft: { level: 'raft', steps: 260, title: 'Balloon Raft — balloons hold the cargo above the pond' },
  free: { level: 'free', steps: 210, title: 'Free Play — a crane, a balloon and a very bad idea' },
};

export function buildShot(name) {
  const shot = SHOTS[name] || SHOTS.cover;
  const rng = mulberry32(20261129);
  const world = makeWorld();
  const store = makePartStore();
  const state = setupLevel(world, shot.level);
  state.levelBodies = state.crate ? [state.crate] : (state.tower || []);

  const B = (x1, y1, x2, y2) => buildPart(store, world, 'beam', x1, y1, x2, y2);
  const W = (x, y) => buildPart(store, world, 'wheel', x, y, x, y);
  const R = (x1, y1, x2, y2) => buildPart(store, world, 'rope', x1, y1, x2, y2);
  const Ba = (x, y) => buildPart(store, world, 'balloon', x, y, x, y);
  const T = (x, y, a) => buildPart(store, world, 'thruster', x, y, x, y, a);
  const Wt = (x, y) => buildPart(store, world, 'weight', x, y, x, y);
  const S = (x1, y1, x2, y2) => buildPart(store, world, 'spring', x1, y1, x2, y2);

  if (shot.level === 'cargo') {
    // A low-rider cart, built clear of the crate (crate spans x 282-318).
    // The chassis rides 14px above the crate's top so it clears it; a
    // vertical push-plate at the front shoves the crate's left face.
    // Axle posts are 35px: a radius-15 wheel must clear the chassis by
    // 21px (wheel + beam pad), or the constraint/collision fight launches it.
    B(60, 590, 85, 590);
    B(85, 590, 175, 590);
    B(175, 590, 200, 590);          // chassis, joints at the axle posts
    B(85, 590, 85, 625);           // axle posts
    B(175, 590, 175, 625);
    B(60, 590, 60, 535);           // mast
    B(60, 535, 130, 535);
    B(130, 535, 200, 535);          // top beam, joint in the middle
    S(60, 535, 200, 590);          // spring brace (a coil, not a solid bar)
    B(200, 590, 200, 632);          // push-plate bumper
    W(85, 625); W(175, 625);       // wheels (snap onto the axle drops)
    T(30, 580, 0);                 // thruster pushes right (behind the mast, clear of the spring's span)
    Ba(130, 490);                  // balloon lifts the frame's middle
  } else if (shot.level === 'tower') {
    // A battering ram: a wheeled cart with a scrap-iron weight bolted to
    // its front, driven by a thruster. It mounts the tower's platform and
    // plows through the base blocks so the tower comes down on itself.
    B(680, 600, 705, 600);
    B(705, 600, 795, 600);
    B(795, 600, 820, 600);          // chassis, joints at the axle posts
    B(705, 600, 705, 625);          // axle posts (25px — clears the wheels)
    B(795, 600, 795, 625);
    B(680, 600, 680, 545);          // mast
    B(680, 545, 760, 545);          // top beam
    Wt(835, 600);                   // the ram weight
    B(820, 600, 835, 600);          // bolt the weight to the chassis
    W(705, 625); W(795, 625);       // wheels
    T(695, 585, 0);                 // thruster pushes right (short weld to the rear corner, high enough that sag can't reach the ground or wedge the platform face)
    Ba(720, 480);                   // balloon steadies the frame
  } else if (shot.level === 'raft') {
    // A beam raft under the crate, four balloons, and two tether ropes to
    // the banks' mooring posts (level scenery, in setupLevel): the balloons
    // lift, the near-horizontal tethers cap the rise, so the raft bobs over
    // the pond instead of flying away or sinking. Cost 11 of 12.
    // All four balloons tie to the platform ends — never to the crate:
    // a balloon on the crate lifts it straight off the raft. The crate's
    // top corners sit high (y=561), so a balloon above the platform is
    // nearer to them than to the low platform ends (y=615) — these four
    // sit outboard of the crate, where the platform end is clearly nearest.
    B(560, 615, 720, 615);          // platform under the crate
    Ba(540, 560); Ba(740, 560); Ba(520, 520); Ba(760, 520);
    R(430, 612, 560, 615);          // tethers (snap onto the mooring anchors)
    R(850, 612, 720, 615);
  } else {
    // Free play: a crane on the junk pile, balloon + weight, spring catapult.
    // (No second balloon on the light diagonal beam: a lone balloon lifts a
    // 2-mass beam clean off the screen. The thruster sits 25px above the
    // crane leg's foot so its weld actually connects — a weld-less thruster
    // is a free rocket and flew to x=125611.)
    B(300, 640, 360, 420);
    B(520, 640, 360, 420);
    B(360, 420, 560, 420);
    B(300, 640, 520, 640);
    R(520, 420, 520, 520);
    Wt(520, 520);
    Ba(430, 340);
    T(300, 615, -0.3);           // thruster nudges the crane sideways (a steep up-left burn launches the whole crane)
    S(700, 640, 800, 560);
    W(340, 622); W(480, 622);
    B(820, 640, 900, 560);
  }

  // Thrust on while running, then run the fixed steps.
  for (const part of store.parts) {
    if (part.type === 'thruster') {
      const p = part.particles[0];
      p.thrust = 4800;
      p.thrustAngle = part.angle;
    }
  }
  // The free-play crane is a tall tippy frame: a full burn launches it.
  // Half thrust there keeps the wobble without the orbit.
  if (shot.level === 'free') {
    for (const part of store.parts) {
      if (part.type === 'thruster') part.particles[0].thrust = 2400;
    }
  }
  for (let i = 0; i < shot.steps; i++) {
    world.windGust = Math.sin(i * 0.02) * 6;
    stepWorld(world, 12);
  }
  // Freeze thrust (render shows the flame state via `running` flag instead).
  return { world, store, state, shot, rng, running: true };
}
