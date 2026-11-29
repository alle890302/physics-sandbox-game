// Junkyard Tinker — main loop, HUD and level wiring.
// The world is a fixed 1280x720 stage; the toolbar and header are DOM so
// they stay crisp in screenshots, the yard itself is one canvas.

import { makeWorld, stepWorld, DT } from './physics.js';
import { makePartStore, buildPart, removePart, partCost, PART_DEFS, PART_ORDER } from './parts.js';
import { LEVELS, setupLevel, checkLevel } from './levels.js';
import { makeTextures, makeScenery, drawSky, drawGround, drawWater, drawStatics, drawParts, drawFlag, drawWind, drawBanner, drawModeBadge, makeFx, spawnDust, spawnSparks, spawnSplash, stepFx, drawFx, VIEW_W, VIEW_H } from './render.js';
import { makeInput, attachInput, drawGhost, snapToGrid } from './input.js';
import { buildShot } from './shots.js';
import { mulberry32 } from './random.js';

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const selftest = params.get('selftest') === '1';
const startLevel = params.get('level') || 'cargo';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const textures = makeTextures(1234);
const scenery = makeScenery(99);

const game = {
  world: null, store: null, levelState: null, level: LEVELS[0],
  running: false, won: false, winAt: 0, time: 0,
  fx: makeFx(), fxRng: mulberry32(555),
  input: makeInput(),
  toast: '', toastAt: 0,
  lastPlaced: null,
  hoverPart: null,
  shotMode: false,
};

function el(id) { return document.getElementById(id); }

// ---- level loading ---------------------------------------------------------

function loadLevel(levelId) {
  const level = LEVELS.find((l) => l.id === levelId) || LEVELS[0];
  game.level = level;
  game.world = makeWorld();
  game.store = makePartStore();
  game.levelState = setupLevel(game.world, levelId);
  game.levelState.textures = textures;
  game.levelState.levelBodies = game.levelState.crate ? [game.levelState.crate] : (game.levelState.tower || []);
  game.running = false;
  game.won = false;
  game.time = 0;
  game.fx = makeFx();
  game.fxRng = mulberry32(555);
  game.lastPlaced = null;
  game.hoverPart = null;
  game.shotMode = false;
  // Wind gusts breathe slowly.
  game.world.wind = level.wind;
  renderHud();
  setObjective(level.objective);
}

function setObjective(text) {
  el('objective').textContent = text;
  el('hint').textContent = game.level.hint;
}

function toast(msg) {
  game.toast = msg; game.toastAt = performance.now();
  el('toast').textContent = msg;
  el('toast').style.opacity = '1';
  setTimeout(() => { el('toast').style.opacity = '0'; }, 2600);
}

// ---- toolbar ---------------------------------------------------------------

function buildToolbar() {
  const bar = el('toolbar');
  bar.innerHTML = '';
  for (const type of PART_ORDER) {
    const def = PART_DEFS[type];
    const b = document.createElement('button');
    b.className = 'part-btn';
    b.dataset.part = type;
    b.innerHTML = `<span class="picon">${partIcon(type)}</span><span class="pname">${def.name}</span><span class="pmeta">key ${def.key} · cost ${def.cost}</span>`;
    b.title = def.desc;
    b.addEventListener('click', () => selectPart(type));
    bar.appendChild(b);
  }
  const help = document.createElement('div');
  help.className = 'tb-help';
  help.innerHTML = 'Drag on the yard to place.<br>Space run / pause · R reset<br>Q / E aim thruster · G snap<br>Del removes the part<br>under your mouse.';
  bar.appendChild(help);
}

