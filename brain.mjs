// Turns a draft into a suggestion, using whichever coding agent is already signed in. No API key.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

const persona = readFileSync(`${import.meta.dirname}/persona.md`, 'utf8');

// Fixed strings only: the persona and the draft go in through stdin, never through the shell.
const CLAUDE = 'claude -p --model haiku --effort low --safe-mode --tools "" --no-chrome --no-session-persistence --system-prompt "Follow the instructions in the message." --input-format stream-json --output-format stream-json --verbose';
const CODEX = 'codex exec --ephemeral --skip-git-repo-check --ignore-user-config -s read-only -c model_reasoning_effort=low -';

function start(cmd) {
  // The agent sees its working folder, so keep it out of anything that looks like the user's project.
  const child = spawn(cmd, { shell: true, cwd: tmpdir(), windowsHide: true });
  child.stdin.on('error', () => {}); // the command may not exist; 'close' reports it
  child.stdout.setEncoding('utf8');
  child.stderr.resume();
  return child;
}

// `find` gets the answer out of what was printed so far, or nothing if it is not there yet.
function ask(child, input, find) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      // On Windows, killing the shell would leave the agent it started running.
      if (process.platform === 'win32') spawn('taskkill', ['/pid', child.pid, '/t', '/f'], { windowsHide: true });
      else child.kill();
      reject(new Error('too slow'));
    }, 30_000);
    let out = '';
    child.stdout.on('data', (chunk) => {
      out += chunk;
      try {
        const answer = find(out);
        if (answer) resolve(answer);
      } catch (error) {
        reject(error);
      }
    });
    child.on('error', reject);
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(out);
      else reject(new Error(`exit ${code}`));
    });
    child.stdin.end(input);
  });
}

// Starting Claude takes as long as its answer, so one is started ahead. It only waits, and asks nothing before it gets a draft.
let ready;
export function warm() {
  if (ready) return;
  const child = (ready = start(CLAUDE));
  child.on('error', () => {});
  child.on('close', () => {
    if (ready === child) ready = undefined;
  });
  setTimeout(() => ready === child && rest(), 3 * 60_000).unref();
}

export function rest() {
  ready?.stdin.end(); // it leaves when it hears there is nothing to do
  ready = undefined;
}

function claude(input) {
  const child = ready ?? start(CLAUDE);
  ready = undefined;
  warm(); // for the next one
  return ask(child, `${JSON.stringify({ type: 'user', message: { role: 'user', content: input } })}\n`, resultIn);
}

// Claude prints one JSON object per line. The last line may still be on its way.
export function resultIn(out) {
  const line = out.split('\n').slice(0, -1).find((line) => line.startsWith('{') && line.includes('"type":"result"'));
  return line && JSON.parse(line).result;
}

const codex = (input) => ask(start(CODEX), input, () => {});

export function parseAnswer(text) {
  const { job, quiet, say, prompt, add } = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  if (quiet || job === null) return { quiet: true };
  const words = prompt ?? add;
  if (typeof say !== 'string' || typeof words !== 'string' || !words.trim()) throw new Error('not a suggestion');
  // One paragraph, because a line break typed into the composer could split it.
  return { say: say.trim(), [prompt ? 'prompt' : 'add']: words.replace(/\s+/g, ' ').trim() };
}

export async function think({ draft, typing = false, images = 0, title = '', thread = [], before = [], poked = false }) {
  const input = `${persona}\n${JSON.stringify({ title, thread, before, draft: draft.slice(0, 4000), typing, images, poked })}`;
  for (const brain of [claude, codex]) {
    try {
      return parseAnswer(await brain(input));
    } catch {} // not installed, signed out or talking nonsense: try the next one
  }
  return { error: true };
}
