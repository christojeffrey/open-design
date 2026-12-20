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

## Open a folder

A design folder is any folder of `*.design.jsx` files. To make one, create an empty folder, open it, and add a page with the **+** button above **Pages**.

- In the app, click **Open folder…** (⌘O, or Ctrl+O on Windows) and pick the folder. The start page lists the folders that you opened before.
- With the CLI, run `open-design dev <folder>` and open http://localhost:4400. Pass `--port` to use another port. The server accepts connections from this machine only, unless you pass `--host`.

## Edit

1. Press **F** and drag on the empty canvas to draw a frame.
2. Press **R** or **T** and drag or click inside the frame to add a rectangle or a text.
3. Double-click a text to type over it, and press Enter to keep it.
4. Drag a layer to move or reorder it, and drag a handle to resize it.
5. Change size, layout, colors and effects in the **Design** panel on the right, or edit the markup in the **Code** panel.
6. Press ⌘Z to undo, and **P** to play the prototype.

Each change is saved to the `.design.jsx` file at once. When another program edits the file, the open canvas follows.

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

From a checkout, run `bun install`, and then `bun src/cli.ts <command> <folder>`.

## Folder

```
<folder>/
  design.config.json      { "css": "~/projects/my-app/src/index.css", "copies": [] } (optional)
  system.design.jsx       variables, color modes and text styles (optional)
  components.design.jsx   shared components
  <feature>.design.jsx    one page per feature
  <page>.comments.jsx     the comments of a page (optional)
  out/                    PNGs from render
```

## Hierarchy

| File | Figma |
|---|---|
| folder | file |
| `*.design.jsx` | page |
| `<Section name x y>` | section |
| `<Frame id name x y w h class>` | frame; x/y are relative to the section |
| lowercase tag (`div`, `h1`) | layer |
| capitalized tag (`<Button variant="outline">`) | instance |
| `<Component name>` + `<Prop>` + `<Variant>` | component set + variants |
| `system.design.jsx`: `<Collection>` + `<Variable>`, `<TextStyle>` | variables, modes, text styles |

## Format rules

- Values are strings. Numbers use `{0}`. A file has no other `{…}`, no imports, and no JavaScript. Comments use `{/* … */}`.
- `class` takes Tailwind classes. The CSS is compiled from the project CSS of `design.config.json`, so the app's tokens work (`bg-primary`, `border-border`).
- `goto="#id"` links to a frame of the same page. `goto="page#id"` links to another page. Play mode follows both.
- `<Icon name="truck" />` is a lucide icon.
- In a component, `<Prop name="variant" values="default outline" default="default" />` is a variant property. A `<Prop>` with no `values` is a text prop.
- `<Variant variant="outline" class="…" />` adds classes when every attribute matches.
- The first other element of a component is its root. The root gets the variant classes and the instance `class`, merged like `cn()`.
- `<Slot />` renders the instance children. `<Text prop="label" />` and `"{{label}}"` in an attribute render a prop value.
- A desktop frame `X` needs a mobile frame `X-mobile` (`check` warns).
- Frame attributes: `theme="dark"` renders the frame in that mode. `grid="columns:12 gutter:24 margin:80"` draws a layout grid on the canvas.
- Layer attributes: `name="…"` names the layer in the editor. `hidden` hides the layer. `locked` makes a canvas click skip it.
- The rendered HTML has none of the three layer attributes.

## System page

`system.design.jsx` holds the design tokens. It compiles to CSS that comes after the project CSS, so it overrides it.

```jsx
<Collection name="Color" modes="light dark">
	<Variable name="primary" type="color" light="oklch(0.795 0.18 88)" dark="oklch(0.795 0.18 88)" />
</Collection>
<TextStyle name="title" class="text-xl font-semibold tracking-tight" />
```

- The first mode goes on `:root`. Each other mode goes on `.<mode>` and `[data-mode="<mode>"]`.
- A color variable becomes a Tailwind color: `bg-primary`, `text-primary`.
- A font variable becomes `font-<name>`. A text style becomes the class `type-<name>`.
- In the editor: Pages → "Add the system page", then "Import from the project CSS" reads `:root` and `.dark` of the project CSS.

## Editor

- Canvas: rulers, smart guides, snapping, and layout grids. A dot grid shows while you drag, and a pixel grid shows from 800%.
- Selection: marquee, multi-select, resize handles, and Alt for distances.
- Tools: Move V, Hand H, Frame F, Section ⇧S, Rectangle R, Text T, Comment C.
- Left panel, pages: the Library group holds System and Components. You can add, rename, duplicate, and delete feature pages.
- Left panel, layers: search, hide, lock, and drag to reorder.
- Left panel, assets: components, elements, lucide icons, text styles, and colors. Drag an asset onto a frame.
- Left panel, comments: the comments of every page.
- Right panel, Design: size (Fixed, Hug, Fill), layout, padding, typography, background, border, and effects. Each control writes one Tailwind class, and its tooltip names that class. "Other" lists the classes that no control owns.
- Right panel, layout: block, row, column, or grid, with a 3×3 alignment grid, gap, and space-between.
- Right panel, Prototype and Code: links and play, and the markup of the selection.
- ⌘K opens the command palette, and ⇧⌘? lists every shortcut.
- Both side panels collapse (⌥⌘1, ⌥⌘2) and resize.

