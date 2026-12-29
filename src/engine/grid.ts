/** The page's dot grid (shared by the renderer, which draws it, and by corner snapping). */

const GRID_STEP = 24 // world units
const MIN_GRID_SCREEN_STEP = 12 // CSS px; coarsen the grid when zoomed out

/** Distance between the dots shown at this zoom, in world units. */
export function gridStep(zoom: number): number {
  let step = GRID_STEP
  while (step * zoom < MIN_GRID_SCREEN_STEP) step *= 2
  return step
}
