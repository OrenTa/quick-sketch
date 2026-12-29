# Quick Sketch — project memory

Local, offline sketching app: infinite canvas for quick sketches with a mouse or Mac trackpad.
Runs in the browser (Vite + React + TypeScript, Canvas 2D) and as a macOS desktop app (Tauri v2).
Product spec: `SPEC.md`. User-facing docs and controls: `README.md`.

_Last updated: 2026-12-24. Git tag `working-2026-11-05` marks the earlier fully working state._

## Working features (all verified in a real browser)
- **Drawing:** pen (perfect-freehand, pressure simulated from speed), line, arrow, rectangle, ellipse
  (⇧ constrains), multi-line text (own size S/M/L/XL = 16/24/40/64 + bold: Text-tool bottom bar, selection bar, ⌘B while typing; `TextItem.bold`, `Engine.setTextStyle`; brush size no longer resizes free text), whole-stroke eraser, 8 colors + custom, 6 line widths (2/4/8/12/16/24; text, box and icon sizes interpolate via `sizeScale.ts`).
  **Text lists:** plain characters in the text (`• ` / `1. `, 4-space indent per level; `textList.ts`, pure):
  Enter continues (empty item outdents, then ends the list), Tab/⇧Tab indent, `- `/`* ` + space → bullet, Backspace after a marker removes it,
  ⌘⇧8 / ⌘⇧7 or the list buttons (Text bar while typing via `toggleListInEditor`; selection bar → `Engine.setTextList`, whole item, one undo step); numbers renumber per level.
- **Text inside rect/ellipse:** double-click inside one (Select, or the rect/ellipse tool; hollow shapes too: `Engine.textBoxAt`)
  → `ShapeItem.text`, edited with the box-text overlay (`Editing` kind `'shape'`), centered + wrapped (`draw.ts`
  `shapeTextLines`/`shapeTextWidth`, ellipse uses 70% inner width), font `nodeFontSize(size)`; commit grows the height evenly
  (`fitShapeHeight`) through `withConnectors` so stuck lines follow. Empty text removes the field.
- **Shape pen (S):** freehand stroke that auto-corrects on lift (`recognize.ts`, pure): line / one-stroke arrow
  (double-headed too) / axis-aligned rect / ellipse → real `shape` items; other 3–6 corner polygons → a straight-edged
  `stroke`; anything else (or < 24 screen px) stays freehand. Pen (B) never corrects.
- **Highlighter (H):** a `stroke` with `highlight: true`; `size` stores the full marker width (`highlightWidth(brush)` =
  brush×2+12, also when restyled). Even width, flat ends, drawn at `HIGHLIGHT_ALPHA` with `multiply` (`strokePath.ts`, `draw.ts`).
  Own remembered color (`highlightColor`, toolbar swatches switch to `HIGHLIGHT_PALETTE`). Not fillable, no ball colliders.
- **Hand-drawn look (⇧H / toolbar toggle):** `sketchy?: true` on shape/node/connector items (`canBeSketchy`); store pref `sketchy`
  (localStorage) → `EngineHooks.isSketchy` → `Engine.sketchyFlag()` at every creation site; toggling also restyles the selection
  (`StyleChange.sketchy`). `rough.ts` (pure): seeded by item id, two passes; short polylines bow per segment (corners overshoot),
  >12-point paths wave as a whole, ellipses overlap their start. `draw.ts` caches the rough Path2D per item with a geometry key.
  Fills and hit tests use the exact geometry.
- **Canvas:** infinite, two-finger pan, pinch / ⌘-scroll zoom (10–800%), fit to content (⇧1), dot grid.
- **Select tool (V):** click / ⇧-click / box-select, move, corner-resize, restyle selection,
  duplicate (⌘D), delete, arrow-key nudge, align left/right/top/bottom + center horizontally/vertically (⌥A/⌥D/⌥W/⌥S/⌥C/⌥V or
  selection-bar buttons, shown for 2+ items; attached arrows re-route, free arrows move), double-click text to edit. ⌘A selects all.
