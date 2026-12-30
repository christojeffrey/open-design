# open-design

open-design is a design editor that runs on your machine and keeps each design in text files. When you change something on the canvas, we save it to the file. When an agent, git or your text editor changes the file, the open canvas updates.

## Install

- **App** (macOS): install it with [Homebrew](https://brew.sh), which also installs the terminal commands:

  ```bash
  brew tap christojeffrey/open-design https://github.com/christojeffrey/open-design
  brew install --cask christojeffrey/open-design/open-design
  ```

  Use the full name, because Homebrew has an unrelated cask named `open-design`. If you installed our older Homebrew CLI, run `brew uninstall open-design-cli` first.

  Without Homebrew, download `open-design-macos-arm64.dmg` (Apple Silicon) or `open-design-macos-x64.dmg` (Intel) from the [latest release](https://github.com/christojeffrey/open-design/releases/latest). Either way, macOS blocks the first launch, because the app is not notarized (checked by Apple). To allow it, click Open Anyway in System Settings → Privacy & Security, or run `xattr -dr com.apple.quarantine /Applications/open-design.app`. The app offers to install a newer release when it starts, and from **open-design → Check for Updates…**.
- **App** (Windows x64): download `open-design-windows-x64-setup.exe` from the [latest release](https://github.com/christojeffrey/open-design/releases/latest). Windows shows a SmartScreen warning, because the file is not signed. Click More info → Run anyway. The app offers to install a newer release when it starts, and from **Help → Check for Updates…**.

### Terminal commands

You do not need the commands to use the app. They let you or a coding agent open, check and render designs from a terminal.

- **macOS:** Homebrew installs them with the app. If you downloaded the app, choose **open-design → Install Terminal Command…** in its menu. It links `open-design` in `/usr/local/bin` to the app, so an update of the app updates both.
- **Windows:** download `open-design-cli-windows-x64.zip` from the [latest release](https://github.com/christojeffrey/open-design/releases/latest).

`open-design render` and `check --layout` draw your frames in a browser. They use Google Chrome, or the Chromium executable that you pass with `--browser`. On Windows, pass `--browser` with the path of `chrome.exe`.

## Open a folder

A design folder is any folder of `*.design.jsx` files. To make one, create an empty folder, open it, and add a page with the **+** button above **Pages**.

- In the app, click **Open folder…** (⌘O, or Ctrl+O on Windows) and pick the folder. The start page lists the folders that you opened before.
- In a terminal, run `open-design open <folder>`. It brings the app to the front with that folder shown. On macOS it also starts the app if the app is closed. On Windows, open the app first.

Each open folder is a tab. It has the name of the folder's git repository, because many design folders are just called `design`. To open another one, press ⌘O again, or press **+** beside the tabs. Close a tab with **×** or ⌘⇧W; the files stay as they are. The app does not remember the tabs after you quit, so open the folders again from the start page.

[`docs/format.md`](docs/format.md) has the first steps in the editor, the file format, the checks, and the comments.

## Commands

```bash
open-design open <folder>              # show the folder as a tab in the app
open-design check <folder>             # problems; exit 1 on an error
open-design check <folder> --layout    # also text that overlaps or is cut off in a drawn frame
open-design render <folder> [filter]   # PNGs to <folder>/out/
open-design comments <folder>          # open comments
```

Only `open` needs the app. The other commands work on the folder directly, so they run without it.

## Agent skill

The skill in `skills/open-design/SKILL.md` teaches a coding agent the file format, how to check and render its work, and how to answer comments.

```bash
npx skills add christojeffrey/open-design        # Claude Code, Codex, Cursor and other agents
```

In Claude Code you can also add this repository as a plugin marketplace:

```
/plugin marketplace add christojeffrey/open-design
/plugin install open-design@open-design
```

## Develop

You need [Bun](https://bun.sh). The desktop app also needs [Rust](https://rustup.rs) 1.95 or newer.

```bash
bun install
bun run dev                     # the editor from this checkout, at http://localhost:4401
bun run open <folder>           # show the folder as a tab there
bun run check <folder>          # the other commands work this way too: render, comments
bun test
bun run typecheck
bun run build:cli               # dist/open-design, one executable for this machine
bun run build:app               # the desktop app for this machine
bun bench/measure.ts <design folder> <out folder>   # canvas performance
```

`<folder>` is a folder of `*.design.jsx` files. This repository has none, so use one of yours or an empty folder.

`bun run dev` has its own port, so you can keep the installed app open. Open the link that it prints in your browser, then add folders with `bun run open`, or press **+** and enter the path. After you change the editor, refresh the page. Server changes load only at the start, so stop the command with Ctrl+C and run it again.

You can work in several checkouts at the same time, such as git worktrees. Each one gets its own server on the next free port, and `bun run open` uses the server of the checkout that you run it in. It finds the port in `.dev-port`, a file that `bun run dev` writes and git ignores. To choose a port yourself, stop the server of the checkout and pass `--port <number>` to `dev`.

We build it with Bun (server, bundler, tests), TypeScript, React 19 (editor UI), Tailwind CSS 4 compiler (`@tailwindcss/node`, `@tailwindcss/oxide`), tailwind-merge, lucide icons, Playwright Chromium (PNG render).

To publish a new version, follow [`docs/release.md`](docs/release.md).
