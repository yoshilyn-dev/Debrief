# Changelog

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
