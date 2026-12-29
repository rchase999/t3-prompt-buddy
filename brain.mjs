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

const oneLine = (text) => text.replace(/\s+/g, ' ').trim();

// Some models preface a good design opinion with a put-down about a short prompt.
// Keep the opinion. Never change the text that will go into the composer.
function verdict(say) {
  const line = oneLine(say);
  const opener = line.match(/^[^.!?]*[.!?](?:\s+|$)/)?.[0] ?? line;
  if (/\b(?:not|isn['’]t|is not) (?:a |an )?(?:real |clear )?(?:spec(?:ification)?|brief|prompt|instruction)\b/i.test(opener)) {
    return line.slice(opener.length) || 'here’s my pick.';
  }
  return line;
}

export function parseAnswer(text, { sent = false, again = false, before = [] } = {}) {
  const { job, quiet, say, prompt, add, counter } = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  if (quiet || job === null) return { quiet: true };
  // Older, locally edited personas may still return a replacement after the draft has gone.
  if (sent && prompt != null) return { quiet: true };
  const words = prompt ?? add;
  if (typeof say !== 'string' || !say.trim() || typeof words !== 'string' || !words.trim()) throw new Error('not a suggestion');
  // One paragraph, because a line break typed into the composer could split it.
  const message = oneLine(words);
  if (again && before.some((old) => oneLine(old).toLowerCase() === message.toLowerCase())) return { quiet: true };
  const card = { say: verdict(say), [prompt ? 'prompt' : 'add']: message };
  // Older or hand-edited personas can still give a usable suggestion without a comeback.
  if (typeof counter === 'string' && counter.trim() && counter.length <= 240) {
    const reply = verdict(counter);
    if (![card.say, message].some(line => line.toLowerCase() === reply.toLowerCase())) card.counter = reply;
  }
  return card;
}

// Don't spend a model call on a nod, even when the previous message had a tempting job in it.
const nod = /^(?:ok(?:ay)?(?: cool)?|yes(?: please| do it)?|(?:yes )?the (?:first|second|third|last) one|yep|no(?: thanks)?|sure|thanks(?: a lot)?|thank you|love it|looks good)[.!\s]*$/i;
export const isAcknowledgement = (draft, images) => !images && nod.test(draft.trim());

export async function think({ draft, typing = false, images = 0, title = '', thread = [], before = [], poked = false, sent = false, again = false }) {
  if (isAcknowledgement(draft, images)) return { quiet: true };
  const context = { title, thread, before, draft: draft.slice(0, 4000), typing, images, poked, sent, again };
  const input = `${persona}\n${JSON.stringify(context)}`;
  for (const brain of [claude, codex]) {
    try {
      return parseAnswer(await brain(input), context);
    } catch {} // not installed, signed out or talking nonsense: try the next one
  }
  return { error: true };
}