- **Undo/redo:** unlimited per session, one step per gesture.
- **Persistence:** autosave to IndexedDB (~0.4 s after a change), last sketch + view restored on launch,
  gallery (⌘O) with thumbnails, new/open/rename/delete; empty "Untitled N" sketches auto-removed.
- **Export:** PNG / JPG (⌘S / ⌘⇧S, named after the sketch), ⌘C copies selection or whole drawing,
  ⇧C copies a dragged area exactly. Copies always have a white background.
- **Math curves (✿ menu):** rose, spirograph, Lissajous, butterfly, harmonograph, heart, Maurer rose,
  Surprise me. Curves draw themselves (animated pen with glowing tip), then a side panel edits the
  recipe live with sliders, 🌈 rainbow, randomize, replay. Synthesized pencil sound while drawing
  (toggle in the ✿ menu).
- **Images:** ⌘V paste + drag-and-drop; stored once per unique picture (content hash) in a separate
  IndexedDB `assets` store (DB v2), scaled down above 4096 px, cleaned up at startup when unused.
  Bring to front / send to back (⌘⇧] / ⌘⇧[) + selection action bar.
- **Flowcharts:** Box tool (F) — Step / Decision / Start-End boxes with wrapped text; hover dots to
  connect, drag to empty space or click a dot to add the next box; arrows stay attached (right-angle or
  straight), labels, re-attach by dragging an end.
- **Mermaid (⌘V or flowchart menu → "From Mermaid code…"):** `engine/mermaid/` turns code into ordinary items, no library.
  `index.ts` `detectMermaid` (fences, front matter; null = plain text) → `parseFlow` / `parseState` (→ `graph.ts` `Graph`) or
  `parseSequence` → `build.ts` + `layout.ts` / `buildSequence.ts`; pure, with injected `Tools` (text measuring, CSS colors).
  `layout.ts` = layered layout: ranks (label ranks in between), ordering with groups kept together, x by constraints + `straighten`,
  a run height per arrow; back arrows use the right side of boxes. Computed top-down, turned to LR/RL/BT at the end.
  Connectors got `dashed` and `laidOut: { labelAt }` (route from the layout, kept while both ends move together, dropped by
  `rerouteConnector` otherwise or by `setLineRoute`). Subgraphs = hollow gray rect + bold title (not a real group; an arrow to a
  subgraph has a free end on its border). `Engine.insertDiagram` places it (right of the content if the middle is taken), one undo step.
  Errors are `MermaidError` (user-readable, with line number) → `ui/MermaidDialog.tsx` opens with the code. A subgraph's own
  `direction` is ignored. Not supported: class, ER, gantt, pie, mindmap, … (clear message).
- **Toolbar groups (`ui/ToolGroup.tsx`):** Draw (pen/shape pen/highlighter/laser) shares one button (shows the current/last tool,
  click opens the list); line/arrow/rect/ellipse are separate buttons, one click away; color and line width are one popover button each.
  `ui/FastTooltips.tsx` replaces native `title` tooltips (moves title → `data-tip`, shows after 250 ms, instantly when moving along).
- **Play drawer (🎮, `ui/PlayMenu.tsx`):** toys live here, not on the main toolbar — balls, marble run, cannon, paddle,
  gravity, clear show, Musical lines switch. Toolbar keys still work (`TOOL_KEYS` merges `PLAY_TOOLS`).
- **Welcome sketch:** first launch (no sketches at all) opens a "Welcome" sketch built by `storage/welcome.ts`
  (flowchart, handy keys, a marble-run course of ramps + bumpers + cup, a rose); gallery "👋 Welcome tour" adds a fresh copy
  (`SketchManager.openWelcome`, then fit to content). Text counts as solid for balls, so keep the drop zone clear of text.
- **Laser pointer (P):** `toys/laser.ts` — glowing red trail in world coords, holds 1.1 s after release then fades;
  long trails melt from the tail; red dot cursor. Not saved, no undo. (P used to be a pen alias; B is the pen.)
