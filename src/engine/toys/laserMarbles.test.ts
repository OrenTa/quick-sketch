import { describe, expect, it } from 'vitest'
import { LaserPointer } from './laser'
import { MarbleRun } from './marbles'
import type { ToyHost } from './host'

const host = (): ToyHost => ({
  camera: () => ({ x: 0, y: 0, zoom: 1 }),
  view: () => ({ minX: 0, minY: 0, maxX: 800, maxY: 600 }),
  items: () => [],
  requestRender: () => {},
})

describe('laser pointer', () => {
  it('keeps the mark while drawing, holds it after letting go, then fades it away', () => {
    const laser = new LaserPointer(host())
    laser.down(1, 10, 10, 0)
    laser.move(1, 50, 10, 100)
    expect(laser.overlay(200, null)!.trails[0].alpha).toBe(1)
    laser.up(1, 300)
    expect(laser.overlay(1000, null)!.trails[0].alpha).toBe(1)
    const fading = laser.overlay(300 + 1100 + 300, null)!.trails[0].alpha
    expect(fading).toBeGreaterThan(0)
    expect(fading).toBeLessThan(1)
    expect(laser.overlay(5000, null)).toBeNull()
    expect(laser.animating).toBe(false)
  })

  it('melts the old tail of a long trail', () => {
    const laser = new LaserPointer(host())
    laser.down(1, 0, 0, 0)
    for (let t = 100; t <= 5000; t += 100) laser.move(1, t, 0, t)
    const pts = laser.overlay(5000, null)!.trails[0].points
    expect(pts[0][0]).toBeGreaterThanOrEqual(2400)
  })
})

describe('marble run', () => {
  const setup = (active = true) => {
    const spawned: [number, number][] = []
    const run = new MarbleRun({ ...host(), toolActive: () => active, spawn: (x, y) => spawned.push([x, y]) })
    return { run, spawned }
  }

  it('drops marbles from each spout slowly, one by one, and keeps going in other tools', () => {
    const { run, spawned } = setup()
    run.addSpout(100, 100, 0)
    for (let t = 0; t <= 5000; t += 16) run.step(t)
    expect(spawned.length).toBeGreaterThanOrEqual(3)
    expect(spawned.length).toBeLessThanOrEqual(5)
    expect(spawned[0]).toEqual([100, 100])

    const idle = setup(false)
    idle.run.addSpout(100, 100, 0)
    for (let t = 0; t <= 2000; t += 16) idle.run.step(t)
    expect(idle.spawned.length).toBeGreaterThanOrEqual(1)
  })

  it('moves a spout by dragging and removes it on a click', () => {
    const { run } = setup()
    run.addSpout(100, 100, 0)
    expect(run.pointerDown(1, 100, 90)).toBe(true)
    run.pointerMove(1, 200, 190)
    run.pointerUp(1)
    expect(run.spouts[0]).toMatchObject({ x: 200, y: 200 })
    expect(run.pointerDown(1, 200, 190)).toBe(true)
    run.pointerUp(1)
    expect(run.spouts).toHaveLength(0)
    expect(run.pointerDown(1, 500, 500)).toBe(false)
  })
})
