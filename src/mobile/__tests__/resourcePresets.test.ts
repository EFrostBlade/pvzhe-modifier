import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  appendResourcePreset,
  isNotificationSafeResourcePreset,
  loadResourcePresets,
  removeResourcePreset,
  RESOURCE_PRESETS_STORAGE_KEY,
  resourcePresetLabel,
  resourcePresetIdFromNotificationId,
  resourcePresetNotificationId,
  saveResourcePresets,
  type ResourcePreset
} from '../mobilePreferences'

function installStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial))
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
    clear: () => values.clear()
  })
  return values
}

describe('mobile resource presets', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('normalizes persisted presets to the supported resource command contract', () => {
    const storage = installStorage({
      [RESOURCE_PRESETS_STORAGE_KEY]: JSON.stringify([
        { id: 'sun-500', command: 'add_sun', value: 500 },
        { id: 'coin-zero', command: 'add_coin', value: 0 },
        { id: 'negative-set', command: 'set_crystal', value: -1 },
        { id: 'unsafe', command: 'set_sun', value: 2_147_483_648 },
        { id: 'sun-500', command: 'set_sun', value: 10 },
        { id: 'crystal', command: 'set_crystal', value: 20 }
      ])
    })

    expect(loadResourcePresets()).toEqual([
      { id: 'sun-500', command: 'add_sun', value: 500 },
      { id: 'crystal', command: 'set_crystal', value: 20 }
    ])
    expect(JSON.parse(storage.get(RESOURCE_PRESETS_STORAGE_KEY) || '[]')).toEqual([
      { id: 'sun-500', command: 'add_sun', value: 500 },
      { id: 'crystal', command: 'set_crystal', value: 20 }
    ])
  })

  it('adds valid presets, preserves command semantics, and removes by stable id', () => {
    installStorage()
    const added = appendResourcePreset([], 'add_crystal', -10)
    expect(added).toHaveLength(1)
    expect(added[0].command).toBe('add_crystal')
    expect(resourcePresetLabel(added[0])).toBe('-10 水晶')

    expect(appendResourcePreset(added, 'add_coin', 0)).toBe(added)

    const fixed: ResourcePreset[] = [{ id: 'sun', command: 'set_sun', value: 9999 }]
    expect(saveResourcePresets(fixed)).toEqual(fixed)
    expect(removeResourcePreset(fixed, 'sun')).toEqual([])
  })

  it('only exposes positive additive presets to Android notification actions', () => {
    const positive: ResourcePreset = { id: 'sun-777', command: 'add_sun', value: 777 }
    expect(isNotificationSafeResourcePreset(positive)).toBe(true)
    expect(resourcePresetNotificationId(positive)).toBe('resource_preset:sun-777')
    expect(resourcePresetIdFromNotificationId('resource_preset:sun-777')).toBe('sun-777')
    expect(resourcePresetIdFromNotificationId('resource_preset:bad id')).toBeNull()
    expect(isNotificationSafeResourcePreset({ command: 'add_sun', value: -1 })).toBe(false)
    expect(isNotificationSafeResourcePreset({ command: 'set_sun', value: 9999 })).toBe(false)
  })
})
