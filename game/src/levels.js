// Levels: the junkyard's four yards. Each level builds its own ground,
// static scenery and goal objects into a fresh world, and exposes a
// `check` that reports progress and a win. Free Play has no goal.

import { addGround, addStaticBox, addParticle, bodyCenter, bodyDisplacement } from './physics.js';
import { buildCrate } from './parts.js';

export const LEVELS = [
  {
    id: 'cargo',
    name: '1 · Cargo Run',
    short: 'Cargo Run',
    budget: 16,
    objective: 'Haul the crate to the green flag. Build a cart, a pusher, a catapult — anything that moves it.',
    hint: 'Wheels roll, thrusters push. A beam ramp over the hill helps more than raw speed.',
    wind: 18,
  },
  {
    id: 'tower',
    name: '2 · Tower Topple',
    short: 'Tower Topple',
    budget: 16,
    objective: 'Knock the scrap tower down. 6 of 9 blocks must fall or slide off their perch.',
    hint: 'A rope + weight makes a wrecking ball. Swing it from a tall beam frame.',
    wind: 8,
  },
  {
    id: 'raft',
    name: '3 · Balloon Raft',
    short: 'Balloon Raft',
    budget: 12,
    objective: 'Keep the cargo crate afloat above the water for 10 seconds. Balloons lift, beams spread the load.',
    hint: 'Tie balloons straight to the crate, or tether a beam raft to the banks with ropes. A bare crate sinks.',
    wind: 26,
  },
  {
    id: 'free',
    name: '4 · Free Play',
    short: 'Free Play',
    budget: 999,
    objective: 'The whole yard, no budget, no goal. Build the wildest machine you can and break it.',
    hint: 'Try a crane: tall beam frame, rope, weight — then cut the rope with a reset.',
    wind: 14,
  },
];

const W = 1280, GROUND_Y = 640;

// Ground profile per level: a list of segments the engine collides with.
export function setupLevel(world, levelId) {
  const level = LEVELS.find((l) => l.id === levelId) || LEVELS[0];
  world.wind = level.wind;
  world.waterY = null;
  const state = { level, flag: null, tower: null, crate: null, crateStart: null, raftTime: 0, towerStart: [] };

  if (levelId === 'cargo') {
    addGround(world, -80, GROUND_Y, 520, GROUND_Y);
    addGround(world, 520, GROUND_Y, 640, GROUND_Y - 24); // the hill (24px: a thruster cart can climb it; 46px stalled it)
    addGround(world, 640, GROUND_Y - 24, 760, GROUND_Y - 24);
    addGround(world, 760, GROUND_Y - 24, 900, GROUND_Y);
    addGround(world, 900, GROUND_Y, 1360, GROUND_Y);
    addGround(world, -80, GROUND_Y, -80, 200); // left wall
    addGround(world, 1360, GROUND_Y, 1360, 200); // right wall
    // No scrap pile here: the cart starts at x 50-215 and a pile under it
    // would shove the frame at spawn. The flag:
    state.crate = buildCrate(world, 300, GROUND_Y - 18, 36, 36, 2.5);
    state.crateStart = bodyCenter(state.crate);
    state.flag = { x: 1150, y: GROUND_Y };
  } else if (levelId === 'tower') {
    addGround(world, -80, GROUND_Y, 1360, GROUND_Y);
    addGround(world, -80, GROUND_Y, -80, 200);
    addGround(world, 1360, GROUND_Y, 1360, 200);
    // The tower: 3x3 crates on a steel platform at the right.
    addStaticBox(world, 880, GROUND_Y - 14, 300, 14);
    state.tower = [];
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        const cx = 940 + col * 62;
        const cy = GROUND_Y - 14 - 19 - row * 38;
        const body = buildCrate(world, cx, cy, 36, 36, 2.2);
        state.tower.push(body);
        state.towerStart.push(bodyCenter(body));
      }
    }
    state.flag = { x: 1030, y: GROUND_Y - 14 };
  } else if (levelId === 'raft') {
    // A pond in the middle: ground dips, water sits in the dip.
    addGround(world, -80, GROUND_Y, 380, GROUND_Y);
    addGround(world, 380, GROUND_Y, 460, GROUND_Y + 70);
    addGround(world, 460, GROUND_Y + 70, 820, GROUND_Y + 70);
    addGround(world, 820, GROUND_Y + 70, 900, GROUND_Y);
    addGround(world, 900, GROUND_Y, 1360, GROUND_Y);
    addGround(world, -80, GROUND_Y, -80, 200);
    addGround(world, 1360, GROUND_Y, 1360, 200);
    world.waterY = GROUND_Y + 18;
    world.waterX0 = 400;
    world.waterX1 = 880;
    // Two mooring posts on the banks: fixed anchors a rope can tie to.
    addStaticBox(world, 418, GROUND_Y - 28, 24, 28);
    addStaticBox(world, 838, GROUND_Y - 28, 24, 28);
    addParticle(world, 430, GROUND_Y - 28, { mass: 1, radius: 3, kind: 'wood', fixed: true });
    addParticle(world, 850, GROUND_Y - 28, { mass: 1, radius: 3, kind: 'wood', fixed: true });
    state.crate = buildCrate(world, 640, GROUND_Y - 60, 38, 38, 2.5);
    state.crateStart = bodyCenter(state.crate);
    state.flag = { x: 640, y: GROUND_Y };
  } else {
    // Free play: flat yard with a junk pile and a high gantry to hang from.
    addGround(world, -80, GROUND_Y, 1360, GROUND_Y);
    addGround(world, -80, GROUND_Y, -80, 200);
    addGround(world, 1360, GROUND_Y, 1360, 200);
    addStaticBox(world, 180, GROUND_Y - 26, 150, 26);
    addStaticBox(world, 205, GROUND_Y - 52, 100, 26);
    addStaticBox(world, 230, GROUND_Y - 78, 50, 26);
    addStaticBox(world, 980, GROUND_Y - 26, 170, 26);
    addStaticBox(world, 1010, GROUND_Y - 52, 110, 26);
    state.crate = buildCrate(world, 640, GROUND_Y - 18, 36, 36, 2.5);
    state.crateStart = bodyCenter(state.crate);
  }
  return state;
}

