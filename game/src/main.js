// main.js — Starforge Survey game flow: jump lane to lane, scan systems,
// collect five discoveries before fuel or hull runs out. Slingshot lanes
// are the twist: long amber lanes cost 40% less, but anomalies ride them.

import {
  buildWorld, seedFromString, rollJumpEvent, isDiscoveryKind, TRAITS,
  GOAL_DISCOVERIES, START_FUEL, START_HULL, SCAN_FUEL_COST,
} from './world.js';
import { drawChart, toWorld } from './render.js';
import {
  els, showToast, hideToast, addLog, clearLog, refreshHud, refreshPanel,
  showStartOverlay, showEndOverlay, hideOverlay, discoveryToast,
  setMuted, isMuted, sounds,
} from './ui.js';

const canvas = document.getElementById('map');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const shot = params.get('shot'); // screenshot staging: start | play | discovery | end

const state = {
  phase: 'start', // start | play | won | lost
  world: null,
  current: 0,
  selected: null,
  hover: null,
  fuel: START_FUEL,
  hull: START_HULL,
  jumps: 0,
  scans: 0,
  slingshots: 0,
  events: 0,
  discoveries: [],
  travel: null,
  pulses: [],
  view: null,
};

function freshSeed() {
  if (params.has('seed')) return seedFromString(params.get('seed'));
  return (Math.random() * 0xffffffff) >>> 0;
}

function newRun(seed = freshSeed()) {
  state.world = buildWorld(seed);
  state.current = 0;
  state.selected = cheapestNeighbour();
  state.hover = null;
  state.fuel = START_FUEL;
  state.hull = START_HULL;
  state.jumps = 0;
  state.scans = 0;
  state.slingshots = 0;
  state.events = 0;
  state.discoveries = [];
  state.travel = null;
  state.pulses = [];
  clearLog();
  hideToast();
  addLog(state, '⚓ <b>Forge Dock</b> — tanks full, charts blank. Five discoveries, captain. Make them count.');
  refreshHud(state);
  refreshPanel(state);
}

function neighbours() {
  return state.world.adjacency[state.current];
}

function cheapestNeighbour() {
  const list = neighbours();
  return list.length ? list[0].to : null;
}

function laneTo(id) {
  return neighbours().find((link) => link.to === id) ?? null;
}

function startGame() {
  state.phase = 'play';
  hideOverlay();
  showToast('Chart the Reach: jump, scan, and bring back 5 discoveries!', 'good');
  sounds.arrive();
  refreshPanel(state);
}

function endGame(won, reason) {
  state.phase = won ? 'won' : 'lost';
  state.travel = null;
  hideToast();
  if (won) sounds.win(); else sounds.lose();
  addLog(state, won
    ? '★ <b>Survey complete.</b> The Guild clerk stamps your chart and reaches for the strongbox.'
    : '✕ <b>Survey lost.</b> The Reach keeps the rest of its secrets — this time.', won ? 'find' : 'hurt');
  refreshHud(state);
  refreshPanel(state);
  showEndOverlay(state, won, reason);
}

function checkStranded() {
  if (state.phase !== 'play') return false;
  if (state.hull <= 0) {
    endGame(false, 'The hull finally gave way, venting your charts into the dark. ' +
      'Rescue found the <em>Anvil of Dawn</em> drifting, its log still open at the last discovery.');
    return true;
  }
  const node = state.world.nodes[state.current];
  const canJump = neighbours().some((link) => link.edge.cost <= state.fuel);
  const canScanForFuel = !node.scanned && state.fuel >= SCAN_FUEL_COST;
  if (!canJump && !canScanForFuel) {
    endGame(false, state.fuel <= 0
      ? 'The tanks sighed empty between stars. You drift, watching the Reach turn, ' +
        'with discoveries in the hold and no way home to sell them.'
      : `Stranded at <b>${node.name}</b> with ${state.fuel} fuel — not enough for any lane out. ` +
        'The Guild sends a tow, and a very itemised bill.');
    return true;
  }
  return false;
}

