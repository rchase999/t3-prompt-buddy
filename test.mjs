import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { isAcknowledgement, parseAnswer, resultIn } from './brain.mjs';
import { install, installed } from './update.mjs';

const here = import.meta.dirname;

test('reads a suggestion wrapped in chatter and flattens it to one paragraph', () => {
  const text = 'Sure!\n```json\n{"say":" Mine! ","prompt":"Find it.\\n\\nShow me {3}."}\n```';
  assert.deepEqual(parseAnswer(text), { say: 'Mine!', prompt: 'Find it. Show me {3}.' });
});

test('reads an extra that goes behind their own words', () => {
  assert.deepEqual(parseAnswer('{"say":"two to compare?","add":"Show me two\\nversions."}'), { say: 'two to compare?', add: 'Show me two versions.' });
  assert.throws(() => parseAnswer('{"add":"Show me two versions."}'));
});

test('finds the result between everything else Claude prints', () => {
  const lines = ['a warning', '{"type":"assistant","text":"\\"type\\":\\"result\\""}', '{"ms":5,"type":"result","result":"{}"}'];
  assert.equal(resultIn(lines.join('\n')), undefined); // the last line may be cut off
  assert.equal(resultIn(`${lines.join('\n')}\n`), '{}');
});

test('stays quiet when told to, or when there is nothing to do', () => {
  for (const text of ['{"job":"add a page","quiet":true}', '{"job":null}', '{"job":null,"say":"hi","add":"Do it."}']) assert.deepEqual(parseAnswer(text), { quiet: true });
});

test('a follow-up can only add and a second idea must be new', () => {
  const add = '{"say":"a little preview?","add":"Show me on a phone."}';
  const rewrite = '{"say":"a little preview?","prompt":"Make a mockup."}';
  assert.deepEqual(parseAnswer(rewrite, { sent: true }), { quiet: true });
  assert.equal(parseAnswer(add, { sent: true }).add, 'Show me on a phone.');
  assert.deepEqual(parseAnswer(add, { again: true, before: [' show me on   a phone.'] }), { quiet: true });
  assert.equal(parseAnswer(add, { again: true, before: ['Test the form.'] }).add, 'Show me on a phone.');
});

test('a comeback belongs to the card, never the message to insert', () => {
  const card = { say: 'i vote for a shortlist.', prompt: 'Pick the best five photos.' };
  const parse = counter => parseAnswer(JSON.stringify({ ...card, counter }));
  assert.deepEqual(parse('  you still\nchoose! '), { ...card, counter: 'you still choose!' });
  for (const invalid of [null, '', 12, card.say, card.prompt, 'x'.repeat(241)]) {
    assert.deepEqual(parse(invalid), card);
  }
});

test('critic keeps the design opinion and drops a dig at the prompt', () => {
  const add = 'Show me a preview with more space.';
  const say = '“prettier” is a vibe, not a spec. give the heading room.';
  assert.deepEqual(parseAnswer(JSON.stringify({say, add})), { say: 'give the heading room.', add });
  const critique = 'this page needs a breather. give the heading room.';
  assert.equal(parseAnswer(JSON.stringify({say: critique, add})).say, critique);
});

test('only bare acknowledgements skip the model', () => {
  for (const draft of ['thanks!', 'ok cool', 'yes the second one', 'no thanks']) {
    assert.ok(isAcknowledgement(draft, 0));
  }
  assert.ok(!isAcknowledgement('yes please change the header', 0));
  assert.ok(!isAcknowledgement('looks good', 1));
});

test('rejects anything that is not a suggestion, so the next brain gets a go', () => {
  for (const text of ['', 'Please log in', '{}', '{"say":"hi"}', '{"say":"hi","prompt":"  "}']) assert.throws(() => parseAnswer(text), text);
});

test('every trick is a short line and one paragraph to send', () => {
  const tricks = JSON.parse(readFileSync(join(here, 'tricks.json'), 'utf8'));
  assert.equal(new Set(tricks.map(card => card.id)).size, tricks.length);
  assert.deepEqual(new Set(tricks.map(card => card.group)), new Set(['create', 'choose', 'check', 'organize']));
  for (const { id, say, prompt } of tricks) {
    assert.match(id, /^[a-z]+(-[a-z]+)*$/);
    assert.ok(say.split(' ').length <= 12, say);
    assert.deepEqual(parseAnswer(JSON.stringify({ say, prompt })), { say, prompt });
    assert.ok(prompt.split(' ').length <= 60, prompt);
  }
});

test('every script can be read, so an update cannot stop T3 Code from opening', () => {
  for (const name of readdirSync(here).filter((name) => /\.m?js$/.test(name))) execFileSync(process.execPath, ['--check', join(here, name)]);
});

test('updates', async (t) => {
  let work;
  const put = (name, text) => (mkdirSync(dirname(join(work, name)), { recursive: true }), writeFileSync(join(work, name), text));
  const look = (name) => readFileSync(join(work, 'mine', name), 'utf8');
  const go = (version) => install(join(work, 'fresh'), join(work, 'mine'), version);
  t.beforeEach(() => {
    work = mkdtempSync(join(tmpdir(), 't3-buddy-test-'));
    for (const name of ['page.js', 'persona.md']) put(`mine/${name}`, 'one');
    for (const name of ['page.js', 'persona.md', 'assets/hat.png']) put(`fresh/${name}`, 'two');
  });
  t.afterEach(() => rmSync(work, { recursive: true, force: true }));

  await t.test('replace old files, add new ones and leave what was changed by hand', () => {
    installed(join(work, 'mine'));
    put('mine/persona.md', 'my own words');
    assert.equal(go('v2'), true);
    assert.equal(go('v2b'), false); // nothing new in it, so no reason to swap him
    assert.deepEqual([look('page.js'), look('assets/hat.png'), look('persona.md')], ['two', 'two', 'my own words']);
    for (const name of ['page.js', 'persona.md']) put(`fresh/${name}`, 'three');
    go('v3');
    assert.deepEqual([look('page.js'), look('persona.md'), installed(join(work, 'mine')).version], ['three', 'my own words', 'v3']);
  });

  await t.test('keep a copy of files changed before the first start', () => {
    put('mine/persona.md', 'my own words');
    go('v2');
    assert.deepEqual([look('persona.md'), look('persona.md.old')], ['two', 'my own words']);
    const record = installed(join(work, 'mine'));
    writeFileSync(join(work, 'mine/.installed.json'), JSON.stringify({ ...record, version: '' })); // as if it was cut off at the very end
    for (const name of ['page.js', 'persona.md']) put(`fresh/${name}`, 'three');
    rmSync(join(work, 'fresh/assets/hat.png'));
    go('v3');
    assert.deepEqual([look('persona.md'), look('persona.md.old')], ['three', 'my own words']);
    assert.deepEqual(Object.keys(installed(join(work, 'mine')).files).sort(), ['page.js', 'persona.md']); // the hat left the project
  });

  await t.test('carry on after being cut off halfway', () => {
    installed(join(work, 'mine'));
    mkdirSync(join(work, 'mine/persona.md.new')); // makes the second file fail
    assert.throws(() => go('v2'));
    assert.deepEqual([look('page.js'), look('persona.md')], ['two', 'one']);
    rmSync(join(work, 'mine/persona.md.new'), { recursive: true });
    for (const name of ['page.js', 'persona.md']) put(`fresh/${name}`, 'three');
    go('v3');
    assert.deepEqual([look('page.js'), look('persona.md')], ['three', 'three']);
  });
});
