// Starforge Survey — make.fun entry hand-in program.
//
// The game itself is plain static files under game/ (index.html, style.css
// and ES modules in game/src/), playable offline in a desktop browser with
// no network requests. This program's only job is delivery: copy game/ and
// screenshots/ next to this file into the output directory (/output in the
// grader, or MAKEFUN_OUTPUT_DIR locally) and write dossier.json there using
// buildDossier from the vendored make.fun library, so the judges receive
// the chart, the screenshots and a summary of the source in one bundle.
//
// Local check:
//   MAKEFUN_OUTPUT_DIR=/tmp/out-agen997 node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, type DossierCaps } from './vendor/makefun-game.ts';

const rootDir = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Scorer caps for this bounty: dossier text budget, at most four
// screenshots of 256 KiB each, and the game tree limits.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function deliver(): void {
  mkdirSync(outputDir, { recursive: true });

  const gameDir = join(rootDir, 'game');
  if (!existsSync(join(gameDir, 'index.html'))) {
    throw new Error(`game/index.html not found beside main.ts (looked in ${gameDir})`);
  }
  cpSync(gameDir, join(outputDir, 'game'), { recursive: true });

  const shotsDir = join(rootDir, 'screenshots');
  mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
  if (existsSync(shotsDir)) {
    cpSync(shotsDir, join(outputDir, 'screenshots'), { recursive: true });
  }

  const dossier = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(
    `Starforge Survey delivered to ${outputDir}: game/, screenshots/, ` +
    `dossier.json (${dossier.length} bytes)`,
  );
}

deliver();