function partIcon(type) {
  const icons = {
    beam: '<svg viewBox="0 0 40 20"><rect x="2" y="6" width="36" height="8" rx="2" fill="#c08a4a" stroke="#5a3a18" stroke-width="1.5"/><circle cx="7" cy="10" r="1.8" fill="#3c3f45"/><circle cx="33" cy="10" r="1.8" fill="#3c3f45"/></svg>',
    wheel: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="#2c2f34" stroke="#9aa0a8" stroke-width="2"/><circle cx="12" cy="12" r="2.5" fill="#c9a227"/><path d="M12 3v18M3 12h18" stroke="#9aa0a8" stroke-width="1.6"/></svg>',
    rope: '<svg viewBox="0 0 40 20"><path d="M2 6 Q10 16 20 10 T38 12" fill="none" stroke="#c9a86a" stroke-width="3" stroke-linecap="round"/><path d="M2 6 Q10 16 20 10 T38 12" fill="none" stroke="#5a3a18" stroke-width="1" stroke-dasharray="3 4"/></svg>',
    balloon: '<svg viewBox="0 0 24 24"><circle cx="12" cy="9" r="7.5" fill="#d95f4b" stroke="#7a2a1e" stroke-width="1.4"/><path d="M12 16.5 L12 21" stroke="#7a4a22" stroke-width="1.6"/><rect x="10.6" y="20.4" width="2.8" height="2.4" fill="#7a4a22"/></svg>',
    thruster: '<svg viewBox="0 0 40 20"><path d="M2 10 L14 4 L14 16 Z" fill="#ff7a1e"/><circle cx="22" cy="10" r="6.5" fill="#3a3f46" stroke="#e08a2e" stroke-width="2"/><path d="M26 6 L36 10 L26 14 Z" fill="#e08a2e"/></svg>',
    weight: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="#5b6068" stroke="#2c2f34" stroke-width="2"/><circle cx="9" cy="9" r="2.4" fill="#c7ccd2"/></svg>',
    spring: '<svg viewBox="0 0 40 20"><path d="M2 10 L8 10 L11 4 L17 16 L23 4 L29 16 L32 10 L38 10" fill="none" stroke="#7fae9c" stroke-width="2.6" stroke-linecap="round"/></svg>',
  };
  return icons[type] || '';
}

function selectPart(type) {
  game.input.selectedPart = type;
  for (const b of document.querySelectorAll('.part-btn')) {
    b.classList.toggle('active', b.dataset.part === type);
  }
  el('sel-part').textContent = PART_DEFS[type].name;
}

// ---- HUD --------------------------------------------------------------------

function renderHud() {
  for (const l of LEVELS) {
    const b = el('tab-' + l.id);
    if (b) b.classList.toggle('active', l.id === game.level.id);
  }
  el('level-name').textContent = game.level.name;
  el('budget').textContent = game.level.budget >= 999 ? '∞' : String(game.level.budget);
  el('run-btn').textContent = game.running ? '❚❚ Pause (Space)' : '▶ Run (Space)';
  selectPart(game.input.selectedPart);
}

function updateHud() {
  const used = partCost(game.store);
  el('used').textContent = String(used);
  const status = checkLevel(game.levelState, game.world, game.running);
  el('progress-fill').style.width = `${Math.round(status.progress * 100)}%`;
  el('progress-label').textContent = status.label;
  el('timer').textContent = `⏱ ${game.time.toFixed(1)}s`;
  el('wind-label').textContent = `Wind ${game.world.wind >= 0 ? '→' : '←'} ${Math.abs(Math.round(game.world.wind + game.world.windGust))}`;
  return status;
}

// ---- game actions (called by input.js) --------------------------------------

game.onSelectPart = (type) => selectPart(type);

game.onRunToggle = () => {
  if (game.shotMode) return;
  game.running = !game.running;
  if (game.running && game.won) { game.won = false; }
  renderHud();
};

game.onReset = () => { loadLevel(game.level.id); toast('Yard reset — build again.'); };

game.onSnapToggle = (on) => toast(on ? 'Grid snap ON' : 'Grid snap OFF — free placement');

game.onAim = () => { /* angle stored on input; used at placement */ };

game.onNudge = (dx, dy) => {
  if (!game.lastPlaced || game.running) return;
  const shared = new Set();
  for (const c of game.world.constraints) {
    if (c.dead) continue;
    for (const part of game.store.parts) {
      if (part === game.lastPlaced) continue;
      if (part.constraints.includes(c)) { shared.add(c.a); shared.add(c.b); }
    }
  }
  for (const p of game.lastPlaced.particles) {
    if (!shared.has(p) && p.invMass > 0) { p.x += dx; p.y += dy; p.px += dx; p.py += dy; }
  }
};

game.onPress = (x, y) => {
  // Remember what is under the cursor for delete.
  game.hoverPart = partAt(x, y);
};

game.onHover = (x, y) => {
  game.hoverPart = partAt(x, y);
  canvas.style.cursor = game.hoverPart ? 'pointer' : 'crosshair';
};

