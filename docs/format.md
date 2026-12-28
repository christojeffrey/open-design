# File format and editor

What a design folder holds, how to write its files, and what the editor does with them. To install and start open-design, read the [README](../README.md).

## Edit

1. Press **F** and drag on the empty canvas to draw a frame.
2. Press **R** or **T** and drag or click inside the frame to add a rectangle or a text.
3. Double-click a text to type over it, and press Enter to keep it.
4. Drag a layer to move or reorder it, and drag a handle to resize it.
5. Change size, layout, colors and effects in the **Design** panel on the right, or edit the markup in the **Code** panel.
6. Press ⌘Z to undo, and **P** to play the prototype.

Each change is saved to the `.design.jsx` file at once. When another program edits the file, the open canvas follows.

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
- `<Frame … notes>` holds notes, such as the rules of a feature. Each layer in it with an `id` and a text is one note, and its id is unique in the folder. `note-ids="SC-12 SC-13"` on any layer of any page points to two notes. `check` reports an id that has no note, or that has two. With Show notes, Play mode shows a dot on that layer, and the text when you point at it.
- The page `product` is about the whole product. It comes before the feature pages.
- In Play mode, Space and → go to the next frame of the section, in the order of the file, and ← goes back. Auto-play does it every 6.5 seconds. So a section of frames is also a presentation. `<details name="questions"><summary>…</summary>…</details>` is a question that opens on a click, one at a time.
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
- `question="What about RFID?"` is the question that was open in Play mode when the comment was made. Its screen shows only while that question is open.
- In the editor and in Play mode: press C and click to add a comment; click a pin to reply, resolve or delete. The Comments tab lists the comments of every page.
- For an agent: `open-design comments <folder>` lists the open comments with their file line. To reply, add a `<Reply>` line after the thread. To resolve, set `status="resolved"`.
- `by` is the user that runs the editor server. Comments have no undo.

## Edits

Each canvas edit splices only the text it changes: one attribute, one text, or whole lines for a move, insert or delete. Attribute order for new attributes: `id name … goto x y w h class`. Lines you did not touch stay as they are.
