# Quick Sketch — Spec (v1)

**One-liner:** A local, browser-based infinite canvas for quick sketches with a mouse or Mac trackpad. Opens straight to drawing, autosaves everything, and makes it easy to get a sketch out as an image.

## Goals
- Open → drawing in under 2 seconds, no setup or sign-up.
- Fully offline; data never leaves the machine.
- Work is never lost (autosave, undo).
- Easy export (PNG, JPG, clipboard).

## Non-goals (v1)
Collaboration / cloud sync, pro raster painting, animation, plugins, AI features.

## Input design (mouse + Mac trackpad)

| Action | Mouse | Trackpad |
|---|---|---|
| Draw | Left-drag | Click-drag |
| Pan | Space + drag, or middle-drag | Two-finger swipe |
| Zoom | Ctrl/Cmd + wheel | Pinch (wheel event with `ctrlKey`) |
| Fit to content | `Shift+1` | `Shift+1` |

- No hardware pressure: pressure is simulated from stroke velocity (`perfect-freehand`), with tapered ends.
- Stroke smoothing on by default to hide trackpad jitter.

## Requirements

### P0 — MVP
1. **Instant canvas:** loads straight onto the last sketch (or a blank one).
2. **Infinite canvas:** pan/zoom (zoom ~10%–800%), subtle dot grid (toggle).
3. **Pen:** 8 preset colors + custom picker, 3 sizes (S/M/L), `[` / `]` to adjust size.
4. **Eraser:** stroke eraser (removes whole strokes).
5. **Undo / redo:** unlimited within session.
6. **Autosave:** after every stroke.
7. **Gallery:** new sketch, thumbnail grid of past sketches, open, rename, delete. Empty untitled sketches are discarded automatically. Exports are named after the sketch.
8. **Export:** PNG or JPG, cropped to content + padding. PNG can have a transparent background; JPG is always white. Copy to clipboard: ⌘C copies the selection (or whole drawing); ⇧C copies a dragged area exactly, white background.
9. **Shapes:** line, arrow, rectangle, ellipse (outline only); Shift constrains to 45° / square / circle. *(pulled forward from P1)*
10. **Text:** click to place, multi-line, edit by clicking with the Text tool; S/M/L sets font size (16/24/40). *(pulled forward from P2)*
11. **Select / move:** click or box-select (⇧ to add), drag to move, corner handles to resize (⇧ or text → proportional), restyle selection from toolbar, duplicate, delete, nudge. *(pulled forward from P1)*
12. **Shortcuts:** `V` select, `B` pen, `L` line, `A` arrow, `R` rect, `O` ellipse, `T` text, `E` eraser, `1–8` colors, `Cmd+Z` / `Cmd+Shift+Z`, `Cmd+S` save PNG, `Cmd+Shift+S` save JPG, `Cmd+O` gallery, `Cmd+C` copy image, `Shift+C` copy area, `?` help.

### Math curves *(added)*
Toolbar ✿ menu of parametric sin/cos curves — rose, spirograph, Lissajous, butterfly, harmonograph, heart, Maurer rose — plus "Surprise me".
New curves draw themselves (animated pen with glowing tip), land in the center of the view, and are selected.
Curves store their recipe (family + params), so a selected curve can be edited live with sliders (one undo step per drag), switched to rainbow colors, randomized, or replayed.
While a curve draws itself, a synthesized pencil-on-paper sound plays (filtered noise whose loudness and brightness follow the pen tip's speed; toggle remembered per browser).

### Images *(added)*
⌘V paste and drag-and-drop of image files. Images are box items referencing pixel data stored once per unique image
(content hash) in a separate IndexedDB store (DB v2); unused images are cleaned up at startup. Images over 4096 px
are scaled down. Proportional resize, whole-item erase, included in autosave/thumbnails/export/clipboard.
Align the selection's left / right / top / bottom edges (⌥A / ⌥D / ⌥W / ⌥S and selection-bar buttons; one undo step; attached arrows re-route).
Bring to front / send to back for any selection (⌘⇧] / ⌘⇧[ and a selection action bar).

### Flowcharts *(added)*
Box tool (F) with Step / Decision / Start-End shapes and centered, wrapped text (boxes grow around their center to fit).
Hovering a box shows 4 connection dots: drag to another box to connect, drag to empty space to create a connected box,
or click to quick-add the next step. Arrows reference boxes (side + id) and are re-routed (right-angle by default,
straight optional) in the same undo step whenever a box changes; dropped arrows attach to the side nearest the drop
that doesn't face away from the arrow's origin. Arrow labels, re-attaching ends, shape/routing switches in the
selection bar; deleting a box deletes its arrows; duplicating boxes with their arrow duplicates the connection.
Not yet: routing around obstacles, alignment guides, more shapes, swimlanes.

### Bouncy balls *(added)*
Ball tool (G): click to drop, drag-and-release to throw. 2D physics (gravity, restitution 0.72, rolling friction,
ball–ball collisions) against colliders generated from every item (strokes, shapes, text/image boxes, curves,
flowchart boxes and arrows) with a spatial grid and 1/480 s sub-steps. Synthesized bounce sound scaled by impact
speed (shares the sounds toggle). Balls leaving the bottom of the view are removed; Esc clears; not saved.

### P1 — Next
Highlighter, lasso select (move/delete), pixel eraser, rotate, copy/paste, shape fill, dark mode, SVG export, image paste.

### P2 — Later
Layers, fill bucket, symmetry mode, Tauri desktop app.

## Non-functional
- 60fps with 5,000+ strokes; no perceptible pen lag.
- No network calls.
- Works in Chrome and Safari on macOS.
- Versioned JSON data format.

## Tech stack

| Layer | Choice | Why |
|---|---|---|
| Build | Vite + TypeScript | Instant dev server, one command to run |
| UI shell | React (toolbar, gallery only) | Drawing bypasses React to keep the pen fast |
| Rendering | Canvas 2D, hand-written scene model | Full control, fast with many strokes |
| Strokes | perfect-freehand | Natural strokes with simulated pressure |
| State | Zustand + command-based undo stack | Small, predictable |
| Storage | IndexedDB (via `idb`) | Sketch JSON + PNG thumbnails, no file dialogs |
| Tests | Vitest (scene/undo logic) | |

**Run:** `npm install && npm run dev` → `http://localhost:5173`

**Performance approach:** cache each completed stroke as a `Path2D`; redraw only the active stroke per frame; skip strokes outside the viewport (culling).

### Data model
```json
{
  "id": "...", "name": "Untitled 12", "version": 1,
  "createdAt": "...", "updatedAt": "...",
  "strokes": [
    { "id": "...", "tool": "pen", "color": "#1e1e1e", "size": 8,
      "points": [[x, y, t], ...] }
  ]
}
```

## Acceptance criteria (MVP done when…)
- Open → stroke on screen in under 2s, zero clicks required.
- No visible pen lag on trackpad or mouse.
- Two-finger pan and pinch zoom feel native on a MacBook.
- Close browser mid-sketch, reopen → nothing lost.
- Sketch can be pasted into Slack / Notes as an image in two keystrokes.

## Milestones
1. **M1:** Canvas, pen, pan/zoom, undo/redo
2. **M2:** Eraser, colors/sizes, shortcuts
3. **M3:** Autosave, gallery, thumbnails
4. **M4:** PNG export, clipboard, polish
5. **M5 (optional):** Tauri desktop packaging
