// world.js — the Starforge Reach: a seeded node-graph of star systems.
// Every run rolls a fresh chart from its seed, but a given seed always
// builds the same Reach, so a chart can be shared and replayed exactly.

export const WORLD_W = 880;
export const WORLD_H = 640;
export const NODE_COUNT = 18;
export const GOAL_DISCOVERIES = 5;
export const START_FUEL = 100;
export const START_HULL = 100;
export const SCAN_FUEL_COST = 2;

// Lanes longer than this are slingshot lanes: gravity whips the ship along,
// so they cost 40% less than their distance — but the whip can tear at the
// hull, siphon the tanks, or fling you past something wonderful.
export const SLINGSHOT_MIN_DIST = 215;
export const SLINGSHOT_DISCOUNT = 0.6;
export const SLINGSHOT_RISK = 0.38;

const NAME_A = [
  'Vesper', 'Kite', 'Anvil', 'Cinder', 'Hollow', 'Brine', 'Tallow', 'Sable',
  'Orison', 'Ferro', 'Glimmer', 'Havoc', 'Iolite', 'Juniper', 'Keel', 'Lumen',
  'Marrow', 'Nadir', 'Osprey', 'Pale', 'Quarry', 'Rook', 'Sinter', 'Threnody',
];
const NAME_B = [
  'Reach', 'Shoal', 'Gate', 'Verge', 'Deep', 'Spire', 'Harbour', 'Drift',
  'Crown', 'Well', 'March', 'Rest', 'Tide', 'Vault', 'Wing', 'Ferry',
];

// What a scan can uncover. `kind` drives the reward; flavour is per-kind.
export const TRAITS = {
  resource: {
    icon: '◆', label: 'Rich resource vein',
    finds: [
      'a seam of starforge ore glowing through cracked basalt',
      'rivers of liquid helium pooling in a glass crater',
      'a mountain of uncut drive-crystal, singing faintly',
    ],
  },
  ruins: {
    icon: '⌂', label: 'Ancient ruins',
    finds: [
      'a ring of toppled arches older than the Guild itself',
      'a buried observatory still tracking a dead star',
      'stairs descending into a lightless, humming city',
    ],
  },
  life: {
    icon: '❀', label: 'Living world',
    finds: [
      'forests of glass trees chiming in thin wind',
      'a warm ocean breathing under cracked ice',
      'migrating sky-whales circling the terminator line',
    ],
  },
  signal: {
    icon: '≋', label: 'Strange signal',
    finds: [
      'a repeating prime-number pulse from an empty orbit',
      'your own ship\'s name, broadcast back at you, slowed down',
      'a choir of beacons harmonising with nobody conducting',
    ],
  },
  anomaly: {
    icon: '✧', label: 'Space-time anomaly',
    finds: [
      'a knot where starlight bends the wrong way',
      'a bubble of yesterday, drifting slowly spinward',
      'gravity pointing politely sideways',
    ],
  },
  cache: {
    icon: '⛽', label: 'Fuel cache',
    finds: ['a Guild emergency cache, seals intact'],
  },
  repair: {
    icon: '⚒', label: 'Repair yard',
    finds: ['an automated repair yard, still taking customers'],
  },
  hazard: {
    icon: '☠', label: 'Hazard',
    finds: [
      'a minefield of ancient, patient torpedoes',
      'a radiation reef that chews through shielding',
      'pirate buoys marking somebody else\'s territory',
    ],
  },
  empty: {
    icon: '○', label: 'Barren system',
    finds: [
      'cold rocks and colder silence',
      'dust, gravel, and one very smug comet',
      'nothing the Guild would pay a credit for',
    ],
  },
};

const DISCOVERY_KINDS = ['resource', 'ruins', 'life', 'signal', 'anomaly'];

