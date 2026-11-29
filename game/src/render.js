// Rendering: the junkyard stage. Everything is drawn from procedural
// textures (wood grain, rusted metal, rope, balloon canvas) made once from a
// seeded rng, so every run of a shot looks the same. No images, no network.

import { mulberry32 } from './random.js';
import { bodyCenter } from './physics.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const GROUND_Y = 640;

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// ---- procedural textures --------------------------------------------------

function woodTexture(rng) {
  const c = canvas(128, 32), g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 32);
  grad.addColorStop(0, '#c08a4a'); grad.addColorStop(0.5, '#a9743a'); grad.addColorStop(1, '#8f5f2e');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 32);
  g.strokeStyle = 'rgba(70,40,10,0.35)'; g.lineWidth = 1;
  for (let i = 0; i < 7; i++) {
    const y = 3 + rng() * 26;
    g.beginPath(); g.moveTo(0, y);
    for (let x = 0; x <= 128; x += 16) g.lineTo(x, y + Math.sin(x * 0.11 + i) * 1.6 + (rng() - 0.5) * 1.5);
    g.stroke();
  }
  g.fillStyle = 'rgba(60,32,8,0.5)';
  for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(rng() * 128, rng() * 32, 1.6 + rng() * 1.4, 0, 7); g.fill(); }
  g.strokeStyle = 'rgba(255,220,160,0.25)'; g.lineWidth = 2;
  g.strokeRect(1, 1, 126, 30);
  return c;
}

function metalTexture(rng) {
  const c = canvas(96, 96), g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 96, 96);
  grad.addColorStop(0, '#7d838c'); grad.addColorStop(0.5, '#5b6068'); grad.addColorStop(1, '#43474d');
  g.fillStyle = grad; g.fillRect(0, 0, 96, 96);
  for (let i = 0; i < 260; i++) {
    const r = rng();
    g.fillStyle = r < 0.5 ? `rgba(150,80,30,${0.12 + rng() * 0.3})` : `rgba(20,22,26,${0.1 + rng() * 0.25})`;
    g.beginPath(); g.arc(rng() * 96, rng() * 96, 0.8 + rng() * 2.6, 0, 7); g.fill();
  }
  g.strokeStyle = 'rgba(255,255,255,0.14)'; g.lineWidth = 2; g.strokeRect(2, 2, 92, 92);
  g.fillStyle = 'rgba(0,0,0,0.35)';
  for (const [x, y] of [[10, 10], [86, 10], [10, 86], [86, 86]]) { g.beginPath(); g.arc(x, y, 3.4, 0, 7); g.fill(); }
  return c;
}

function balloonTexture(rng, base) {
  const c = canvas(128, 128), g = c.getContext('2d');
  const grad = g.createRadialGradient(46, 40, 8, 64, 64, 92);
  grad.addColorStop(0, '#ffffff'); grad.addColorStop(0.25, base); grad.addColorStop(1, shade(base, -38));
  g.fillStyle = grad; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.22)'; g.lineWidth = 2;
  for (let i = -2; i <= 2; i++) {
    g.beginPath(); g.moveTo(64 + i * 22, 4); g.quadraticCurveTo(64 + i * 30, 64, 64 + i * 10, 124); g.stroke();
  }
  g.fillStyle = 'rgba(255,255,255,0.5)';
  g.beginPath(); g.ellipse(44, 34, 14, 9, -0.6, 0, 7); g.fill();
  return c;
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt));
  const b = Math.max(0, Math.min(255, (n & 255) + amt));
  return `rgb(${r},${g},${b})`;
}

export function makeTextures(seed = 1234) {
  const rng = mulberry32(seed);
  return {
    wood: woodTexture(rng),
    metal: metalTexture(rng),
    balloonRed: balloonTexture(rng, '#d95f4b'),
    balloonBlue: balloonTexture(rng, '#4b7fd9'),
    balloonYellow: balloonTexture(rng, '#e0b13c'),
    rng,
  };
}

