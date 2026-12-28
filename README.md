# open-design

A local design editor. The canvas and a text file are the same design. A canvas edit writes the file, and a file edit (bash, an agent, git) updates the open canvas.

## Install

- **App** (macOS): download `open-design-macos-arm64.dmg` (Apple Silicon) or `open-design-macos-x64.dmg` (Intel) from the [latest release](https://github.com/christojeffrey/open-design/releases/latest). The app is not notarized: after the first launch, click Open Anyway in System Settings → Privacy & Security, or run `xattr -dr com.apple.quarantine /Applications/open-design.app`. The app offers to install a newer release when it starts, and from **open-design → Check for Updates…**.
- **App and CLI** (Windows x64): download `open-design-windows-x64-setup.exe` (app) or `open-design-cli-windows-x64.zip` (CLI) from the [latest release](https://github.com/christojeffrey/open-design/releases/latest). The files are not signed: in the SmartScreen warning, click More info → Run anyway. For `open-design render` and `check --layout`, pass `--browser` with the path of `chrome.exe`. The app offers to install a newer release when it starts, and from **Help → Check for Updates…**.
- **CLI** (macOS), with Homebrew:

  ```bash
  brew tap christojeffrey/open-design https://github.com/christojeffrey/open-design
  brew install christojeffrey/open-design/open-design-cli
  ```

  It installs the commands `open-design` and its short alias `opd`. Use the full formula name: a plain `brew install open-design` installs an unrelated cask with that name. `open-design render` and `check --layout` use Google Chrome, or the Chromium executable that `--browser` names.

## Open a folder

A design folder is any folder of `*.design.jsx` files. To make one, create an empty folder, open it, and add a page with the **+** button above **Pages**.

- In the app, click **Open folder…** (⌘O, or Ctrl+O on Windows) and pick the folder. The start page lists the folders that you opened before.
- With the CLI, run `open-design dev <folder>` and open http://localhost:4400. Pass `--port` to use another port. The server accepts connections from this machine only, unless you pass `--host`.

[`docs/format.md`](docs/format.md) has the first steps in the editor, the file format, the checks, and the comments.

## Commands

```bash
open-design dev <folder>               # editor at http://localhost:4400
open-design check <folder>             # problems; exit 1 on an error
open-design check <folder> --layout    # also text that overlaps or is cut off in a drawn frame
open-design render <folder> [filter]   # PNGs to <folder>/out/
open-design comments <folder>          # open comments
opd check <folder>                     # opd is the same command
```

`dev` takes `--port <number>`, and `--host <address>` to open the editor to other devices. `--host 0.0.0.0` lets everyone on your network read and change the design files.

## Agent skill

`skills/open-design/SKILL.md` teaches a coding agent the file format, the `check` → `render` loop, and how to answer comments.

```bash
npx skills add christojeffrey/open-design        # Claude Code, Codex, Cursor and other agents
```

In Claude Code you can also add this repository as a plugin marketplace:

```
/plugin marketplace add christojeffrey/open-design
/plugin install open-design@open-design
```

## Develop

You need [Bun](https://bun.sh). The desktop app also needs [Rust](https://rustup.rs).

```bash
bun install
bun run dev <folder>            # editor at http://localhost:4400
bun test
bun run typecheck
bun run build:cli               # dist/open-design, one executable for this machine
bun run build:app               # the desktop app for this machine
bun bench/measure.ts <design folder> <out folder>   # canvas performance
```

`<folder>` is a folder of `*.design.jsx` files. This repository has none, so use one of yours or an empty folder. To run another command from the checkout, use `bun src/cli.ts <command> <folder>`.

Bun (server, bundler, tests), TypeScript, React 19 (editor UI), Tailwind CSS 4 compiler (`@tailwindcss/node`, `@tailwindcss/oxide`), tailwind-merge, lucide icons, Playwright Chromium (PNG render).

To publish a new version, follow [`docs/release.md`](docs/release.md).
