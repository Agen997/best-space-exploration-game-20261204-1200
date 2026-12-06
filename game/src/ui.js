// ui.js — everything around the canvas: HUD meters, the discovery log,
// toasts, the system card, start/end overlays and tiny synth sound.

import { GOAL_DISCOVERIES, START_FUEL, START_HULL, TRAITS, isDiscoveryKind } from './world.js';

const $ = (id) => document.getElementById(id);

export const els = {
  fuelFill: $('fuel-fill'), fuelValue: $('fuel-value'),
  hullFill: $('hull-fill'), hullValue: $('hull-value'),
  discoveryValue: $('discovery-value'), jumpValue: $('jump-value'),
  seedValue: $('seed-value'), muteBtn: $('mute-btn'),
  systemName: $('system-name'), systemDesc: $('system-desc'),
  routeInfo: $('route-info'), scanBtn: $('scan-btn'), jumpBtn: $('jump-btn'),
  log: $('log'), toast: $('toast'),
  overlay: $('overlay'), overlayEyebrow: $('overlay-eyebrow'),
  overlayTitle: $('overlay-title'), overlayStory: $('overlay-story'),
  overlayRules: $('overlay-rules'), overlayControls: $('overlay-controls'),
  overlayFineprint: $('overlay-fineprint'), startBtn: $('start-btn'),
};

let toastTimer = null;
export function showToast(text, tone = '', sticky = false) {
  els.toast.textContent = text;
  els.toast.className = `show ${tone}`.trim();
  clearTimeout(toastTimer);
  if (!sticky) {
    toastTimer = setTimeout(() => { els.toast.className = ''; }, 3400);
  }
}
export function hideToast() {
  clearTimeout(toastTimer);
  els.toast.className = '';
}

export function addLog(state, html, kind = '') {
  const li = document.createElement('li');
  if (kind) li.className = kind;
  li.innerHTML = `<span class="when">Jump ${state.jumps} · Fuel ${Math.max(0, state.fuel)} · Hull ${Math.max(0, state.hull)}</span>${html}`;
  els.log.prepend(li);
  while (els.log.children.length > 40) els.log.lastChild.remove();
}

export function clearLog() { els.log.innerHTML = ''; }

function meter(fill, value, amount, max) {
  const pct = Math.max(0, Math.min(100, (amount / max) * 100));
  fill.style.width = `${pct}%`;
  fill.classList.toggle('low', amount <= 25);
  value.textContent = String(Math.max(0, Math.round(amount)));
}

export function refreshHud(state) {
  meter(els.fuelFill, els.fuelValue, state.fuel, START_FUEL);
  meter(els.hullFill, els.hullValue, state.hull, START_HULL);
  els.discoveryValue.textContent = `${state.discoveries.length} / ${GOAL_DISCOVERIES}`;
  els.jumpValue.textContent = String(state.jumps);
  els.seedValue.textContent = `#${state.world.seed.toString(36).toUpperCase()}`;
}

function describeSystem(state) {
  const node = state.world.nodes[state.current];
  if (node.kind === 'home') {
    return 'Forge Dock: cranes, coffee, and the Guild clerk who will pay for five proven discoveries.';
  }
  if (!node.scanned) {
    return node.hinted
      ? 'Long-range ears picked up something here. Scan to learn what — discoveries, supplies and hazards all sing.'
      : 'Uncharted. The planet turns below, keeping its secrets. Scan before you judge it.';
  }
  const trait = TRAITS[node.kind];
  return `${trait.icon} ${trait.label} — ${node.find}.`;
}

export function refreshPanel(state) {
  const node = state.world.nodes[state.current];
  els.systemName.textContent = node.name;
  els.systemDesc.textContent = describeSystem(state);

  const target = state.selected != null ? state.world.nodes[state.selected] : null;
  const lane = target
    ? state.world.adjacency[state.current].find((link) => link.to === target.id)
    : null;
  if (state.phase !== 'play') {
    els.routeInfo.textContent = 'The survey is over. Restart to chart a new Reach.';
  } else if (lane) {
    const afford = state.fuel >= lane.edge.cost;
    els.routeInfo.innerHTML = lane.edge.slingshot
      ? `☄ Slingshot lane to <b>${target.name}</b>: <span class="cost">${lane.edge.cost} fuel</span> — 40% off the distance, but <span class="risk">anomaly risk</span> rides along.${afford ? '' : ' <span class="risk">You cannot afford it.</span>'}`
      : `Safe lane to <b>${target.name}</b>: <span class="cost">${lane.edge.cost} fuel</span>.${afford ? '' : ' <span class="risk">You cannot afford it.</span>'}`;
  } else {
    els.routeInfo.textContent = 'Pick a linked system to plot a jump. Amber dashed lanes are slingshots: cheap, risky.';
  }

  els.scanBtn.disabled = state.phase !== 'play' || node.scanned || Boolean(state.travel);
  els.scanBtn.innerHTML = node.scanned
    ? '✓ System scanned'
    : '📡 Scan system <kbd>S</kbd>';
  els.jumpBtn.disabled = state.phase !== 'play' || !lane || state.fuel < lane.edge.cost || Boolean(state.travel);
}