/** mulberry32: tiny deterministic PRNG, good enough for star charts. */
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedFromString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function shuffled(rng, list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Build one Reach. Node 0 is Forge Dock (home). Seven systems hide a
 * discovery (you need five), three hold fuel, one a repair yard, two are
 * hazards, the rest are barren. Lanes form a connected graph: a spanning
 * web of short hops plus a few long slingshot shortcuts.
 */
export function buildWorld(seed) {
  const rng = makeRng(seed);

  // --- place systems: jittered grid keeps them spread and clickable ---
  const cols = 5;
  const rows = 4;
  const cells = shuffled(rng, Array.from({ length: cols * rows }, (_, i) => i)).slice(0, NODE_COUNT);
  const nodes = cells.map((cell, id) => {
    const cx = cell % cols;
    const cy = Math.floor(cell / cols);
    return {
      id,
      x: 78 + cx * ((WORLD_W - 156) / (cols - 1)) + (rng() - 0.5) * 74,
      y: 74 + cy * ((WORLD_H - 170) / (rows - 1)) + (rng() - 0.5) * 62,
      name: '',
      kind: 'empty',
      find: '',
      hue: Math.floor(rng() * 360),
      radius: 13 + rng() * 9,
      scanned: false,
      hinted: false, // a neighbour's scan whispered about this system
      visited: false,
    };
  });
  // Home dock sits near the left edge so the survey pushes outward.
  nodes.sort((a, b) => a.x - b.x);
  nodes.forEach((node, id) => { node.id = id; });
  nodes[0].name = 'Forge Dock';
  nodes[0].kind = 'home';
  nodes[0].find = 'the dock that launched you';
  nodes[0].scanned = true;
  nodes[0].visited = true;
  nodes[0].radius = 17;

  const names = shuffled(rng, NAME_A.flatMap((a) => NAME_B.map((b) => `${a} ${b}`)));
  const traitDeck = shuffled(rng, [
    ...DISCOVERY_KINDS, 'resource', 'signal', // 7 discoveries, need 5
    'cache', 'cache', 'cache',
    'repair',
    'hazard', 'hazard',
    'empty', 'empty', 'empty', 'empty',
  ]);
  for (let i = 1; i < nodes.length; i++) {
    nodes[i].name = names[i];
    nodes[i].kind = traitDeck[i - 1];
    const finds = TRAITS[nodes[i].kind].finds;
    nodes[i].find = finds[Math.floor(rng() * finds.length)];
  }

  // --- lanes: nearest-neighbour web, then guarantee one connected graph ---
  const edgeKeys = new Set();
  const edges = [];
  const addEdge = (a, b) => {
    if (a === b) return;
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    const d = dist(nodes[a], nodes[b]);
    const slingshot = d >= SLINGSHOT_MIN_DIST;
    const rawCost = 3 + d / 26;
    edges.push({
      a, b,
      dist: d,
      slingshot,
      cost: Math.max(3, Math.round(rawCost * (slingshot ? SLINGSHOT_DISCOUNT : 1))),
    });
  };

  for (const node of nodes) {
    const near = nodes
      .filter((other) => other.id !== node.id)
      .sort((p, q) => dist(node, p) - dist(node, q));
    addEdge(node.id, near[0].id);
    addEdge(node.id, near[1].id);
    if (rng() < 0.55) addEdge(node.id, near[2].id);
  }
  // Long shortcuts: a handful of tempting slingshot lanes across the chart.
  const longPairs = [];
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const d = dist(nodes[i], nodes[j]);
      if (d >= SLINGSHOT_MIN_DIST && d <= 430) longPairs.push([i, j]);
    }
  }
  for (const [i, j] of shuffled(rng, longPairs).slice(0, 7)) addEdge(i, j);

  // Union-find stitch: if the web split into islands, bridge them.
  const parent = nodes.map((n) => n.id);
  const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  for (const e of edges) parent[find(e.a)] = find(e.b);
  for (let i = 1; i < nodes.length; i++) {
    if (find(i) !== find(0)) {
      const bridge = nodes
        .filter((n) => find(n.id) === find(0))
        .sort((p, q) => dist(nodes[i], p) - dist(nodes[i], q))[0];
      addEdge(i, bridge.id);
      parent[find(i)] = find(0);
    }
  }

  const adjacency = nodes.map(() => []);
  for (const edge of edges) {
    adjacency[edge.a].push({ to: edge.b, edge });
    adjacency[edge.b].push({ to: edge.a, edge });
  }
  for (const list of adjacency) list.sort((p, q) => p.edge.cost - q.edge.cost);

  // A fixed starfield backdrop, also seeded so screenshots are stable.
  const stars = Array.from({ length: 240 }, () => ({
    x: rng() * WORLD_W,
    y: rng() * WORLD_H,
    r: 0.6 + rng() * 1.7,
    tw: rng() * Math.PI * 2,
  }));
  const nebulae = Array.from({ length: 6 }, () => ({
    x: rng() * WORLD_W,
    y: rng() * WORLD_H,
    r: 130 + rng() * 220,
    hue: [222, 262, 190, 318, 36, 160][Math.floor(rng() * 6)],
  }));

  return { seed, rng, nodes, edges, adjacency, stars, nebulae };
}

export function isDiscoveryKind(kind) {
  return DISCOVERY_KINDS.includes(kind);
}

/** One seeded travel event for a jump; slingshot lanes roll on the risk table. */
export function rollJumpEvent(world, edge) {
  const roll = world.rng();
  if (edge.slingshot && roll < SLINGSHOT_RISK) {
    const pick = world.rng();
    if (pick < 0.42) return { type: 'anomaly-hull', hull: -(7 + Math.floor(world.rng() * 8)) };
    if (pick < 0.78) return { type: 'anomaly-fuel', fuel: -(5 + Math.floor(world.rng() * 7)) };
    return { type: 'anomaly-gift' };
  }
  if (!edge.slingshot && roll < 0.1) return { type: 'solar-wind', fuel: 4 };
  if (!edge.slingshot && roll > 0.94) return { type: 'micrometeor', hull: -5 };
  return { type: 'quiet' };
}