// Progress check. Returns {done, progress (0..1), label}.
export function checkLevel(state, world, running) {
  const { level } = state;
  if (level.id === 'cargo') {
    const c = bodyCenter(state.crate);
    const d = Math.hypot(c.x - state.flag.x, c.y - (state.flag.y - 18));
    const total = Math.hypot(state.crateStart.x - state.flag.x, 0);
    const moved = Math.max(0, c.x - state.crateStart.x);
    const progress = Math.min(1, moved / Math.max(1, total - 40));
    return {
      done: d < 52,
      progress,
      label: d < 52 ? 'CARGO DELIVERED!' : `Cargo ${Math.round(moved)}px of ${Math.round(total - 40)}px to the flag`,
    };
  }
  if (level.id === 'tower') {
    let fallen = 0;
    for (let i = 0; i < state.tower.length; i++) {
      if (bodyDisplacement(state.tower[i], state.towerStart[i].x, state.towerStart[i].y) > 55) fallen++;
    }
    return {
      done: fallen >= 6,
      progress: fallen / 6,
      label: fallen >= 6 ? 'TOWER DOWN!' : `${fallen} of 6 blocks toppled`,
    };
  }
  if (level.id === 'raft') {
    const c = bodyCenter(state.crate);
    const afloat = c.y < world.waterY + 6;
    if (running && afloat) state.raftTime += 1 / 60;
    else if (running) state.raftTime = Math.max(0, state.raftTime - 1 / 30);
    return {
      done: state.raftTime >= 10,
      progress: Math.min(1, state.raftTime / 10),
      label: state.raftTime >= 10 ? 'RAFT HELD — 10 SECONDS!' : afloat
        ? `Afloat — hold ${state.raftTime.toFixed(1)}s / 10s`
        : 'Crate is in the drink! Lift it out with balloons.',
    };
  }
  return { done: false, progress: 0, label: 'Free Play — no goal, just build.' };
}