export function showStartOverlay() {
  els.overlay.classList.remove('hidden');
  els.overlayEyebrow.textContent = 'A one-ship survey of the Starforge Reach';
  els.overlayTitle.textContent = 'Starforge Survey';
  els.overlayStory.innerHTML =
    'You captain the survey ship <em>Anvil of Dawn</em>. The Reach is uncharted, ' +
    'your tanks are finite, and the Guild pays only for proof: bring back ' +
    '<strong>five discoveries</strong> before the fuel — or the hull — gives out.';
  els.overlayRules.style.display = '';
  els.overlayControls.innerHTML =
    'Click a linked system, or aim with <b>arrow keys</b> and press <b>Enter</b>. ' +
    '<b>S</b> scans, <b>Q/E</b> cycles neighbours, <b>R</b> restarts.';
  els.startBtn.textContent = 'Launch the survey ▸';
  els.overlayFineprint.textContent = 'A fresh seeded chart every run. No two Reaches alike.';
}

export function showEndOverlay(state, won, reason) {
  els.overlay.classList.remove('hidden');
  els.overlayEyebrow.textContent = won ? 'Survey complete — the Guild pays in full' : 'Survey lost';
  els.overlayTitle.innerHTML = won
    ? '<span class="win">★ Five discoveries!</span>'
    : '<span class="lose">The Reach keeps its secrets</span>';
  els.overlayStory.innerHTML = reason;
  const finds = state.discoveries
    .map((d) => `<li>${TRAITS[d.kind].icon} <b>${d.name}</b> — ${d.find}</li>`)
    .join('');
  els.overlayRules.innerHTML = `
    <div class="end-stats">
      <div class="stat"><b>${state.discoveries.length} / ${GOAL_DISCOVERIES}</b>discoveries</div>
      <div class="stat"><b>${state.jumps}</b>jumps</div>
      <div class="stat"><b>${Math.max(0, state.fuel)}</b>fuel left</div>
      <div class="stat"><b>${Math.max(0, state.hull)}</b>hull left</div>
      <div class="stat"><b>${state.slingshots}</b>slingshots ridden</div>
    </div>
    ${finds ? `<ul class="end-log">${finds}</ul>` : ''}`;
  els.overlayRules.style.display = '';
  els.overlayControls.innerHTML = 'Press <b>R</b> or the button for a fresh chart and another run at the Reach.';
  els.startBtn.textContent = won ? 'Survey a new Reach ▸' : 'Try a new Reach ▸';
  els.overlayFineprint.textContent = `Chart #${state.world.seed.toString(36).toUpperCase()} · ${state.scans} scans · ${state.events} ${state.events === 1 ? 'anomaly' : 'anomalies'} weathered`;
}

export function hideOverlay() { els.overlay.classList.add('hidden'); }

export function discoveryToast(node, count) {
  return `${TRAITS[node.kind].icon} Discovery ${count}/${GOAL_DISCOVERIES}: ${TRAITS[node.kind].label} at ${node.name}!`;
}

export { isDiscoveryKind };

// ---- tiny WebAudio synth: blips, no audio files ----
let audioCtx = null;
let muted = false;
export function setMuted(value) {
  muted = value;
  els.muteBtn.classList.toggle('muted', muted);
}
export function isMuted() { return muted; }

export function blip(freq, dur = 0.12, type = 'sine', gain = 0.05, slideTo = null) {
  if (muted) return;
  try {
    audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const amp = audioCtx.createGain();
    const t = audioCtx.currentTime;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp).connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  } catch {
    /* sound is decoration; silence is fine */
  }
}

export const sounds = {
  select: () => blip(660, 0.06, 'triangle', 0.03),
  jump: () => blip(220, 0.42, 'sawtooth', 0.035, 880),
  arrive: () => blip(520, 0.14, 'triangle', 0.045),
  scan: () => { blip(880, 0.3, 'sine', 0.04, 1320); },
  find: () => { blip(784, 0.16, 'triangle', 0.06); setTimeout(() => blip(1175, 0.24, 'triangle', 0.06), 120); },
  hurt: () => blip(160, 0.3, 'square', 0.04, 90),
  denied: () => blip(196, 0.14, 'square', 0.035),
  win: () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => blip(f, 0.3, 'triangle', 0.06), i * 140)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => setTimeout(() => blip(f, 0.34, 'triangle', 0.05), i * 170)),
};