// ---- background -----------------------------------------------------------

function makeSkyline(rng, count, w, baseY, hMin, hMax, color) {
  const items = [];
  for (let i = 0; i < count; i++) {
    const wdt = 30 + rng() * 90;
    const h = hMin + rng() * (hMax - hMin);
    items.push({ x: rng() * w, w: wdt, h, color, crane: rng() < 0.3 });
  }
  return items;
}

export function makeScenery(seed = 99) {
  const rng = mulberry32(seed);
  return {
    far: makeSkyline(rng, 14, VIEW_W, 560, 60, 170, '#8a6f5c'),
    near: makeSkyline(rng, 10, VIEW_W, 600, 30, 90, '#6b5344'),
    clouds: Array.from({ length: 7 }, () => ({ x: rng() * VIEW_W, y: 40 + rng() * 130, s: 0.7 + rng() * 1.1, v: 4 + rng() * 7 })),
    birds: Array.from({ length: 5 }, () => ({ x: rng() * VIEW_W, y: 60 + rng() * 120, p: rng() * 6 })),
  };
}

export function drawSky(ctx, time, wind, scenery) {
  const sky = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  sky.addColorStop(0, '#f7c873'); sky.addColorStop(0.45, '#f2a35e'); sky.addColorStop(0.75, '#c97e52'); sky.addColorStop(1, '#8a5a44');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Low warm sun.
  const sg = ctx.createRadialGradient(1060, 150, 10, 1060, 150, 190);
  sg.addColorStop(0, 'rgba(255,240,190,0.95)'); sg.addColorStop(0.35, 'rgba(255,210,130,0.55)'); sg.addColorStop(1, 'rgba(255,210,130,0)');
  ctx.fillStyle = sg; ctx.fillRect(850, -40, 420, 380);
  ctx.fillStyle = '#ffedbb'; ctx.beginPath(); ctx.arc(1060, 150, 42, 0, 7); ctx.fill();
  // Clouds drift with the wind.
  ctx.fillStyle = 'rgba(255,235,205,0.75)';
  for (const cl of scenery.clouds) {
    const x = ((cl.x + time * cl.v * (1 + wind * 0.02)) % (VIEW_W + 200)) - 100;
    ctx.beginPath();
    ctx.ellipse(x, cl.y, 52 * cl.s, 15 * cl.s, 0, 0, 7);
    ctx.ellipse(x + 34 * cl.s, cl.y + 6, 36 * cl.s, 12 * cl.s, 0, 0, 7);
    ctx.ellipse(x - 36 * cl.s, cl.y + 7, 30 * cl.s, 10 * cl.s, 0, 0, 7);
    ctx.fill();
  }
  // Birds.
  ctx.strokeStyle = 'rgba(60,35,20,0.7)'; ctx.lineWidth = 2;
  for (const b of scenery.birds) {
    const x = ((b.x + time * 12) % (VIEW_W + 60)) - 30;
    const flap = Math.sin(time * 6 + b.p) * 4;
    ctx.beginPath(); ctx.moveTo(x - 8, b.y + flap); ctx.quadraticCurveTo(x, b.y - 3, x + 8, b.y + flap); ctx.stroke();
  }
  // Parallax junk silhouettes.
  for (const layer of [scenery.far, scenery.near]) {
    for (const it of layer) {
      ctx.fillStyle = it.color;
      ctx.globalAlpha = layer === scenery.far ? 0.5 : 0.75;
      ctx.fillRect(it.x, 620 - it.h, it.w, it.h);
      if (it.crane) {
        ctx.fillRect(it.x + it.w * 0.4, 620 - it.h - 46, 8, 46);
        ctx.fillRect(it.x, 620 - it.h - 46, it.w + 60, 7);
        ctx.beginPath(); ctx.moveTo(it.x + it.w + 60, 620 - it.h - 39); ctx.lineTo(it.x + it.w + 60, 620 - it.h - 8); ctx.lineTo(it.x + it.w + 44, 620 - it.h - 8); ctx.closePath(); ctx.fill();
      }
      // A few windows.
      ctx.fillStyle = 'rgba(255,220,150,0.5)';
      for (let wy = 620 - it.h + 12; wy < 600; wy += 22) {
        for (let wx = it.x + 8; wx < it.x + it.w - 8; wx += 20) {
          if (((wx * 7 + wy * 13) % 5) < 2) ctx.fillRect(wx, wy, 8, 10);
        }
      }
    }
    ctx.globalAlpha = 1;
  }
}

