// render.js — draws the star chart on canvas: nebulae, lanes with their
// fuel prices, planets, the ship, scan pulses and selection reticles.

import { WORLD_W, WORLD_H, TRAITS, isDiscoveryKind } from './world.js';

/** Fit the fixed world rectangle into the canvas, letterboxed. */
export function computeView(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(320, rect.width);
  const h = Math.max(320, rect.height);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const scale = Math.min(w / WORLD_W, h / WORLD_H);
  return {
    dpr, w, h, scale,
    ox: (w - WORLD_W * scale) / 2,
    oy: (h - WORLD_H * scale) / 2,
  };
}

export const toScreen = (view, x, y) => ({
  x: view.ox + x * view.scale,
  y: view.oy + y * view.scale,
});

export function toWorld(view, px, py) {
  return { x: (px - view.ox) / view.scale, y: (py - view.oy) / view.scale };
}

function planetGradient(ctx, node, cx, cy, r) {
  const g = ctx.createRadialGradient(cx - r * 0.45, cy - r * 0.5, r * 0.15, cx, cy, r * 1.15);
  if (node.kind === 'home') {
    g.addColorStop(0, '#ffe9c4'); g.addColorStop(0.55, '#f0a24a'); g.addColorStop(1, '#7a4416');
  } else if (!node.scanned && !node.hinted) {
    g.addColorStop(0, `hsl(${node.hue} 32% 72%)`);
    g.addColorStop(0.55, `hsl(${node.hue} 34% 44%)`);
    g.addColorStop(1, `hsl(${node.hue} 40% 20%)`);
  } else if (isDiscoveryKind(node.kind)) {
    g.addColorStop(0, '#fff3d6'); g.addColorStop(0.5, '#ffb84d'); g.addColorStop(1, '#8a5410');
  } else if (node.kind === 'cache' || node.kind === 'repair') {
    g.addColorStop(0, '#dcfff4'); g.addColorStop(0.5, '#4de3c2'); g.addColorStop(1, '#14695a');
  } else if (node.kind === 'hazard') {
    g.addColorStop(0, '#ffd9de'); g.addColorStop(0.5, '#e5485c'); g.addColorStop(1, '#6e1220');
  } else {
    g.addColorStop(0, '#c9d4ee'); g.addColorStop(0.55, '#7286ad'); g.addColorStop(1, '#33415f');
  }
  return g;
}

function drawLane(ctx, view, world, edge, state, now) {
  const a = toScreen(view, world.nodes[edge.a].x, world.nodes[edge.a].y);
  const b = toScreen(view, world.nodes[edge.b].x, world.nodes[edge.b].y);
  const fromHere = edge.a === state.current || edge.b === state.current;
  const targeted = fromHere && (edge.a === state.selected || edge.b === state.selected);
  ctx.save();
  ctx.lineCap = 'round';
  if (edge.slingshot) {
    ctx.strokeStyle = targeted ? '#ffd27d' : 'rgba(255, 184, 77, 0.55)';
    ctx.lineWidth = targeted ? 3.4 : 2;
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -now / 55;
  } else {
    ctx.strokeStyle = targeted ? '#bcd4ff' : fromHere ? 'rgba(140, 170, 235, 0.75)' : 'rgba(95, 127, 192, 0.34)';
    ctx.lineWidth = targeted ? 3.4 : fromHere ? 2.2 : 1.4;
    ctx.setLineDash([]);
  }
  if (targeted) { ctx.shadowColor = edge.slingshot ? '#ffb84d' : '#7fa8ff'; ctx.shadowBlur = 12; }
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.restore();

  // Price pill on every lane leaving the ship: no surprise fuel bills.
  if (fromHere && state.phase === 'play') {
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const label = edge.slingshot ? `-${edge.cost} fuel !` : `-${edge.cost} fuel`;
    ctx.save();
    ctx.font = `700 ${targeted ? 13.5 : 12}px "Segoe UI", system-ui, sans-serif`;
    const w = ctx.measureText(label).width + 13;
    ctx.fillStyle = targeted ? 'rgba(58, 40, 6, 0.95)' : 'rgba(8, 13, 32, 0.88)';
    ctx.strokeStyle = edge.slingshot ? '#ffb84d' : '#41599a';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(mx - w / 2, my - 10, w, 20, 10);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = edge.slingshot ? '#ffd27d' : '#cdd9f5';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, mx, my + 0.5);
    ctx.restore();
  }
}

