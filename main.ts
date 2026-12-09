// The token radar's entry: Node 22, standard library only.
//
// It reads the sealed snapshot (default /input/snapshot.json, or --input <file|dir>), scores every
// pre-token protocol with the model in lib/model.ts, refuses a board the gate would reject, and writes:
//   board.json   the ranked board (watchlist + early rows)
//   data.js      the same data the static dashboard reads, no fetch and no network
//   dashboard/   the static page, copied from this repository
//   screenshots/ the three images the judge reads, copied from this repository
//   dossier.json last, with the vendored make.fun library, so the scorer can rebuild it byte for byte.
//
// Outside the grader's container MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

/** The scorer's own caps (reference/gate.json): the text cap shapes the dossier's bytes, the rest refuse. */
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;
const MIN_SCREENSHOTS = 3;

/** --name <value> out of the arguments, or the fallback. */
function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const built = buildRadar(snapshot);
// Byte-stable output: ties on implied value are broken by slug ascending, so two runs on the same
// snapshot write identical bytes and rank stays aligned with the value order the gate checks.
const board = [...built.board].sort((a, b) => b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
const radar = { ...built.radar, rows: board.map((r) => built.radar.rows.find((x) => x.slug === r.slug)!) };
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token radar: the model wrote a board the gate refuses: ${issue}\n`);
  process.exit(1);
}

// The farm-plan gate, named per protocol so a bad step is findable: 3 to 12 steps, each 20 to 600
// characters once trimmed. Checked here, before anything is written, so a refused board writes no files.
const FARM_STEP_MIN = 20;
const FARM_STEP_MAX = 600;
const FARM_STEPS_MIN = 3;
const FARM_STEPS_MAX = 12;
for (const row of board) {
  if (row.farm_steps.length < FARM_STEPS_MIN || row.farm_steps.length > FARM_STEPS_MAX) {
    process.stderr.write(`token radar: ${row.slug} has ${row.farm_steps.length} farm steps, the gate takes ${FARM_STEPS_MIN} to ${FARM_STEPS_MAX}\n`);
    process.exit(1);
  }
  for (const step of row.farm_steps) {
    const len = step.trim().length;
    if (len < FARM_STEP_MIN || len > FARM_STEP_MAX) {
      process.stderr.write(`token radar: ${row.slug} has a farm step of ${len} characters (trimmed), the gate takes ${FARM_STEP_MIN} to ${FARM_STEP_MAX}\n`);
      process.exit(1);
    }
  }
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(out, 'data.js'), dataScript(radar));

/** Copy one directory's regular files into `to`, skipping names that start with a dot. */
function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

const dash = copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
if (dash.length === 0) {
  process.stderr.write('token radar: dashboard/ holds no files: the static page would be empty\n');
  process.exit(1);
}
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < MIN_SCREENSHOTS) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: hand in 3, the board, a detail view and a filtered view\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token radar: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters\n`);
    process.exit(1);
  }
}

// The dossier is written last: the scorer rebuilds it from this /output and compares bytes.
writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: { max_files: 400, max_bytes: 4_194_304 } }),
);

const top = board[0]!;
process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows scored ` +
    `(${radar.early_size} early, ${radar.live_size} live set aside); #1 is ${top.name} at $${top.implied_value_usd.toLocaleString('en-US')}\n` +
  `token radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ${join(out, 'dashboard')} (${dash.length} files), ` +
    `${join(out, 'screenshots')} (${shots.length} images) and ${join(out, 'dossier.json')}\n`,
);
