---
name: open-design
description: Read, write and check open-design files, the plain-text `*.design.jsx` pages of the open-design editor (a canvas that is also a text file). Use when a folder has `*.design.jsx`, `components.design.jsx`, `system.design.jsx` or `design.config.json` files; when asked to design, mock up or change screens, frames, components or design tokens in such a folder; or to read and reply to `*.comments.jsx` design comments.
---

# open-design

An open-design folder is a design as text. Each `<page>.design.jsx` file is a page of frames, drawn with Tailwind classes. The open-design editor shows the same files as a canvas: a canvas edit writes the file, and a file edit redraws any open canvas. So edit the files directly, and the person sees your change live.

## Workflow

1. **Read before writing.** Read `components.design.jsx` (the components you can use as tags), `system.design.jsx` if present (tokens), `design.config.json` (the app CSS, whose Tailwind tokens such as `bg-primary` work), and a page close to what you are making. Reuse components and tokens instead of raw values.
2. **Edit the text.** Keep the file's indentation (tabs) and attribute order. Change only the lines you mean to change: the person may have the canvas open.
3. **Check.** Run `open-design check <folder>`. It prints `file:line level message` and exits 1 on an error. Fix every error; fix warnings unless there is a reason not to.
4. **Look at it.** Run `open-design render <folder> <page>#<frame-id>` to write a PNG to `<folder>/out/<page>/<frame-id>.png`, then view the PNG. The filter matches part of `page#frame`; `<page>#` renders a whole page. Rendering needs Google Chrome, or a Chromium path in `--browser`.
5. To show the person, run `open-design open <folder>`. It opens the folder as a tab in the open-design app. On Windows, the person opens the app first.

To install the app and the command on macOS, the person runs `brew tap christojeffrey/open-design https://github.com/christojeffrey/open-design && brew install --cask christojeffrey/open-design/open-design`. Without Homebrew, they download the app from https://github.com/christojeffrey/open-design/releases/latest and choose **open-design → Install Terminal Command…** in its menu. On Windows, they download the app (`open-design-windows-x64-setup.exe`) and the command line zip (`open-design-cli-windows-x64.zip`) there. If it is not installed, still edit the files, and say that you could not check them.

## Folder

```
<folder>/
  design.config.json      { "css": "~/projects/my-app/src/index.css" }   the app's CSS (optional)
  system.design.jsx       variables, color modes and text styles (optional)
  components.design.jsx   shared components
  <feature>.design.jsx    one page per feature, e.g. checkout.design.jsx
  <page>.comments.jsx     the comments of a page (optional)
  out/                    PNGs from render; do not edit
```

Page names are lowercase with hyphens. The page name is the file name without `.design.jsx`.

## Page format

```jsx
<Section name="Checkout" x={0} y={0}>
	<Frame id="pay" name="Pay" x={0} y={0} w={1440} h={900} class="bg-background">
		<main class="mx-auto flex max-w-md flex-col gap-4 p-8">
			<h1 class="type-title">Ready to pay</h1>
			<p class="text-sm text-muted-foreground">Two items, $48.00</p>
			<Button variant="default">Pay now</Button>
		</main>
	</Frame>
	<Frame id="pay-mobile" name="Pay (mobile)" x={1540} y={0} w={390} h={844} class="bg-background">
		<main class="flex flex-col gap-4 p-4">
			<h1 class="type-title">Ready to pay</h1>
			<Button variant="default" class="w-full">Pay now</Button>
		</main>
	</Frame>
</Section>
```