function drawNode(ctx, view, node, state, now) {
  const p = toScreen(view, node.x, node.y);
  const r = node.radius * view.scale * 1.18;
  const isCurrent = node.id === state.current;
  const isSelected = node.id === state.selected;
  const isHover = node.id === state.hover;

  ctx.save();
  // Soft halo so systems read as places, not dots.
  const halo = ctx.createRadialGradient(p.x, p.y, r * 0.4, p.x, p.y, r * 2.6);
  halo.addColorStop(0, node.scanned && isDiscoveryKind(node.kind)
    ? 'rgba(255, 184, 77, 0.30)' : 'rgba(120, 155, 235, 0.16)');
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.6, 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = planetGradient(ctx, node, p.x, p.y, r);
  ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(230, 238, 255, 0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // A tilted ring on the grander worlds.
  if (node.radius > 18) {
    ctx.strokeStyle = 'rgba(205, 217, 245, 0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r * 1.55, r * 0.42, -0.42, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Glyph: what the scan found, a hint dot, or an honest question mark.
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (node.kind === 'home') {
    ctx.font = `${Math.max(13, r)}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = '#2a1a02';
    ctx.fillText('⚓', p.x, p.y + 1);
  } else if (node.scanned) {
    ctx.font = `800 ${Math.max(13, r * 0.95)}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(8, 13, 32, 0.85)';
    ctx.fillText(TRAITS[node.kind].icon, p.x, p.y + 1);
  } else if (node.hinted) {
    ctx.font = `800 ${Math.max(12, r * 0.8)}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = isDiscoveryKind(node.kind) ? '#3a2806' : 'rgba(8, 13, 32, 0.8)';
    ctx.fillText('!', p.x, p.y + 1);
    ctx.strokeStyle = 'rgba(255, 210, 125, 0.85)';
    ctx.setLineDash([3, 4]);
    ctx.beginPath(); ctx.arc(p.x, p.y, r + 5, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  } else {
    ctx.font = `700 ${Math.max(12, r * 0.85)}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(232, 238, 252, 0.85)';
    ctx.fillText('?', p.x, p.y + 1);
  }

  if (isSelected && !isCurrent) {
    const pulse = 4 + Math.sin(now / 220) * 2;
    ctx.strokeStyle = '#ffd27d';
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(p.x, p.y, r + 8 + pulse, 0, Math.PI * 2); ctx.stroke();
    // Corner ticks, targeting-computer style.
    ctx.beginPath();
    for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const cx = p.x + dx * (r + 13 + pulse);
      const cy = p.y + dy * (r + 13 + pulse);
      ctx.moveTo(cx - dx * 8, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy - dy * 8);
    }
    ctx.stroke();
  }
  if (isHover && !isCurrent && !isSelected) {
    ctx.strokeStyle = 'rgba(188, 212, 255, 0.8)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(p.x, p.y, r + 6, 0, Math.PI * 2); ctx.stroke();
  }

  // Name plates for anywhere you have been, scanned, or are aiming at.
  if (node.visited || node.scanned || isSelected || isHover || node.hinted) {
    ctx.font = `600 ${isCurrent || isSelected ? 13.5 : 12}px "Segoe UI", system-ui, sans-serif`;
    const label = node.hinted && !node.scanned && !node.visited ? `${node.name} · signal` : node.name;
    const w = ctx.measureText(label).width + 12;
    ctx.fillStyle = 'rgba(6, 10, 26, 0.78)';
    ctx.beginPath();
    ctx.roundRect(p.x - w / 2, p.y + r + 7, w, 19, 6);
    ctx.fill();
    ctx.fillStyle = isCurrent ? '#ffffff' : isSelected ? '#ffd27d' : '#b9c9ec';
    ctx.fillText(label, p.x, p.y + r + 17);
  }
  ctx.restore();
}

function drawShip(ctx, view, state, now) {
  let x; let y; let angle = -Math.PI / 2;
  if (state.travel) {
    const t = Math.min(1, (now - state.travel.startedAt) / state.travel.duration);
    const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    x = state.travel.from.x + (state.travel.to.x - state.travel.from.x) * eased;
    y = state.travel.from.y + (state.travel.to.y - state.travel.from.y) * eased;
    angle = Math.atan2(state.travel.to.y - state.travel.from.y, state.travel.to.x - state.travel.from.x);
  } else {
    const node = state.world.nodes[state.current];
    const bob = Math.sin(now / 640) * 3;
    x = node.x + node.radius + 13;
    y = node.y - node.radius - 8 + bob;
    angle = -0.6 + Math.sin(now / 900) * 0.14;
  }
  const p = toScreen(view, x, y);
  const s = Math.max(11, 15 * view.scale);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(angle);
  // Engine glow.
  const glow = ctx.createRadialGradient(-s * 0.9, 0, 1, -s * 0.9, 0, s * 1.5);
  glow.addColorStop(0, 'rgba(255, 184, 77, 0.75)');
  glow.addColorStop(1, 'rgba(255, 184, 77, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(-s * 0.9, 0, s * 1.5, 0, Math.PI * 2); ctx.fill();
  // Hull: a little survey dart with swept fins.
  ctx.fillStyle = '#f4f7ff';
  ctx.strokeStyle = '#8fa8d8';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(s, 0);
  ctx.lineTo(-s * 0.55, s * 0.52);
  ctx.lineTo(-s * 0.3, 0);
  ctx.lineTo(-s * 0.55, -s * 0.52);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffb84d';
  ctx.beginPath(); ctx.arc(s * 0.28, 0, s * 0.2, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  if (!state.travel) {
    ctx.save();
    ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillText('YOU', p.x, p.y - s - 7);
    ctx.restore();
  }
}

export function drawChart(ctx, canvas, state, now) {
  const view = computeView(canvas);
  state.view = view;
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  ctx.clearRect(0, 0, view.w, view.h);

  const bg = ctx.createLinearGradient(0, 0, 0, view.h);
  bg.addColorStop(0, '#0d1738');
  bg.addColorStop(0.6, '#081026');
  bg.addColorStop(1, '#05081a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, view.w, view.h);

  for (const neb of state.world.nebulae) {
    const p = toScreen(view, neb.x, neb.y);
    const r = neb.r * view.scale;
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    g.addColorStop(0, `hsla(${neb.hue} 70% 55% / 0.16)`);
    g.addColorStop(1, 'hsla(0 0% 0% / 0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
  }

  for (const star of state.world.stars) {
    const p = toScreen(view, star.x, star.y);
    const tw = 0.55 + 0.45 * Math.sin(now / 700 + star.tw);
    ctx.fillStyle = `rgba(230, 238, 255, ${0.35 + 0.55 * tw})`;
    ctx.beginPath(); ctx.arc(p.x, p.y, star.r * view.scale, 0, Math.PI * 2); ctx.fill();
  }

  for (const edge of state.world.edges) drawLane(ctx, view, state.world, edge, state, now);

  // Expanding scan rings.
  for (const pulse of state.pulses) {
    const age = (now - pulse.startedAt) / 1100;
    if (age > 1) continue;
    const p = toScreen(view, pulse.x, pulse.y);
    ctx.save();
    ctx.strokeStyle = `rgba(77, 227, 194, ${(1 - age) * 0.85})`;
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(p.x, p.y, 12 + age * 95 * view.scale, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = `rgba(255, 210, 125, ${(1 - age) * 0.5})`;
    ctx.beginPath(); ctx.arc(p.x, p.y, 6 + age * 62 * view.scale, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  for (const node of state.world.nodes) drawNode(ctx, view, node, state, now);
  drawShip(ctx, view, state, now);
}