function applyJumpEvent(edge, destination) {
  const event = rollJumpEvent(state.world, edge);
  switch (event.type) {
    case 'anomaly-hull':
      state.events++;
      state.hull += event.hull;
      sounds.hurt();
      showToast(`☄ Anomaly on the slingshot! Hull ${event.hull} — panels screaming, charts intact.`, 'bad');
      addLog(state, `☄ <b>Anomaly</b> wrenched the hull (${event.hull}) riding into ${destination.name}.`, 'hurt');
      break;
    case 'anomaly-fuel':
      state.events++;
      state.fuel = Math.max(0, state.fuel + event.fuel);
      sounds.hurt();
      showToast(`☄ Anomaly siphoned the tanks: fuel ${event.fuel}.`, 'bad');
      addLog(state, `☄ <b>Anomaly</b> drank ${-event.fuel} fuel on the way to ${destination.name}.`, 'hurt');
      break;
    case 'anomaly-gift':
      state.events++;
      if (!destination.scanned && !isDiscoveryKind(destination.kind)) {
        destination.kind = 'anomaly';
        destination.find = TRAITS.anomaly.finds[0];
      }
      destination.hinted = true;
      sounds.find();
      showToast(`✧ The anomaly spat you out facing something wonderful at ${destination.name}. Scan it!`, 'good');
      addLog(state, `✧ The slingshot anomaly revealed a wonder at <b>${destination.name}</b>. Scan to claim it.`, 'find');
      break;
    case 'solar-wind':
      state.fuel = Math.min(START_FUEL + 30, state.fuel + event.fuel);
      showToast(`🌬 A solar wind filled the sails: +${event.fuel} fuel saved.`, 'good');
      addLog(state, `🌬 Solar wind on the lane to ${destination.name}: +${event.fuel} fuel.`, 'gain');
      break;
    case 'micrometeor':
      state.hull += event.hull;
      sounds.hurt();
      showToast(`☄ Micrometeor strike: hull ${event.hull}.`, 'bad');
      addLog(state, `☄ Micrometeors peppered the hull (${event.hull}) near ${destination.name}.`, 'hurt');
      break;
    default:
      break;
  }
}

function jumpTo(id, instant = false) {
  if (state.phase !== 'play' || state.travel) return false;
  const lane = laneTo(id);
  if (!lane) return false;
  if (state.fuel < lane.edge.cost) {
    sounds.denied();
    showToast(`Not enough fuel: that lane costs ⛽ ${lane.edge.cost}, you have ${state.fuel}.`, 'bad');
    return false;
  }
  const from = state.world.nodes[state.current];
  const to = state.world.nodes[id];
  state.fuel -= lane.edge.cost;
  state.jumps++;
  if (lane.edge.slingshot) state.slingshots++;
  sounds.jump();

  const arrive = () => {
    state.travel = null;
    state.current = id;
    to.visited = true;
    state.selected = cheapestNeighbour();
    addLog(state, `${lane.edge.slingshot ? '☄ Slingshot' : '➤ Jump'} to <b>${to.name}</b> (−${lane.edge.cost} fuel).` +
      (to.scanned ? '' : ' Unscanned — press S.'));
    applyJumpEvent(lane.edge, to);
    refreshHud(state);
    refreshPanel(state);
    checkStranded();
  };

  if (instant) {
    arrive();
  } else {
    state.travel = {
      from: { x: from.x, y: from.y },
      to: { x: to.x, y: to.y },
      startedAt: performance.now(),
      duration: 620 + lane.edge.dist * 1.1,
    };
    refreshHud(state);
    refreshPanel(state);
    setTimeout(() => { sounds.arrive(); arrive(); }, state.travel.duration);
  }
  return true;
}