game.onRelease = (x1, y1, x2, y2, dragged) => {
  if (game.running || game.shotMode) return;
  const type = game.input.selectedPart;
  const def = PART_DEFS[type];
  const dragTypes = ['beam', 'rope', 'spring'];
  if (dragTypes.includes(type) && !dragged) return; // drag parts need a drag
  if (!dragTypes.includes(type) && dragged) { x2 = x1; y2 = y1; } // click parts use the press point
  if (partCost(game.store) + def.cost > game.level.budget) {
    toast(`Budget full (${game.level.budget} parts) — delete something first.`);
    return;
  }
  const part = buildPart(game.store, game.world, type, x1, y1, x2, y2, game.input.thrusterAngle);
  if (!part) { toast('Too short — drag a little further.'); return; }
  game.lastPlaced = part;
  updateHud();
};

game.onDeleteHover = () => {
  if (game.running || !game.hoverPart) return;
  removePart(game.store, game.world, game.hoverPart);
  game.hoverPart = null;
  if (game.lastPlaced === game.hoverPart) game.lastPlaced = null;
  updateHud();
};

function partAt(x, y) {
  let best = null, bestD = 22;
  for (const part of game.store.parts) {
    for (const p of part.particles) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { best = part; bestD = d; }
    }
  }
  return best;
}

// Right-click deletes the part under the cursor.
canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  const r = canvas.getBoundingClientRect();
  const x = (e.clientX - r.left) * (1280 / r.width);
  const y = (e.clientY - r.top) * (720 / r.height);
  const part = partAt(x, y);
  if (part && !game.running) { removePart(game.store, game.world, part); updateHud(); toast('Part removed.'); }
});

// ---- level tabs --------------------------------------------------------------

for (const l of LEVELS) {
  const b = el('tab-' + l.id);
  if (b) b.addEventListener('click', () => { loadLevel(l.id); });
}
el('run-btn').addEventListener('click', () => game.onRunToggle());
el('reset-btn').addEventListener('click', () => game.onReset());

// ---- simulation + effects ----------------------------------------------------

function detectImpacts(prevVy) {
  const rng = game.fxRng;
  for (const p of game.world.particles) {
    const vy = p.y - p.py; // px per step; ~16 px/step at terminal fall
    const was = prevVy.get(p) || 0;
    if (p.grounded && was > 3.5 && vy > -1) {
      spawnDust(game.fx, p.x, p.y - p.radius, 3, rng);
    }
    prevVy.set(p, vy);
  }
  // Water entry splashes.
  for (const p of game.world.particles) {
    if (game.world.waterY === null) continue;
    if (p.x < game.world.waterX0 || p.x > game.world.waterX1) continue;
    const wasAbove = (p._wy ?? p.y) <= game.world.waterY;
    if (wasAbove && p.y > game.world.waterY && (p.y - p.py) > 2) {
      spawnSplash(game.fx, p.x, game.world.waterY, 4, rng);
    }
    p._wy = p.y;
  }
}

function detectBreaks(before) {
  const rng = game.fxRng;
  for (const c of game.world.constraints) {
    if (c.dead && !before.has(c)) {
      const mx = (c.a.x + c.b.x) / 2, my = (c.a.y + c.b.y) / 2;
      spawnSparks(game.fx, mx, my, 10, rng);
      toast('A beam snapped! Rebuild it stronger — or shorter.');
    }
  }
}

// ---- frame -------------------------------------------------------------------

let lastT = 0;
const prevVy = new Map();

function frame(t) {
  const dt = Math.min(0.05, (t - lastT) / 1000 || 0.016);
  lastT = t;
  const world = game.world;
  // Wind breathes.
  world.windGust = Math.sin(world.time * 0.35) * 6;
  // Thrusters burn only while running.
  for (const part of game.store.parts) {
    if (part.type !== 'thruster') continue;
    const p = part.particles[0];
    p.thrust = game.running ? 4800 : 0;
    p.thrustAngle = part.angle;
  }
  if (game.running) {
    const before = new Set(game.world.constraints.filter((c) => c.dead));
    stepWorld(world, 12);
    game.time += DT;
    detectImpacts(prevVy);
    detectBreaks(before);
    stepFx(game.fx, DT);
    const status = updateHud();
    if (status.done && !game.won) {
      game.won = true;
      game.winAt = game.time;
      const c = game.levelState.crate ? { x: game.levelState.crate.corners[0].x, y: game.levelState.crate.corners[0].y } : { x: 640, y: 300 };
      spawnDust(game.fx, c.x, c.y, 24, game.fxRng);
      spawnSparks(game.fx, c.x, c.y - 20, 16, game.fxRng);
    }
  }
  draw(t / 1000);
  if (!game.shotMode) requestAnimationFrame(frame);
}

