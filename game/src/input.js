// Input: mouse placement with grid snap + fine nudge, keyboard shortcuts.
// The game exposes a small state object the main loop owns; this module only
// translates DOM events into game actions via callbacks.

import { PART_DEFS, PART_ORDER } from './parts.js';

export function makeInput() {
  return {
    mouse: { x: 0, y: 0, down: false, dragStart: null, dragging: false },
    selectedPart: 'beam',
    thrusterAngle: 0,
    snap: true,
    hoverPart: null,
    keys: {},
  };
}

export function snapToGrid(v, on) {
  if (!on) return Math.round(v);
  return Math.round(v / 20) * 20;
}

// Attach listeners to the canvas + window. `game` is the object main.js
// builds (it carries callbacks: onPlace, onDeleteHover, onRunToggle, ...).
export function attachInput(canvas, input, game) {
  const toWorld = (e) => {
    const r = canvas.getBoundingClientRect();
    const sx = 1280 / r.width, sy = 720 / r.height;
    return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy };
  };

  canvas.addEventListener('mousedown', (e) => {
    const p = toWorld(e);
    input.mouse.x = p.x; input.mouse.y = p.y;
    input.mouse.down = true;
    input.mouse.dragStart = p;
    input.mouse.dragging = false;
    if (game.running) return; // no building while the sim runs
    game.onPress(p.x, p.y);
  });

  canvas.addEventListener('mousemove', (e) => {
    const p = toWorld(e);
    input.mouse.x = p.x; input.mouse.y = p.y;
    if (input.mouse.down && input.mouse.dragStart) {
      const d = Math.hypot(p.x - input.mouse.dragStart.x, p.y - input.mouse.dragStart.y);
      if (d > 6) input.mouse.dragging = true;
    }
    game.onHover(p.x, p.y);
  });

  window.addEventListener('mouseup', (e) => {
    if (!input.mouse.down) return;
    input.mouse.down = false;
    const p = toWorld(e);
    if (game.running) { input.mouse.dragStart = null; return; }
    const s = input.mouse.dragStart;
    if (s) {
      game.onRelease(
        snapToGrid(s.x, input.snap), snapToGrid(s.y, input.snap),
        snapToGrid(p.x, input.snap), snapToGrid(p.y, input.snap),
        input.mouse.dragging,
      );
    }
    input.mouse.dragStart = null;
    input.mouse.dragging = false;
  });

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    input.keys[k] = true;
    const idx = PART_ORDER.findIndex((t) => PART_DEFS[t].key === k);
    if (idx >= 0) { game.onSelectPart(PART_ORDER[idx]); e.preventDefault(); return; }
    if (k === ' ') { game.onRunToggle(); e.preventDefault(); return; }
    if (k === 'r') { game.onReset(); return; }
    if (k === 'g') { input.snap = !input.snap; game.onSnapToggle(input.snap); return; }
    if (k === 'q') { input.thrusterAngle -= Math.PI / 12; game.onAim(input.thrusterAngle); return; }
    if (k === 'e') { input.thrusterAngle += Math.PI / 12; game.onAim(input.thrusterAngle); return; }
    if (k === 'delete' || k === 'backspace') { game.onDeleteHover(); return; }
    if (k === 'arrowleft' || k === 'arrowright' || k === 'arrowup' || k === 'arrowdown') {
      const d = e.shiftKey ? 1 : 5;
      const dx = k === 'arrowleft' ? -d : k === 'arrowright' ? d : 0;
      const dy = k === 'arrowup' ? -d : k === 'arrowdown' ? d : 0;
      game.onNudge(dx, dy);
      e.preventDefault();
    }
    if (k === '1' || k === '2' || k === '3' || k === '4') {
      // Level tabs 1-4 are handled by buttons; keys switch level too (with shift).
    }
  });

  window.addEventListener('keyup', (e) => { input.keys[e.key.toLowerCase()] = false; });
}

// The ghost preview: what the current drag would build, drawn over the world.
export function drawGhost(ctx, input, game) {
  if (game.running || !input.mouse.down || !input.mouse.dragStart) return;
  const s = input.mouse.dragStart;
  const x2 = snapToGrid(input.mouse.x, input.snap), y2 = snapToGrid(input.mouse.y, input.snap);
  const x1 = snapToGrid(s.x, input.snap), y1 = snapToGrid(s.y, input.snap);
  const type = input.selectedPart;
  ctx.save();
  ctx.globalAlpha = 0.65;
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.setLineDash([6, 5]);
  if (type === 'beam' || type === 'rope' || type === 'spring') {
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(x1, y1, 5, 0, 7); ctx.arc(x2, y2, 5, 0, 7); ctx.fill();
    const len = Math.round(Math.hypot(x2 - x1, y2 - y1));
    ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(`${len}px`, (x1 + x2) / 2, (y1 + y2) / 2 - 12);
  } else {
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(x1, y1, type === 'balloon' ? 26 : type === 'wheel' ? 15 : 13, 0, 7); ctx.stroke();
    if (type === 'thruster') {
      const a = input.thrusterAngle;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 + Math.cos(a) * 30, y1 + Math.sin(a) * 30); ctx.stroke();
    }
  }
  ctx.restore();
}