function scan(instant = false) {
  if (state.phase !== 'play' || state.travel) return false;
  const node = state.world.nodes[state.current];
  if (node.scanned) {
    showToast(`${node.name} is already scanned: ${TRAITS[node.kind]?.label ?? 'home'}.`);
    return false;
  }
  if (state.fuel < SCAN_FUEL_COST) {
    sounds.denied();
    showToast(`Scanning needs ⛽ ${SCAN_FUEL_COST} fuel — the sensors stay dark.`, 'bad');
    return false;
  }
  state.fuel -= SCAN_FUEL_COST;
  state.scans++;
  node.scanned = true;
  node.visited = true;
  state.pulses.push({ x: node.x, y: node.y, startedAt: performance.now() - (instant ? 260 : 0) });
  sounds.scan();

  // A good scan also whispers about the neighbours.
  const whispered = [];
  for (const link of neighbours()) {
    const near = state.world.nodes[link.to];
    if (!near.scanned && !near.hinted && (isDiscoveryKind(near.kind) || near.kind === 'cache' || near.kind === 'hazard')) {
      near.hinted = true;
      whispered.push(near.name);
    }
  }
  const whisperText = whispered.length
    ? ` Sensors also caught a signal from ${whispered.join(', ')} (marked !).`
    : '';

  if (isDiscoveryKind(node.kind)) {
    state.discoveries.push({ name: node.name, kind: node.kind, find: node.find });
    sounds.find();
    showToast(discoveryToast(node, state.discoveries.length), 'good', instant);
    addLog(state, `${TRAITS[node.kind].icon} <b>Discovery ${state.discoveries.length}/${GOAL_DISCOVERIES} — ${TRAITS[node.kind].label}</b> at ${node.name}: ${node.find}.${whisperText}`, 'find');
  } else if (node.kind === 'cache') {
    const gain = 20;
    state.fuel = Math.min(START_FUEL + 30, state.fuel + gain);
    sounds.find();
    showToast(`⛽ Fuel cache at ${node.name}: +${gain} fuel. The survey breathes again.`, 'good', instant);
    addLog(state, `⛽ <b>Fuel cache</b> at ${node.name}: +${gain} fuel.${whisperText}`, 'gain');
  } else if (node.kind === 'repair') {
    const gain = 26;
    state.hull = Math.min(START_HULL, state.hull + gain);
    sounds.find();
    showToast(`⚒ Repair yard at ${node.name}: hull +${gain}.`, 'good', instant);
    addLog(state, `⚒ <b>Repair yard</b> at ${node.name}: hull +${gain}.${whisperText}`, 'gain');
  } else if (node.kind === 'hazard') {
    state.hull -= 13;
    sounds.hurt();
    showToast(`☠ Hazard at ${node.name}! Hull −13 getting clear of ${node.find}.`, 'bad', instant);
    addLog(state, `☠ <b>Hazard</b> at ${node.name}: ${node.find}. Hull −13.${whisperText}`, 'hurt');
  } else {
    showToast(`○ ${node.name}: ${node.find}. No discovery here — move on.`, '', instant);
    addLog(state, `○ <b>${node.name}</b> scanned: ${node.find}.${whisperText}`);
  }

  refreshHud(state);
  refreshPanel(state);
  if (state.discoveries.length >= GOAL_DISCOVERIES) {
    endGame(true, 'Five discoveries charted, sealed and signalled home. ' +
      'The Guild pays in full, the dock crews cheer, and somewhere out there ' +
      'the Reach is already forgetting your name — until the next survey.');
    return true;
  }
  checkStranded();
  return true;
}

function selectNeighbour(id) {
  if (id == null || !laneTo(id)) return;
  if (state.selected !== id) sounds.select();
  state.selected = id;
  refreshPanel(state);
}

function cycleNeighbour(step) {
  const list = neighbours().map((link) => link.to);
  if (!list.length) return;
  const at = list.indexOf(state.selected);
  selectNeighbour(list[(at + step + list.length) % list.length]);
}

function aimWithArrows(dx, dy) {
  const here = state.world.nodes[state.current];
  let best = null;
  let bestScore = 0.35; // must be roughly in the pressed direction
  for (const link of neighbours()) {
    const node = state.world.nodes[link.to];
    const vx = node.x - here.x;
    const vy = node.y - here.y;
    const len = Math.hypot(vx, vy) || 1;
    const score = (vx / len) * dx + (vy / len) * dy;
    if (score > bestScore) { bestScore = score; best = link.to; }
  }
  if (best != null) selectNeighbour(best);
  else sounds.denied();
}

function nodeAtPointer(event) {
  if (!state.view) return null;
  const rect = canvas.getBoundingClientRect();
  const point = toWorld(state.view, event.clientX - rect.left, event.clientY - rect.top);
  let best = null;
  let bestDist = 46;
  for (const node of state.world.nodes) {
    const d = Math.hypot(node.x - point.x, node.y - point.y);
    if (d < bestDist) { bestDist = d; best = node; }
  }
  return best;
}

canvas.addEventListener('pointermove', (event) => {
  const node = nodeAtPointer(event);
  state.hover = node ? node.id : null;
  if (node && laneTo(node.id) && state.phase === 'play') selectNeighbour(node.id);
});
canvas.addEventListener('pointerleave', () => { state.hover = null; });
canvas.addEventListener('click', (event) => {
  if (state.phase !== 'play') return;
  const node = nodeAtPointer(event);
  if (!node || node.id === state.current) return;
  if (laneTo(node.id)) jumpTo(node.id);
  else {
    sounds.denied();
    showToast(`No lane from ${state.world.nodes[state.current].name} to ${node.name}. Follow the lines.`, 'bad');
  }
});

