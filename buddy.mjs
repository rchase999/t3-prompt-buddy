// Opens T3 Code and puts the buddy inside its window. Run through open.mjs by T3 Code's own binary
// acting as Node, so there is nothing to install and process.execPath is the app to open.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';
import { rest, think, warm } from './brain.mjs';
import { update } from './update.mjs';

const here = import.meta.dirname;
const windows = process.platform === 'win32';
// 'auto': opened from a T3 Code shortcut. 'swap': a new version taking over from the one before it.
// Nothing: opened from the installer or the start file.
const how = process.argv[2];
const runFile = `${tmpdir()}/t3-buddy-run`; // the T3 Code window the buddy is in, and which process looks after him
const asset = (name, type) => `data:${type};base64,${readFileSync(`${here}/assets/${name}`, 'base64')}`;
const text = (name) => readFileSync(`${here}/${name}`, 'utf8');
// In braces, so a new version can use the same names again in a window that already had the old one.
const source = `{
const IMAGE = ${JSON.stringify(asset('buddy.png', 'image/png'))};
const FONT = ${JSON.stringify(asset('shantell-sans.woff2', 'font/woff2'))};
const HELLO = ${how !== 'swap'};
const LOOK = ${JSON.stringify(text('look.css'))};
const TRICKS = ${text('tricks.json')};
${text('page.js')}
}`;

const devtools = async (port, what) => (await fetch(`http://127.0.0.1:${port}/json/${what}`, { signal: AbortSignal.timeout(2000) })).json();
const address = async (port) => (await devtools(port, 'version')).webSocketDebuggerUrl; // unique per run

// The open T3 Code, if the buddy can be in it. `looked`: whether someone is still looking after him there.
async function inside() {
  try {
    const [run, pid] = readFileSync(runFile, 'utf8').split('\n');
    const { port } = new URL(run);
    if ((await address(port)) !== run) return;
    let looked = true; // also without a pid: the first published version did not write one
    try {
      if (pid) process.kill(pid, 0); // only asks whether it exists
    } catch {
      looked = false;
    }
    return { run, port, pid, looked };
  } catch {}
}

function freePort() {
  return new Promise((resolve) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

const powershell = (...args) => spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ...args], { windowsHide: true }).on('error', () => {});

// Starts T3 Code with a way in. If it was already open, the new copy hands over to it and exits straight away.
async function open() {
  const port = await freePort();
  const app = spawn(process.execPath, [`--remote-debugging-port=${port}`], { detached: true, stdio: 'ignore' });
  app.unref();
  for (let i = 0, left = 16; i < 60 && left; i++) {
    await sleep(500);
    const run = await address(port).catch(() => undefined);
    if (run) return { run, port };
    if (app.exitCode === null) continue;
    // Look a little longer: one that was just closing opens again by itself on this port,
    // and after a double double-click the first one may still be on its way in.
    if (await inside()) process.exit();
    left--;
  }
}

async function offerRestart() {
  if (!windows) {
    spawn('osascript', ['-e', 'display alert "Buddy" message "T3 Code was already open, so I could not get in. When no agent is busy, quit it completely, then open it with me again."']);
    return false;
  }
  const [code] = await once(powershell(`${here}/restart.ps1`, process.execPath), 'close');
  return code === 0;
}

// Starts the new version next to this one. It takes over by putting its own name in the run file.
function swap() {
  spawn(process.execPath, [`${here}/open.mjs`, 'swap'], { detached: true, stdio: 'ignore', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } }).unref();
}

function attach(target, done) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let id = 0;
  const send = (method, params) => ws.send(JSON.stringify({ id: ++id, method, params }));
  ws.onopen = () => {
    send('Runtime.enable');
    send('Page.enable');
    send('Runtime.addBinding', { name: 'askBuddy', executionContextName: 'buddy' });
    // Its own JS world: the buddy can use the page, the page cannot reach the buddy.
    send('Page.addScriptToEvaluateOnNewDocument', { source, worldName: 'buddy', runImmediately: true });
  };
  ws.onmessage = async ({ data }) => {
    const { method, params } = JSON.parse(data);
    if (method !== 'Runtime.bindingCalled') return;
    const question = JSON.parse(params.payload);
    if (question.warm) return warm();
    const answer = { ...(await think(question)), id: question.id };
    if (ws.readyState !== WebSocket.OPEN) return;
    send('Runtime.evaluate', { contextId: params.executionContextId, expression: `buddyAnswer(${JSON.stringify(answer)})` });
  };
  ws.onclose = done;
}

let place = await inside();

// Just brings T3 Code forward. But one that is closing right now opens again with this, so it needs the way in.
if (place && how !== 'swap') spawn(process.execPath, [`--remote-debugging-port=${place.port}`], { detached: true, stdio: 'ignore' }).unref();

if (place?.looked && how !== 'swap') {
  // Without a pid the one looking after him is too old to hand over, so the new version waits for the next opening.
  if (how !== 'auto' && (await update(here).catch(() => false)) && place.pid) swap();
  process.exit();
}

if (!place && how === 'swap') process.exit(); // T3 Code was closed in the meantime
if (windows) powershell(`${here}/autostart.ps1`, here, process.execPath);
place ??= await open();
if (!place && how !== 'auto' && (await offerRestart())) place = await open();

if (place) {
  const { port } = place;
  let mine = `${place.run}\n${process.pid}`;
  writeFileSync(runFile, mine);

  // In the background. A new version goes straight into the open window.
  const later = () => setTimeout(refresh, 15 * 60_000).unref();
  const refresh = async () => {
    if (await update(here).catch(() => false)) swap();
    later();
  };
  if (how === 'swap') later(); // never straight away, or a file that keeps disappearing would swap him non-stop
  else refresh();

  const attached = new Set();
  // T3 Code restarts itself for some settings and comes back on the same port, so allow a gap.
  for (let misses = 0; misses < 10; ) {
    try {
      if (!existsSync(runFile)) writeFileSync(runFile, mine); // temporary files get cleaned up
      if (readFileSync(runFile, 'utf8') !== mine) process.exit(); // a newer version took over
    } catch {} // another program has it open for a moment
    try {
      const targets = await devtools(port, 'list');
      const now = `${await address(port)}\n${process.pid}`; // a new address if T3 Code restarted itself
      if (now !== mine) {
        writeFileSync(runFile, now);
        mine = now;
      }
      misses = 0;
      for (const target of targets) {
        // Only T3 Code's own windows, never a site open in its preview browser.
        if (target.type !== 'page' || !target.url.startsWith('t3code://app/') || attached.has(target.id)) continue;
        attached.add(target.id);
        attach(target, () => attached.delete(target.id));
      }
    } catch {
      misses++;
    }
    await sleep(3000);
  }
  rest(); // T3 Code was closed
}
