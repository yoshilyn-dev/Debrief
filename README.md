# Debrief

A desktop window for running Claude agents on your own projects. You write what
you want, your agents plan, build and check it, and nothing is merged before you
say yes. It uses your own Claude plan, without an API key.

This is a beta. [CHANGELOG.md](CHANGELOG.md) says what works and what is still
missing.

![Tickets move over the board while the agents talk to each other](docs/demo.gif)

## What it looks like

The pictures show a made-up project.

**Board.** Every ticket goes from step to step, and the agents ask when they
need you. It follows the dark mode of Windows, or what you choose.

![The board in dark mode, with a question from an agent](docs/board.png)

**Changes.** Read what a ticket changed before you merge it, and commit and push
your own work.

![The changes of a project next to the changes of a ticket](docs/changes.png)

**Team.** Drag agents onto the steps of a workflow, and choose what happens next:
when one is done, finds a problem or gets stuck.

![A workflow from the first agent to the review, and who helps when one is stuck](docs/setup.png)

**Agents.** Every agent has its own page. Change how it works, try it in a test
chat that changes nothing, and go back to an older version. One you no longer
need goes to the archive.

![The page of an agent, next to a test chat with it](docs/agent.png)

**Rules.** Write down how things are done in your project, and choose which
agents follow it.

![A rules file in sections, with the files it fits](docs/rules.png)

**Skills.** Give your agents skills. Write your own, or find them online and read
them before you add them. You see when there is a new version.

![Skills from Anthropic, with a warning about the scripts in one of them](docs/skills.png)

**Usage.** See how much of your Claude and Gemini plans is used, and by which
project.

![Both limits and the tokens of the last 30 days](docs/usage.png)

**Run.** Start a project's scripts, or type your own commands in its terminal.
What you started there stops when you quit the app.

**Phone and tablet.** Answer your agents, send tickets, use your chats and merge
from another room or from outside.

![A ticket on a tablet, next to the live comms on a phone](docs/phone.png)

## Download

There is no public download yet.

## Run from source

You need 64-bit Windows, Node.js, Git, and a Claude plan or a Google plan with
Gemini. In a clone of this repository:

```sh
npm install
npm run build
npx electron .
```

While you work on the app itself, use `npm run dev` instead.

- **After a change:** run `npm run build`, quit the app from its tray icon
  (closing the window is not enough), then start it again.
- **Next to an installed copy:** both use the same data, and only one of them
  can be open at a time.
- **Your data:** boards and settings are in `%APPDATA%\office`.

### Antigravity

With Antigravity, your agents and chats can use the Gemini models of your Google
plan. You can use them next to Claude, or without it.

1. Install the Antigravity CLI from
   [antigravity.google](https://antigravity.google). The Antigravity app alone is
   not enough.
2. In Debrief, choose **Connect** at **Gemini**. You see it on the first screen,
   and later in **Setup**, under **Accounts**.
3. Sign in on Google's page in your browser. Debrief goes on by itself, and turns
   Antigravity on. It never sees your password.

- **The plugin:** turning it on adds a small plugin called `debrief` to
  Antigravity, in `~/.gemini/config/plugins`. Through it, Debrief checks every
  step before it happens, and the agent can ask you something. When you use `agy`
  yourself, the plugin does nothing. Turning Antigravity off removes it.
- **Your rules count:** what your project settings in `.claude` allow or forbid
  is the same for Antigravity.
- **Its own terms:** `agy` is made by Google and falls under Google's own terms.
  Debrief does not contain it.

### Phone and tablet

The phone version is a web page that your own computer serves. It goes through
[Tailscale](https://tailscale.com/download), a private network between your
devices, so it is not open to the internet.

1. Install Tailscale on your computer and on your phone, and sign in to the same
   account on both.
2. In Debrief, open **Setup**, go to **Phone** and turn on **Remote access**. If
   something is missing in Tailscale, it says what to do.
3. Choose **Pair a device** and scan the code with your phone.
4. On the phone, choose **Turn on notifications** to hear when a ticket needs
   you.

- **It is off after every start** of Debrief, so turn it on when you need it.
- **Your computer has to stay on**, with Debrief open. Closing the window is
  fine: it goes on next to the clock.
- **A phone can do less:** it has no terminal or setup, and only sees projects
  that you trust. Pictures and the model of a chat are for the computer.
- **Good to know:** Tailscale puts your computer's name on a public list of
  certificates.

### Skills from the internet

Anyone can publish a skill, and an agent can run the scripts in it. So Debrief
shows you every file and warns you about scripts, hooks and commands.

- **Nothing happens by itself:** you add each skill and each update.
- **Where it looks:** only on GitHub and [skills.sh](https://skills.sh), without
  a sign-in. skills.sh gets your search words, and neither gets anything about
  your projects.

### Voice input

The whisper.cpp files are too big for git. Without them, everything except voice
input works.

1. Download
   [whisper-bin-x64.zip](https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip)
   (whisper.cpp build b5907). From its `Release` folder, copy `whisper-cli.exe`,
   `whisper.dll` and every `ggml*.dll` to `resources/whisper/bin`.
2. Download
   [ggml-base.en.bin](https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin)
   (148 MB) to `resources/whisper`.

It also needs the
[Microsoft Visual C++ Redistributable (x64)](https://aka.ms/vs/17/release/vc_redist.x64.exe).
Many computers already have it.

### Make the installer

`npm run dist` builds the app and puts the installer in `dist`. It needs the
voice input files above, and stops if they are missing.

## License

[MIT](LICENSE). The installer also contains:

- Claude Code, which is not under the MIT license. It is under
  [Anthropic's own terms](https://code.claude.com/docs/en/legal-and-compliance).
- [whisper.cpp](https://github.com/ggml-org/whisper.cpp) and OpenAI's Whisper
  model, both under the MIT license.