els.scanBtn.addEventListener('click', () => scan());
els.jumpBtn.addEventListener('click', () => { if (state.selected != null) jumpTo(state.selected); });
els.muteBtn.addEventListener('click', () => setMuted(!isMuted()));
els.startBtn.addEventListener('click', () => {
  if (state.phase === 'won' || state.phase === 'lost') newRun();
  startGame();
});

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
  if (key === 'm') { setMuted(!isMuted()); return; }
  if (key === 'r' && state.phase !== 'start') {
    newRun();
    startGame();
    return;
  }
  if (state.phase === 'start' || state.phase === 'won' || state.phase === 'lost') {
    if (key === 'enter' || key === ' ') els.startBtn.click();
    return;
  }
  if (key === 'arrowleft' || key === 'a') aimWithArrows(-1, 0);
  else if (key === 'arrowright' || key === 'd') aimWithArrows(1, 0);
  else if (key === 'arrowup' || key === 'w') aimWithArrows(0, -1);
  else if (key === 'arrowdown') aimWithArrows(0, 1);
  else if (key === 'q') cycleNeighbour(-1);
  else if (key === 'e' || key === 'tab') { event.preventDefault(); cycleNeighbour(1); }
  else if (key === 's') scan();
  else if ((key === 'enter' || key === ' ') && state.selected != null) jumpTo(state.selected);
});

function frame(now) {
  state.pulses = state.pulses.filter((pulse) => now - pulse.startedAt < 1200);
  drawChart(ctx, canvas, state, now);
  requestAnimationFrame(frame);
}

// ---- screenshot staging: real game states, reached by playing the rules ----
function stageShot(kind) {
  newRun(seedFromString('starforge-survey-cover'));
  if (kind === 'start') {
    state.phase = 'start';
    showStartOverlay();
    return;
  }
  state.phase = 'play';
  hideOverlay();
  // Play a few honest moves: prefer unscanned neighbours, scan on arrival.
  const playMoves = (moves, stopAtDiscovery) => {
    for (let i = 0; i < moves; i++) {
      const options = neighbours()
        .filter((link) => link.edge.cost <= state.fuel)
        .sort((a, b) => {
          const na = state.world.nodes[a.to];
          const nb = state.world.nodes[b.to];
          const score = (n) => (n.scanned ? 2 : 0) + (isDiscoveryKind(n.kind) ? -1 : 0);
          return score(na) - score(nb) || a.edge.cost - b.edge.cost;
        });
      if (!options.length) break;
      jumpTo(options[0].to, true);
      const before = state.discoveries.length;
      scan(true);
      if (stopAtDiscovery && state.discoveries.length > before) break;
      if (state.phase !== 'play') break;
    }
  };
  if (kind === 'play') {
    playMoves(4, false);
    hideToast();
    // Aim at the most tempting next lane for the cover of the action.
    const sling = neighbours().find((link) => link.edge.slingshot);
    if (sling) state.selected = sling.to;
    refreshHud(state);
    refreshPanel(state);
  } else if (kind === 'discovery') {
    playMoves(9, true);
    if (state.phase === 'play' && !els.toast.className.includes('show')) {
      showToast('🔭 Scan complete — check the discovery log!', 'good', true);
    }
    refreshHud(state);
    refreshPanel(state);
  } else if (kind === 'end') {
    // A winning run, played greedily toward unscanned systems.
    for (let guard = 0; guard < 40 && state.phase === 'play'; guard++) {
      const here = state.world.nodes[state.current];
      if (!here.scanned) scan(true);
      if (state.phase !== 'play') break;
      const options = neighbours()
        .filter((link) => link.edge.cost <= state.fuel)
        .sort((a, b) => {
          const na = state.world.nodes[a.to];
          const nb = state.world.nodes[b.to];
          const score = (n) => (isDiscoveryKind(n.kind) && !n.scanned ? 0 : n.scanned ? 3 : 1);
          return score(na) - score(nb) || a.edge.cost - b.edge.cost;
        });
      if (!options.length) break;
      jumpTo(options[0].to, true);
    }
    if (state.phase === 'play') {
      // The greedy route ran dry on this chart: show the honest end screen
      // for the run that was actually played, discoveries and all.
      endGame(false, 'The tanks sighed empty between stars. You drift, watching the Reach turn, ' +
        'with discoveries in the hold and no way home to sell them.');
    }
  }
}

if (shot) {
  stageShot(shot);
} else {
  newRun();
  state.phase = 'start';
  showStartOverlay();
}
requestAnimationFrame(frame);
