import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { describe, expect, it } from 'vitest'
import type { ImageItem } from '../engine/types'
import { DB_NAME, collectUnusedAssets, listSketches, loadAsset, loadSketch, referencedAssetIds, saveAsset, saveSketch } from './db'

const asset = (id: string) => ({ id, blob: new Blob([id]), width: 10, height: 10, createdAt: 0 })
const imageItem = (assetId: string): ImageItem => ({
  id: `item-${assetId}`, type: 'image', color: '', assetId, x: 0, y: 0, width: 10, height: 10,
})

describe('image storage', () => {
  it('upgrades a version-1 database without losing existing sketches', async () => {
    // Simulate a user who already has sketches from before images existed.
    const v1 = await openDB(DB_NAME, 1, {
      upgrade(d) {
        d.createObjectStore('sketches', { keyPath: 'id' })
        d.createObjectStore('summaries', { keyPath: 'id' }).createIndex('updatedAt', 'updatedAt')
      },
    })
    await v1.put('sketches', { id: 'old', name: 'Old sketch', version: 1, createdAt: 0, updatedAt: 1, items: [] })
    await v1.put('summaries', { id: 'old', name: 'Old sketch', createdAt: 0, updatedAt: 1, itemCount: 0, thumbnail: null })
    v1.close()

    expect((await listSketches()).map((s) => s.name)).toEqual(['Old sketch']) // opens as v2
    expect((await loadSketch('old'))?.name).toBe('Old sketch')
    await saveAsset(asset('x')) // the new store exists
    expect((await loadAsset('x'))?.width).toBe(10)
  })

  it('stores each image once and keeps the first copy', async () => {
    await saveAsset({ ...asset('dup'), width: 1 })
    await saveAsset({ ...asset('dup'), width: 2 })
    expect((await loadAsset('dup'))?.width).toBe(1)
  })

  it('cleans up only images no sketch uses', async () => {
    await saveAsset(asset('used'))
    await saveAsset(asset('orphan'))
    await saveSketch({ id: 's', name: 's', version: 1, createdAt: 0, updatedAt: 5, items: [imageItem('used')] })
    await collectUnusedAssets()
    expect(await loadAsset('used')).toBeDefined()
    expect(await loadAsset('orphan')).toBeUndefined()
  })

  it('finds referenced image ids across sketches', () => {
    expect([...referencedAssetIds([{ items: [imageItem('a'), imageItem('b')] }, { items: [imageItem('a')] }])]).toEqual(['a', 'b'])
  })
})
