// Junkyard Tinker — make.fun hand-in program (Node 22, stdlib only).
//
// The game is plain static files under game/ (game/index.html + ES modules,
// no build step, no network). This program copies game/ and screenshots/
// beside this file into /output (or MAKEFUN_OUTPUT_DIR outside the grader)
// and writes /output/dossier.json with the vendored make.fun library.
//
// The grader runs as uid 65534 on a read-only filesystem with /output as a
// mount: this program never deletes or replaces the output directory itself,
// it only creates it (mkdirSync, recursive) and writes files inside it.

import { cpSync, existsSync, mkdirSync, writeFileSync, readdirSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Only ever create the output dir and write into it — never remove it.
mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's caps, as the kit documents them: 160 KiB of dossier text,
// at most 4 screenshots of 256 KiB each, game/ at most 993 entries / 48 MiB.
const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log(`Junkyard Tinker handed in: ${countFiles(join(out, 'game'))} game files, ${countFiles(join(out, 'screenshots'))} screenshots.`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error('main.ts: no dossier.json written — buildDossier refused:');
  console.error(`  ${err.message}`);
  console.error('  (local check: game/index.html present, screenshots 3-4, each <= 256 KiB)');
  process.exitCode = 1;
}

function countFiles(dir) {
  let n = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) n += countFiles(join(dir, e.name));
    else if (e.isFile()) n++;
  }
  return n;
}

// Keep lstatSync referenced for the tree walk helper above (no symlinks in
// game/ by construction; the dossier builder itself enforces the rule).
void lstatSync;
