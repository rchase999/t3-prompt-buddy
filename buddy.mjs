// Opens T3 Code and puts the buddy inside its window. Run through open.mjs by T3 Code's own binary
// acting as Node, so there is nothing to install and process.execPath is the app to open.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';
import { think } from './brain.mjs';
import { update } from './update.mjs';

const here = import.meta.dirname;
const windows = process.platform === 'win32';
const auto = process.argv[2] === 'auto'; // opened from a T3 Code shortcut, not from the start file
const runFile = `${tmpdir()}/t3-buddy-run`; // address of the T3 Code window the buddy is in
const asset = (name, type) => `data:${type};base64,${readFileSync(`${here}/assets/${name}`, 'base64')}`;
const text = (name) => readFileSync(`${here}/${name}`, 'utf8');
const source = `const IMAGE = ${JSON.stringify(asset('buddy.png', 'image/png'))};
const FONT = ${JSON.stringify(asset('shantell-sans.woff2', 'font/woff2'))};
const LOOK = ${JSON.stringify(text('look.css'))};
${text('page.js')}`;

const devtools = async (port, what) => (await fetch(`http://127.0.0.1:${port}/json/${what}`, { signal: AbortSignal.timeout(2000) })).json();
const address = async (port) => (await devtools(port, 'version')).webSocketDebuggerUrl; // unique per run

async function alreadyIn() {
  try {
    const saved = readFileSync(runFile, 'utf8');
    return (await address(new URL(saved).port)) === saved;
  } catch {
    return false;
  }
}

function freePort() {
  return new Promise((resolve) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function tell(message) {
  if (windows) {
    spawn('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.MessageBox]::Show('${message}', 'Buddy')`], { windowsHide: true });
  } else {
    spawn('osascript', ['-e', `display alert "Buddy" message "${message}"`]);
  }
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
    const answer = { ...(await think(question)), id: question.id };
    if (ws.readyState !== WebSocket.OPEN) return;
    send('Runtime.evaluate', { contextId: params.executionContextId, expression: `buddyAnswer(${JSON.stringify(answer)})` });
  };
  ws.onclose = done;
}

if (await alreadyIn()) {
  spawn(process.execPath, { detached: true, stdio: 'ignore' }).unref(); // just brings T3 Code forward
  process.exit();
}

const port = await freePort();
const app = spawn(process.execPath, [`--remote-debugging-port=${port}`], { detached: true, stdio: 'ignore' });
app.unref();

if (windows) spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', `${here}/autostart.ps1`, here, process.execPath], { windowsHide: true }).on('error', () => {});

let run;
// If T3 Code was already open, the new copy hands over to it and exits straight away.
for (let i = 0; i < 60 && !run && app.exitCode === null; i++) {
  await sleep(500);
  run = await address(port).catch(() => undefined);
}

if (!run) {
  // A double double-click: the first one may still be on its way in.
  for (let i = 0; i < 8; i++) {
    if (await alreadyIn()) process.exit();
    await sleep(1000);
  }
  if (!auto) tell(`T3 Code was already open, so I could not get in. When no agent is busy, quit it completely, then open it ${windows ? 'like you always do. I will be there!' : 'with me again.'}`);
} else {
  writeFileSync(runFile, run);
  // In the background, for the next time T3 Code opens. If it fails, for example offline, try again in 10 minutes.
  const refresh = async () => {
    const minutes = await update(here).then(() => 6 * 60, () => 10);
    setTimeout(refresh, minutes * 60_000).unref();
  };
  refresh();
  const attached = new Set();
  // T3 Code restarts itself for some settings and comes back on the same port, so allow a gap.
  for (let misses = 0; misses < 10; ) {
    try {
      const targets = await devtools(port, 'list');
      if (misses) writeFileSync(runFile, await address(port));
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
}
