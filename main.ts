// HEDGECRAFT: The Sundial Labyrinth — make.fun entry hand-in script (Node 22, stdlib only).
// Copies static game/ and screenshots/ into MAKEFUN_OUTPUT_DIR (or /output) and emits dossier.json.

import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyDirectoryClean(src: string, dest: string): void {
  if (existsSync(dest)) {
    rmSync(dest, { recursive: true, force: true });
  }
  mkdirSync(dest, { recursive: true });
  if (existsSync(src)) {
    cpSync(src, dest, { recursive: true });
  }
}

function main(): void {
  mkdirSync(outDir, { recursive: true });
  copyDirectoryClean(join(repoRoot, 'game'), join(outDir, 'game'));
  copyDirectoryClean(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'));

  try {
    const dossierBytes = buildDossier(outDir, CAPS);
    writeFileSync(join(outDir, 'dossier.json'), dossierBytes);
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(`HEDGECRAFT dossier check failed: ${err.message}`);
      process.exitCode = 1;
      return;
    }
    throw err;
  }
}

main();
