// Runs inside the T3 Code window. buddy.mjs defines IMAGE, FONT, HELLO, LOOK (look.css) and TRICKS (tricks.json) above this, and the askBuddy() binding.
function startBuddy() {
  const PAUSE = 900; // the buddy reads the draft after a stop this long,
  const STEP = 25; // or after this many more letters without a stop
  const MIN_DRAFT = 4;
  const MAX_DRAFT = 1500; // longer ones often hold pasted text, which a rewrite would drop
  const MAX_ASKS = 8; // per draft. After that he waits for longer stops, so a long message does not burn usage
  const AWAY = 3 * 60_000; // gone this long, there may be something to help with
  const NUDGE_GAP = 20 * 60_000;
  const LULL = 8000; // the box has been empty this long after a message: a good moment for a trick
  const PESTER_AFTER = 4000;
  const PESTER_AGAIN = 8000;
  const PESTER_GAP = 25_000;
  const PEEPS = [['pssst!', 'ahem!'], ['objection!', 'your honour!'], ['i vote…', 'hear me out!']];
  const RETORTS = ['hmph.', 'overruled!', 'noted.', 'i’ll allow it.'];
  const DAY = 24 * 60 * 60_000;
  const NAP = 60_000; // nothing happening for this long and he dozes off

  // Old windows can be updated in place. Retire the previous listeners as well as the drawing.
  globalThis.stopBuddy?.();
  const lifetime = new AbortController();
  const listen = (event, fn, capture = false) => addEventListener(event, fn, { capture, signal: lifetime.signal });

  document.getElementById('t3-buddy')?.remove();
  const host = Object.assign(document.createElement('div'), { id: 't3-buddy' });
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
    <style>${LOOK}</style>
    <div class="stage">
      <div class="bubble" role="status" aria-atomic="true"></div>
      <span class="peep" aria-hidden="true"></span>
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

  const buddy = root.querySelector('.buddy');
  const peep = root.querySelector('.peep');
  let lastPeep = -Infinity;
  let peeps = 0;
  let passes = 0;
  let sulkUntil = 0;
  let draft = '';
  let changedAt = 0;
  let asks = 0;
  let asked = '';
  let early = false;
  let lastId = Date.now();
  let pending; // latest read only, tied to one exact draft
  let deck; // choices for the current message, in memory until the draft changes
  let before = [];
  let sent; // a cleared draft, waiting for confirmation in the conversation
  let previous;
  const hushed = new Map();
  let nudgedAt = -Infinity;
  let awaySince = Infinity;
  let place;
  let settledAt = 0;
  let quietTimer;
  let helloIn = HELLO ? 6 : 0;
  let thread = [];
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
  function conversation(afterSend) {
    remember();
    const clip = (text, max) => (text.length > max ? `${text.slice(0, max / 2)} [...] ${text.slice(-max / 2)}` : text);
    const history = afterSend ? thread.slice(0, thread.findLastIndex(([, role]) => role === 'user')) : thread;
    const picked = history.length > 12 ? [history[0], ...history.slice(-11)] : history;
    return picked.map(([, role, text], i) => `${role === 'user' ? 'me' : 'agent'}: ${clip(text, i === picked.length - 1 ? 2000 : 500)}`);
  }

  function fit() {
    const editor = findEditor();
    const anchor = editor?.closest('[data-slot="composer-host"]');
    if (!anchor || !host.isConnected) return;
    const { width, top } = anchor.getBoundingClientRect();
    const room = Math.min(width - 26, host.getBoundingClientRect().right - 8);
    const stacked = room < 363 && top > 270;
    stage.classList.toggle('stacked', stacked);
    stage.style.setProperty('--room', `${Math.max(130, room - (stacked ? 0 : 98))}px`);
    stage.style.setProperty('--headroom', `${Math.max(100, top)}px`);
  }
  listen('resize', fit);

  // Two bids for attention on an untouched idea. Never move the controls.
  function settle() {
    if (deck) deck.remindAt = Infinity;
    sulkUntil = 0;
    stage.classList.remove('sulk');
    if (peep.textContent) peep.textContent = '';
  }
  function pester() {
    const now = Date.now();
    if (sulkUntil && now >= sulkUntil) settle();
    if (!deck) return;
    if (peep.textContent && now - lastPeep >= 2500) peep.textContent = '';
    if (now < deck.remindAt) return;
    deck.remindAt = Infinity;
    if (!document.hasFocus() || stage.matches(':hover, :focus-within')) return;
    if (!deck.encore) {
      if (now - lastPeep < PESTER_GAP) return;
      const [first, second] = PEEPS[peeps++ % PEEPS.length];
      peep.textContent = first;
      deck.encore = second;
      deck.remindAt = now + PESTER_AGAIN;
    } else {
      peep.textContent = deck.encore;
    }
    lastPeep = now;
  }
  stage.addEventListener('pointerenter', settle);
  stage.addEventListener('focusin', settle);

  function quiet() {
    settle();
    clearTimeout(quietTimer);
    stage.classList.remove('think', 'talk', 'saved');
    buddy.setAttribute('aria-label', 'Ask your buddy to help with this message');
    buddy.removeAttribute('title');
    bubble.replaceChildren();
  }

  // Only fixed paths go in the icons. Every word from the agent is plain text.
  const icons = {
    create: 'M4 17 16 5l3 3L7 20H4z M14 7l3 3 M6 3v6 M3 6h6 M18 14v6 M15 17h6',
    choose: 'M12 21v-9 M12 16Q3 16 3 7q9 0 9 9 M12 12q0-9 9-9 0 9-9 9',
    check: 'M16 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M14 15l7 6 M6 10l2 2 4-4',
    organize: 'M2 18V6q0-2 2-2h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2Z M3 11h18',
  };
  function button([label, action, className = '', icon]) {
    const el = Object.assign(document.createElement('button'), { className, type: 'button', textContent: label });
    if (icon) {
      el.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${icons[icon]}"/></svg>`;
      el.append(Object.assign(document.createElement('span'), { textContent: label }));
    }
    if (label === '←') el.setAttribute('aria-label', 'Previous idea');
    el.onclick = () => {
      // A keyboard shortcut or paste can change the composer between checks.
      if (!notice() || !el.isConnected) return;
      const focused = root.activeElement === el;
      action();
      if (focused && !el.isConnected && !findEditor()?.matches(':focus')) {
        (bubble.querySelector('.' + (className || 'main')) ?? bubble.querySelector('button') ?? buddy).focus({ preventScroll: true });
      }
    };
    return el;
  }

  function talk(say, prompt = '', buttons = [], kind = 'note', label = '') {
    if (sulkUntil) settle();
    clearTimeout(quietTimer);
    if (!buttons.length) quietTimer = setTimeout(quiet, 3800);
    const line = (className, text) => Object.assign(document.createElement('p'), { className, textContent: text });
    const main = Object.assign(document.createElement('div'), { className: 'line' });
    main.append(line('say', say));
    if (prompt) main.append(Object.assign(line('prompt', prompt), { tabIndex: 0 }));
    if (buttons.length) {
      const row = Object.assign(document.createElement('div'), { className: 'row' });
      row.append(...buttons.map(button));
      main.append(row);
    }
    bubble.dataset.kind = kind;
    bubble.classList.toggle('many', buttons.length > 2);
    bubble.classList.toggle('note', !buttons.length);
    bubble.replaceChildren(...(label ? [line('eyebrow', label)] : []), main);
    bubble.scrollTop = 0;
    box.classList.remove('asleep');
    stage.classList.remove('think', 'saved');
    stage.classList.add('talk');
    fit();
  }

  function hearts() {
    if (calm.matches) return smile();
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
  listen('pointermove', ({ clientX, clientY }) => lookAt(clientX, clientY));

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

  function ask(poked, typing = false, after = false, again = false) {
    settle();
    const text = after ? sent.text : draft;
    const images = after ? sent.images : countImages();
    asks++;
    asked = draft;
    early = typing;
    pending = { id: ++lastId, text, poked, typing, after, again };
    if (again) {
      const next = bubble.querySelector('.next');
      next.disabled = true;
      next.textContent = 'thinking…';
    } else {
      quiet();
      box.classList.remove('asleep');
      stage.classList.add('think');
    }
    const ideas = again ? [...before, ...deck.cards.map(card => card.text)].slice(-5) : before;
    askBuddy(JSON.stringify({ id: lastId, draft: text, typing, images, title: document.title,
      thread: conversation(after), before: ideas, poked, sent: after, again }));
  }

  function countImages() {
    return findEditor()?.closest('[data-chat-composer-form]')?.querySelectorAll('img:not(.ProseMirror-separator)').length ?? 0;
  }

  function dismiss() {
    if (draft) hushed.set(place, [draft]);
    if (deck) before = [...before, deck.cards[deck.index].text].slice(-4);
    pending = deck = sent = null;
    quiet();
    findEditor()?.focus();
  }

  // A custom persona may not have written a second line. Keep the argument local.
  function comeback({ counter, text, replace }) {
    if (counter) return counter;
    if (/\b(photos?|pictures?|images?)\b/i.test(text)) return 'but seeing the pictures together makes the odd one out so much easier to spot.';
    if (/\b(test|check|reproduce)\b/i.test(text)) return 'but if it breaks, wouldn’t you rather the agent find it before a visitor does?';
    if (/\b(preview|mockup|screenshot)\b/i.test(text)) return 'hang on. it’s much easier to point at the bit you dislike once you can see it.';
    return replace ? 'but you can hand over the fiddly part and still have the last word.'
      : 'hear me out. this way the agent can tackle that bit while it’s already working on the job.';
  }

  function objectOnce() {
    pending = null; // an alternative still on its way mustn't replace the idea being defended
    settle();
    if (draft) hushed.set(place, [draft]);
    deck.arguing = true;
    showCard(deck.index);
  }

  function pass() {
    dismiss();
    // A little theatrical exit. No new offer, and Escape skips it altogether.
    sulkUntil = Date.now() + 1500;
    box.classList.remove('happy');
    stage.classList.add('sulk');
    peep.textContent = RETORTS[passes++ % RETORTS.length];
  }

  function take(text, put = write) {
    settle();
    const old = draft;
    pending = deck = sent = null;
    early = false;
    put(text);
    hushed.set(place, [old || draft, draft]); // includes the old words in case they undo
    talk(put === append ? 'tucked it in!' : 'all yours to edit!');
    hearts();
  }

  // Show the exact words first. Changing the draft always retires the card and its actions.
  function showCard(index, note) {
    const { cards, after, arguing } = deck;
    deck.index = index;
    const { say, text, replace } = cards[index];
    const kind = after ? 'follow' : replace ? 'rewrite' : 'add';
    const title = after ? 'your next message' : replace ? 'instead of your draft' : 'add to your words';
    const more = index + 1 < cards.length;
    const accept = [kind === 'add' ? 'add it' : 'use this', () => take(text, replace ? write : append), 'main'];
    if (arguing) {
      talk(comeback(cards[index]), text, [accept, ['still nah', pass, 'dismiss']], 'objection', 'objection! · ' + title);
    } else {
      talk(note || say, text, [
        accept,
        ...(index ? [['←', () => { pending = null; showCard(index - 1); }, 'back']] : []),
        [more ? 'next' : 'another idea', () => more ? showCard(index + 1) : ask(true, false, after, true), 'next'],
        ['nah', objectOnce, 'dismiss'],
      ], kind, title);
    }
    buddy.title = 'Tuck this idea away';
    buddy.setAttribute('aria-label', buddy.title);
  }

  globalThis.buddyAnswer = ({ id, say, prompt, add, counter, error }) => {
    if (!host.isConnected || !notice() || pending?.id !== id) return;
    if (pending.stale) {
      pending = null;
      asked = '';
      return;
    }
    const { after, typing, poked, again } = pending;
    pending = null;
    if (after && (!sent || draft)) return;
    const text = after ? add : prompt || add;
    if (text) {
      if (!again) deck = { cards: [], after, remindAt: poked ? Infinity : Date.now() + PESTER_AFTER };
      deck.cards.push({ say, text, counter, replace: !!prompt });
      if (deck.cards.length > 5) deck.cards.shift();
      showCard(deck.cards.length - 1);
    } else if (again) {
      showCard(deck.index, error ? 'couldn’t reach the agent. i kept this one!' : 'this one’s still my favourite!');
    } else if (error && !typing) {
      talk("i can’t reach Claude or Codex. want a little shortcut?", '', [
        ['show me', shortcuts, 'main'], ['retry', () => ask(true, false, after), 'next'], ['nah', dismiss, 'dismiss'],
      ], 'add');
    } else if (poked) {
      shortcuts();
    } else {
      quiet();
      if (!typing && !error) smile();
    }
  };

  // These stay useful for a long paste, or if neither model is available.
  function shortcuts() {
    const choices = [
      ['pick for me', 'Pick the simplest option that fits this project and tell me why you’d choose it.'],
      ['show me', 'Show me a small preview with my own content before making changes.'],
      ['ask me', 'Ask me just one question at a time, with your favourite answer marked.'],
      ['check it', 'Try the tricky part on a local copy with pretend data and show me what happens.'],
    ];
    talk('which bit can we hand over?', '', [
      ...choices.map(([label, text]) => [label, () => {
        talk('how about this?', text, [
          ['add it', () => take(text, append), 'main'], ['back', shortcuts, 'back'], ['nah', dismiss, 'dismiss'],
        ], draft ? 'add' : 'follow', draft ? 'add to your words' : 'your next message');
      }, 'pick']),
      ['nah', dismiss, 'dismiss'],
    ], 'add', 'quick picks');
  }

  const groups = { create: 'make it for me', choose: 'help me pick', check: 'take a look', organize: 'threads & projects' };
  function nudge() {
    nudgedAt = Date.now();
    helloIn = 0;
    sent = null;
    talk('what shall we do together?', '', [
      ...Object.entries(groups).map(([group, label]) => [label, () => trick(group), 'choice', group]),
      ['i’m stuck', starters, 'back'],
      ['maybe later', dismiss, 'dismiss'],
    ], 'menu');
  }

  function starters() {
    const starts = [
      ['can’t decide', "I can't decide how to "],
      ['doing it by hand', "I'm doing this by hand: "],
      ['looking for something', "I'm looking for "],
    ];
    talk('i’ll start, you finish?', '', [
      ...starts.map(([label, text]) => [label, () => { write(text); quiet(); }, 'pick']),
      ['all tricks', nudge, 'back'], ['maybe later', dismiss, 'dismiss'],
    ], 'trick');
  }

  // The original buddy stored a single count. Keep those cards read, even when browsing by topic.
  const cards = TRICKS.map((card, i) => ({ ...card, id: card.id || String(i), group: groups[card.group] ? card.group : 'create' }));
  const storageKey = 't3-buddy-tricks';
  function tricks() {
    let saved;
    try { saved = JSON.parse(localStorage.getItem(storageKey)); } catch {}
    const seen = Array.isArray(saved?.seen) ? saved.seen : cards.slice(0, Number(saved?.seen) || 0).map(c => c.id);
    return { seen, next: Number(saved?.next) || 0 };
  }
  function keep(changes) {
    try { localStorage.setItem(storageKey, JSON.stringify({ ...tricks(), ...changes })); } catch {}
  }

  // Pick an unseen example that fits what they were just working on. No extra model call.
  const topics = [
    [/feedback|suggestion box/i, 'feedback-form'],
    [/photos?|images?|pictures?/i, 'photo-shortlist', 'picture-hunt', 'borrow-colours'],
    [/threads?|catch up|left off/i, 'catch-up', 'split-thread', 'project-note'],
    [/new project|start fresh/i, 'new-project'],
    [/phones?|mobile|ipad/i, 'small-screen'],
    [/buttons?/i, 'odd-one-out', 'my-voice'],
    [/can.t decide|not sure|which one/i, 'ask-me', 'three-looks'],
    [/by hand|one by one/i, 'boring-bits'],
  ];
  function recommend(list, seen) {
    const unseen = list.filter(c => !seen.includes(c.id));
    if (!unseen.length) return;
    const recent = [...document.querySelectorAll('[data-message-role="user"]')].slice(-3).reverse();
    for (const row of recent) {
      for (const [pattern, ...ids] of topics) {
        if (!pattern.test(row.innerText)) continue;
        for (const id of ids) {
          const match = unseen.find(c => c.id === id);
          if (match) return match;
        }
      }
    }
    return unseen[0];
  }

  function trick(group, number) {
    let list = cards.filter(c => c.group === group);
    if (!list.length) list = cards; // custom collections from older versions
    if (!list.length) return starters();
    const { seen, next } = tricks();
    const index = number ?? Math.max(0, list.indexOf(recommend(list, seen)));
    const { id, say, prompt } = list[index];
    keep({ seen: [...new Set([...seen, id])], next: Math.max(next, Date.now() + DAY) });
    talk(say, prompt, [
      ['try it', () => take(prompt), 'main'],
      ['←', () => trick(group, (index + list.length - 1) % list.length), 'back'],
      ['next', () => trick(group, (index + 1) % list.length), 'next'],
      ['all tricks', nudge, 'dismiss'],
    ], 'trick', `${groups[group]} · ${index + 1} of ${list.length}`);
  }

  function offerTrick() {
    const { seen, next } = tricks();
    const card = recommend(cards, seen);
    if (!card || Date.now() < next) return;
    keep({ next: Date.now() + DAY });
    talk(card.say, '', [
      ['show me', () => trick(card.group, cards.filter(c => c.group === card.group).indexOf(card)), 'main'],
      ['nah', () => { keep({ next: Date.now() + 7 * DAY }); dismiss(); }, 'dismiss'],
    ], 'trick', 'a little trick');
  }

  // The row can also contain the time and attachment names on separate lines.
  const linesOf = text => '\n' + text.split('\n').map(line => line.trim().replace(/\s+/g, ' ')).join('\n') + '\n';
  function matchesSend(row) {
    if (!row || row.dataset.messageId === sent.previous) return false;
    if (sent.confirmed) return row.dataset.messageId === sent.confirmed;
    return linesOf(row.innerText).includes(linesOf(sent.text));
  }

  // A blank box alone could mean a deletion. Wait for the new user message before offering a follow-up.
  function afterSending() {
    const row = lastSent();
    const matches = matchesSend(row);
    if (!sent.confirmed && matches) {
      sent.confirmed = row.dataset.messageId;
      if (sent.card) {
        deck = { cards: [sent.card], after: true, remindAt: Infinity };
        return showCard(0);
      }
      if (sent.needsRead) return ask(false, false, true);
    }
    if (Date.now() - sent.at < LULL || pending || deck || bubble.childElementCount) return;
    if (matches && document.hasFocus()) offerTrick();
    sent = null;
  }

  buddy.onclick = () => {
    if (!notice()) return;
    awakeAt = Date.now();
    box.classList.remove('asleep');
    if (deck) {
      if (!bubble.childElementCount) return showCard(deck.index);
      pending = null;
      quiet();
      stage.classList.add('saved');
      buddy.title = 'Show my idea again';
      buddy.setAttribute('aria-label', buddy.title);
      return;
    }
    if (bubble.childElementCount) return dismiss();
    if (pending && !pending.stale) {
      pending.poked = true;
      return;
    }
    if (!draft) return nudge();
    if (draft.length > MAX_DRAFT || /^[/$]/.test(draft)) return shortcuts();
    hushed.delete(place);
    ask(true);
  };

  listen('blur', () => { settle(); awaySince = Date.now(); });
  listen('focus', () => {
    const now = Date.now();
    if (now - awaySince > AWAY && now - nudgedAt > NUDGE_GAP && notice() && !draft && !sent && !pending && !bubble.childElementCount) nudge();
    awaySince = Infinity;
  });

  function resetDraft() {
    asks = 0;
    early = false;
    asked = '';
    pending = deck = null;
    quiet();
  }

  // Every card belongs to one composer, thread and piece of text.
  let currentEditor;
  let images = 0;
  let sendIntent = -Infinity;
  function notice() {
    const editor = findEditor();
    host.hidden = !editor;
    if (!editor) return false;
    const text = read(editor);
    const changedThread = location.hash !== place || currentEditor !== editor;
    if (draft && !text) {
      const card = deck?.cards[deck.index];
      const done = hushed.has(place) || skip(draft) || stage.classList.contains('saved')
        || (!card && draft === asked && !pending && !early);
      sent = { text: draft, at: Date.now(), previous, images, intended: Date.now() - sendIntent < 2000,
        card: !done && card && !card.replace ? card : null, needsRead: !done };
      sendIntent = -Infinity;
      if (card) before = [...before, card.text].slice(-4);
      if (!changedThread) hushed.delete(place);
      resetDraft();
    }
    if (changedThread) {
      // T3 can give a new thread its permanent address on the very first send.
      const continuing = !text && sent?.confirmed && matchesSend(lastSent());
      if (!continuing && sent && (sent.confirmed || !sent.intended || Date.now() - sent.at > 2000)) sent = null;
      currentEditor = editor;
      place = location.hash;
      thread = [];
      before = [];
      settledAt = Date.now() + 650;
      if (continuing) {
        fit();
        return true;
      }
      resetDraft();
      fit();
    }
    if (text !== draft || changedThread) {
      const fresh = !draft || changedThread;
      draft = text;
      changedAt = Date.now();
      if (!draft) return true;
      if (hushed.has(place) && !hushed.get(place).some(old => draft.startsWith(old.slice(0, 8)))) {
        hushed.delete(place);
        asks = 0;
      }
      if (fresh) {
        previous = lastSent()?.dataset.messageId;
        sent = null;
        if (!changedThread) hushed.delete(place);
        if (!skip(draft) || draft.length < MIN_DRAFT) askBuddy('{"warm":true}');
      }
      images = countImages();
      helloIn = 0;
      follow();
      if (deck) asked = '';
      if (sulkUntil || deck || bubble.childElementCount) quiet();
      deck = null;
      if (pending && pending.text !== text) {
        // Let an in-flight read finish before spending another one, unless they've stopped.
        pending.stale = true;
        stage.classList.remove('think');
      }
    }
    return true;
  }

  // Capture the final keystroke even when paste and send happen between polls.
  listen('keydown', event => {
    const inComposer = event.target.closest?.('.composer-tiptap');
    if (inComposer && event.key === 'Enter' && !event.shiftKey && !event.isComposing && notice()) sendIntent = Date.now();
    if ((inComposer || root.activeElement) && event.key === 'Escape' && (bubble.childElementCount || pending || sulkUntil) && !event.isComposing && notice()) {
      if (root.activeElement) event.stopPropagation();
      dismiss();
    }
  }, true);
  listen('pointerdown', event => {
    if (notice() && event.target.closest?.('[data-chat-composer-form] button')) sendIntent = Date.now();
  }, true);

  const timer = setInterval(() => {
    if (!host.isConnected) return stop();
    if (!notice() || Date.now() < settledAt) return;
    if (++ticks % 10 === 0) remember();
    if (bubble.childElementCount) fit();
    pester();
    box.classList.toggle('asleep', Date.now() - awakeAt > NAP && !pending && !bubble.childElementCount);
    if (!draft) {
      if (sent) afterSending();
      else if (helloIn && !--helloIn) nudge();
      return;
    }
    const paused = Date.now() - changedAt > (asks < MAX_ASKS ? PAUSE : 4 * PAUSE);
    if (hushed.has(place) || skip(draft) || deck || bubble.childElementCount) return;
    if (draft === asked && !(early && paused && !pending)) return;
    if (paused ? !pending || pending.stale : !pending && asks < MAX_ASKS - 3 && Math.abs(draft.length - asked.length) >= STEP) ask(false, !paused);
  }, 300);

  function stop() {
    lifetime.abort();
    clearInterval(timer);
    quiet();
    host.remove();
  }
  globalThis.stopBuddy = stop;
}

if (window === top) {
  if (document.body) startBuddy();
  else addEventListener('DOMContentLoaded', startBuddy);
}