// ---- ground, water, statics ----------------------------------------------

export function drawGround(ctx, world) {
  // Dirt below every ground segment.
  ctx.fillStyle = '#6d4a2f';
  ctx.beginPath();
  ctx.moveTo(-80, VIEW_H + 40);
  for (const g of world.grounds) {
    ctx.lineTo(g.x1, g.y1);
    ctx.lineTo(g.x2, g.y2);
  }
  ctx.lineTo(1360, VIEW_H + 40);
  ctx.closePath(); ctx.fill();
  // Grassy top edge + pebbles.
  ctx.strokeStyle = '#7fae5a'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  for (const g of world.grounds) {
    ctx.beginPath(); ctx.moveTo(g.x1, g.y1); ctx.lineTo(g.x2, g.y2); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(40,22,8,0.5)';
  const rng = mulberry32(7);
  for (let i = 0; i < 90; i++) {
    const x = rng() * VIEW_W;
    const y = GROUND_Y + 12 + rng() * 60;
    ctx.beginPath(); ctx.arc(x, y, 1.5 + rng() * 3, 0, 7); ctx.fill();
  }
}

export function drawWater(ctx, world, time) {
  if (world.waterY === null) return;
  const y = world.waterY;
  const grad = ctx.createLinearGradient(0, y, 0, y + 120);
  grad.addColorStop(0, 'rgba(64,140,190,0.85)'); grad.addColorStop(1, 'rgba(20,70,120,0.9)');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.moveTo(world.waterX0, y);
  for (let x = world.waterX0; x <= world.waterX1; x += 12) {
    ctx.lineTo(x, y + Math.sin(x * 0.03 + time * 2.2) * 4);
  }
  ctx.lineTo(world.waterX1, y + 130); ctx.lineTo(world.waterX0, y + 130); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = world.waterX0; x <= world.waterX1; x += 12) {
    const yy = y + Math.sin(x * 0.03 + time * 2.2) * 4;
    if (x === world.waterX0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
  }
  ctx.stroke();
}

export function drawStatics(ctx, world, textures) {
  for (const s of world.statics) {
    const pat = ctx.createPattern(textures.metal, 'repeat');
    ctx.fillStyle = pat || '#5b6068';
    ctx.fillRect(s.x, s.y, s.w, s.h);
    ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 2; ctx.strokeRect(s.x + 1, s.y + 1, s.w - 2, s.h - 2);
  }
}

// ---- parts ----------------------------------------------------------------

function drawBeam(ctx, a, b, textures, strain, broken) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  const ang = Math.atan2(dy, dx);
  ctx.save();
  ctx.translate(a.x, a.y); ctx.rotate(ang);
  ctx.fillStyle = ctx.createPattern(textures.wood, 'repeat');
  ctx.fillRect(0, -6, len, 12);
  ctx.strokeStyle = 'rgba(50,28,8,0.6)'; ctx.lineWidth = 1.5; ctx.strokeRect(0, -6, len, 12);
  // Bolts at both ends.
  ctx.fillStyle = '#3c3f45';
  ctx.beginPath(); ctx.arc(5, 0, 2.6, 0, 7); ctx.arc(len - 5, 0, 2.6, 0, 7); ctx.fill();
  // Stress glow: a strained beam heats up.
  if (strain > 0.08) {
    ctx.fillStyle = `rgba(255,60,20,${Math.min(0.55, strain * 2.2)})`;
    ctx.fillRect(0, -6, len, 12);
  }
  ctx.restore();
  if (broken) {
    ctx.fillStyle = 'rgba(255,80,30,0.9)';
    ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('SNAP!', (a.x + b.x) / 2, (a.y + b.y) / 2 - 12);
  }
}

