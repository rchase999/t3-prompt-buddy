// Runs inside the T3 Code window. buddy.mjs defines IMAGE, FONT, HELLO, LOOK (look.css) and TRICKS (tricks.json) above this, and the askBuddy() binding.
function startBuddy() {
  const PAUSE = 900; // the buddy reads the draft after a stop this long,
  const STEP = 25; // or after this many more letters without a stop
  const MIN_DRAFT = 8;
  const MAX_DRAFT = 1500; // longer ones often hold pasted text, which a rewrite would drop
  const MAX_ASKS = 8; // per draft. After that he waits for longer stops, so a long message does not burn usage
  const AWAY = 3 * 60_000; // gone this long, there may be something to help with
  const NUDGE_GAP = 20 * 60_000;
  const LULL = 8000; // the box has been empty this long after a message: a good moment for a trick
  const DAY = 24 * 60 * 60_000;
  const NAP = 60_000; // nothing happening for this long and he dozes off

  // Half a sentence each. The user finishes it, then the buddy turns it into a proper request.
  const STARTERS = [
    ["can't decide", "I can't decide how to do "],
    ['doing it by hand', "I'm doing this by hand: "],
    ['looking for something', "I'm looking for "],
  ];

  document.getElementById('t3-buddy')?.remove();
  const host = Object.assign(document.createElement('div'), { id: 't3-buddy' });
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
    <style>${LOOK}</style>
    <div class="stage">
      <div class="bubble" role="status"></div>
      <div class="dots" aria-hidden="true"><i></i><i></i><i></i></div>
      <div class="box">
        <button class="buddy" aria-label="Ask your buddy to help with this message">
          <span class="body"><img class="arm" alt="" src="${IMAGE}"><img class="rest" alt="" src="${IMAGE}"><span class="eye l"><img alt="" src="${IMAGE}"></span><span class="eye r"><img alt="" src="${IMAGE}"></span></span>
        </button>
        <span class="z" aria-hidden="true">z</span><span class="z" aria-hidden="true">z</span>
      </div>
    </div>`;
  const stage = root.querySelector('.stage');
  const bubble = root.querySelector('.bubble');
  const box = root.querySelector('.box');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  // CSS anchoring keeps the buddy on the top edge of the composer as it grows and moves.
  const pin = document.createElement('style');
  pin.textContent = `
    @font-face { font-family: "T3 Buddy"; src: url(${FONT}); font-weight: 300 700; }
    [data-slot="composer-host"] { anchor-name: --t3-buddy; }
    #t3-buddy { position: fixed; position-anchor: --t3-buddy; right: calc(anchor(right) + 18px); bottom: anchor(top); z-index: 40; pointer-events: none; }
    #t3-buddy[hidden] { display: none; }`;
  host.append(pin);
  document.body.append(host);

  let draft = '';
  let changedAt = 0;
  let asks = 0;
  let asked = ''; // the last draft the buddy has already read
  const hushed = new Map(); // threads where the answer was yes or nah, and to which drafts: quiet about those
  let offered = ''; // the suggestion on show
  let extra = false; // it goes behind their own words, instead of in their place
  let idea = ''; // the last suggestion for this message,
  let before = []; // and those for the ones before it, so he comes up with something else
  let accepted = false; // the answer was yes, but more was typed since, so a new version is on its way
  let lastId = Date.now(); // the newest read of the draft. Never the same as one from before an update
  let waitingFor = 0; // the same, until its answer is in
  let heard = lastId; // answers up to this one are old news
  let sorry = false; // already said that he can't think
  let early = false; // the newest read was made in the middle of typing
  let nudgedAt = -Infinity;
  let sent = ''; // what was in the message box when it became empty,
  let sentAt = 0; // when that was,
  let unsaid; // what he still had to say about it: true if he had not finished reading,
  let said; // and whether that is out
  let previous; // the last message in the thread when this one was started
  let awaySince = Infinity;
  let place = null; // the thread on screen
  let settledAt = 0; // T3 Code fills in an old draft just after a thread opens
  let quietTimer;
  let helloIn = HELLO ? 6 : 0; // checks with an empty composer before saying hello
  let thread = []; // [id, role, text] of the messages seen in this thread, oldest first
  let ticks = 0;
  let awakeAt = Date.now();

  let editorInUse;
  function findEditor() {
    const focused = document.activeElement?.closest?.('.composer-tiptap');
    if (focused) editorInUse = focused;
    else if (!editorInUse?.isConnected) editorInUse = document.querySelector('.composer-tiptap');
    return editorInUse;
  }
  const read = (editor) => editor.innerText.trim();
  const lastSent = () => [...document.querySelectorAll('[data-message-role="user"]')].at(-1);
  // Too short, too long, or a command.
  const skip = (text) => text.length < MIN_DRAFT || text.length > MAX_DRAFT || /^[/$]/.test(text);

  // T3 Code only keeps the messages near the screen on the page, so remember the ones that went by.
  function remember() {
    const rows = [...document.querySelectorAll('[data-message-role]')].map((row) => [row.dataset.messageId, row.dataset.messageRole, row.innerText.trim()]);
    const onPage = ([id]) => rows.some((row) => row[0] === id);
    const first = thread.findIndex(onPage);
    thread = first < 0 ? rows : [...thread.slice(0, first), ...rows, ...thread.slice(thread.findLastIndex(onPage) + 1)];
  }

  // The first message says what it is all about, the last ones where things stand.
  function conversation() {
    remember();
    const clip = (text, max) => (text.length > max ? `${text.slice(0, max / 2)} [...] ${text.slice(-max / 2)}` : text);
    const picked = thread.length > 12 ? [thread[0], ...thread.slice(-11)] : thread;
    return picked.map(([, role, text], i) => `${role === 'user' ? 'me' : 'agent'}: ${clip(text, i === picked.length - 1 ? 2000 : 500)}`);
  }

  function quiet() {
    offered = '';
    clearTimeout(quietTimer);
    stage.className = 'stage';
    bubble.replaceChildren();
  }

  function talk(say, prompt, buttons = [], time = 4000) {
    quiet();
    if (!buttons.length) quietTimer = setTimeout(quiet, time);
    const line = (className, text) => Object.assign(document.createElement('p'), { className, textContent: text });
    const row = Object.assign(document.createElement('div'), { className: 'row' });
    const main = Object.assign(document.createElement('div'), { className: 'line' });
    row.append(...buttons.map(([label, onclick, className = '']) => Object.assign(document.createElement('button'), { textContent: label, onclick, className })));
    main.append(line('say', say), ...(buttons.length ? [row] : []));
    bubble.replaceChildren(...(prompt ? [line('prompt', prompt)] : []), main);
    bubble.classList.toggle('many', buttons.length > 2);
    bubble.classList.toggle('note', !buttons.length);
    stage.className = 'stage talk';
  }

  function hearts() {
    for (let i = 0; i < 3; i++) {
      const heart = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      heart.setAttribute('class', 'heart');
      heart.setAttribute('viewBox', '0 0 20 19');
      heart.innerHTML = '<path d="M10 17C4 13 1.5 9.500 2 6c.5-4 6-5.500 8-1 2.500-4.500 8-2.500 8 1.500 0 4-3.500 7-8 10.500Z"/>';
      heart.style.cssText = `--x: ${i * 24 - 24}px; --turn: ${i * 16 - 16}deg; --wait: ${[0.12, 0, 0.24][i]}s`;
      heart.onanimationend = () => heart.remove();
      stage.append(heart);
    }
    smile();
  }

  function smile() {
    box.classList.add('happy');
    setTimeout(() => box.classList.remove('happy'), 2500);
  }

  function lookAt(x, y) {
    const face = box.getBoundingClientRect();
    const [dx, dy] = [x - face.x - face.width / 2, y - face.y - face.height * 0.7];
    const far = Math.hypot(dx, dy) || 1;
    stage.style.setProperty('--x', `${(dx / far) * 1.3}px`);
    stage.style.setProperty('--y', `${(dy / far) * 1.1}px`);
  }
  addEventListener('pointermove', ({ clientX, clientY }) => lookAt(clientX, clientY), { passive: true });

  // He reads along: eyes on the words, and a small nod every now and then.
  function follow() {
    awakeAt = Date.now();
    const caret = getSelection().rangeCount && getSelection().getRangeAt(0).getBoundingClientRect();
    if (caret?.height) lookAt(caret.right, caret.bottom);
    if (!calm.matches) root.querySelector('.body').animate([{ translate: '0 0' }, { translate: '0 2.5px' }, { translate: '0 0' }], { duration: 280, easing: 'ease-in-out' });
  }

  // Real edits, so the composer sees them as typing and one undo brings the old words back.
  function write(text) {
    const editor = findEditor();
    editor.focus();
    if (!editor.querySelector('[contenteditable=false]')) {
      document.execCommand('selectAll');
      document.execCommand('insertText', false, text);
    } else {
      // Attached images and files sit inside the text. Remove only the words around them.
      for (let i = 0; i < 50; i++) {
        const words = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
        let node;
        while ((node = words.nextNode()) && (node.parentElement.closest('[contenteditable=false]') || !node.data.trim()));
        if (!node) break;
        getSelection().setBaseAndExtent(node, 0, node, node.data.length);
        document.execCommand('delete');
      }
      getSelection().collapse(editor.firstElementChild, 0);
      document.execCommand('insertText', false, `${text} `);
    }
    draft = asked = read(editor);
  }

  // Behind their own words, which stay exactly as they are.
  function append(text) {
    const editor = findEditor();
    editor.focus();
    getSelection().selectAllChildren(editor);
    getSelection().collapseToEnd();
    // Or the full stop would come after the space.
    for (let i = 0; i < 9 && /[ \u00a0]$/.test(editor.innerText); i++) document.execCommand('delete');
    const words = read(editor);
    document.execCommand('insertText', false, `${/[\p{L}\p{N}]$/u.test(words) ? '. ' : words && ' '}${text}`);
    draft = asked = read(editor);
  }

  // `about` is a message that was just sent. He reads it as if it was still in the box.
  function ask(poked, typing = false, about = '') {
    asks++;
    asked = draft;
    if (poked || (waitingFor && pokedId === waitingFor)) pokedId = lastId + 1; // a click still wants its answer
    waitingFor = ++lastId;
    early = typing;
    if (poked || (!offered && (!typing || asks === 1))) {
      quiet();
      stage.className = 'stage think';
    }
    const images = findEditor().closest('[data-chat-composer-form]')?.querySelectorAll('img:not(.ProseMirror-separator)').length ?? 0;
    const lines = conversation();
    if (about) lines.splice(lines.findLastIndex((line) => line.startsWith('me: ')));
    askBuddy(JSON.stringify({ id: lastId, draft: about || draft, typing, images, title: document.title, thread: lines, before, poked }));
  }

  function take(text, put = write, cheer = put === append ? 'yay! now send it' : 'yay! undo if you liked yours better') {
    const old = draft;
    put(text);
    hushed.set(place, [old || draft, draft]); // both, because an undo brings the old one back
    talk(cheer);
    hearts();
  }

  function yes() {
    notice();
    if (!offered) return;
    if (extra) return take(offered, append);
    if (draft === asked && !waitingFor) return take(offered);
    // More was typed after this was written. Catch up first, so none of it is lost.
    accepted = true;
    if (!waitingFor) return ask(true);
    quiet();
    stage.className = 'stage think';
  }

  function offer(say, text, behind) {
    if (offered) {
      // Already showing one: change the words and leave the buttons where they are.
      root.querySelector('.say').textContent = say;
      root.querySelector('.prompt').textContent = text;
    } else {
      talk(say, text, [
        ['yes please', yes, 'main'],
        ['nah', () => { if (draft) hushed.set(place, [draft]); sentAt = 0; quiet(); findEditor()?.focus(); }],
      ]);
    }
    offered = idea = text;
    extra = behind;
  }

  globalThis.buddyAnswer = ({ id, say, prompt, add, error }) => {
    const text = prompt ?? add;
    if (!notice() || id <= heard) return; // sent, cleared or in another thread by now
    heard = id;
    if (id === waitingFor) waitingFor = 0;
    if (hushed.has(place) || (waitingFor && (accepted || !text))) return; // a newer read is on its way
    if (draft.length > MAX_DRAFT) {
      accepted = false; // something long was pasted in: leave it alone
      return quiet();
    }
    if (accepted && draft !== asked) return ask(true);
    const wanted = accepted;
    accepted = false;
    if (text) wanted && prompt ? take(text) : offer(say, text, !prompt);
    else if (wanted || pokedId === id || (error && !early && !sorry)) talk(error ? "can't think right now. is Claude or Codex signed in?" : 'nothing to add from me, looks good!');
    else {
      quiet();
      if (!early && !error) smile(); // so it shows that he read it and it is fine
    }
    if (!error) sorry = false;
    else if (!early) sorry = true;
  };

  function nudge() {
    nudgedAt = Date.now();
    helloIn = 0;
    talk('what are we stuck on?', '', [
      ...STARTERS.map(([label, text]) => [label, () => { write(text); quiet(); }]),
      ['show me a trick', trick],
      ["nah, I'm good", quiet],
    ]);
  }

  // Lessons that do not feel like one: each is a ready message that shows off something agents can do.
  // T3 Code keeps how many went by, and when he may offer the next one himself.
  const tricks = () => ({ seen: 0, next: 0, ...JSON.parse(localStorage.getItem('t3-buddy-tricks')) });
  const keep = (changes) => localStorage.setItem('t3-buddy-tricks', JSON.stringify({ ...tricks(), ...changes }));

  function trick() {
    const { seen, next } = tricks();
    const { say, prompt } = TRICKS[seen % TRICKS.length];
    keep({ seen: seen + 1, next: Math.max(next, Date.now() + DAY) });
    talk(say, prompt, [
      ['try it', () => take(prompt, write, 'now send it and watch!'), 'main'],
      ['another one', trick],
      ['maybe later', quiet],
    ]);
  }

  function offerTrick() {
    keep({ next: Date.now() + DAY });
    talk('psst, wanna see a trick?', '', [
      ['show me', trick, 'main'],
      ['nah', () => { keep({ next: Date.now() + 7 * DAY }); quiet(); }],
    ]);
  }

  // Most messages are sent before he is done thinking. What he comes up with then works as the next message.
  function afterSending() {
    // Only if it was sent, not when it was deleted or another thread opened.
    const row = lastSent();
    const wasSent = row && row.dataset.messageId !== previous && row.innerText.includes(sent.slice(0, 20));
    if (wasSent && unsaid && !said) {
      said = true;
      return unsaid === true ? ask(false, false, sent) : offer(...unsaid);
    }
    if (Date.now() - sentAt < LULL || waitingFor) return;
    sentAt = 0;
    const { seen, next } = tricks();
    if (wasSent && seen < TRICKS.length && Date.now() > next && document.hasFocus() && !bubble.childElementCount) offerTrick();
  }

  let pokedId = 0;
  root.querySelector('.buddy').onclick = () => {
    if (waitingFor) return void (pokedId = waitingFor); // already thinking, but now an answer is expected
    if (!draft) return bubble.childElementCount ? quiet() : nudge();
    if (draft.length > MAX_DRAFT) return talk('ooh, you said it all. send it!');
    hushed.delete(place);
    ask(true);
  };

  addEventListener('blur', () => { awaySince = Date.now(); });
  addEventListener('focus', () => {
    const now = Date.now();
    if (!draft && !host.hidden && now - awaySince > AWAY && now - nudgedAt > NUDGE_GAP) nudge();
    awaySince = Infinity;
  });

  // Catches up with what is in the message box right now. False if there is no message box.
  function notice() {
    const editor = findEditor();
    host.hidden = !editor;
    if (!editor) {
      place = null;
      return false;
    }
    const text = read(editor);
    if (draft && !text) {
      [sent, sentAt] = [draft, Date.now()];
      const done = hushed.has(place) || (draft === asked && !waitingFor && !early) || skip(draft);
      unsaid = offered ? extra && [root.querySelector('.say').textContent, offered, true] : !done;
      said = false;
    }
    if (location.hash !== place) {
      place = location.hash;
      said = false; // the first message of a thread gives it a new address, so it has to be said again there
      thread = [];
      settledAt = Date.now() + 1000;
    }
    const settling = Date.now() < settledAt;
    if (settling || (text !== draft && !text)) {
      if (!settling) hushed.delete(place);
      waitingFor = asks = 0;
      early = false;
      heard = lastId;
      accepted = false;
      draft = text;
      asked = ''; // a message that was left here unsent is read like a new one
      quiet();
    }
    if (text !== draft) {
      if (!draft) {
        // A new message: anything about the one before it is old news.
        [heard, waitingFor, sentAt, asks] = [lastId, 0, 0, 0];
        hushed.delete(place);
        if (idea) before = [...before, idea].slice(-4);
        idea = '';
        previous = lastSent()?.dataset.messageId;
        quiet();
        askBuddy('{"warm":true}');
      }
      draft = text;
      changedAt = Date.now();
      helloIn = 0;
      follow();
      // A suggestion stays up during typing and is kept up to date. Anything else makes way.
      if (text.length > MAX_DRAFT || (!offered && bubble.childElementCount)) quiet();
    }
    return true;
  }

  // One last look right before a message goes out, or the end of a quick one would be missed.
  addEventListener('keydown', ({ key }) => key === 'Enter' && host.isConnected && notice(), true);
  addEventListener('pointerdown', () => host.isConnected && notice(), true);

  const timer = setInterval(() => {
    if (!host.isConnected) return clearInterval(timer);
    if (!notice() || Date.now() < settledAt) return;
    if (++ticks % 10 === 0) remember();
    box.classList.toggle('asleep', Date.now() - awakeAt > NAP && !waitingFor && !bubble.childElementCount);
    if (!draft) {
      if (helloIn && !--helloIn) nudge();
      if (sentAt) afterSending();
      return;
    }
    const paused = Date.now() - changedAt > (asks < MAX_ASKS ? PAUSE : 4 * PAUSE);
    // Already read, unless that was a guess in the middle of typing and this turned out to be the whole message.
    if (draft === asked && !(early && paused && !offered)) return;
    // After a yes or nah he leaves that message alone, but not the next one typed over it.
    if (hushed.has(place) && !hushed.get(place).some((old) => draft.startsWith(old.slice(0, MIN_DRAFT)))) {
      hushed.delete(place);
      asks = 0;
    }
    if (hushed.has(place) || skip(draft)) return;
    // At a pause he reads the whole message at once, even if a mid-sentence read is still under way.
    // The last few quick reads are kept for that.
    const now = paused ? !(waitingFor && !early) : !waitingFor && !(offered && extra) && asks < MAX_ASKS - 3 && Math.abs(draft.length - asked.length) >= STEP;
    if (now) ask(false, !paused);
  }, 300);
}

if (window === top) {
  if (document.body) startBuddy();
  else addEventListener('DOMContentLoaded', startBuddy);
}
