// Turns a draft into a suggestion, using whichever coding agent is already signed in. No API key.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

const persona = readFileSync(`${import.meta.dirname}/persona.md`, 'utf8');

// Fixed strings only: the persona and the draft go in through stdin, never through the shell.
const BRAINS = [
  'claude -p --model haiku --safe-mode --tools "" --no-session-persistence --system-prompt "Follow the instructions in the message."',
  'codex exec --ephemeral --skip-git-repo-check --ignore-user-config -s read-only -c model_reasoning_effort=low -',
];

function run(cmd, input) {
  return new Promise((resolve, reject) => {
    // The agent sees its working folder, so keep it out of anything that looks like the user's project.
    const child = spawn(cmd, { shell: true, cwd: tmpdir(), windowsHide: true });
    const timer = setTimeout(() => {
      // On Windows, killing the shell would leave the agent it started running.
      if (process.platform === 'win32') spawn('taskkill', ['/pid', child.pid, '/t', '/f'], { windowsHide: true });
      else child.kill();
      reject(new Error('too slow'));
    }, 30_000);
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (chunk) => (out += chunk));
    child.stderr.resume();
    child.stdin.on('error', () => {}); // the command may not exist; 'close' reports it
    child.on('error', reject);
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(out);
      else reject(new Error(`exit ${code}`));
    });
    child.stdin.end(input);
  });
}

export function parseAnswer(text) {
  const answer = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  if (answer.quiet) return { quiet: true };
  if (answer.asis && typeof answer.say === 'string' && answer.say.trim()) return { say: answer.say.trim(), asis: true };
  if (typeof answer.say !== 'string' || typeof answer.prompt !== 'string' || !answer.prompt.trim()) throw new Error('not a suggestion');
  // One paragraph, because a line break typed into the composer could split it.
  return { say: answer.say.trim(), prompt: answer.prompt.replace(/\s+/g, ' ').trim() };
}

export async function think({ draft, typing = false, images = 0, title = '', thread = [], poked = false }) {
  const input = `${persona}\n${JSON.stringify({ title, thread, draft: draft.slice(0, 4000), typing, images, poked })}`;
  for (const cmd of BRAINS) {
    try {
      const answer = parseAnswer(await run(cmd, input));
      return answer.asis && typing ? { quiet: true } : answer; // not finished yet, so too early to send
    } catch {} // not installed, signed out or talking nonsense: try the next one
  }
  return { error: true };
}