- **Marble run (M):** `toys/marbles.ts` — in this tool a drag draws a pen stroke (ramps), a click (< 5 px) adds the part picked
  in the bottom `MarbleBar` (store `marbleTool`): a spout (max 6, one marble every 1.4 s) or a machine from
  `toys/marbleParts.ts` (max 12): **Elevator** (foot opening, one marble per bucket via `carried` balls, tipped out over the
  top onto a chute; opens toward the view center; drag its head to resize), **Seesaw** / **Wheel** (`Rotor`: torque from
  ball impulses), **Trampoline** (pad segment with `kick` = minimum launch speed off its top), **Bell** (rings
  `NoteSound` 'bell' via `MarbleHost.ring`, each new bell its own SCALE note, swings), **Trapdoor** (tray tilted toward its
  hinge with a 45° rim; counts resting marbles, opens at 3, shuts again). Machines are physics `Body`s (`physics.ts`: moving
  segments with surface velocity + `push` reaction, fixed walls, `near` reject) given to `BallToy` via `host.bodies()`.
  **The run keeps going in every tool** (user wants marbles to keep falling while drawing); adding/moving/removing only in
  the marble tool: drag = move, click = remove; "Clear parts"; everything goes with a new sketch. Not saved.
- **Musical lines:** `toys/music.ts` (pure: pentatonic `SCALE`, `itemLength` → `noteIndex`, color → `instrumentFor`) +
  `audio/notes.ts` (`NoteSound`: marimba/bell/pluck/glass, compressor, voice cap). Physics segments carry `owner`
  (item id); `BallToy.impact` plays a note (70 ms per-item gap) and pushes a colored ripple instead of the tock. Pref
  `musicalLines` in the store (localStorage); muted with the 🔊 sounds toggle.
- **Bouncy balls (G):** click to drop / drag to throw; gravity + bounces off every drawn item, ball–ball
  collisions, synthesized bounce sound; balls fall off the bottom of the view; Esc clears. Not saved.
  Per-ball bounciness: bottom "Next ball" bar (Clay/Tennis/Rubber/Super presets + slider, remembered).
- **Cannon (K):** line-drawn; click to place/move — it falls onto the surface below (or a ground line
- **Paddle game (J):** paddle along the bottom (mouse / ←→), Space or click launches a constant-speed ball that bounces off view edges + paddle (angle from hit offset) and pops the first item it touches (bounces away via the nearest outline normal, speeds up 3%/pop). 3 balls, Game over / "You cleared it" cards. All pops of one game = one undo step (`scene.removeItems(ids, { joinPrevious })`; any foreign scene change starts a new step). `toys/paddle.ts` (pure) + `paddleGame.ts` + `paddleArt.ts`; popped items swell/fade as renderer ghosts. Space doesn't pan in this tool. Not saved.
  above the bottom bar), re-falls when its support is deleted. Planes fly left→right while it's out;
  planes fly both ways; a first bomb hit damages a plane (orange + smoke wisp), a second shoots it down (spiral + smoke, ✈ score in the cannon label). After 15 s of play the planes fight back: bombers drop slow-falling bombs on the cannon (shootable; burst harmlessly on drawings/ground) and the odd purple kamikaze dives at it; some planes drop paratroopers (`toys/paratroopers.ts`, pure: chute → land on ground/drawings → walk to the cannon, step up ≤8 px, climb walls, fall off edges → plant a bomb, 2.5 s fuse → cannon hit; drawn in `toyArt.ts` `drawTrooper`). Only cannon-bomb blasts (direct hit or within 46 px) stop them (🪂 count); player bombs now also burst on the ground line; 3 hits (cannon orange → red → gray, ♥ lives in the label) = Game over card, click/Enter restarts. Drag from it to aim (angle + power, dotted flight guide); click it /
  Enter fires; ←→ angle, ↑↓ power. Bombs fly ballistically and delete the first item they hit (one undo
  step), with explosion + synthesized boom; blasts push balls. Gravity auto-runs while the cannon is out
  (on place / tool switch, and after each explosion — the fall joins the explosion's undo step via
  `updateItems(..., { joinPrevious })`, a `group` command in `scene.ts`). Cannon shown only in the cannon tool. Not saved.
