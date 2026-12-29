# Prompt buddy for T3 Code

Buddy lives on the edge of your T3 Code message box. Tell the agent what you want in your own words. Buddy spots the fiddly parts it could take off your hands and shows you the exact words to add. **You always decide what to send.**

![Buddy offering to test a contact form with a mistyped email address](assets/suggestion.png)

## Get him

**Windows**

Download [Install-Buddy.cmd](https://github.com/rchase999/t3-prompt-buddy/releases/latest/download/Install-Buddy.cmd) and double-click it.

That is all. He is there every time you open T3 Code from the desktop, Start menu or taskbar. If T3 Code is open while you install him, nothing is closed. T3 Code only lets him in when it starts, so he offers to restart it for you. Choose **Cancel** if an agent is busy, and he is there the next time you open it.

The file is new and not signed, so your browser or Windows may ask if you are sure. Choose **Keep**, then **Run** (or **More info** and **Run anyway**).

**Mac** (not tested yet, and he does not start by himself there)

[Download the folder](https://github.com/rchase999/t3-prompt-buddy/archive/refs/heads/master.zip) and unzip it. Quit T3 Code, open Terminal, type `bash `, drag **Open T3 Code with Buddy.command** into the window and press Enter. Do this each time you want him.

He needs T3 Code, with Claude Code or Codex signed in.

**To remove him,** delete the `T3 Prompt Buddy` folder in your user folder. The same shortcuts then open plain T3 Code. If you reinstall T3 Code, double-click Install-Buddy.cmd again.

## Updates

He keeps himself up to date from this repository. When T3 Code opens, and every 15 minutes while it is open, he checks for a new version. It goes straight into the open window, with no restart, and what you are typing stays. To get it right away, double-click Install-Buddy.cmd again. A file you have changed yourself is left alone. To get the original back, delete your version. Start him once before you change anything: the very first update replaces older files and keeps your copy with `.old` at the end of its name.

## While you write

- **Add it** keeps your words and adds one idea. Write “the top feels a bit shouty” and Buddy might pick up on the bright red heading you just discussed and offer a calmer before-and-after preview.
- **Use this** offers a new draft when you’re doing the hard part yourself. If you’re sifting through photos, the agent could show the closest matches in a grid with filenames. Read the card first. You can still edit or undo.
- **Already sent it?** Buddy can offer a follow-up for the empty message box. Starting your next draft clears the old offer.
- **Another idea** asks for a different angle. The arrow takes you back. Buddy keeps up to five choices for that draft. Click him to tuck the card away. A little star means he’s holding it for you. Click him again to bring it back.
- **Tiny critic.** His first line tells you what he’d challenge and why. If a popup would interrupt every visitor, he might vote for a quiet feedback link instead. The words below are the proposed fix.
- **“pssst!”** Ignore a suggestion for four seconds and he waves. Eight seconds later he makes one last fuss. Hover over the card to stop him. He waits at least 25 seconds after a wave before starting another round. No sound or extra model calls.
- **Nah** on a suggestion gets one **“objection!”** Buddy makes a case for it while the proposed text stays put. He prepares the comeback with the suggestion, so clicking costs no extra model call. **Still nah** makes him sulk for a moment and drop it. **Escape** dismisses either card immediately. He remembers recent suggestions you passed on in this thread so he can try another angle next time.
- **Quick picks** work even if he can’t reach an agent. For a draft over 1,500 characters, click him for a shortcut without having him read the long text.

## When the box is empty

Click Buddy to browse 28 tricks. He looks at recent messages to pick a starting card. **Try it** puts that card in the box for you to edit. Browsing is free of model calls.

| Pick | What you can ask for |
| --- | --- |
| Make it for me | A feedback form, button copy, a mockup from a sketch |
| Help me pick | A photo shortlist, three different looks, one question at a time |
| Take a look | A small phone test, a keyboard walkthrough, three helpers checking different things |
| Threads & projects | A project tour, a catch-up, jobs split across threads, a note for next time |

**I’m stuck** starts a sentence for you to finish. Buddy also offers help when you return after three minutes away, at most once every twenty minutes. He may offer an unseen trick after a quiet exchange, at most once a day. **Nah** on that invitation snoozes it for a week.

## Good to know

- To suggest something, he sends the draft, the thread's title and its recent messages to Claude (Haiku), or to Codex if Claude is not available, using the account already signed in. That uses a little of its allowance, usually a few short checks per message, more for one that takes a lot of thinking. To answer quickly he keeps one Claude open in the background while you write (about 150 MB of memory), and closes it after 3 quiet minutes. Asking for another idea uses another check. Buddy keeps drafts and suggestions in memory. He stores which tricks you’ve seen and when to offer the next one in T3 Code’s local storage. Tasks like running several agents can use more of your plan once you send the message.
- While he is there, T3 Code has a debug port open on this computer only. Other programs running on the same computer could use it to control T3 Code, so do not use this on a shared computer.
- Updates run on your computer without asking, so only use a copy from someone you trust. A copy with a `.git` folder in it does not update itself.

## Change him

- `persona.md`: his personality, and when he speaks up. Plain English.
- `tricks.json` holds the cards. Give each a unique `id`, a `group` of `create`, `choose`, `check` or `organize`, a short `say` line and a one-paragraph `prompt`.
- `look.css`: colours, sizes and animations.
- `assets/buddy.png`: the drawing. The wave and the eyes are cut out of this drawing, so a new one needs `.arm`, `.rest` and `.eye` in `look.css` adjusted.
- `node --test` runs the checks. A new version that fails them is not installed. For the optional composer checks, run `node checks/ui.mjs` with Playwright and its Chromium browser installed. The checks use a sample composer and simulated replies.

The font is [Shantell Sans](https://github.com/arrowtype/shantell-sans), under the licence in `assets/shantell-sans-license.txt`.
