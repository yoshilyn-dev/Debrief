# Changelog

## 1.0.0

### New

- **The whole ticket on the board:** click a ticket, and a panel slides in with
  all of it. The comms on the right stay as they are.
- **Your chats on the phone:** read them, start a new one, send a message, and
  answer when a chat waits for you.
- **Routes on the phone:** choose the route of a new ticket in Live comms.

### Better

- **A calmer board:** only a ticket that needs you is white. Each card shows
  which model works on it, and you answer a short question or merge right there.
- **Gemini asks much less:** it goes on by itself, also with its own test
  scripts. It still asks before it deletes, overwrites, stops, installs or sends
  something, and when Debrief can't tell what a command does.
- **Your board right away:** after a start, the board of your last project opens
  at once. Folders in Linux no longer make the window freeze.
- **The Usage page at once:** every number shows as soon as it is there. When you
  come back, you see the last ones while new ones are read.
- **Models and pages at once:** after a start, you can choose a Claude or Gemini
  model right away. A page you saw before shows its last content while it is read
  again, for as long as the app is open.

## 0.8.0 (beta)

### New

- **Backup:** Debrief keeps your whole setup before a big change and before the
  first change of a day. See what was different, and go back. You can also keep
  one yourself, with a name.
- **Link a repo, if you want one:** see what differs between your setup and a
  branch of any Git repo, side by side. Each project has its own link.
- **Send and take over:** put your changes in the repo in one commit, or take
  over what is new there. You see everything first, and nothing is sent by
  itself. A small mark says how many changes are not sent.
- **Shared branch:** when it has something new, read it and choose for each part
  to bring it into your own branch or to keep yours.
- **Antigravity, if you want it:** turn it on in Setup to use the Gemini models
  of your Google plan next to Claude, for your agents and in your chats. You
  choose which model is the default.
- **Connect Claude or Gemini:** sign in to either one from the first screen,
  without a terminal. One is enough. **Setup** has a new **Accounts** part, where
  you see what is connected and add the other one.

### Better

- **Claude or Gemini at a glance:** their logo is next to your agents, to every
  new message in the comms, to the models you choose from, and in **Accounts**.
- **One bar for Gemini too:** a Gemini model is in the list once, and you pick
  its level with the same **Effort** bar as for Claude. The bar is orange for
  Claude, and blue to pink for Gemini.
- **Fewer questions from Gemini:** a command that only looks, like listing files or
  `git diff`, no longer asks you first. All other commands still do.
- **Claude and Gemini on the Usage page:** both are next to each other with their
  limits, and each day in the chart shows which of the two spent the tokens.
- **It remembers your route:** a new ticket starts on the route you last sent one
  with, for each project.
- **Times like 3:00 PM:** the Usage page says this way when a limit starts again.
- **One way back:** everything you open has the same button at its top left. It
  says where it goes, and it stays in view while you scroll.
- **Soft buttons:** a button fades and lifts a little when you point at it, and
  springs back when you press it.
- **Clear navigation:** the menu, the tabs and the way back are easier to see. A
  highlight slides to where you are.
- **VS Code opens your folder:** in the Run panel, it opens the folder you
  picked, and you see which branch that folder is on.
- **Buttons without a line:** they are soft grey instead of having a bright
  outline.

### Not included with Antigravity

- Changing a chat from Claude to Antigravity, or back. Start a new chat for that.
- `/` commands, and an "always" button when it asks for a command.
- Chats you had in Antigravity itself, and what you add there to a chat from
  Debrief.

## 0.7.0 (beta)

### New

- **A page for every agent:** read and change how it works in sections, or edit
  the whole file. Its rules, skills and settings are there too.
- **Rules:** write and change your rules files, AGENTS.md and CLAUDE.md. You see
  which files a rule fits, and choose which agents follow it.
- **Older versions:** each time an agent or a rules file changes in Debrief, the
  old text is kept, so you can go back.
- **Try an agent:** talk to an agent in a test chat before you give it a ticket.
  It can read the project, but it changes nothing.
- **Archive instead of remove:** an agent you no longer need goes to the archive.
  When you restore it, its file, mascot, older versions and its place in your
  workflows come back.
- **Outside tools:** choose which MCP servers an agent may use.
- **A new logo**, and 10 more mascots.

### Better

- **Team page:** the steps are compact rows on a smaller screen, so you see the
  whole workflow at once.

### Fixed

- Agents now really get the skills you give them. Before, they saw only the name
  of a skill, or nothing at all.

### Still missing

The same as in 0.2.0, see below.

## 0.6.0 (beta)

### New

- **Team page:** build a workflow by dragging agents and skills, or do the same
  with clicks and the keyboard. Every workflow has its own steps.
- **What happens next:** a simple list of rows for each agent, instead of drawn
  lines.
- **Stuck and Changed nothing:** choose who takes over then: another agent, the
  same one again, or you. Each has a limit.
- **Skills page:** see all your skills and who uses them, and write, edit, add or
  remove one.
- **Skills from the internet:** find them at Anthropic, on skills.sh or with a
  GitHub link. You see all files and warnings before you add one.
- **Updates for skills:** see what changed, then update or keep yours. You can
  go back to the old version.

### Still missing

The same as in 0.2.0, see below.

## 0.5.0 (beta)

### New

- **A new name:** Office of The Agents is now Debrief. Your boards and settings
  stay where they are.
- **Phone and tablet:** answer your agents, send tickets, read changes and merge
  from a paired device. It goes through Tailscale and is off until you turn it
  on.
- **Notifications on your phone:** hear when a ticket needs you or is done.
- **Terminal:** every project has its own, and it remembers the folder you are
  in.
- **Open in VS Code:** a button in the terminal opens the folder you are in.
- **Ctrl+Tab:** go through the tabs of the Run page.

### Fixed

- Servers that you started now stop when you quit the app.

### Still missing

The same as in 0.2.0, see below.

## 0.4.0 (beta)

### New

- **One main screen:** the board, the live comms, your chats and the commands
  you run are in one place.
- **Jump to anything:** press Ctrl+K to find a ticket, chat, project, command or
  page.
- **Swarm:** let 2 to 5 agents build the same ticket, and keep the best one. It
  only starts when you say so.
- **Changes:** see what changed in a project, then commit and push it.
- **Replay:** watch again how a finished ticket was made.
- **Notifications:** Windows tells you when a ticket needs you or is done.
- **Model and effort per ticket:** choose them when you write it.
- **Long boards:** tickets load in pages, so a full board stays fast.
- **Secret agents:** new mascots, and a rounder look.

### Still missing

The same as in 0.2.0, see below.

## 0.2.0 (beta)

The first version with an installer.

### What works

- **Board:** give tickets to a team of agents, and follow each one from step to
  step.
- **Setup:** choose the agents, the steps and the routes between them.
- **Chat:** talk to Claude in a project, and answer its questions.
- **Changes:** read what a ticket changed, then merge it or throw it away.
- **Run:** start a project's scripts and your own commands.
- **Projects:** add folders, and choose which ones Claude may work in.
- **History:** find earlier chats and go on with them.
- **Usage:** see how much of your plan's limits is used, and your tokens per day
  and project.
- **Voice input:** speak instead of typing, in English. The sound stays on your
  computer.

### What is missing

- It only runs on 64-bit Windows.
- The installer is not signed, so Windows warns about it.
- Installed copies do not update themselves. Run a newer installer instead.