## Layout check

`check --layout` draws each frame, except the note frames and the components page. It reports an error for two texts of one positioned layer that overlap, and for a text that a hidden overflow cuts off with no ellipsis. Put the class `text-clip` on a text that the design cuts on purpose.

## Hand-built copies

`check` reports a block that a page draws by hand although a component draws it. Declare each block in `design.config.json`:

```json
{
	"copies": [
		{ "component": "Toolbar", "element": "div flex gap-2 !flex-col", "has": ["SearchInput"] },
		{ "component": "TwoLine", "element": "div flex flex-col", "children": ["p type-sm-medium", "p type-xs-regular"] }
	]
}
```

A selector is a tag (`*` for any), then what the element must have: a class, `!class` (must not have), `name="value"` or `!name="value"`. `children` must match the element children one for one. `has` needs one child for each selector. The components page and the body of a `<Component>` are not checked.

## Comments

The comments of `transfer.design.jsx` are in `transfer.comments.jsx`, one element on each line:

```jsx
<Comment id="c1" frame="receive-mobile" x={24} y={310} by="jeff" at="2026-12-12 16:42" status="open">Scan the bin first, then the quantity.</Comment>
<Reply to="c1" by="claude" at="2026-12-12 16:50">Moved the bin field up.</Reply>
```

- A comment is pinned to a frame id and a point in that frame, so it stays in place when the layers change. A comment with no `frame` is pinned to the canvas.
- The text is one paragraph. Write `&`, `<`, `>`, `{`, and `}` as XML entities, such as `&amp;` and `&lt;`, or `&#123;` for `{`.
- In the editor: press C and click to add a comment; click a pin to reply, resolve or delete. The Comments tab lists the comments of every page.
- For an agent: `open-design comments <folder>` lists the open comments with their file line. To reply, add a `<Reply>` line after the thread. To resolve, set `status="resolved"`.
- `by` is the user that runs the editor server. Comments have no undo.

## Edits

Each canvas edit splices only the text it changes: one attribute, one text, or whole lines for a move, insert or delete. Attribute order for new attributes: `id name … goto x y w h class`. Lines you did not touch stay as they are.

## Tech stack

Bun (server, bundler, tests), TypeScript, React 19 (editor UI), Tailwind CSS 4 compiler (`@tailwindcss/node`, `@tailwindcss/oxide`), tailwind-merge, lucide icons, Playwright Chromium (PNG render). The parser and the edits are in `src/core/`.

## Develop

You need [Bun](https://bun.sh). The desktop app also needs [Rust](https://rustup.rs).

```bash
bun install
bun run dev <folder>            # editor on a design folder
bun test
bun run typecheck
bun run build:cli               # dist/open-design, one executable for this machine
bun run build:app               # the desktop app for this machine
bun bench/measure.ts <design folder> <out folder>   # canvas performance
```

| Folder | What it holds |
|---|---|
| `src/core/` | the parser, the text edits, and the render of a page |
| `src/server/` | the editor server, the CSS compile, and the token import |
| `src/commands/` | one file for each command of `open-design` |
| `src/editor/` | the React editor |
| `src-tauri/` | the desktop app: a window around `open-design dev`, with a list of recent folders |
| `site/` | the landing page, which `.github/workflows/pages.yml` publishes to GitHub Pages |

## Release

1. Merge the changes into `main`.
2. Publish a GitHub release with a new tag like `v0.3.1`:

   ```bash
   gh release create v0.3.1 --target main --generate-notes
   ```

3. Wait for the **Release** workflow. Then check that the release has the `.dmg`, `.exe`, `.zip` and `.tar.gz` files and `latest.json`.

The workflow `.github/workflows/release.yml` takes the version from the tag, so do not edit a version by hand.

1. It sets the version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml` for the build.
2. It builds and tests `open-design` and the app on Apple Silicon and Intel.
3. It calls `.github/workflows/windows.yml` for Windows x64.
4. It uploads `latest.json`, which the installed app reads to update itself.
5. It commits the new checksums to `Formula/open-design-cli.rb` on `main`.

A prerelease gets the files, but no `latest.json` and no formula change.

A release needs the updater signing key in the `TAURI_SIGNING_PRIVATE_KEY` secret. Keep a copy of the key, because installed apps reject an update that another key signed.

The macOS app is ad-hoc signed. To sign and notarize it, add the `APPLE_*` secrets listed at the top of `release.yml`.
