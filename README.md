# Quick Sketch

A local, browser-based infinite canvas for quick sketches. See [SPEC.md](SPEC.md).

```sh
npm install
npm run dev      # opens http://localhost:5173
npm test         # unit tests (scene/undo, camera math)
npm run build    # typecheck + production build
```

## Your sketches
Every change is autosaved in the browser (IndexedDB) and the last sketch reopens on launch.
Open the gallery with **⌘O** or the **Sketches** button (bottom-left) to create, open, rename or delete sketches.
Click the sketch name (bottom-left) to rename it. Saved images use the sketch's name.
The very first launch opens a **Welcome** sketch (a real, editable drawing that shows the app off); the gallery's
**👋 Welcome tour** button adds a fresh copy any time.

Storage is per browser and per address: sketches made in Chrome at `localhost:5173` aren't visible in Safari
or at a different port (the dev server is pinned to 5173 for this reason).

## Controls
| Action | Input |
|---|---|
| Draw | Click-drag |
| Pan | Two-finger swipe · Space+drag · middle-drag |
| Zoom | Pinch · ⌘/Ctrl+scroll · ⌘= / ⌘− · ⌘0 reset |
| Fit to content | ⇧1 |
| Undo / Redo | ⌘Z / ⌘⇧Z |
| Select · Pen · Line · Arrow · Rectangle · Ellipse · Text · Eraser | V · B · L · A · R · O · T · E |
| Shape pen | **S**: draw roughly; when you lift, a line, box, circle/ellipse, triangle (or other simple polygon) or one-stroke arrow snaps clean. Anything else stays as you drew it. The normal Pen (B) is always fully freehand |
| Highlighter | **H**: wide see-through marker for marking up text, drawings and pictures. Has its own colors (yellow, green, blue, pink, orange, violet — keys 1–6) and sizes; ink under it stays readable. Balls pass through it and it can't be filled |
| Hand-drawn look | **⇧H** or the wobbly-box toolbar button: new lines, arrows, rectangles, ellipses, flowchart boxes and arrows look sketched by hand (wobbly, double-stroked, like Excalidraw). With something selected it also switches the selection. Remembered in this browser |
| Select | Click (⇧ to add/remove) or drag a box around items; ⌘A selects all |
| Move / resize | Drag the selection; drag a corner handle to resize (⇧ keeps proportions) |
| Edit selection | Pick a color/size to restyle · ⌘D duplicate · ⌫ delete · arrows nudge (⇧ ×10) · Esc deselect · double-click text to edit · double-click inside a rectangle or ellipse to write in it (centered, wraps, the shape grows taller if needed) |
| Straight lines / squares / circles | Hold ⇧ while dragging a shape |
| Text | Click to place, type (Enter = new line); click away or Esc to finish. Click existing text with the Text tool to edit it. Bottom bar: size S / M / L / XL and **B** bold (⌘B while typing), bullet list (⌘⇧8) and numbered list (⌘⇧7). In a list, Enter adds the next item (Enter on an empty item ends the list), Tab / ⇧Tab indent, and typing "- " at the start of a line makes a bullet; with text selected, the same buttons are in the selection bar |
| Colors | 1–8 (or the custom picker) |
| Size (line width; box and arrow-label text) | [ / ] |
| Save as PNG / JPG | ⌘S / ⌘⇧S (or the Save menu) |
| Copy to clipboard (as PNG) | ⌘C — the selection, or the whole drawing if nothing is selected |
| Copy an area to clipboard | ⇧C or the toolbar button, then drag over the area (Esc cancels) |
| Paste / drop images | ⌘V pastes a copied image or screenshot; drag image files onto the canvas. Images move, resize (proportionally), erase whole, and are included in saves and copies. Select one picture and press **Crop**, then drag over the part to keep (Esc cancels; crop again to trim more, the ↺ button shows the whole picture again). The **Opacity** slider makes selected pictures see-through |
| Align | Select 2+ items, then ⌥A left / ⌥D right / ⌥W top / ⌥S bottom / ⌥C center horizontally / ⌥V center vertically (or the align buttons in the selection bar). Arrows stay attached to their boxes |
| Stacking order | Select items, then ⌘⇧] bring to front / ⌘⇧[ send to back (or the selection bar, top-right) |
| Flowcharts | **F** (or the box-and-arrow button) picks Step / Decision / Start-End; click to place a box and type. Hover a box for 4 blue dots: drag a dot onto another box to connect, drag to empty space for a new connected box (the drag stays on a straight horizontal/vertical line; hold ⌥ to drag freely), or just click a dot to add the next step. Arrows stay attached when boxes move. Double-click (or Enter) edits box text or an arrow label; select an arrow and drag its end to re-attach it. Selection bar switches box shape and straight / curved / right-angle arrows |
| Line ends & snapping | **L** / **A** line and arrow tools snap both ends exactly onto boxes, rectangles, ellipses, icons, other lines and arrows: a blue ring shows the spot (box side middles, corners and line ends win over plain edges; hold ⌥ to draw freely, ⇧ locks 45° angles). An end that snaps onto a box, rectangle, ellipse, icon, picture or text **stays stuck to it**: move or resize that thing and the line stretches along (one undo step). Moving the line on its own lets go. Select a line or arrow and drag either end to move it (it snaps, and sticks, there too). The selection bar's **Start** / **End** pickers give each end Plain, Arrow, Triangle, Bar or Dot, for lines, arrows and flowchart arrows alike |
| Line shape | Select a line, arrow or flowchart arrow and pick **Straight**, **Curved** or **Broken** (right angles) in the selection bar. Curved and broken lines leave and arrive at right angles to whatever their ends touch (box sides, circles, other lines), so arrows always point straight into their target; drag an end and the curve re-shapes. Works on several at once; one undo step |
| Fill color | Select a box, rectangle, ellipse, icon or closed drawing: the selection bar's **Fill** swatches color its inside (⊘ removes it) |
| Sticky notes | **N** (or the note button): click to add a note and type, drag to make a bigger one. Pick the paper color in the bottom bar; the note grows downward as you write. Arrows connect to notes like flowchart boxes; Fill swatches recolor a selected note |
| Stamps | Select anything and press the stamp button in the selection bar to save it. The stamp button in the toolbar lists your stamps — click one to add a copy in the middle of the view (in any sketch); hover a stamp and press × to delete it. Stamps live in this browser |
| Icons | **U** (or the framed-person button) opens 20 simple line icons — user, team, enterprise, server, database, cloud, backend, frontend, mobile, laptop, service, security, internet, email, document, API, shield, key, queue, shop. Click to place, or drag to size; recolor, resize and fill like any item |
| Sketch files | **Save ▾ → Save sketch file…** (⌥⌘S) writes the whole sketch (drawing, view, pictures) to a `.quicksketch` file; **Open sketch file…** (⌘⇧O, or the gallery's *Open file…*, or drop the file on the window) opens it as a new sketch you can keep editing |
| Laser pointer | **P** (or the glowing-dot button): draw to point things out, e.g. on a screen share. The red glowing ink stays a moment after you let go, then fades away by itself; the oldest part of a long trail melts off while you draw. Not saved, no undo |
| Toolbar | Line, arrow, rectangle and ellipse each have their own button (one click away). **Draw** (pen, shape pen, highlighter, laser) shares one button that shows the tool you used last — click it to pick that tool and see the others. **Color** and **Line width** are one button each (1–9 and [ / ] still work). Every key shortcut is unchanged. Tooltips appear after a quarter second |
| Play drawer | The 🎮 toolbar button holds the toys and fun extras, so the main toolbar stays about work: Bouncy balls (G), Marble run (M), Cannon (K), Paddle game (J), Gravity (D), Clear with a show (X) and the 🎵 Musical lines switch. The shortcut keys work without opening it |
| Marble run | **M**: drag to draw ramps, funnels and cups (they're normal pen lines). The bottom bar picks what a click on empty space adds: a **Spout** (up to 6) that lets a marble out every 1.4 s, an **Elevator** (marbles rolling into its foot ride up one per bucket and tip out at the top — drag its top to make it taller), a **Seesaw**, a spinning **Wheel**, a **Trampoline** that throws marbles up high, a **Bell** that swings and rings (each new bell has its own note), or a **Trapdoor** that collects 3 marbles, drops open and shuts again. The run keeps going while you draw with other tools; in this tool drag a part to move it and click it to stop/remove it. **Clear parts** removes the machines; Esc clears the marbles. Nothing here is saved |
| Musical lines | Switch on in the 🎮 drawer: balls and marbles play a note when they hit a drawing, with a colored ripple. Longer things play lower notes (a 3-octave pentatonic scale, so it always sounds nice), and the color picks the instrument: black/gray marimba, red/orange/pink bell, green/yellow pluck, blue/violet glass. Needs 🔊 sounds on |
| Bouncy balls | **G**: click to drop a ball, drag and let go to throw. Balls fall with gravity, bounce off everything you drew (with a bounce sound), roll down slopes, and disappear below the bottom of the screen. Pick how bouncy the **next** ball is in the bar at the bottom (🧱 Clay · 🎾 Tennis · 🏀 Rubber · ⚡ Super, or the slider); balls already bouncing keep theirs. Esc clears them. They're a toy layer: not saved or exported |
| Cannon | **K**: click to place a little line-drawn cannon (click elsewhere to move it) — it drops onto the first line or shape below it, or onto the ground at the bottom of the screen, and falls again if you blow up what it stands on. While it's out, little planes fly across the sky from both sides: the first hit damages a plane (it turns orange and smokes), the second shoots it down (it spirals down in smoke; ✈ counts your kills). **The planes fight back** after about 15 seconds: bombers drop bombs on the cannon (shoot them in the air, or hide the cannon under a drawing — bombs burst harmlessly on it), and now and then a purple kamikaze plane dives slowly at the cannon. Some planes also drop **paratroopers**: they float down, land on the ground or on your drawings, and walk to the cannon (climbing over anything in the way) to plant a bomb with a blinking fuse — when it goes off the cannon takes a hit. Shoot them on the way down or lob a bomb near them (cannon bombs now burst on the ground too); 🪂 counts the ones you stopped. The cannon turns orange after one hit and red after two (♥ shows its lives); the third hit is **Game over** — click or press **Enter** to play again. Drag from the cannon to aim — direction is the angle, distance is the power — with a dotted guide showing the flight. Click the cannon or press **Enter** to fire: the bomb flies in a real ballistic arc and blows up the first item it hits (with a boom; ⌘Z brings it back). **←/→** turn the barrel, **↑/↓** change the power (hold ⇧ for bigger steps). Explosions also blast nearby bouncy balls away. **Gravity is on while the cannon is out:** placing it settles everything on screen, and after each explosion whatever stood on the blown-up item falls to the next thing below (one ⌘Z undoes the explosion and the fall together) |
| Paddle game | **J**: a paddle appears at the bottom of the screen — move it with the mouse or **←/→**. **Space** (or a click) launches the ball: it bounces off the screen edges and the paddle (hit it near an end to send the ball off sideways) and **pops** every drawing it touches, a little faster each time. Miss it and you lose a ball (3 per game, ● shows them; 💥 counts pops) — **Game over** after the third; clear the screen for a 🎉 card. Click or Space plays again; **Esc** ends the game. Everything popped in one game comes back with a single ⌘Z. Not saved |
| Fill | **I** (paint bucket): click inside a closed shape to fill it with the current color — rectangles, ellipses, flowchart boxes, math curves (even-odd pattern) and pen loops whose ends meet or cross. The smallest shape around the click is filled (a circle inside a box fills just the circle). Click again with the same color to remove the fill. Filled shapes can be selected by clicking anywhere inside |
| Gravity | **D** (or 🎮 drawer → Gravity): everything on screen falls straight down and stacks — a circle above a box lands exactly on the box's top edge (real outlines, not bounding boxes), things inside a rectangle fall to its bottom edge, touching pieces (like a stick figure) fall together, arrows stay attached to their boxes. The ground is just above the bottom toolbar. With a selection, only the selected items fall. No tipping or rolling. ⌘Z undoes the whole drop |
| Alignment guides | Moving things in Select shows pink guide lines when an edge or the center lines up with another item's edge or center, and the item **snaps onto it exactly** when it's within a few pixels. The same glue works while **drawing a rectangle, ellipse, flowchart box or icon** and while **resizing** in Select: edges and centers stick to nearby items, and the width or height locks to another item's size (small pink size marks show the match). Hold **⌥** while dragging to move or size freely |
| Snap to grid | New **rectangles and ellipses** start and end on the page's dots, or in line with other items when an edge or center is close (that wins over the grid). Before you press, a small blue ring shows where the first corner will go. When zoomed in, a corner only jumps to a dot that's nearby. Hold **⌥** to draw freely |
| Clear screen | **X** (or 🎮 drawer → Clear with a show): clears the whole drawing with a random show — it explodes outward, rains down one by one, dissolves, whirls away, blows off in the wind, or pops like balloons. ⌘Z brings it all back |
| Sketch gallery | ⌘O |
| Math curves | ✿ toolbar button: pick a family (click again for the next variation) or 🎲 Surprise me. Select a curve to tweak it with sliders, toggle 🌈 rainbow, randomize or replay. A synthesized pencil sound follows the pen while curves draw (🔊 toggle in the ✿ menu) |

## Layout
- `src/engine/` — framework-free drawing engine (scene + history, camera, renderer, input)
- `src/storage/` — IndexedDB persistence (`db.ts`) and autosave / open / new / rename / delete (`sketches.ts`)
- `src/App.tsx`, `src/ui/` — React UI shell (toolbars, save menu); `src/store.ts` — UI state (Zustand)
