// main.ts — the hand-in program for "Harbour v Summit", a five-a-side
// football game. The game itself is the static site under game/ (open
// game/index.html in a desktop browser and play; it loads nothing from the
// network). This program's whole job is the hand-in: copy game/ and
// screenshots/ from beside this file into the output directory, then write
// the dossier the judge reads, using the vendored make.fun library so the
// bytes are exactly the ones the gate rebuilds and compares.
//
// Run it the way the grader does (MAKEFUN_OUTPUT_DIR stands in for /output
// outside the grader's container):
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

// The gate's shape for this bounty, as the kit states it: the dossier text
// is capped, at most four screenshots of at most 256 KiB each, and game/
// holds at most 993 entries and 48 MiB with no path over 1000 bytes.
const HAND_IN_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const repoDir = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

function copyHandIn() {
  mkdirSync(outputDir, { recursive: true });
  cpSync(join(repoDir, 'game'), join(outputDir, 'game'), { recursive: true });
  mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
  const shotsDir = join(repoDir, 'screenshots');
  if (existsSync(shotsDir)) {
    cpSync(shotsDir, join(outputDir, 'screenshots'), { recursive: true });
  }
}

// A one-line receipt of what was handed in, printed on success. It counts
// files rather than trusting the copy, so a local run shows at a glance
// that the whole game made it across.
function handInSummary() {
  const gameFiles = countFiles(join(outputDir, 'game'));
  const shotFiles = readdirSync(join(outputDir, 'screenshots')).filter((name) => !name.startsWith('.'));
  const dossierBytes = statSync(join(outputDir, 'dossier.json')).size;
  return `harbour-v-summit: handed in ${gameFiles} game files, ${shotFiles.length} screenshots, dossier ${dossierBytes} bytes`;
}

function countFiles(dir: string): number {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) total += countFiles(join(dir, entry.name));
    else total += 1;
  }
  return total;
}

// On a refusal, the library names only its first problem. This inventory of
// what was handed in — the largest game files and every screenshot with its
// size — usually shows which cap the entry is over without a second tool.
function refusalInventory() {
  const lines: string[] = [];
  const files: { path: string; bytes: number }[] = [];
  const walk = (dir: string, prefix: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
      if (entry.isDirectory()) walk(join(dir, entry.name), path);
      else files.push({ path, bytes: statSync(join(dir, entry.name)).size });
    }
  };
  walk(join(outputDir, 'game'), 'game');
  files.sort((a, b) => b.bytes - a.bytes);
  for (const file of files.slice(0, 3)) lines.push(`  largest: ${file.path} (${file.bytes} bytes)`);
  const shotsDir = join(outputDir, 'screenshots');
  for (const name of readdirSync(shotsDir).sort()) {
    lines.push(`  screenshot: ${name} (${statSync(join(shotsDir, name)).size} bytes)`);
  }
  return lines.join('\n');
}

copyHandIn();
try {
  const dossier = buildDossier(outputDir, HAND_IN_CAPS);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(handInSummary());
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // The library refuses at its first problem; say plainly what it was, add
  // the inventory, and fail the run, so a local run surfaces the problem
  // before a submission does.
  console.error(`harbour-v-summit: the dossier was refused: ${err.message}`);
  console.error(refusalInventory());
  process.exitCode = 1;
}