function drawRope(ctx, pts) {
  ctx.strokeStyle = '#c9a86a'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(90,60,20,0.6)'; ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();
}

function drawSpring(ctx, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  const ang = Math.atan2(dy, dx);
  const nx = -dy / (len || 1), ny = dx / (len || 1);
  ctx.strokeStyle = '#7fae9c'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath();
  const coils = 7;
  for (let i = 0; i <= coils * 2; i++) {
    const t = i / (coils * 2);
    const off = (i % 2 === 0 ? 0 : 9) * (i === 0 || i === coils * 2 ? 0 : 1);
    const x = a.x + dx * t + nx * off, y = a.y + dy * t + ny * off;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

function drawWheel(ctx, p, time) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.fillStyle = '#2c2f34';
  ctx.beginPath(); ctx.arc(0, 0, p.radius, 0, 7); ctx.fill();
  ctx.strokeStyle = '#565b63'; ctx.lineWidth = 3; ctx.stroke();
  // Spokes rotate with travel speed.
  const vx = p.x - p.px;
  const rot = (p.spin || 0) + vx * 0.02;
  p.spin = rot;
  ctx.rotate(rot);
  ctx.strokeStyle = '#9aa0a8'; ctx.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(11, 0); ctx.stroke(); ctx.rotate(Math.PI / 2);
  }
  ctx.fillStyle = '#c9a227'; ctx.beginPath(); ctx.arc(0, 0, 4, 0, 7); ctx.fill();
  ctx.restore();
}

function drawBalloon(ctx, p, textures, idx) {
  const tex = [textures.balloonRed, textures.balloonBlue, textures.balloonYellow][idx % 3];
  ctx.save();
  ctx.translate(p.x, p.y);
  const sway = Math.sin((p.x + p.y) * 0.02) * 0.04;
  ctx.rotate(sway);
  ctx.drawImage(tex, -26, -30, 52, 52);
  ctx.fillStyle = '#7a4a22';
  ctx.fillRect(-2, 20, 4, 6);
  ctx.restore();
}