- **Fill (I, paint bucket):** optional `fill` color on stroke/shape/curve/node items; click fills the
  smallest closed interior around the point (same color again removes it). Pen strokes count as closed
  when ends meet (≤30% of size) or the line crosses itself. Filled items hit-test as solid.
- **Gravity (D / toolbar):** visible items (or the selection) fall straight down and stack on exact
  outlines (capsule colliders, hollow shapes), touching items fall as one piece, ground 80 px above the
  view bottom; animated, then committed in one undo step via `withConnectors`. No rotation/tumbling.
- **Line ends + snapping:** line/arrow tools snap start and end onto key points (box side middles/corners,
  line ends/middles) or the nearest outline point of boxes, rect/ellipse, icons, lines, connectors (`snap.ts`;
  ⌥ = free, ⇧ = 45°); blue ring shows the spot. Selecting one line/arrow shows draggable end handles (snap too).
  **Stuck ends:** an end that snaps onto a node / rect / ellipse / icon / image / text stores `startAttach`/`endAttach`
  (`{ itemId, u, v }` = fraction of the item's box, `attach.ts`, pure) on draw and end-drag. `Engine.withConnectors` →
  `withStuckLines` moves stuck ends with changed items (same undo step); a changed line whose end moved off an unchanged
  item detaches. Live in `transformPreview` and drop followers; duplicate remaps/drops; a deleted target is ignored (undo works).
  Not attachable: lines, connectors, strokes, curves. End normals aren't refreshed when the target moves.
  Selection bar **Start/End** pickers: none / arrow / triangle / bar / dot (`heads.ts`) for lines, arrows and
  flowchart connectors (`startHead`/`endHead`; absent = old look: arrow shape → open arrow at end, connector → triangle at end).
- **Line shape (Straight / Curved / Broken):** selection-bar buttons for lines, arrows and flowchart connectors
  (`Engine.setLineRoute`, one undo step). Shapes store `route?: 'curve' | 'elbow'` (absent = straight); the path comes
  from `lineRoute.ts` `shapeLinePoints` (pure; cache re-checks the ends since the draft line is mutated in place) and
  feeds drawing, hit tests, bounds, snapping, physics. Connectors: `routing: 'curve'` = cubic leaving each box side straight out.
  Curved/broken lines meet what their ends touch **at right angles**: `startNormal`/`endNormal` (unit, pointing out of the
  surface) are refreshed by `Engine.withEndNormals` on draw, end-drag and route change (`snap.ts` `surfaceNormal`: closed
  outlines face outward, open lines face the other end; corners average). Not updated when the touched item moves later.
- **Alignment guides + glue:** while moving in Select, pink guide lines show when an edge/center of the moving items lines up with
  another item's edge/center (`guides.ts` `snapMove`, 6 screen px threshold, x/y independent); the move snaps exactly onto it. ⌥ = free.
  Same glue while **drawing rect/ellipse, Box-tool drag, icon drag and corner-resize** (not lines/arrows — they have `snap.ts`):
  `guides.ts` `snapResize` solves each axis exactly (edges are linear in the drag parameter: `AxisMotion`) for edge/center
  alignment or matching width/height (pink dimension "size marks"); ⇧/uniform = closest snap of either axis. Engine:
  `alignTargets`, `glueCorner`, `resizeMotion` (bounds at scale 1 and 2), `glue` state shown only while its gesture runs.
- **Grid snapping (rect / ellipse tools):** both corners land on the dot grid (`grid.ts` `gridStep`, shared with the renderer) unless
  an item alignment within 6 px wins (`guides.ts` `snapCorner` for the first corner, `snapResize` `opts.grid` for the final one). Reach
  12 screen px = always at ≤100%. ⌥ = free. These tools align to outlines (`outlineBounds`, no line width) so borders sit on the same
  line; `cornerHint` = hover ring + guides; `Draft.press` keeps a plain click from drawing. Not for Box tool, icons, moving or resizing.
- **Clear screen (X / burst button):** removes every item in one undo step, then `toys/clearAnimation.ts` plays a random show
  (explode / rain / dissolve / vortex / wind / pop; poses in `toys/clearFx.ts`, drawn as renderer "ghosts"). Visual only; undo/new doc cancels it. Also clears the marble run (spouts + machines) and every ball/marble (not undoable — toys aren't saved).
- **Fill color:** selection bar Fill swatches (`StyleChange.fill`, null removes) for boxes, rect/ellipse, icons, closed drawings.
- **Sticky notes (N):** a `node` with `shape: 'sticky'` (so connectors, editing, wrap and resize come free): paper = `fill`
  (default `STICKY_DEFAULT`, new notes take store `stickyColor` via `EngineHooks.getStickyColor`, bottom `StickyBar`), no border,
  soft shadow + darker top strip (`draw.ts` `drawSticky`), ignores `sketchy`; `fitNodeHeight` grows stickies downward only.
  Excluded from `selectionHasNodes` (no box-shape buttons).
- **Stamps:** selection bar stamp button → `storage/stamps.ts` (`useStampStore`, localStorage `quick-sketch:stamps`, items +
  160 px PNG thumb, max 40). Toolbar `StampMenu` → `Engine.insertItems` (fresh copies centered in the view, one undo step, selected).
  Copying with new ids + relinking arrows/stuck lines is `clone.ts` `cloneItems` (also used by Duplicate). Pictures a stamp
  uses are kept by the startup cleanup (`collectUnusedAssets(stampAssetIds())`).
- **Image crop + opacity:** `ImageItem.crop` (visible part as 0..1 fractions of the full picture) and `opacity` (0.05..1).
  Selection bar: Crop (one picture) runs the area-capture mode (`Engine.startCrop`, `cropping` in EngineState → hint),
  `imageCrop.ts` `cropImage` keeps the scale; ↺ = `uncropImage`; Opacity slider coalesces into one undo step per drag.
- **Icons (U):** 20 simple line icons (`IconItem`, SVG path data in `lineIcons.ts`, drawn via Path2D on a 24-grid,
  uniform scale); click to place / drag to size; resize keeps aspect; fillable. Arrows snap to their box edges but
  don't "attach" (only Box-tool flowchart boxes have attached connectors).
- **Sketch files:** `.quicksketch` JSON (`storage/sketchFile.ts`: items + camera + name + pictures as base64, versioned,
  invalid items skipped on open). Save: Save menu / ⌥⌘S; open: ⌘⇧O / gallery button / drop on window → new sketch
  (`SketchManager.importSketch`).
- **Desktop app:** `Quick Sketch.app` (~10 MB, arm64, ad-hoc signed) + `.dmg`.

## Commands
```sh
npm run dev            # browser app on http://localhost:5173 (port is pinned — see gotchas)
npm test               # vitest unit tests (306: mermaid, clone, image crop, paratroopers, text lists, attach, rough, marble machines, line routes, highlight, music, laser, marbles, paddle, recognize, scene/undo, camera, geometry, transforms, align, curves, images, flow, physics, cannon, drop, fill, snap, heads, storage, sketch files)
npm run build          # typecheck + production build
npm run desktop        # desktop branch only: Tauri dev window
npm run desktop:build  # desktop branch only: builds src-tauri/target/release/bundle/{macos,dmg}
```
Rust is installed via rustup; in a fresh shell run `. "$HOME/.cargo/env"` if `cargo` isn't found.

## Hosting
Public repo `github.com/OrenTa/quick-sketch` (only `main` is pushed; `desktop-app` stays local). Every push to `main`
runs `.github/workflows/pages.yml` (test + build) and deploys to https://orenta.github.io/quick-sketch/.
`vite.config.ts` uses `base: './'` so the build works under that sub-path. Wiki/issues/projects are off;
outside fork PRs need approval before Actions run. Each visitor's sketches live in their own browser (IndexedDB).

## Branches
- `main` — the web app; **build every feature here first**.
- `desktop-app` — `main` + the Tauri shell (`src-tauri/`). After a feature lands on `main`:
  `git checkout desktop-app && git merge main && npm run desktop:build`.

## Architecture
- `src/engine/` — framework-free drawing engine (no React):
  - `Engine.ts` — input (pointer/wheel/gesture/keys), camera, tools, selection, text editing,
    copy-area mode, curve reveal animation, render scheduling. Talks to the UI only through `EngineHooks`.
  - `scene.ts` — ordered `SceneItem[]` + command-based undo (`add` / `remove` / `update`);
    `updateItems(..., { coalesceKey })` merges a continuous gesture (slider drag) into one undo step.
    `{ joinPrevious }` folds an update into the previous step (a `group` command) — used for
    "explosion + things falling".
  - `types.ts` — items: `stroke`, `shape`, `text`, `curve`, `image`, `node` (flowchart box), `connector`, `icon`. **Items are immutable**: updates replace
    the object, so the renderer caches geometry in a `WeakMap` keyed by item.
  - `renderer.ts` — two layers: offscreen committed layer (redrawn only on scene/camera change) +
    visible canvas (blit + in-progress draft, move preview, selection, marquee, eraser, reveal).
  - `draw.ts` (paths + drawing per item type), `geometry.ts` (bounds, hit tests), `transform.ts`
    (move/scale), `camera.ts`, `curves.ts` (curve families, presets, normalization, memo cache),
    `export.ts` (PNG/JPG/region rendering), `clipboard.ts`, `keys.ts`, `id.ts`,
    `images.ts` (decoded-image registry: sync `get` for drawing, async `load`, downscale + content hash),
    `align.ts` (pure align offsets),
    `flow.ts` (pure flowchart logic: side points, elbow routing, re-routing, attach-side choice, word wrap),
    `fill.ts` (paint bucket: fillable interiors as even-odd polygons, inside test, bucket target).
  - `snap.ts` (pure line-end snapping), `heads.ts` (pure line/arrow end geometry + drawing: `lineWithHeads`),
    `lineIcons.ts` (icon path data + `drawIcon`).
  - `colors.ts` (paper/ink colors shared by renderer and toy art).
  - `toys/` — the playful, non-document features, each a small class the Engine routes input to and
    asks what to draw. Each talks back only through a host interface (`toys/host.ts`: camera, view,
    items, requestRender; plus `groundY` 80 px above the view bottom and a `FrameClock`):
    - `balls.ts` (`BallToy`: grab/throw, stepping) on `physics.ts` (capsule colliders, spatial grid,
      sub-stepped gravity/bounce/roll).
    - `dropAnimation.ts` (`DropAnimation`: gravity fall animation + one-undo-step commit) on `drop.ts`
      (exact capsule drop distance, touching clusters, bottom-up settle plan).
    - `cannonGame.ts` (`CannonGame`: cannon, aiming, bombs, planes, blasts, score) on `cannon.ts`
      (aim, launch, trajectory, swept bomb stepping, cannon fall, planes).
    - `toyArt.ts` (drawings of the ball/marble, cannon, plane, bomb, explosion).
    - `marbles.ts` (`MarbleRun`: spouts; spawns into `BallToy`), `laser.ts` (`LaserPointer` + `drawLaser`),
      `music.ts` (musical-lines note mapping).
    New toys should follow this pattern instead of adding fields to `Engine.ts`.
- `src/storage/` — `sketchFile.ts` (save/open `.quicksketch` files), `db.ts` (IndexedDB via `idb`: `sketches` + lightweight `summaries` stores),
  `sketches.ts` (`SketchManager`: debounced autosave, thumbnails, open/new/rename/delete).
- `src/audio/pencil.ts` — Web Audio pencil synth (band-passed noise + crackle, driven by pen speed);
  `src/audio/bounce.ts` — ball "tock" (pitch-dropping sine + noise click), rate-limited;
  `src/audio/boom.ts` — cannon fire thump + explosion (closing low-pass noise + sine thud).
- `src/ui/` + `src/App.tsx` — React shell (toolbars, menus, gallery, curve panel); `src/store.ts` — Zustand UI state.
- `src-tauri/` (desktop branch) — Rust shell, `tauri.conf.json` (id `com.quicksketch.desktop`), icons
  (source: `app-icon.png`, regenerate with `npx tauri icon src-tauri/app-icon.png`, then delete the
  android/ios/Square* outputs).

## Decisions & conventions
- Vector/object model (not pixels): everything is selectable, crisp at any zoom, cheap undo.
- Curves store their **recipe** (family + params) and a placement box (cx, cy, rx, ry), not points.
- New features should keep: one undo step per user gesture; no network calls; works offline.
- Keyboard shortcuts are ignored only while typing in text fields (`isTypingTarget`); checkboxes
  and buttons must not swallow shortcuts; sliders keep only their arrow keys.
- Use `newId()` instead of `crypto.randomUUID()` (the latter needs a secure context).

## Gotchas learned the hard way
- **IndexedDB is per origin:** sketches live at `localhost:5173` in that one browser. Vite is pinned
  with `strictPort` so the port never silently changes. The desktop app has its own separate storage
  (`~/Library/WebKit/com.quicksketch.desktop/`).
- Save the drawing **before** generating its thumbnail — PNG encoding can take ~1 s, and a reload in
  between used to lose the drawing. Missing thumbnails are backfilled when a sketch is opened.
- **Connectors reference boxes but cache their route (`points`)**: every change to a box must go through
  `Engine.withConnectors(changed)` so attached arrows are re-routed in the same undo step; deletes go
  through `withAttached(ids)`. Everything else can then treat a connector as a plain polyline.
- **Image pixels never go inside items** (autosave/undo copy items constantly). Items hold `assetId`;
  deleting an image item keeps its asset (undo may restore it); cleanup runs only at startup.
- Exports/thumbnails must `await ensureImagesLoaded(items)` first — drawing is synchronous.
- Desktop: Tauri window needs `"dragDropEnabled": false` so file drops reach the web page.
- React StrictMode mounts twice in dev: `SketchManager.dispose()` guards against double init.
- `src-tauri/target/` and `src-tauri/gen/` must never be committed (ignored in the root `.gitignore`).
- Chrome reserves ⌘⇧C (DevTools), so "copy area" is ⇧C.
- Tauri bundle identifier must not end in `.app`. Rust 2024 edition requires `unsafe extern "C"`.

## How to verify changes
- `npm test` + `npx tsc` for logic.
- For UI, drive the real app with `playwright-core` using the installed Chrome (`channel: 'chrome'`),
  from a scratch folder (not the repo), against `npx vite --port 5199 --strictPort`; take screenshots
  and inspect them. Clipboard: grant `clipboard-read/write` and read the image back. Audio: tap
  `AudioDestinationNode` with an `AnalyserNode` and measure RMS. For motion (balls, animations), layer ~30
  quick screenshots with `darken` blending into one "strobe" image.
- The desktop window can't be screenshotted from the terminal (no Screen Recording permission);
  verify it via its stored data in `~/Library/WebKit/com.quicksketch.desktop/`.

## Working with this user
- Prefers simple explanations and **one clear question at a time** (long multi-option messages lost them).
- When they say "think first" / "don't start development", propose a design and wait for "go".

## Build history (first build session, 2026-11-04 → 2026-11-05)
Spec → M1–M4 core app (pen, pan/zoom, undo, eraser, colors, autosave + gallery, PNG/JPG export, toolbar,
shapes/text, select/move, clipboard copy) → newId fix → math curves → pencil sound → CLAUDE.md →
images + stacking order → flowcharts → straight-arrow lock → bouncy balls → align. Desktop shell lives
only on `desktop-app` (Tauri commit + one merge from `main` per feature).

## Ideas backlog (not built)
Universal (Intel + Apple Silicon) desktop build; global-hotkey popup window + menu-bar icon;
image crop/opacity; SVG export; time-lapse replay (points store timestamps);
iPad-as-tablet; rotation; dark mode; real Force Touch pressure in WebKit.
