// Keeps this folder the same as the GitHub repository, so a change pushed there reaches every buddy by itself.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

const REPO = 'rchase999/t3-prompt-buddy';
const RECORD = '.installed.json'; // the version in this folder, and what each file looked like when it arrived
const run = promisify(execFile);

const hash = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const filesIn = (folder) => readdirSync(folder, { recursive: true }).filter((name) => name !== RECORD && statSync(join(folder, name)).isFile());

// Written next to the file and then swapped in, so being cut off never leaves half a file.
function replace(file, content) {
  writeFileSync(`${file}.new`, content);
  renameSync(`${file}.new`, file);
}

export function installed(folder) {
  try {
    return JSON.parse(readFileSync(join(folder, RECORD), 'utf8'));
  } catch {
    const first = { version: '', files: Object.fromEntries(filesIn(folder).map((name) => [name, [hash(join(folder, name))]])) };
    replace(join(folder, RECORD), JSON.stringify(first));
    return first;
  }
}

// Copies the new files in, except over a file that was changed by hand: that one stays as it is.
// True if that changed anything.
export function install(fresh, folder, version) {
  const record = installed(folder);
  const save = () => replace(join(folder, RECORD), JSON.stringify(record));
  const names = filesIn(fresh).filter((name) => {
    const target = join(folder, name);
    return !existsSync(target) || [...(record.files[name] ?? []), hash(join(fresh, name))].includes(hash(target));
  });
  // Until it is finished, both the old and the new file count as ours, so it can be cut off and done again.
  for (const name of names) record.files[name] = [...(record.files[name] ?? []), hash(join(fresh, name))];
  save();
  let changed = false;
  for (const name of names) {
    const target = join(folder, name);
    const content = readFileSync(join(fresh, name));
    if (existsSync(target) && readFileSync(target).equals(content)) continue;
    changed = true;
    // The first time there is no telling whether an old file was changed by hand, so keep a copy.
    if (!record.version && existsSync(target) && !existsSync(`${target}.old`)) copyFileSync(target, `${target}.old`);
    mkdirSync(dirname(target), { recursive: true });
    replace(target, content);
  }
  for (const name of names) record.files[name] = [hash(join(fresh, name))];
  for (const name of Object.keys(record.files)) if (!existsSync(join(fresh, name))) delete record.files[name]; // no longer part of him
  record.version = version;
  save();
  return changed;
}

async function get(url, headers) {
  const answer = await fetch(url, { headers, signal: AbortSignal.timeout(60_000) });
  if (!answer.ok) throw new Error(`${answer.status} from ${url}`);
  return answer;
}

// True if the folder now holds something newer than before.
export async function update(folder) {
  if (existsSync(join(folder, '.git'))) return false; // someone is working on the buddy here
  const { version, files } = installed(folder);
  const latest = await (await get(`https://api.github.com/repos/${REPO}/commits/HEAD`, { Accept: 'application/vnd.github.sha' })).text();
  if (latest === version && Object.keys(files).every((name) => existsSync(join(folder, name)))) return false;
  const work = mkdtempSync(join(tmpdir(), 't3-buddy-'));
  try {
    const fresh = join(work, 'fresh');
    mkdirSync(fresh);
    writeFileSync(join(work, 'new.tgz'), Buffer.from(await (await get(`https://codeload.github.com/${REPO}/tar.gz/${latest}`)).arrayBuffer()));
    await run('tar', ['-xzf', 'new.tgz', '-C', 'fresh', '--strip-components=1'], { cwd: work, windowsHide: true });
    // A version that fails its own tests is never installed, or T3 Code might stop opening.
    await run(process.execPath, ['test.mjs'], { cwd: fresh, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
    return install(fresh, folder, latest);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
