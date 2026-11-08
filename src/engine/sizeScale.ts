/** Piecewise-linear lookup through (size, value) anchors; extrapolates linearly past the ends, never below `min`. */
export function scaleBySize(size: number, anchors: readonly [number, number][], min = 0): number {
  let a = anchors[0]
  let b = anchors[1]
  for (let i = 1; i < anchors.length; i++) {
    a = anchors[i - 1]
    b = anchors[i]
    if (size <= b[0]) break
  }
  const t = (size - a[0]) / (b[0] - a[0])
  return Math.max(min, a[1] + (b[1] - a[1]) * t)
}