function drawThruster(ctx, p, time, running) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.thrustAngle || 0);
  // Flame when running.
  if (running) {
    const flick = 14 + Math.sin(time * 42) * 5; // deterministic flicker via time
    const grad = ctx.createLinearGradient(-8, 0, -8 - flick - 16, 0);
    grad.addColorStop(0, 'rgba(255,220,90,0.95)'); grad.addColorStop(0.5, 'rgba(255,120,30,0.8)'); grad.addColorStop(1, 'rgba(255,60,10,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.moveTo(-8, -7); ctx.lineTo(-8 - flick - 16, 0); ctx.lineTo(-8, 7); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#3a3f46';
  ctx.beginPath(); ctx.arc(0, 0, 10, 0, 7); ctx.fill();
  ctx.fillStyle = '#e08a2e';
  ctx.beginPath(); ctx.moveTo(4, -7); ctx.lineTo(14, 0); ctx.lineTo(4, 7); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#2c2f34'; ctx.beginPath(); ctx.arc(-2, 0, 4.5, 0, 7); ctx.fill();
  ctx.restore();
  // Aim arrow when running.
  if (running) {
    ctx.strokeStyle = 'rgba(255,170,40,0.85)'; ctx.lineWidth = 2.5;
    const ax = p.x + Math.cos(p.thrustAngle || 0) * 34, ay = p.y + Math.sin(p.thrustAngle || 0) * 34;
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(ax, ay); ctx.stroke();
    ctx.fillStyle = 'rgba(255,170,40,0.85)';
    ctx.beginPath(); ctx.arc(ax, ay, 3, 0, 7); ctx.fill();
  }
}

function drawWeight(ctx, p) {
  const grad = ctx.createRadialGradient(p.x - 4, p.y - 5, 2, p.x, p.y, p.radius + 2);
  grad.addColorStop(0, '#9aa0a8'); grad.addColorStop(0.6, '#5b6068'); grad.addColorStop(1, '#33363b');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(p.x, p.y, p.radius, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath(); ctx.arc(p.x - 4, p.y - 5, 3, 0, 7); ctx.fill();
}

function drawCrateBody(ctx, body) {
  const c = bodyCenter(body);
  const [a, b] = [body.corners[0], body.corners[1]];
  const ang = Math.atan2(b.y - a.y, b.x - a.x);
  ctx.save();
  ctx.translate(c.x, c.y); ctx.rotate(ang);
  ctx.fillStyle = '#a9743a';
  ctx.fillRect(-body.w / 2, -body.h / 2, body.w, body.h);
  ctx.strokeStyle = 'rgba(50,28,8,0.7)'; ctx.lineWidth = 2; ctx.strokeRect(-body.w / 2, -body.h / 2, body.w, body.h);
  ctx.beginPath(); ctx.moveTo(-body.w / 2, -body.h / 2); ctx.lineTo(body.w / 2, body.h / 2);
  ctx.moveTo(body.w / 2, -body.h / 2); ctx.lineTo(-body.w / 2, body.h / 2); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('CARGO', 0, 0);
  ctx.restore();
}

export function drawParts(ctx, world, store, state, time, running) {
  // Crates / tower blocks first (they sit under beams visually).
  for (const body of state.levelBodies || []) drawCrateBody(ctx, body);
  // Ropes and springs under beams.
  for (const part of store.parts) {
    if (part.type === 'rope') drawRope(ctx, part.particles);
    if (part.type === 'spring') drawSpring(ctx, part.particles[0], part.particles[1]);
  }
  // Beams with stress glow.
  for (const part of store.parts) {
    if (part.type !== 'beam') continue;
    const c = part.constraints[0];
    const strain = c && !c.dead ? c.strain || 0 : 0;
    drawBeam(ctx, part.particles[0], part.particles[1], state.textures, strain, c && c.dead);
  }
  // Wheels, weights, thrusters, balloons.
  let bi = 0;
  for (const part of store.parts) {
    if (part.type === 'wheel') drawWheel(ctx, part.particles[0], time);
    if (part.type === 'weight') drawWeight(ctx, part.particles[0]);
    if (part.type === 'thruster') drawThruster(ctx, part.particles[0], time, running);
    if (part.type === 'balloon') drawBalloon(ctx, part.particles[0], state.textures, bi++);
  }
}

export function drawFlag(ctx, flag, time) {
  if (!flag) return;
  ctx.strokeStyle = '#3a3f46'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(flag.x, flag.y); ctx.lineTo(flag.x, flag.y - 74); ctx.stroke();
  const wave = Math.sin(time * 5) * 4;
  ctx.fillStyle = '#2fae5f';
  ctx.beginPath();
  ctx.moveTo(flag.x, flag.y - 74);
  ctx.quadraticCurveTo(flag.x + 26, flag.y - 78 + wave, flag.x + 48, flag.y - 70 + wave);
  ctx.lineTo(flag.x + 48, flag.y - 48 + wave);
  ctx.quadraticCurveTo(flag.x + 24, flag.y - 54 + wave, flag.x, flag.y - 48);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('FLAG', flag.x + 24, flag.y - 60 + wave);
}

// ---- effects ----------------------------------------------------------------

export function makeFx() {
  return { list: [] };
}

export function spawnDust(fx, x, y, n, rng) {
  for (let i = 0; i < n; i++) {
    fx.list.push({ kind: 'dust', x: x + (rng() - 0.5) * 14, y: y - rng() * 4, vx: (rng() - 0.5) * 40, vy: -20 - rng() * 40, life: 0.6 + rng() * 0.5, t: 0, r: 3 + rng() * 5 });
  }
}

export function spawnSparks(fx, x, y, n, rng) {
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, s = 60 + rng() * 160;
    fx.list.push({ kind: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: 0.35 + rng() * 0.3, t: 0, r: 2 });
  }
}

export function spawnSplash(fx, x, y, n, rng) {
  for (let i = 0; i < n; i++) {
    fx.list.push({ kind: 'splash', x: x + (rng() - 0.5) * 20, y, vx: (rng() - 0.5) * 50, vy: -60 - rng() * 90, life: 0.5 + rng() * 0.4, t: 0, r: 2 + rng() * 2 });
  }
}

export function stepFx(fx, dt) {
  for (const p of fx.list) {
    p.t += dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.kind !== 'spark') p.vy += 160 * dt;
    if (p.kind === 'spark') p.vy += 300 * dt;
  }
  fx.list = fx.list.filter((p) => p.t < p.life);
}

