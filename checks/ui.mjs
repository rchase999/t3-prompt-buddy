// Optional integration checks. Run with Playwright installed, independently of the update tests.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const read = (name, enc = 'utf8') => readFileSync(new URL('../' + name, import.meta.url), enc);
const inject = `{
  const IMAGE="data:image/png;base64,${read('assets/buddy.png', 'base64')}";
  const FONT="data:font/woff2;base64,${read('assets/shantell-sans.woff2', 'base64')}";
  const HELLO=false, LOOK=${JSON.stringify(read('look.css'))}, TRICKS=${read('tricks.json')};
  ${read('page.js')}
}`;
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 600, height: 440 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(3000);
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.error(e); });
  await page.route('https://buddy.test/**', route => route.fulfill({contentType:'text/html; charset=utf-8', body:`
    <style>
      body {background:#1a191d; font:15px/1.5 system-ui; color:#f5f1eb}
      form {position:absolute; bottom:18px; left:20px; right:20px; padding:15px; border:1px solid #48474c;
        border-radius:18px; background:#28282d; box-shadow:0 6px 10px #0002}
      .composer-tiptap {outline:none; min-height:40px}
      .composer-tiptap:empty::before {content:"Ask anything";color:#aaa9ae}
      footer {display:flex;justify-content:space-between;align-items:center;color:#aeabb3;font-size:14px}
      b {border-radius:50%;width:28px;background:#f8f7f5;color:#222126;text-align:center;font:20px/28px system-ui}
    </style>
    <section></section><form data-slot="composer-host" data-chat-composer-form>
      <div class="composer-tiptap" contenteditable="true"></div><footer>＋　 Auto <b>↑</b></footer>
    </form>`}));
  await page.goto('https://buddy.test/#one');
  await page.evaluate(() => {
    window.calls = [];
    window.askBuddy = data => { const q = JSON.parse(data); if (!q.warm) calls.push(q); };
    let now = Date.now();
    Date.now = () => now;
    const callbacks = new Set();
    window.setInterval = fn => { callbacks.add(fn); return fn; };
    window.clearInterval = fn => callbacks.delete(fn);
    window.tick = (elapsed = 1200) => { now += elapsed; for (const fn of callbacks) fn(); };
    window.send = () => {
      const editor = document.querySelector('.composer-tiptap');
      editor.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', bubbles:true}));
      const row = document.createElement('div');
      row.dataset.messageId = String(Date.now());
      row.dataset.messageRole = 'user';
      row.textContent = editor.innerText;
      document.querySelector('section').append(row);
      editor.innerHTML = '';
      tick();
    };
  });
  const run = () => page.addScriptTag({ content: inject });
  const tick = (ms) => page.evaluate(ms => tick(ms), ms);
  const send = () => page.evaluate(() => send());
  const editor = page.locator('.composer-tiptap');
  const get = selector => page.locator('#t3-buddy').locator(selector);
  const click = selector => get(selector).click();
  const name = label => page.getByRole('button', {name:label, exact:true}).click();
  const buddy = () => get('.buddy').click({ position: { x: 40, y: 29 } });
  const last = () => page.evaluate(() => calls.at(-1));
  const count = () => page.evaluate(() => calls.length);
  const reply = data => page.evaluate(data => buddyAnswer({id:calls.at(-1).id, ...data}),data);
  const draft = async text => { await editor.fill(text); await tick(); await tick(); };
  const kind = async value => assert.equal(await get('.bubble').getAttribute('data-kind'), value);
  const quiet = async () => assert.equal(await get('.bubble').innerText(), '');
  const shot = async name => {
    await page.evaluate(() => document.fonts.ready);
    if (process.env.BUDDY_SHOTS) await page.screenshot({path:join(process.env.BUDDY_SHOTS,name+'.png')});
    const rect = await get('.bubble').boundingBox();
    const viewport = page.viewportSize();
    assert.ok(rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= viewport.width, JSON.stringify(rect));
    assert.equal(await get('.bubble').evaluate(el => el.scrollWidth - el.clientWidth), 0);
  };

  await run();
  await tick(); await tick(); await buddy(); await kind('menu'); await shot('menu');
  await name('help me pick'); await kind('trick'); await shot('trick');
  const first = await get('.prompt').innerText();
  await click('.next'); assert.notEqual(await get('.prompt').innerText(), first);
  await click('.back'); assert.equal(await get('.prompt').innerText(), first);
  await name('all tricks'); await name('threads & projects'); await click('.main');
  assert.match(await editor.innerText(), /project/);
  await tick(); assert.equal(await count(), 0);
  await draft('add a contact page');
  assert.equal(await count(), 1);
  const extra = {say:'one email typo better not wipe out a whole paragraph.', add:'Test a typo in the email field and make sure fixing it keeps the rest of the message intact.', counter:'hear me out. would you type that whole message twice? i’d close the tab.'};
  await reply(extra); await kind('add'); await shot('add');
  await buddy(); await tick(); await quiet(); await buddy();
  assert.equal(await get('.prompt').innerText(),extra.add); assert.equal(await count(),1);
  await click('.next'); assert.equal((await last()).again, true);
  assert.equal((await last()).before.at(-1),extra.add);
  await reply({say:'a little hello above the form?',add:'Write a one-line welcome in the same voice as the rest of my site.'});
  await shot('second'); await click('.back'); await click('.next');
  assert.equal(await count(),2);
  await click('.next'); await reply({quiet:true}); await click('.back'); await click('.main');
  assert.equal(await editor.innerText(), 'add a contact page. '+extra.add);
  await page.keyboard.press('Control+z'); await tick();
  assert.equal(await editor.innerText(), 'add a contact page');
  await draft('I’m looking through 180 photos to find a match');
  const photos = {say:'i’ll sift, you pick?', prompt:'Compare my 180 photos with this one. Show me the five closest matches in a little grid with filenames.', counter:'nah? you still get to pick the winner, you just skip the scroll.'};
  await reply(photos);
  await kind('rewrite'); await shot('rewrite');
  await name('nah'); await kind('objection'); await shot('objection');
  assert.equal(await get('.say').innerText(), photos.counter);
  assert.match(await editor.innerText(),/^I’m/);
  await click('.main'); assert.equal(await editor.innerText(),photos.prompt);
  await page.keyboard.press('Control+z'); await tick(); assert.match(await editor.innerText(),/^I’m/);
  const oldCount = await count(); await tick(); assert.equal(await count(),oldCount);

  await editor.fill('the mobile menu won’t close'); await send();
  assert.equal((await last()).sent,true); assert.deepEqual((await last()).thread,[]);
  // New T3 threads can get a permanent address while the first answer is on its way.
  await page.evaluate(() => location.hash='permanent');
  await tick();
  await reply({say:'a tap outside it, too?',add:'Check that tapping outside the mobile menu closes it.'});
  await kind('follow'); await click('.next'); assert.equal((await last()).sent,true);
  await reply({error:true}); await name('nah'); await kind('objection');
  assert.match(await get('.say').innerText(), /agent find it/);
  await click('.main');
  assert.match(await editor.innerText(),/^Check/); await send(); await tick();
  await quiet();
  await draft('please make a gallery'); await reply(extra); await name('nah');
  const dismissed = await count(); await send(); await tick(); assert.equal(await count(),dismissed);
  await quiet();
  await draft('please change the footer'); await reply(extra); await send(); await kind('follow');
  await editor.fill('new words'); await tick(); await quiet();
  await tick(); const stale = await last(); await editor.fill('newer words');
  await reply({...extra,id:stale.id}); await quiet(); await tick();
  await reply({error:true}); await name('show me'); await name('pick for me'); await click('.main');
  assert.match(await editor.innerText(),/^newer words. Pick/);
  await draft('add a footer'); await reply(extra); await click('.next');
  await name('nah'); await reply({say:'late', add:'Too late.'}); await kind('objection');
  assert.equal(await get('.say').innerText(),extra.counter);
  await name('still nah'); await quiet();
  await draft('do this for me'); await reply(extra);
  await editor.fill('new draft after response'); await get('.main').evaluate(el => el.click());
  assert.equal(await editor.innerText(),'new draft after response');
  await tick(); await page.evaluate(() => location.hash='two'); await editor.fill(''); await reply(extra); await quiet();
  await tick(); await tick(); await buddy();
  await page.setViewportSize({width:350,height:520}); await tick(); await shot('narrow');
  await name('make it for me'); await shot('smallcard');
  await page.keyboard.press('Escape'); await quiet();
  await run(); await tick(); await tick();
  const swapCount = await count(); await draft('short job'); await tick(); assert.equal(await count(),swapCount+1);
  await reply(extra); await editor.fill('short job!'); await tick();
  await editor.fill('short job'); await tick(); await tick(); assert.equal(await count(),swapCount+2);
  await editor.fill('hi'); await buddy(); assert.equal((await last()).draft, 'hi');
  await reply({quiet:true}); await name('nah');
  await editor.fill(''); await tick(); await tick(9000); await quiet();
  await tick(86400000); // the day after browsing the trick menu
  await editor.fill('where should the feedback form go?'); await send();
  await reply({quiet:true}); await tick(9000);
  await name('show me'); assert.match(await get('.prompt').innerText(), /feedback form/);
  await name('all tricks'); await name('i’m stuck'); await name('can’t decide');
  assert.match(await editor.innerText(), /can't decide/);
  await draft('please find all the cat pictures');
  const held = await last();
  await page.evaluate(() => {
    location.hash = 'unrelated';
    document.querySelector('.composer-tiptap').innerText = '';
    document.querySelector('section').innerHTML = '<div data-message-role="user" data-message-id="other">please find all the dogs</div>';
  });
  const previous = await count();
  await tick(); await tick(); await reply({...extra,id:held.id}); await quiet();
  assert.equal(await count(),previous);
  // Attachment chips survive a rewrite, and the new words are editable.
  await editor.evaluate(el => el.innerHTML='<p>help me pick a picture<span contenteditable="false">photo.png</span></p>');
  await tick(); await tick(); await reply({say:'can i pick?',prompt:'Find a matching picture.'});
  await click('.main'); assert.match(await editor.innerText(),/Find a matching picture/);
  assert.equal(await editor.locator('[contenteditable=false]').innerText(),'photo.png');

  // Two nudges on an ignored offer, without another request or a moving target.
  const peep = () => get('.peep').textContent();
  await page.mouse.move(1, 1);
  await tick(61000);
  await draft('add a contact page'); await reply(extra);
  const reads = await count();
  const target = await get('.main').boundingBox();
  await tick(3900); assert.equal(await peep(), '');
  await tick(100); assert.equal(await peep(), 'pssst!');
  assert.deepEqual(await get('.main').boundingBox(), target);
  assert.equal(await get('.body').evaluate(el => getComputedStyle(el).animationName), 'none');
  await shot('peep-narrow');
  await tick(2600); assert.equal(await peep(), '');
  await tick(5400); assert.equal(await peep(), 'ahem!');
  await tick(2700); assert.equal(await peep(), '');
  await tick(8000); assert.equal(await peep(), '');
  assert.equal(await count(), reads);
  await name('nah'); await shot('objection-narrow');
  await buddy(); await quiet(); await buddy(); await kind('objection');
  await name('add it'); assert.equal(await editor.innerText(), 'add a contact page. '+extra.add);
  assert.equal(await count(), reads);
  await page.mouse.move(1, 1);
  await draft('draw a little map'); await reply(extra); await tick(8500);
  assert.equal(await peep(), ''); // still in the cooldown
  await tick(61000); assert.equal(await peep(), ''); // no delayed reminders
  await page.setViewportSize({width:600,height:440});
  await page.emulateMedia({reducedMotion:'no-preference'});
  await draft('fix the email form'); await reply(extra); await tick(8100);
  assert.ok(await peep());
  assert.match(await get('.body').evaluate(el => getComputedStyle(el).animationName), /hop/);
  await get('.peep').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
  await shot('peep');
  await page.keyboard.press('Escape'); await tick(61000); await quiet();
  assert.equal(await peep(), '');
  await draft('check the footer'); await reply(extra); await get('.prompt').hover();
  await page.mouse.move(1, 1); await tick(8100); assert.equal(await peep(), '');
  const passedCount = await count();
  await name('nah'); await kind('objection');
  assert.equal(await get('.say').innerText(),extra.counter);
  assert.equal(await get('.prompt').innerText(),extra.add);
  await tick(14000); assert.equal(await peep(), '');
  await name('still nah'); await quiet(); assert.ok(await peep());
  await get('.peep').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
  if (process.env.BUDDY_SHOTS) await page.screenshot({path:join(process.env.BUDDY_SHOTS,'sulk.png')});
  await tick(1600); assert.equal(await peep(), '');
  await tick(61000); await quiet(); assert.equal(await count(), passedCount);
  await draft('a new gallery'); assert.equal((await last()).before.at(-1),extra.add);
  await reply(extra); await name('nah'); await page.keyboard.press('Escape'); await quiet();
  assert.equal(await peep(), '');
  assert.equal(await page.locator('#t3-buddy').count(),1);
  assert.deepEqual(errors,[]);
  console.log('Passed menu, tricks, add, reroll, history, rewrite, undo, send, stale responses, fallback, narrow layout, update, reminders, objections.');
} finally {
  await browser.close();
}