function draw(time) {
  const world = game.world;
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  drawSky(ctx, time, world.wind + world.windGust, scenery);
  drawGround(ctx, world);
  drawWater(ctx, world, time);
  drawStatics(ctx, world, textures);
  drawFlag(ctx, game.levelState.flag, time);
  drawParts(ctx, world, game.store, game.levelState, time, game.running);
  drawFx(ctx, game.fx);
  drawWind(ctx, world.wind + world.windGust, time);
  drawModeBadge(ctx, game.running, false);
  // Hover highlight in build mode.
  if (!game.running && game.hoverPart) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,220,90,0.9)'; ctx.lineWidth = 2; ctx.setLineDash([5, 4]);
    for (const p of game.hoverPart.particles) {
      ctx.beginPath(); ctx.arc(p.x, p.y, (p.radius || 6) + 7, 0, 7); ctx.stroke();
    }
    ctx.restore();
  }
  drawGhost(ctx, game.input, game);
  if (game.won) {
    const status = checkLevel(game.levelState, world, false);
    drawBanner(ctx, status.label, 'Nice build! Try the next level — or break it and build better.');
  }
  // Shot caption: the scene name, drawn small, bottom-left.
  if (game.shotMode) {
    ctx.save();
    ctx.fillStyle = 'rgba(20,16,12,0.75)';
    ctx.fillRect(16, VIEW_H - 40, 470, 26);
    ctx.fillStyle = '#f5e9d0'; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(game.shotTitle || '', 26, VIEW_H - 22);
    ctx.restore();
  }
}

// ---- boot ---------------------------------------------------------------------

buildToolbar();
attachInput(canvas, game.input, game);

if (selftest) {
  runBrowserSelftest();
} else if (shotName) {
  const shot = buildShot(shotName);
  game.world = shot.world;
  game.store = shot.store;
  game.levelState = shot.state;
  game.levelState.textures = textures;
  game.level = shot.state.level;
  game.running = true; // flame + motion cues render as "running"
  game.shotMode = true;
  game.shotTitle = shot.shot.title;
  // Show the scripted parts in the HUD.
  renderHud();
  updateHud();
  document.title = 'Junkyard Tinker — ' + shot.shot.title;
  draw(4); // one frozen frame at ~4s of sim
} else {
  loadLevel(startLevel);
  requestAnimationFrame(frame);
}

// ---- browser selftest (?selftest=1) -------------------------------------------
// Scripted play-throughs through the real game code: place parts, run, check
// the goal. Writes SELFTEST PASS/FAIL into the title and the page.

function runBrowserSelftest() {
  const out = [];
  function scenario(name, steps, check) {
    const shot = buildShot(name);
    game.world = shot.world;
    game.store = shot.store;
    game.levelState = shot.state;
    game.levelState.textures = textures;
    game.level = shot.state.level;
    for (const part of shot.store.parts) {
      if (part.type === 'thruster') { const p = part.particles[0]; p.thrust = 4800; p.thrustAngle = part.angle; }
    }
    for (let i = 0; i < steps; i++) {
      game.world.windGust = Math.sin(i * 0.02) * 6;
      stepWorld(game.world, 12);
      // The raft goal is time-based: run the level check every step, exactly
      // as the game's frame loop does, or its timer never advances.
      checkLevel(game.levelState, game.world, true);
    }
    const status = checkLevel(game.levelState, game.world, true);
    out.push(`${name}: ${check(status) ? 'PASS' : 'FAIL'} — ${status.label}`);
    return check(status);
  }
  const cargoOk = scenario('cover', 900, (st) => st.progress > 0.5 || st.done);
  const towerOk = scenario('tower', 900, (st) => st.progress >= 0.66 || st.done);
  const raftOk = scenario('raft', 900, (st) => st.progress > 0.3 || st.done);
  const allOk = cargoOk && towerOk && raftOk;
  const text = `SELFTEST ${allOk ? 'PASS' : 'FAIL'} :: ${out.join(' | ')}`;
  document.title = text;
  const pre = document.createElement('pre');
  pre.id = 'selftest';
  pre.textContent = text;
  document.body.appendChild(pre);
  draw(4);
}