export function drawFx(ctx, fx) {
  for (const p of fx.list) {
    const a = 1 - p.t / p.life;
    if (p.kind === 'dust') {
      ctx.fillStyle = `rgba(190,160,120,${a * 0.7})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1 + p.t), 0, 7); ctx.fill();
    } else if (p.kind === 'spark') {
      ctx.fillStyle = `rgba(255,190,60,${a})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * a + 0.5, 0, 7); ctx.fill();
    } else {
      ctx.fillStyle = `rgba(140,200,240,${a * 0.9})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
    }
  }
}

// ---- wind indicator ----------------------------------------------------------

export function drawWind(ctx, wind, time) {
  const dir = wind >= 0 ? 1 : -1;
  const strength = Math.min(1, Math.abs(wind) / 40);
  const x0 = 1080, y0 = 96;
  ctx.save();
  ctx.globalAlpha = 0.55 + strength * 0.45;
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const off = ((time * (18 + strength * 30) + i * 26) % 78) - 39;
    const x = x0 + off * dir;
    ctx.beginPath(); ctx.moveTo(x - 14 * dir, y0 + i * 12); ctx.lineTo(x + 14 * dir, y0 + i * 12); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 14 * dir, y0 + i * 12); ctx.lineTo(x + 6 * dir, y0 + i * 12 - 5); ctx.moveTo(x + 14 * dir, y0 + i * 12); ctx.lineTo(x + 6 * dir, y0 + i * 12 + 5); ctx.stroke();
  }
  ctx.fillStyle = '#fff'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(`WIND ${wind >= 0 ? '→' : '←'} ${Math.abs(Math.round(wind))}`, x0 - 46, y0 - 14);
  ctx.restore();
}

// ---- banners ------------------------------------------------------------------

export function drawBanner(ctx, text, sub, color = '#2fae5f') {
  ctx.save();
  ctx.fillStyle = 'rgba(20,16,12,0.82)';
  const w = 560, h = 96;
  ctx.fillRect((VIEW_W - w) / 2, 150, w, h);
  ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.strokeRect((VIEW_W - w) / 2, 150, w, h);
  ctx.fillStyle = color; ctx.font = 'bold 34px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(text, VIEW_W / 2, 196);
  ctx.fillStyle = '#f5e9d0'; ctx.font = '16px sans-serif';
  ctx.fillText(sub, VIEW_W / 2, 226);
  ctx.restore();
}

export function drawModeBadge(ctx, running, paused) {
  ctx.save();
  ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'left';
  const label = running ? '● RUNNING — space to pause' : '❚❚ BUILD MODE — space to run';
  ctx.fillStyle = running ? 'rgba(47,174,95,0.9)' : 'rgba(224,138,46,0.92)';
  const w = ctx.measureText(label).width + 24;
  ctx.fillRect(16, 96, w, 28);
  ctx.fillStyle = '#fff';
  ctx.fillText(label, 28, 115);
  ctx.restore();
}
