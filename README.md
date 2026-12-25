# Prompt buddy for T3 Code

A little character who lives on the edge of the T3 Code message box. He never gives advice. He offers to take the boring parts and comes up with extras an agent can do, ready to send with one click.

![The buddy turning a messy draft into a ready message](assets/demo.gif)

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

## What he does

- **Something on top:** for almost any job he offers one extra that the agent can do as well. For "add a contact page" he may offer to have it filled in and tested on a phone, for "the login button doesn't work" to find the cause and check the other buttons too. **yes please** puts it behind your message, and your own words stay as they are. The same for hints and feelings like "the top feels a bit loud": agents read between the lines, and he shows what they see.
- **Taking over:** if the message is about doing something slowly by hand, or has a lot of small decisions in it, he offers another message instead that hands the whole thing over. **yes please** swaps it in (undo brings the old one back, attachments stay).
- **Already sent it?** He still speaks up a few seconds later, and **yes please** puts it in the empty box as your next message. If the agent is still busy, it simply adds it to the work.
- **While typing** he reads along with the thread in mind. Point at the bubble to read what he would add. **nah** keeps him quiet for that message.
- **Thanks, yes, no and small questions:** he stays out of the way.
- **Come back after 3 minutes away with an empty box:** he asks what you are stuck on. At most once every 20 minutes.
- **Tricks:** when he has nothing to say about a message you sent, he may offer to show a trick, at most once a day. A trick is one thing agents are good at, like finding pictures, making three versions to pick from, opening threads that work at the same time or starting a new project, with a ready message that does it on your own project. **nah** keeps him quiet about them for a week, and he stops offering when all of them have been shown. Click him with an empty box to see them any time.
- **Click him:** he helps right away.

## Good to know

- To suggest something, he sends the draft, the thread's title and its recent messages to Claude (Haiku), or to Codex if Claude is not available, using the account already signed in. That uses a little of its allowance, usually a few short checks per message, more for one that takes a lot of thinking. To answer quickly he keeps one Claude open in the background while you write (about 150 MB of memory), and closes it after 3 quiet minutes. Nothing is saved by the buddy.
- While he is there, T3 Code has a debug port open on this computer only. Other programs running on the same computer could use it to control T3 Code, so do not use this on a shared computer.
- Updates run on your computer without asking, so only use a copy from someone you trust. A copy with a `.git` folder in it does not update itself.

## Change him

- `persona.md`: his personality, and when he speaks up. Plain English.
- `tricks.json`: the tricks. `say` is his line, `prompt` is the message. Add as many as you like.
- `look.css`: colours, sizes and animations.
- `assets/buddy.png`: the drawing. The wave and the eyes are cut out of this drawing, so a new one needs `.arm`, `.rest` and `.eye` in `look.css` adjusted.
- `node --test` runs the checks. A new version that fails them is not installed.

The font is [Shantell Sans](https://github.com/arrowtype/shantell-sans), under the licence in `assets/shantell-sans-license.txt`.