- `<Section name x y>` groups frames. `<Frame id name x y w h class>` is a screen; its `x`/`y` are relative to its section. Frame ids are unique in the page, lowercase with hyphens.
- Lay frames out left to right with about 100 px between them, and sections top to bottom, so nothing overlaps on the canvas.
- A frame wider than 600 px named `X` needs a mobile frame `X-mobile` (390 wide), or `check` warns.
- Lowercase tags (`div`, `main`, `h1`, `p`, `img`, `input`) are plain HTML layers. Capitalized tags (`<Button>`) are instances of components from `components.design.jsx`.
- Attribute values are strings. Numbers use `{0}`. There are no other `{…}`: no expressions, imports, variables, `.map()` or JavaScript. Repeat elements by writing them out. Comments are `{/* … */}`.
- `class` takes Tailwind CSS 4 classes, compiled with the app CSS, so the app's tokens work. Arbitrary values work (`w-[312px]`), but prefer the scale and tokens.
- Write `&`, `<`, `>`, `{`, `}` in text as `&amp;`, `&lt;`, `&gt;`, `&#123;`, `&#125;`.
- `<Icon name="truck" class="size-4" />` is a lucide icon, by its kebab-case name.
- `goto="#id"` links to a frame of the same page, and `goto="page#id"` to another page. Play mode follows them.
- `<Frame … notes>` holds notes, such as the rules of a feature. Each layer in it with an `id` and a text is one note, and its id is unique in the folder. `note-ids="SC-12 SC-13"` on any layer of any page points to two notes. `check` reports an id that has no note, or that has two. With Show notes, Play mode shows a dot on that layer, and the text when you point at it.
- The page `product` is about the whole product. It comes before the feature pages.
- In Play mode, Space and → go to the next frame of the section, in the order of the file, and ← goes back. Auto-play does it every 6.5 seconds. So a section of frames is also a presentation. `<details name="questions"><summary>…</summary>…</details>` is a question that opens on a click, one at a time.
- Frame attributes: `theme="dark"` renders the frame in that color mode; `grid="columns:12 gutter:24 margin:80"` draws a layout grid on the canvas.
- Layer attributes for the editor only: `name="…"` (layer name), `hidden`, `locked`.

## Components (`components.design.jsx`)

```jsx
<Component name="Button">
	<Prop name="variant" values="default outline ghost" default="default" />
	<Prop name="size" values="sm md" default="md" />
	<Variant variant="outline" class="border border-border bg-transparent text-foreground" />
	<Variant variant="ghost" class="bg-transparent text-foreground" />
	<Variant size="sm" class="h-8 px-3 text-xs" />
	<button class="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"><Slot /></button>
</Component>

<Component name="Field">
	<Prop name="label" default="Label" />
	<label class="flex flex-col gap-1.5 text-sm">
		<Text prop="label" />
		<input class="h-10 rounded-md border border-input px-3" placeholder="{{label}}" />
	</label>
</Component>
```

- `<Prop name values default>` with `values` is a variant property; an instance must use one of the values. A `<Prop>` without `values` is a text prop.
- `<Variant a="x" b="y" class="…">` adds its classes when every attribute matches the instance's props.
- The first element that is not a `<Prop>` or `<Variant>` is the root. It gets the variant classes and the instance's `class`, merged like `cn()` (later classes win).
- `<Slot />` renders the instance's children. `<Text prop="label" />` renders a prop as text, and `"{{label}}"` inside an attribute value inserts it.
- Use it as `<Button variant="outline" size="sm" class="w-full">Cancel</Button>` or `<Field label="Email" />`. Unknown props are warnings; unknown components and invalid variant values are errors.

## Tokens (`system.design.jsx`)

```jsx
<Collection name="Color" modes="light dark">
	<Variable name="primary" type="color" light="oklch(0.55 0.2 250)" dark="oklch(0.7 0.16 250)" />
</Collection>
<TextStyle name="title" class="text-xl font-semibold tracking-tight" />
```

- The system CSS comes after the app CSS, so it overrides it. The first mode is the default; a frame with `theme="dark"` uses the `dark` mode.
- A color variable is a Tailwind color (`bg-primary`, `text-primary`). A font variable is `font-<name>`. A text style is the class `type-<name>`.

## Comments (`<page>.comments.jsx`)

One element per line:

```jsx
<Comment id="c1" frame="pay-mobile" x={24} y={310} by="jeff" at="2026-12-12 16:42" status="open">Make the total bigger.</Comment>
<Reply to="c1" by="claude" at="2026-12-12 16:50">Made the total text-2xl.</Reply>
```

- `question="What about RFID?"` on a comment is the `<details>` question that was open in Play mode, so the comment is about the screen that this question shows.
- `open-design comments <folder>` lists the open comments with their file and line.
- To answer, make the change in the page, then add a `<Reply to="<id>" by="claude" at="YYYY-MM-DD HH:MM">…</Reply>` line right after the thread (after its last reply). Say what you changed. Set `status="resolved"` on the `<Comment>` only when the person asked you to resolve it or the change clearly settles it.
- Keep each comment and reply on one line, as one paragraph, with the same escapes as page text.

## Before you finish

- `open-design check <folder>` reports 0 errors.
- You rendered and looked at each frame you made or changed.
- New frames do not overlap existing ones, and desktop frames have a `-mobile` frame.
